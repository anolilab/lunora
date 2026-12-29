/**
 * Canonical process-unique id generator: `crypto.randomUUID()`, else
 * `crypto.getRandomValues()`, else `Math.random()`.
 *
 * Non-secure origins (e.g. a plain-HTTP LAN dev server) leave `crypto.randomUUID`
 * UNDEFINED, and some SSR / older runtimes have no `crypto` at all. `Math.random`
 * is acceptable as the last resort because this is a local-uniqueness handle, not
 * a secret.
 *
 * This file is INLINED per consumer, so each copy has its own `idCounter`:
 * uniqueness across copies rests entirely on the random part.
 */
let idCounter = 0;

const randomId = (): string => {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return crypto.randomUUID();
    }

    idCounter += 1;

    const entropy =
        typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function"
            ? Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16).padStart(2, "0")).join("")
            : // eslint-disable-next-line sonarjs/pseudo-random -- non-cryptographic local-uniqueness entropy, not a security token; only reached when neither crypto.randomUUID nor crypto.getRandomValues exists
              Math.random().toString(16).slice(2, 12);

    return `id_${Date.now().toString(36)}_${idCounter.toString(36)}_${entropy}`;
};

export { randomId };
