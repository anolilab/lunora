/** Signs HS256 identity tokens the way the app's sign-in does, so a test can present a valid or a forged one. */
const encoder = new TextEncoder();

const toBase64Url = (bytes: Uint8Array): string => {
    let binary = "";

    for (const byte of bytes) {
        binary += String.fromCodePoint(byte);
    }

    return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
};

const jsonPart = (value: unknown): string => toBase64Url(encoder.encode(JSON.stringify(value)));

/** The claims a valid token carries. A test overrides one at a time to make a refused token. */
interface TokenClaims {
    readonly aud?: unknown;
    readonly exp?: unknown;
    readonly idp?: unknown;
    readonly iss?: unknown;
    readonly sub?: unknown;
}

const defaultClaims = (sub: string, nowMs: number): TokenClaims => {
    return {
        aud: "c15t-identity",
        exp: Math.floor(nowMs / 1000) + 600,
        idp: "capture-idp",
        iss: "c15t",
        sub,
    };
};

const HS256_HEADER: Record<string, unknown> = { alg: "HS256", typ: "JWT" };

/** Signs `claims` with `key` under the given header, which defaults to HS256. */
const signIdentityToken = async (claims: TokenClaims, key: string, header: Record<string, unknown> = HS256_HEADER): Promise<string> => {
    const signingInput = `${jsonPart(header)}.${jsonPart(claims)}`;
    // eslint-disable-next-line n/no-unsupported-features/node-builtins -- WebCrypto is a global on Node 22 and workerd; the rule reads the bare name as node:crypto
    const cryptoKey = await crypto.subtle.importKey("raw", encoder.encode(key), { hash: "SHA-256", name: "HMAC" }, false, ["sign"]);
    // eslint-disable-next-line n/no-unsupported-features/node-builtins -- WebCrypto is a global on Node 22 and workerd; the rule reads the bare name as node:crypto
    const signature = new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(signingInput)));

    return `${signingInput}.${toBase64Url(signature)}`;
};

export type { TokenClaims };
export { defaultClaims, signIdentityToken, toBase64Url };
