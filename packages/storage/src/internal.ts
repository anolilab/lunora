/**
 * Key validation shared across the storage package. Not part of
 * the public API — deliberately not re-exported from `index.ts`.
 */
import { LunoraError } from "@lunora/errors";

/**
 * Reject a key with a `.` or `..` path component (`a..b` and `.env` are fine).
 * A URL parser collapses dot segments, and `%2E` counts as one too, so no
 * encoding survives: a signed or public URL minted for `a/./b` reaches the
 * route as `a/b` and never verifies, and `..` would address a parent prefix.
 */
const assertNoDotSegment = (key: string): void => {
    if (key.split("/").some((segment) => segment === "." || segment === "..")) {
        throw new LunoraError("VALIDATION_ERROR", "@lunora/storage: key contains a `.` or `..` path component");
    }
};

export default assertNoDotSegment;
