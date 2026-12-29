/**
 * Read a request body as UTF-8 text under a hard byte budget, streaming so an
 * oversized body is never buffered in full.
 *
 * Shared by `@lunora/runtime`'s `readBodyTextWithLimit` (which throws a 413) and
 * `@lunora/platform-node`'s dispatch route. The caller picks the error; this file
 * stays free of `@lunora/errors`, so it is safe to inline into any host.
 *
 * Like `shared/constant-time-equal.ts`, it is not a package: keep it
 * zero-dependency (relative imports only) or bundler inlining breaks.
 */

import { readCapped } from "./read-capped";

/**
 * Returns the body as text, or `null` when it exceeds `limit` bytes. Over budget,
 * the stream is cancelled before more bytes are pulled. A missing body decodes to
 * `""`.
 */
const readBodyTextCapped = async (request: Request, limit: number): Promise<string | null> => {
    const { overflowed, text } = await readCapped(request.body, limit);

    return overflowed ? null : text;
};

export { readBodyTextCapped };
