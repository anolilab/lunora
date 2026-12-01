/**
 * Turning a missing optional peer into an install instruction. Same detection as
 * `@lunora/x402`'s `optional-peer.ts`.
 */

/** Node/workerd resolution failures. `MODULE_NOT_FOUND` is the CJS spelling. */
const NOT_FOUND_CODES = new Set(["ERR_MODULE_NOT_FOUND", "MODULE_NOT_FOUND"]);

/**
 * Bundlers and test runners raise a plain `Error` with no `code`, so the message
 * is the only signal left. Deliberately narrow: anything unmatched is treated as
 * a real failure inside an installed peer and rethrown untouched.
 */
const NOT_FOUND_MESSAGE = /cannot find (?:module|package)|module not found|failed to resolve (?:module|import)/iu;

/**
 * Walks `cause`: loaders and test runners wrap the resolution failure in their own
 * error, so the signal is often one or two links down. Bounded, so a self-referential
 * chain cannot spin.
 */
const isModuleNotFound = (error: unknown, depth = 3): boolean => {
    if (typeof error !== "object" || error === null || depth < 0) {
        return false;
    }

    const { cause, code, message } = error as { cause?: unknown; code?: unknown; message?: unknown };

    if (typeof code === "string" && NOT_FOUND_CODES.has(code)) {
        return true;
    }

    if (typeof message === "string" && NOT_FOUND_MESSAGE.test(message)) {
        return true;
    }

    return isModuleNotFound(cause, depth - 1);
};

export default isModuleNotFound;
