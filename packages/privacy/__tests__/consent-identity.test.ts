import { describe, expect, it } from "vitest";

import { toBase64Url } from "../../../shared/base64";
import { createIdentityVerifier } from "../src/consent-identity";
import { defaultClaims, signIdentityToken } from "./identity-token";

const KEY = "k".repeat(32);
const OTHER_KEY = "o".repeat(32);
const NOW = 1_796_000_000_000;

describe(createIdentityVerifier, () => {
    it("accepts a token signed with the key and names the user and provider", async () => {
        const verify = createIdentityVerifier(KEY);

        const claims = await verify(await signIdentityToken(defaultClaims("user_123", NOW), KEY), NOW);

        expect(claims).toStrictEqual({ idp: "capture-idp", sub: "user_123" });
    });

    it("refuses a token signed with another key", async () => {
        const verify = createIdentityVerifier(KEY);

        await expect(verify(await signIdentityToken(defaultClaims("user_123", NOW), OTHER_KEY), NOW)).resolves.toBeUndefined();
    });

    it("refuses an algorithm other than HS256, including none", async () => {
        const verify = createIdentityVerifier(KEY);

        await expect(verify(await signIdentityToken(defaultClaims("user_123", NOW), KEY, { alg: "HS512" }), NOW)).resolves.toBeUndefined();
        await expect(verify(await signIdentityToken(defaultClaims("user_123", NOW), KEY, { alg: "none" }), NOW)).resolves.toBeUndefined();
    });

    it("refuses a token past its expiry", async () => {
        const verify = createIdentityVerifier(KEY);
        const expired = await signIdentityToken({ ...defaultClaims("user_123", NOW), exp: Math.floor(NOW / 1000) - 1 }, KEY);

        await expect(verify(expired, NOW)).resolves.toBeUndefined();
    });

    it("refuses a token from another issuer or for another audience", async () => {
        const verify = createIdentityVerifier(KEY);

        await expect(verify(await signIdentityToken({ ...defaultClaims("user_123", NOW), iss: "someone-else" }, KEY), NOW)).resolves.toBeUndefined();
        await expect(verify(await signIdentityToken({ ...defaultClaims("user_123", NOW), aud: "another-api" }, KEY), NOW)).resolves.toBeUndefined();
    });

    it("refuses a token with no subject", async () => {
        const verify = createIdentityVerifier(KEY);

        await expect(verify(await signIdentityToken({ ...defaultClaims("", NOW), sub: undefined }, KEY), NOW)).resolves.toBeUndefined();
    });

    it("refuses a malformed token without throwing", async () => {
        const verify = createIdentityVerifier(KEY);

        await expect(verify("not-a-token", NOW)).resolves.toBeUndefined();
        await expect(verify(`${toBase64Url(new TextEncoder().encode("{}"))}.!!!.!!!`, NOW)).resolves.toBeUndefined();
    });

    it("refuses a signing key shorter than 32 bytes", () => {
        expect(() => createIdentityVerifier("too-short")).toThrow("at least 32 bytes");
    });
});
