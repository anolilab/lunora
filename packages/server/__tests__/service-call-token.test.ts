import { beforeAll, describe, expect, it } from "vitest";

import { toBase64Url } from "../../../shared/base64";
import { classifyKey } from "../../../shared/credential-redaction";
import type { CallTokenClaims, CallTokenVerdict } from "../../../shared/service-call-token";
import {
    CALL_TOKEN_HEADER,
    CALL_TOKEN_MAX_BYTES,
    CALL_TOKEN_TYPE,
    decodeCallerHeader,
    encodeCallerHeader,
    formatCallerKeys,
    generateServiceKeyPair,
    importSigningKey,
    MAX_SERVICE_CALL_DEPTH,
    mintTokenId,
    parseCallerKeys,
    signCallToken,
    verifyCallToken,
} from "../../../shared/service-call-token";

/**
 * Every negative case here is signed with the REAL key and a correct header or claim set except for
 * the one thing under test. A forged token that also fails the signature would stay red with the
 * check under test removed, so it would prove nothing about that check.
 */

const NOW_MS = Date.UTC(2026, 11, 21, 12, 0, 0);
const NOW_S = NOW_MS / 1000;
const encoder = new TextEncoder();

interface KeyPair {
    privateKey: string;
    publicKey: string;
}

interface VerifyOverrides {
    keys?: ReadonlyArray<{ key: string; kid: string }>;
    maxDepth?: number;
    now?: number;
}

let pair: KeyPair;
let otherPair: KeyPair;

const baseClaims = (): CallTokenClaims => {
    return { aud: "billing", dep: 1, exp: NOW_S + 30, iat: NOW_S, iss: "dashboard", jti: mintTokenId(), mth: "POST", pth: "/_lunora/rpc" };
};

/** Sign arbitrary header and claim JSON with a real key, bypassing `signCallToken`'s fixed shape. */
const forge = async (header: Record<string, unknown>, claims: object, signer?: KeyPair): Promise<string> => {
    const signingInput = `${toBase64Url(encoder.encode(JSON.stringify(header)))}.${toBase64Url(encoder.encode(JSON.stringify(claims)))}`;
    const signature = await crypto.subtle.sign({ name: "Ed25519" }, await importSigningKey((signer ?? pair).privateKey), encoder.encode(signingInput));

    return `${signingInput}.${toBase64Url(new Uint8Array(signature))}`;
};

const goodHeader = { alg: "EdDSA", kid: "k1", typ: CALL_TOKEN_TYPE };

const verify = (token: unknown, overrides: VerifyOverrides = {}): Promise<CallTokenVerdict> =>
    verifyCallToken(token, {
        audience: "billing",
        keysFor: (issuer) => (issuer === "dashboard" ? (overrides.keys ?? [{ key: pair.publicKey, kid: "k1" }]) : undefined),
        method: "POST",
        now: () => overrides.now ?? NOW_MS,
        pathname: "/_lunora/rpc",
        ...(overrides.maxDepth === undefined ? {} : { maxDepth: overrides.maxDepth }),
    });

const refusal = async (token: unknown, overrides: VerifyOverrides = {}): Promise<{ code: string; reason: string }> => {
    const verdict = await verify(token, overrides);

    if (verdict.ok) {
        throw new Error("expected the token to be refused");
    }

    return { code: verdict.code, reason: verdict.reason };
};

const reasonOf = async (token: unknown, overrides: VerifyOverrides = {}): Promise<string> => {
    const { reason } = await refusal(token, overrides);

    return reason;
};

const codeOf = async (token: unknown, overrides: VerifyOverrides = {}): Promise<string> => {
    const { code } = await refusal(token, overrides);

    return code;
};

const accepted = async (token: unknown, overrides: VerifyOverrides = {}): Promise<boolean> => {
    const { ok } = await verify(token, overrides);

    return ok;
};

describe("service call token", () => {
    beforeAll(async () => {
        pair = await generateServiceKeyPair();
        otherPair = await generateServiceKeyPair();
    });

    it("round-trips a token the caller signed", async () => {
        expect.assertions(2);

        const claims = baseClaims();
        const verdict = await verify(await signCallToken(pair.privateKey, "k1", claims));

        expect(verdict.ok).toBe(true);
        expect(verdict).toStrictEqual({ claims, ok: true });
    });

    it("refuses a missing, truncated, malformed or oversized token before touching a key", async () => {
        expect.assertions(8);

        const good = await signCallToken(pair.privateKey, "k1", baseClaims());

        await expect(reasonOf(undefined)).resolves.toContain("missing or too large");
        await expect(reasonOf("")).resolves.toContain("missing or too large");
        await expect(reasonOf("a".repeat(CALL_TOKEN_MAX_BYTES + 1))).resolves.toContain("missing or too large");
        await expect(reasonOf(good.slice(0, good.lastIndexOf(".")))).resolves.toContain("three base64url segments");
        await expect(reasonOf(`${good}.extra`)).resolves.toContain("three base64url segments");
        await expect(reasonOf("not a token")).resolves.toContain("three base64url segments");
        await expect(reasonOf("!!!.!!!.!!!")).resolves.toContain("three base64url segments");
        await expect(reasonOf(`${toBase64Url(encoder.encode("[]"))}.${toBase64Url(encoder.encode("{}"))}.AAAA`)).resolves.toContain("header");
    });

    it("refuses a token whose header is not an EdDSA call token, even when it is signed with the real key", async () => {
        expect.assertions(5);

        const claims = baseClaims();
        const reasons = await Promise.all(
            [
                { ...goodHeader, alg: "none" },
                { ...goodHeader, alg: "HS256" },
                { ...goodHeader, typ: "JWT" },
                { alg: "EdDSA", typ: CALL_TOKEN_TYPE },
            ].map(async (header) => reasonOf(await forge(header, claims))),
        );

        for (const reason of reasons) {
            expect(reason).toContain("header");
        }

        // An empty signature segment is not a signature.
        const signed = await forge(goodHeader, claims);
        const unsigned = signed.split(".").slice(0, 2).join(".");

        await expect(reasonOf(`${unsigned}.`)).resolves.toContain("three base64url segments");
    });

    it("refuses a token signed by another key", async () => {
        expect.assertions(2);

        const verdict = await refusal(await forge(goodHeader, baseClaims(), otherPair));

        expect(verdict.code).toBe("invalid");
        expect(verdict.reason).toContain("signature");
    });

    it("refuses a token whose claims were changed after signing", async () => {
        expect.assertions(1);

        const signed = await signCallToken(pair.privateKey, "k1", baseClaims());
        const [header, , signature] = signed.split(".") as [string, string, string];
        const tampered = toBase64Url(encoder.encode(JSON.stringify({ ...baseClaims(), pth: "/admin" })));

        await expect(reasonOf(`${header}.${tampered}.${signature}`)).resolves.toContain("signature");
    });

    it("refuses an unknown key id and an unknown issuer", async () => {
        expect.assertions(2);

        await expect(reasonOf(await forge({ ...goodHeader, kid: "k9" }, baseClaims()))).resolves.toContain("no public key k9");
        await expect(reasonOf(await forge(goodHeader, { ...baseClaims(), iss: "stranger" }))).resolves.toContain("issuer stranger");
    });

    it("refuses a token for another audience", async () => {
        expect.assertions(1);

        await expect(reasonOf(await forge(goodHeader, { ...baseClaims(), aud: "reports" }))).resolves.toContain("audience");
    });

    it("reports an expired token distinctly from an invalid one", async () => {
        expect.assertions(2);

        const verdict = await refusal(await forge(goodHeader, { ...baseClaims(), exp: NOW_S, iat: NOW_S - 30 }));

        expect(verdict.code).toBe("expired");
        expect(verdict.reason).toContain("expired");
    });

    it("tolerates 59 seconds of clock skew on iat and refuses 61", async () => {
        expect.assertions(2);

        await expect(accepted(await forge(goodHeader, { ...baseClaims(), exp: NOW_S + 89, iat: NOW_S + 59 }))).resolves.toBe(true);
        await expect(reasonOf(await forge(goodHeader, { ...baseClaims(), exp: NOW_S + 91, iat: NOW_S + 61 }))).resolves.toContain("future");
    });

    it("accepts a 60 second lifetime and refuses 61", async () => {
        expect.assertions(2);

        await expect(accepted(await forge(goodHeader, { ...baseClaims(), exp: NOW_S + 60, iat: NOW_S }))).resolves.toBe(true);
        await expect(reasonOf(await forge(goodHeader, { ...baseClaims(), exp: NOW_S + 61, iat: NOW_S }))).resolves.toContain("lifetime");
    });

    it("refuses a token without a usable id", async () => {
        expect.assertions(2);

        await expect(reasonOf(await forge(goodHeader, { ...baseClaims(), jti: "short" }))).resolves.toContain("id");
        await expect(reasonOf(await forge(goodHeader, { ...baseClaims(), jti: undefined }))).resolves.toContain("id");
    });

    it("refuses a depth past the cap with its own code, and a malformed depth as invalid", async () => {
        expect.assertions(6);

        const past = await refusal(await forge(goodHeader, { ...baseClaims(), dep: MAX_SERVICE_CALL_DEPTH + 1 }));

        expect(past.code).toBe("depth");
        expect(past.reason).toContain("depth");
        await expect(accepted(await forge(goodHeader, { ...baseClaims(), dep: MAX_SERVICE_CALL_DEPTH }))).resolves.toBe(true);
        await expect(codeOf(await forge(goodHeader, { ...baseClaims(), dep: 0 }))).resolves.toBe("invalid");
        await expect(codeOf(await forge(goodHeader, { ...baseClaims(), dep: 1.5 }))).resolves.toBe("invalid");
        await expect(codeOf(await forge(goodHeader, { ...baseClaims(), dep: 3 }), { maxDepth: 2 })).resolves.toBe("depth");
    });

    it("refuses a token for another method or another path", async () => {
        expect.assertions(2);

        await expect(reasonOf(await forge(goodHeader, { ...baseClaims(), mth: "GET" }))).resolves.toContain("method");
        await expect(reasonOf(await forge(goodHeader, { ...baseClaims(), pth: "/_lunora/admin/anything" }))).resolves.toContain("path");
    });

    it("accepts every listed key for an issuer, and refuses one once it is removed (rotation)", async () => {
        expect.assertions(3);

        const keys = [
            { key: otherPair.publicKey, kid: "k0" },
            { key: pair.publicKey, kid: "k1" },
        ];
        const oldToken = await forge({ ...goodHeader, kid: "k0" }, baseClaims(), otherPair);
        const newToken = await signCallToken(pair.privateKey, "k1", baseClaims());

        await expect(accepted(oldToken, { keys })).resolves.toBe(true);
        await expect(accepted(newToken, { keys })).resolves.toBe(true);
        await expect(reasonOf(oldToken, { keys: keys.slice(1) })).resolves.toContain("no public key k0");
    });

    it("accepts a token whichever of two keys sharing one id signed it (a rotation that reused the id)", async () => {
        expect.assertions(3);

        const keys = [
            { key: pair.publicKey, kid: "2026-12" },
            { key: otherPair.publicKey, kid: "2026-12" },
        ];
        const signedByFirst = await forge({ ...goodHeader, kid: "2026-12" }, baseClaims(), pair);
        const signedBySecond = await forge({ ...goodHeader, kid: "2026-12" }, baseClaims(), otherPair);

        await expect(accepted(signedByFirst, { keys })).resolves.toBe(true);
        await expect(accepted(signedBySecond, { keys })).resolves.toBe(true);
        await expect(reasonOf(signedBySecond, { keys: keys.slice(0, 1) })).resolves.toContain("signature");
    });

    it("never throws on a key that is not a public key", async () => {
        expect.assertions(1);

        await expect(reasonOf(await signCallToken(pair.privateKey, "k1", baseClaims()), { keys: [{ key: "AAAA", kid: "k1" }] })).resolves.toContain(
            "signature",
        );
    });

    it("reads the caller header back and refuses a garbled or out-of-range one", () => {
        expect.assertions(5);

        expect(decodeCallerHeader(encodeCallerHeader({ app: "dashboard", depth: 2 }))).toStrictEqual({ app: "dashboard", depth: 2 });
        expect(decodeCallerHeader(null)).toBeUndefined();
        expect(decodeCallerHeader("not base64 json")).toBeUndefined();
        expect(decodeCallerHeader(encodeCallerHeader({ app: "", depth: 1 }))).toBeUndefined();
        expect(decodeCallerHeader(encodeCallerHeader({ app: "dashboard", depth: MAX_SERVICE_CALL_DEPTH + 1 }))).toBeUndefined();
    });

    it("is masked as a credential wherever telemetry would log request headers", () => {
        expect.assertions(1);

        expect(classifyKey(CALL_TOKEN_HEADER)).toBe("secret");
    });

    describe("the caller keys variable", () => {
        const text = (): string => formatCallerKeys("dashboard", { key: pair.publicKey, kid: "k1" });

        it("reads the JSON text, and the same object when it was set as a structured var", () => {
            expect.assertions(3);

            expect(parseCallerKeys(text())).toStrictEqual({ keys: new Map([["dashboard", [{ key: pair.publicKey, kid: "k1" }]]]), problems: [] });
            expect(parseCallerKeys(JSON.parse(text()))).toStrictEqual(parseCallerKeys(text()));
            expect(parseCallerKeys({ dashboard: [{ key: pair.publicKey, kid: "k1" }] }).keys.get("dashboard")).toHaveLength(1);
        });

        it("names what is wrong rather than throwing, and leaves a bad entry out", () => {
            expect.assertions(5);

            expect(parseCallerKeys("{ not json").problems).toStrictEqual(["LUNORA_SERVICE_CALLER_KEYS is not valid JSON"]);
            expect(parseCallerKeys(undefined).problems).toHaveLength(1);
            expect(parseCallerKeys([]).problems).toHaveLength(1);

            const notAList = parseCallerKeys({ dashboard: { kid: "k1", key: pair.publicKey } });

            expect(notAList.problems).toHaveLength(1);
            expect(
                parseCallerKeys({
                    dashboard: [
                        { key: "<your-key>", kid: "k1" },
                        { key: pair.publicKey, kid: "k2" },
                    ],
                }).keys.get("dashboard"),
            ).toStrictEqual([{ key: pair.publicKey, kid: "k2" }]);
        });
    });
});
