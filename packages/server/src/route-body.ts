/**
 * The size budget on the body a typed `httpRoute` route reads.
 */
import { LunoraError } from "@lunora/errors";
import type { HonoRequest } from "hono";

import { readBodyTextCapped } from "../../../shared/read-body-text-capped";

/** The largest body a typed route reads unless its `.body()` sets `maxBytes`: 1 MiB. */
const DEFAULT_MAX_BODY_BYTES = 1_048_576;

/** What the read needs of Hono's request, whatever path the route was mounted on. */
type RouteRequest = Pick<HonoRequest, "arrayBuffer" | "bodyCache" | "raw">;

/**
 * `maxBytes` as given, refused when it cannot bound a body: `NaN` (an unset variable
 * through `Number()`) compares false against every size. Said when the route is defined.
 * @throws LunoraError `INTERNAL` when it is not a positive integer.
 */
const checkedMaxBytes = (maxBytes: number | undefined): number | undefined => {
    if (maxBytes !== undefined && !(Number.isSafeInteger(maxBytes) && maxBytes > 0)) {
        throw new LunoraError("INTERNAL", `httpRoute .body(): maxBytes must be a positive integer, got ${String(maxBytes)}`);
    }

    return maxBytes;
};

/** The request body as text, or `undefined` when it is over `limit` bytes. */
const readCapped = async (request: RouteRequest, limit: number): Promise<string | undefined> => {
    // A middleware that read through `c.req` left the stream used and the bytes in Hono's cache.
    if (request.raw.bodyUsed) {
        const bytes = await request.arrayBuffer();

        return bytes.byteLength > limit ? undefined : new TextDecoder().decode(bytes);
    }

    const text = (await readBodyTextCapped(request.raw, limit)) ?? undefined;

    if (text !== undefined) {
        // Without this, a middleware reading the body after the route finds the stream used.
        // Hono caches the pending read rather than the value its type names, hence the cast.
        request.bodyCache.text = Promise.resolve(text) as unknown as string;
    }

    return text;
};

/**
 * Read a typed route's body as text, counting bytes as they arrive.
 * @throws LunoraError `PAYLOAD_TOO_LARGE` past `maxBytes`.
 */
const readRouteBody = async (request: RouteRequest, maxBytes: number = DEFAULT_MAX_BODY_BYTES): Promise<string> => {
    const text = await readCapped(request, maxBytes);

    if (text === undefined) {
        throw new LunoraError("PAYLOAD_TOO_LARGE", `Request body is larger than the ${String(maxBytes)} bytes this route accepts`);
    }

    return text;
};

export { checkedMaxBytes, readRouteBody };
