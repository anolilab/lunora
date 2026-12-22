/**
 * The signed token one Lunora app sends another over a service binding so the callee learns
 * WHICH app is calling. A compact JWS (`header.claims.signature`, base64url) signed with Ed25519,
 * so a callee that is not a Lunora app can check one with any JWT library.
 *
 * The token is the only thing that names a caller: not a header the caller chose, and not a binding
 * property (a binding's `props` are written in the caller's own wrangler config, so any Worker in the
 * account could claim any name there). A token is bound to one audience, one method and one pathname
 * and lives 30 seconds, so a token a callee keeps cannot be spent at another callee or another route.
 *
 * Asymmetric on purpose: a callee holds only public keys, so a compromised or leaky callee cannot
 * mint a token as the caller. Verification FAILS CLOSED: no key for an issuer is a refusal, never an
 * admit.
 *
 * Deliberately **not** a package: `@lunora/server` (mint), `@lunora/runtime` (verify), `@lunora/do`
 * (the forwarded caller header) and the config/CLI tooling (key generation) import this file by
 * relative path and the bundler inlines it. Keep it zero-dependency (relative or built-in imports
 * only). Consumers must drop `outDir`/`rootDir` from their `tsconfig.json`.
 */
import { fromBase64Url, toBase64Url } from "./base64";
import { decodeIdentityHeader, encodeIdentityHeader } from "./identity-header";

/** The header the minting side sets and the verifying side deletes before any app code runs. */
const CALL_TOKEN_HEADER = "x-lunora-call-token";

/** The header carrying the VERIFIED caller from the worker to the shard. Never copied off a request. */
const CALLER_HEADER = "x-lunora-caller";

/** The env variables a signed service call is configured with: the caller's private key and key id, and a callee's list of accepted callers' public keys. */
const SIGNING_KEY_VARIABLE = "LUNORA_SERVICE_SIGNING_KEY";
const KEY_ID_VARIABLE = "LUNORA_SERVICE_KEY_ID";
const CALLER_KEYS_VARIABLE = "LUNORA_SERVICE_CALLER_KEYS";

/** The `typ` of a call token, so a token minted for another purpose is never read as one. */
const CALL_TOKEN_TYPE = "lunora-call+jwt";

/** How long a minted token lives. */
const CALL_TOKEN_LIFETIME_SECONDS = 30;

/** The longest `exp - iat` a verifier accepts, so a generous clock on the minting side cannot make a long-lived token. */
const CALL_TOKEN_MAX_LIFETIME_SECONDS = 60;

/** How far in the future an `iat` may be before the token is refused (clock skew between two Workers). */
const CALL_TOKEN_IAT_SKEW_SECONDS = 60;

/**
 * The deepest chain of service calls: A -> B -> C -> D is depth 4. Not the `MAX_RUN_DEPTH` of
 * composition inside one invocation: every hop here is a whole Worker invocation and a billed subrequest.
 */
const MAX_SERVICE_CALL_DEPTH = 4;

/** The longest token a verifier will parse. A real one is about 350 bytes. */
const CALL_TOKEN_MAX_BYTES = 2048;

const KEY_ID_MAX_LENGTH = 64;
const APP_ID_MAX_LENGTH = 128;
const JTI_MIN_LENGTH = 16;
const JTI_MAX_LENGTH = 64;
const SIGNATURE_BYTES = 64;

const BASE64URL_SEGMENT = /^[\w-]+$/u;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

/** Who is calling, as a callee sees it on `ctx.caller`. */
interface ServiceCaller {
    /** The issuing app's id: the token's verified `iss`. */
    readonly app: string;
    /** How many service hops this call is from the first request that was not itself a service call (1 for a direct call). */
    readonly depth: number;
}

interface CallTokenClaims {
    /** The callee's app id. */
    aud: string;
    /** Depth of this call: 1 for a call made from a request that was not itself a service call. */
    dep: number;
    exp: number;
    iat: number;
    /** The caller's app id. */
    iss: string;
    jti: string;
    /** The HTTP method the token is valid for. */
    mth: string;
    /** The URL pathname the token is valid for. */
    pth: string;
}

/** One public key a callee accepts for an issuer. `key` is the raw 32-byte Ed25519 public key, base64url. */
interface CallerKey {
    key: string;
    kid: string;
}

/** The failure class. Each maps to one catalog code: `invalid` -> SERVICE_TOKEN_INVALID, `expired` -> SERVICE_TOKEN_EXPIRED, `depth` -> SERVICE_CALL_DEPTH_EXCEEDED. */
type CallTokenFailureCode = "depth" | "expired" | "invalid";

type CallTokenVerdict = { claims: CallTokenClaims; ok: true } | { code: CallTokenFailureCode; ok: false; reason: string };

interface VerifyCallTokenOptions {
    /** The callee's own app id, which `aud` must equal. */
    audience: string;
    /** The public keys accepted for an issuer, or `undefined` when the issuer is unknown. */
    keysFor: (issuer: string) => ReadonlyArray<CallerKey> | undefined;
    maxDepth?: number;
    method: string;
    /** Injected clock, epoch milliseconds. */
    now: () => number;
    pathname: string;
}

const refuse = (code: CallTokenFailureCode, reason: string): CallTokenVerdict => {
    return { code, ok: false, reason };
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

const isNonEmptyString = (value: unknown, maxLength: number): value is string => typeof value === "string" && value.length > 0 && value.length <= maxLength;

const parseSegment = (segment: string): Record<string, unknown> | undefined => {
    try {
        const parsed = JSON.parse(textDecoder.decode(fromBase64Url(segment))) as unknown;

        return isRecord(parsed) ? parsed : undefined;
    } catch {
        return undefined;
    }
};

// A key imports once per isolate: the cache is keyed by the encoded key text, so a rotated key is a new entry.
const KEY_CACHE_LIMIT = 64;
const signingKeys = new Map<string, Promise<CryptoKey>>();
const verifyKeys = new Map<string, Promise<CryptoKey>>();

const cachedKey = (cache: Map<string, Promise<CryptoKey>>, encoded: string, load: () => Promise<CryptoKey>): Promise<CryptoKey> => {
    let key = cache.get(encoded);

    if (key === undefined) {
        if (cache.size >= KEY_CACHE_LIMIT) {
            cache.clear();
        }

        key = load();
        cache.set(encoded, key);
        // A failed import is not kept: a later call retries rather than failing forever on a transient error.
        key.catch(() => cache.delete(encoded));
    }

    return key;
};

/** base64url -> bytes backed by a plain `ArrayBuffer`, which is what WebCrypto's `BufferSource` accepts. */
const ownedBytes = (encoded: string): Uint8Array<ArrayBuffer> => new Uint8Array(fromBase64Url(encoded));

/** Import the caller's PKCS#8 Ed25519 private key (base64url). */
const importSigningKey = (pkcs8: string): Promise<CryptoKey> =>
    cachedKey(signingKeys, pkcs8, () => crypto.subtle.importKey("pkcs8", ownedBytes(pkcs8), { name: "Ed25519" }, false, ["sign"]));

const importVerifyKey = (raw: string): Promise<CryptoKey> =>
    cachedKey(verifyKeys, raw, () => crypto.subtle.importKey("raw", ownedBytes(raw), { name: "Ed25519" }, false, ["verify"]));

/** A fresh Ed25519 pair as the two strings the config carries: PKCS#8 private key and raw public key, both base64url. */
const generateServiceKeyPair = async (): Promise<{ privateKey: string; publicKey: string }> => {
    const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;

    return {
        privateKey: toBase64Url(new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey))),
        publicKey: toBase64Url(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey))),
    };
};

/** A random 128-bit token id, base64url. */
const mintTokenId = (): string => toBase64Url(crypto.getRandomValues(new Uint8Array(16)));

/**
 * Sign a call token. `privateKey` is the PKCS#8 text the caller keeps as a secret; `kid` names the
 * public key the callee should check it with.
 */
const signCallToken = async (privateKey: string, kid: string, claims: CallTokenClaims): Promise<string> => {
    const header = toBase64Url(textEncoder.encode(JSON.stringify({ alg: "EdDSA", kid, typ: CALL_TOKEN_TYPE })));
    const body = toBase64Url(textEncoder.encode(JSON.stringify(claims)));
    const signingInput = `${header}.${body}`;
    const signature = await crypto.subtle.sign({ name: "Ed25519" }, await importSigningKey(privateKey), textEncoder.encode(signingInput));

    return `${signingInput}.${toBase64Url(new Uint8Array(signature))}`;
};

/**
 * Check a call token. The order is the contract: shape and size, `typ` and `alg`, the issuer's keys,
 * the signature, and only then the claims that decide anything (audience, lifetime, depth, method,
 * pathname). The issuer is read before the signature solely to pick the key to check it with.
 *
 * Never throws: a malformed token is a refusal.
 */
const verifyCallToken = async (token: unknown, options: VerifyCallTokenOptions): Promise<CallTokenVerdict> => {
    if (typeof token !== "string" || token.length === 0 || token.length > CALL_TOKEN_MAX_BYTES) {
        return refuse("invalid", "token is missing or too large");
    }

    const parts = token.split(".");

    if (parts.length !== 3 || !parts.every((part) => BASE64URL_SEGMENT.test(part))) {
        return refuse("invalid", "token is not three base64url segments");
    }

    const [headerSegment, claimsSegment, signatureSegment] = parts as [string, string, string];
    const header = parseSegment(headerSegment);

    if (header === undefined || header["alg"] !== "EdDSA" || header["typ"] !== CALL_TOKEN_TYPE || !isNonEmptyString(header["kid"], KEY_ID_MAX_LENGTH)) {
        return refuse("invalid", "token header is not an EdDSA call token with a key id");
    }

    const claims = parseSegment(claimsSegment);

    if (claims === undefined || !isNonEmptyString(claims["iss"], APP_ID_MAX_LENGTH)) {
        return refuse("invalid", "token has no issuer");
    }

    // Every key listed under this id, not the first: two keys can carry one id (a rotation that reused it), and
    // refusing the call because the other one was found first would make "add the new key beside the old" break calls.
    const candidates = (options.keysFor(claims["iss"]) ?? []).filter((candidate) => candidate.kid === header["kid"]);

    if (candidates.length === 0) {
        return refuse("invalid", `no public key ${header["kid"]} is configured for issuer ${claims["iss"]}`);
    }

    const signedInput = textEncoder.encode(`${headerSegment}.${claimsSegment}`);
    const checks = await Promise.all(
        candidates.map(async (candidate) => {
            try {
                const signature = ownedBytes(signatureSegment);

                return (
                    signature.length === SIGNATURE_BYTES &&
                    (await crypto.subtle.verify({ name: "Ed25519" }, await importVerifyKey(candidate.key), signature, signedInput))
                );
            } catch {
                return false;
            }
        }),
    );
    const signatureOk = checks.includes(true);

    if (!signatureOk) {
        return refuse("invalid", "signature does not verify");
    }

    const { aud, dep, exp, iat, jti, mth, pth } = claims;

    if (aud !== options.audience) {
        return refuse("invalid", "token is for another audience");
    }

    if (!Number.isSafeInteger(exp) || !Number.isSafeInteger(iat) || typeof exp !== "number" || typeof iat !== "number") {
        return refuse("invalid", "token has no usable lifetime");
    }

    const nowSeconds = Math.floor(options.now() / 1000);

    if (exp <= nowSeconds) {
        return refuse("expired", "token has expired");
    }

    if (iat > nowSeconds + CALL_TOKEN_IAT_SKEW_SECONDS) {
        return refuse("invalid", "token was issued in the future");
    }

    if (exp - iat > CALL_TOKEN_MAX_LIFETIME_SECONDS || exp <= iat) {
        return refuse("invalid", "token lifetime is out of range");
    }

    if (!isNonEmptyString(jti, JTI_MAX_LENGTH) || jti.length < JTI_MIN_LENGTH) {
        return refuse("invalid", "token has no usable id");
    }

    if (typeof dep !== "number" || !Number.isSafeInteger(dep) || dep < 1) {
        return refuse("invalid", "token has no usable depth");
    }

    if (dep > (options.maxDepth ?? MAX_SERVICE_CALL_DEPTH)) {
        return refuse("depth", `service call depth ${String(dep)} is past the cap`);
    }

    if (mth !== options.method) {
        return refuse("invalid", "token is for another method");
    }

    if (pth !== options.pathname) {
        return refuse("invalid", "token is for another path");
    }

    return { claims: { aud, dep, exp, iat, iss: claims["iss"], jti, mth, pth }, ok: true };
};

/** What {@link parseCallerKeys} read: the keys per app, and what was wrong with the value (an entry that was left out, or all of it). */
interface ParsedCallerKeys {
    keys: ReadonlyMap<string, ReadonlyArray<CallerKey>>;
    problems: ReadonlyArray<string>;
}

/** A raw Ed25519 public key as `generateServiceKeyPair` writes it: 32 bytes, 43 base64url characters. */
const PUBLIC_KEY_TEXT = /^[\w-]{43}$/u;

/**
 * Read a callee's `LUNORA_SERVICE_CALLER_KEYS`: `{ "<app>": [{ "kid": "…", "key": "<base64url public key>" }] }`. The value
 * is JSON text, or the object itself when it was set as a structured var. An entry that is not a `{ kid, key }` with a
 * well-formed key is left out and named in `problems`, because the verifier would refuse it and nothing else says so.
 * Never throws: a value that cannot be read is an empty list, which refuses every token.
 */
const parseCallerKeys = (raw: unknown): ParsedCallerKeys => {
    const keys = new Map<string, CallerKey[]>();
    const problems: string[] = [];
    let value: unknown = raw;

    if (typeof raw === "string") {
        try {
            value = JSON.parse(raw) as unknown;
        } catch {
            return { keys, problems: [`${CALLER_KEYS_VARIABLE} is not valid JSON`] };
        }
    }

    if (!isRecord(value)) {
        return { keys, problems: [`${CALLER_KEYS_VARIABLE} must be an object from each accepted app to its list of keys`] };
    }

    for (const [issuer, entries] of Object.entries(value)) {
        if (!Array.isArray(entries)) {
            problems.push(`${CALLER_KEYS_VARIABLE}: the keys of ${issuer} must be a list of { kid, key }`);

            continue;
        }

        const accepted: CallerKey[] = [];

        for (const entry of entries as unknown[]) {
            if (
                isRecord(entry) &&
                isNonEmptyString(entry["kid"], KEY_ID_MAX_LENGTH) &&
                typeof entry["key"] === "string" &&
                PUBLIC_KEY_TEXT.test(entry["key"])
            ) {
                accepted.push({ key: entry["key"], kid: entry["kid"] });
            } else {
                problems.push(`${CALLER_KEYS_VARIABLE}: an entry for ${issuer} is not a { kid, key } with a 32-byte base64url public key`);
            }
        }

        keys.set(issuer, accepted);
    }

    return { keys, problems };
};

/** The `LUNORA_SERVICE_CALLER_KEYS` text for one app's key: what `keygen` prints and a callee merges with its other callers'. */
const formatCallerKeys = (app: string, key: CallerKey): string => JSON.stringify({ [app]: [{ key: key.key, kid: key.kid }] });

/** The `x-lunora-caller` value for a verified caller: base64url JSON, the same codec the identity headers use. */
const encodeCallerHeader = (caller: ServiceCaller): string => encodeIdentityHeader({ app: caller.app, depth: caller.depth });

/** Read `x-lunora-caller` back. Anything that is not a well-formed caller is `undefined`: a garbled header never reads as a caller. */
const decodeCallerHeader = (raw: null | string | undefined): ServiceCaller | undefined => {
    const decoded = decodeIdentityHeader(raw);

    if (decoded === undefined || !isNonEmptyString(decoded["app"], APP_ID_MAX_LENGTH)) {
        return undefined;
    }

    const depth = decoded["depth"];

    if (typeof depth !== "number" || !Number.isSafeInteger(depth) || depth < 1 || depth > MAX_SERVICE_CALL_DEPTH) {
        return undefined;
    }

    return { app: decoded["app"], depth };
};

export type { CallerKey, CallTokenClaims, CallTokenFailureCode, CallTokenVerdict, ParsedCallerKeys, ServiceCaller, VerifyCallTokenOptions };
export {
    APP_ID_MAX_LENGTH,
    CALL_TOKEN_HEADER,
    CALL_TOKEN_IAT_SKEW_SECONDS,
    CALL_TOKEN_LIFETIME_SECONDS,
    CALL_TOKEN_MAX_BYTES,
    CALL_TOKEN_MAX_LIFETIME_SECONDS,
    CALL_TOKEN_TYPE,
    CALLER_HEADER,
    CALLER_KEYS_VARIABLE,
    decodeCallerHeader,
    encodeCallerHeader,
    formatCallerKeys,
    generateServiceKeyPair,
    importSigningKey,
    KEY_ID_VARIABLE,
    MAX_SERVICE_CALL_DEPTH,
    mintTokenId,
    parseCallerKeys,
    SIGNING_KEY_VARIABLE,
    signCallToken,
    verifyCallToken,
};
