/**
 * Shared `Response.json(...)` builder for Lunora's Durable Object HTTP
 * surfaces and the payment facade.
 *
 * This is the one `Response.json` builder; do not hand-roll another.
 *
 * `headers`, when given, are merged over the `content-type` default —
 * consumer-specific response headers (e.g. `ShardDO`'s read-your-writes
 * `x-d1-bookmark` cursor) stay a consumer concern rather than a parameter of
 * the shared helper.
 *
 * Merged through `Headers`, whose `set` is case-INSENSITIVE, rather than by
 * object spread. HTTP header names are case-insensitive, so a spread keeps
 * `content-type` and a caller's `Content-Type` as two distinct keys and `Headers`
 * then COMBINES them — `application/json, application/problem+json` — instead of
 * letting the caller override. (`shared/otlp.ts` case-folds its own merge for
 * exactly this reason.)
 */
export const jsonResponse = (body: unknown, status = 200, headers?: Record<string, string>): Response => {
    if (headers === undefined) {
        return Response.json(body, { headers: { "content-type": "application/json" }, status });
    }

    const merged = new Headers({ "content-type": "application/json" });

    for (const [name, value] of Object.entries(headers)) {
        merged.set(name, value);
    }

    return Response.json(body, { headers: merged, status });
};
