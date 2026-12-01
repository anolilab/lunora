/**
 * Telling "this optional peer is not installed" apart from every other import
 * failure, including an installed peer that cannot resolve one of its own
 * dependencies.
 */

/** Node/workerd resolution failures. `MODULE_NOT_FOUND` is the CJS spelling. */
const NOT_FOUND_CODES = new Set(["ERR_MODULE_NOT_FOUND", "MODULE_NOT_FOUND"]);

/** Bundlers, test runners and workerd raise a plain `Error` with no `code`, so the wording is the signal there. */
const NOT_FOUND_MESSAGE = /cannot find (?:module|package)|module not found|failed to resolve (?:module|import)|no such module/iu;

/** A quoted specifier in an error message. */
const QUOTED_SPECIFIER = /['"`]([^'"`\s]+)['"`]/gu;

/**
 * Whether `error` (or an error up to three `cause` links down: loaders wrap the
 * resolution failure in their own) says `packageName` itself could not be found.
 * Every runtime quotes the specifier it failed on (Node `Cannot find package
 * 'agents'`, Vite `Failed to resolve import "agents/models/ai-sdk"`, workerd `No
 * such module "agents/…"`), so a quoted specifier must be the package or a
 * subpath of it. A path that merely passes through `node_modules/agents/`, as when
 * an installed `agents` misses one of its own dependencies, does not count.
 */
const isPackageMissing = (error: unknown, packageName: string, depth = 3): boolean => {
    if (typeof error !== "object" || error === null || depth < 0) {
        return false;
    }

    const { cause, code, message } = error as { cause?: unknown; code?: unknown; message?: unknown };
    const text = typeof message === "string" ? message : "";
    const notFound = (typeof code === "string" && NOT_FOUND_CODES.has(code)) || NOT_FOUND_MESSAGE.test(text);
    const namesPackage = [...text.matchAll(QUOTED_SPECIFIER)].some(
        ([, specifier]) => specifier === packageName || specifier?.startsWith(`${packageName}/`) === true,
    );

    if (notFound && namesPackage) {
        return true;
    }

    return isPackageMissing(cause, packageName, depth - 1);
};

export default isPackageMissing;
