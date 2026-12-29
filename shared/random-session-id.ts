/**
 * The presence session-id generator shared by the framework adapters. The id is a non-secret correlation handle,
 * but it is minted from Web Crypto (never `Math.random`) so it cannot be treated as an insecure-randomness source.
 *
 * `crypto.randomUUID()` first; a non-secure origin (a plain-HTTP LAN dev server) leaves it undefined while still
 * shipping `crypto.getRandomValues`, so 16 bytes of that are hex-encoded. There is deliberately no `Date.now`
 * arm: two sessions opened in the same millisecond would collapse onto one presence row, and the value is
 * guessable. Without Web Crypto this throws rather than mint colliding ids.
 *
 * `typeof crypto` guards the whole reference (some SSR / older runtimes leave it undefined), and is the form the
 * lib's non-nullable `Crypto` typing leaves intact.
 */
const randomSessionId = (): string => {
    if (typeof crypto !== "undefined") {
        if (typeof crypto.randomUUID === "function") {
            return crypto.randomUUID();
        }

        if (typeof crypto.getRandomValues === "function") {
            const bytes = crypto.getRandomValues(new Uint8Array(16));

            return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
        }
    }

    throw new Error("randomSessionId: no Web Crypto available — a session id needs crypto.randomUUID or crypto.getRandomValues");
};

export { randomSessionId };
