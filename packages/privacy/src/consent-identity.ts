/**
 * Identity linking (plan 695 D6). The app's own sign-in signs a short-lived HS256 token that names the external
 * user it authenticated. The consent API links a subject only when that token verifies, so a browser cannot claim
 * a user it does not hold. WebCrypto does the HMAC, so the check runs on workerd as it does on Node.
 */
import { LunoraError } from "@lunora/errors";

interface IdentityClaims {
    /** The identity provider that authenticated the user, when the token names one. */
    readonly idp?: string;
    /** The external user ID the link is for. */
    readonly sub: string;
}

/** The verifier reads the clock in epoch milliseconds, like the rest of the module. */
type IdentityVerifier = (token: string, now: number) => Promise<IdentityClaims | undefined>;

const ISSUER = "c15t";
const AUDIENCE = "c15t-identity";
const MIN_KEY_BYTES = 32;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const base64UrlToBytes = (value: string): Uint8Array<ArrayBuffer> => {
    const padded = value
        .replaceAll("-", "+")
        .replaceAll("_", "/")
        .padEnd(Math.ceil(value.length / 4) * 4, "=");

    return Uint8Array.from(atob(padded), (character) => character.codePointAt(0) ?? 0);
};

/** Compares two byte strings without stopping at the first difference, so timing does not reveal a prefix match. */
const constantTimeEqual = (left: Uint8Array, right: Uint8Array): boolean => {
    if (left.byteLength !== right.byteLength) {
        return false;
    }

    let equal = true;

    for (let index = 0; index < left.byteLength; index += 1) {
        if (left[index] !== right[index]) {
            equal = false;
        }
    }

    return equal;
};

/**
 * A verifier over one signing key. The key must be at least 32 bytes, the same floor c15t's backend enforces.
 * The verifier answers `undefined` for anything that is not a valid, unexpired token of this issuer and audience.
 */
const createIdentityVerifier = (signingKey: string): IdentityVerifier => {
    if (encoder.encode(signingKey).byteLength < MIN_KEY_BYTES) {
        throw new LunoraError("BAD_REQUEST", `The identity signing key must be at least ${String(MIN_KEY_BYTES)} bytes.`);
    }

    // eslint-disable-next-line n/no-unsupported-features/node-builtins -- WebCrypto is a global on Node 22 and workerd; the rule reads the bare name as the experimental node:crypto module
    const keyPromise = crypto.subtle.importKey("raw", encoder.encode(signingKey), { hash: "SHA-256", name: "HMAC" }, false, ["verify"]);

    return async (token, now) => {
        const [header, payload, signature] = token.split(".");

        if (header === undefined || payload === undefined || signature === undefined) {
            return undefined;
        }

        try {
            // The header is read first only to refuse an algorithm other than HS256, including "none".
            const parsedHeader = JSON.parse(decoder.decode(base64UrlToBytes(header))) as { alg?: unknown };

            if (parsedHeader.alg !== "HS256") {
                return undefined;
            }

            // The payload is parsed only after the signature checks out.
            // eslint-disable-next-line n/no-unsupported-features/node-builtins -- WebCrypto is a global on Node 22 and workerd; the rule reads the bare name as the experimental node:crypto module
            const valid = await crypto.subtle.verify("HMAC", await keyPromise, base64UrlToBytes(signature), encoder.encode(`${header}.${payload}`));

            if (!valid) {
                return undefined;
            }

            const claims = JSON.parse(decoder.decode(base64UrlToBytes(payload))) as {
                aud?: unknown;
                exp?: unknown;
                idp?: unknown;
                iss?: unknown;
                sub?: unknown;
            };

            // `exp` is in seconds, as JWTs define it, and the clock is in milliseconds.
            if (claims.iss !== ISSUER || claims.aud !== AUDIENCE || typeof claims.exp !== "number" || claims.exp * 1000 <= now) {
                return undefined;
            }

            if (typeof claims.sub !== "string" || claims.sub.length === 0) {
                return undefined;
            }

            return typeof claims.idp === "string" ? { idp: claims.idp, sub: claims.sub } : { sub: claims.sub };
        } catch {
            return undefined;
        }
    };
};

/**
 * Reads the bearer token of the `Authorization` header and compares it with the configured key without a timing leak.
 * An empty key or an empty token never matches: an unset Worker secret read as `""` would otherwise match `Bearer `.
 */
const bearerMatches = (authorization: null | string, configured: string | undefined): boolean => {
    if (!configured || !authorization?.startsWith("Bearer ")) {
        return false;
    }

    const token = authorization.slice("Bearer ".length);

    return token !== "" && constantTimeEqual(encoder.encode(token), encoder.encode(configured));
};

export type { IdentityVerifier };
export { bearerMatches, createIdentityVerifier };
