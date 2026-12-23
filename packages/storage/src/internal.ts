/**
 * Internal encoding/URL helpers shared across the storage package. Not part of
 * the public API — deliberately not re-exported from `index.ts`.
 */
import { LunoraError } from "@lunora/errors";

/**
 * Lowercase hex-encode an `ArrayBuffer`. Used both to surface R2's sha256
 * checksum (`create-storage`) and to hex-encode SigV4 signatures
 * (`presigned-url`).
 */
export const toHex = (buffer: ArrayBuffer): string => {
    const bytes = new Uint8Array(buffer);
    let out = "";

    for (const byte of bytes) {
        out += byte.toString(16).padStart(2, "0");
    }

    return out;
};

/**
 * Strip every trailing slash from a base URL — a linear scan (no regex
 * backtracking). Shared by `getUrl` and the signed-URL builder so both
 * normalise `publicBaseUrl` identically (a `https://cdn.test//` base yields a
 * clean, single-slash join from either path).
 */
export const trimTrailingSlashes = (value: string): string => {
    let end = value.length;

    while (end > 0 && value[end - 1] === "/") {
        end -= 1;
    }

    return value.slice(0, end);
};

/**
 * Reject a key with a `.` or `..` path component (`a..b` and `.env` are fine).
 * A URL parser collapses dot segments, and `%2E` counts as one too, so no
 * encoding survives: a signed or public URL minted for `a/./b` reaches the
 * route as `a/b` and never verifies, and `..` would address a parent prefix.
 */
export const assertNoDotSegment = (key: string): void => {
    if (key.split("/").some((segment) => segment === "." || segment === "..")) {
        throw new LunoraError("VALIDATION_ERROR", "@lunora/storage: key contains a `.` or `..` path component");
    }
};
