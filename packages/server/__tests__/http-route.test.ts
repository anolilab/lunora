import { resolveHint } from "@lunora/errors";
import { describe, expect, expectTypeOf, it, vi } from "vitest";

import type { HttpActionCtx as HttpActionContext, LunoraRouteHandler } from "../src/index";
import { httpAction, httpRoute, httpRouter, LunoraError, v } from "../src/index";

const context = {} as HttpActionContext;

/** Mount a built route on a fresh hono app at `method path` and dispatch `request` with an injected ctx. */
const dispatch = async (route: LunoraRouteHandler, method: string, path: string, request: Request): Promise<Response> => {
    const app = httpRouter();

    app.on(method, path, route);

    return app.fetch(request, { __lunoraCtx: context });
};

describe("httpRoute error response", () => {
    it("keeps a LunoraError's operator-only internal context out of the response", async () => {
        expect.assertions(4);

        const SENTINEL = "INTERNAL_CONTEXT_SENTINEL_7f3a";
        const route = httpRoute.get("/api/fail").handler(() => {
            throw new LunoraError("CONFLICT", "stale", { internal: { query: SENTINEL }, why: "row moved" });
        });

        const response = await dispatch(route, "GET", "/api/fail", new Request("https://x/api/fail"));
        const text = await response.text();

        // The client-visible fields reach the caller: the explanation (`why`) and the resolved fix (`hint`).
        expect(response.status).toBe(409);
        expect(JSON.parse(text)).toStrictEqual({
            code: "CONFLICT",
            docsUrl: "https://lunora.sh/docs/errors#conflict",
            error: "stale",
            hint: resolveHint({ code: "CONFLICT" }),
            why: "row moved",
        });
        expect(text).not.toContain(SENTINEL);
        expect(JSON.stringify([...response.headers])).not.toContain(SENTINEL);
    });
});

describe("httpRoute error after a commit", () => {
    it("tells the HTTP caller that the write is durable", async () => {
        expect.assertions(1);

        const route = httpRoute.get("/api/create").handler(() => {
            throw Object.assign(new LunoraError("DUPLICATE_SCHEDULE_ID", "taken"), { committed: true });
        });
        const response = await dispatch(route, "GET", "/api/create", new Request("https://x/api/create"));

        await expect(response.json()).resolves.toMatchObject({ code: "DUPLICATE_SCHEDULE_ID", committed: true });
    });
});

describe("httpRoute terminal shape", () => {
    it("yields a hono handler mountable on httpRouter", async () => {
        expect.assertions(2);

        const route = httpRoute.get("/api/ping").handler(() => {
            return { ok: true };
        });

        expectTypeOf(route).toBeFunction();

        const response = await dispatch(route, "GET", "/api/ping", new Request("https://x/api/ping"));

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({ ok: true });
    });
});

describe("httpRoute searchParams", () => {
    it("coerces query strings to the declared scalar types and hands the handler a typed object", async () => {
        expect.assertions(2);

        const route = httpRoute
            .get("/api/items")
            .searchParams({ active: v.boolean(), limit: v.number() })
            .handler(({ searchParams }) => searchParams);

        const response = await dispatch(route, "GET", "/api/items", new Request("https://x/api/items?limit=5&active=true"));

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({ active: true, limit: 5 });
    });

    it("an absent optional param is omitted; a present one is decoded", async () => {
        expect.assertions(2);

        const route = httpRoute
            .get("/api/items")
            .searchParams({ q: v.optional(v.string()) })
            .handler(({ searchParams }) => {
                return { keys: Object.keys(searchParams), value: searchParams.q ?? null };
            });

        const emptyResponse = await dispatch(route, "GET", "/api/items", new Request("https://x/api/items"));

        await expect(emptyResponse.json()).resolves.toEqual({ keys: [], value: null });

        const queryResponse = await dispatch(route, "GET", "/api/items", new Request("https://x/api/items?q=hi"));

        await expect(queryResponse.json()).resolves.toEqual({
            keys: ["q"],
            value: "hi",
        });
    });

    it("collects repeated params into an array validator", async () => {
        expect.assertions(1);

        const route = httpRoute
            .get("/api/items")
            .searchParams({ tag: v.array(v.string()) })
            .handler(({ searchParams }) => searchParams.tag);

        const response = await dispatch(route, "GET", "/api/items", new Request("https://x/api/items?tag=a&tag=b"));

        await expect(response.json()).resolves.toEqual(["a", "b"]);
    });

    it("a repeated scalar param fails with a 400 rather than silently keeping one value", async () => {
        expect.assertions(2);

        const route = httpRoute
            .get("/api/items")
            .searchParams({ limit: v.optional(v.number()) })
            .handler(({ searchParams }) => searchParams);

        const response = await dispatch(route, "GET", "/api/items", new Request("https://x/api/items?limit=1&limit=2"));

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toMatchObject({
            code: "BAD_REQUEST",
            error: expect.stringContaining("searchParams.limit"),
        });
    });

    it("a malformed scalar fails with a 400 naming the field", async () => {
        expect.assertions(2);

        const route = httpRoute
            .get("/api/items")
            .searchParams({ limit: v.number() })
            .handler(({ searchParams }) => searchParams);

        const response = await dispatch(route, "GET", "/api/items", new Request("https://x/api/items?limit=abc"));

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toMatchObject({
            code: "BAD_REQUEST",
            docsUrl: "https://lunora.sh/docs/errors#bad_request",
            error: expect.stringContaining("searchParams.limit"),
        });
    });

    it("an empty-but-present numeric param fails with a 400 (not coerced to 0)", async () => {
        expect.assertions(2);

        const route = httpRoute
            .get("/api/items")
            .searchParams({ limit: v.number() })
            .handler(({ searchParams }) => searchParams);

        // `Number("")` is `0`; without the empty-string guard `?limit=` would
        // silently satisfy `v.number()` as 0 instead of being rejected.
        const response = await dispatch(route, "GET", "/api/items", new Request("https://x/api/items?limit="));

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toMatchObject({
            code: "BAD_REQUEST",
            docsUrl: "https://lunora.sh/docs/errors#bad_request",
            error: expect.stringContaining("searchParams.limit"),
        });
    });

    it("a missing required param fails with a 400", async () => {
        expect.assertions(1);

        const route = httpRoute
            .get("/api/items")
            .searchParams({ limit: v.number() })
            .handler(({ searchParams }) => searchParams);

        const response = await dispatch(route, "GET", "/api/items", new Request("https://x/api/items"));

        expect(response.status).toBe(400);
    });
});

describe("httpRoute params", () => {
    it("coerces and validates a typed path param", async () => {
        expect.assertions(2);

        const route = httpRoute
            .get("/api/users/:id")
            .params({ id: v.number() })
            .handler(({ params }) => {
                return { id: params.id };
            });

        const response = await dispatch(route, "GET", "/api/users/:id", new Request("https://x/api/users/42"));

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({ id: 42 });
    });

    it("a malformed path param fails with a 400 naming the field", async () => {
        expect.assertions(2);

        const route = httpRoute
            .get("/api/users/:id")
            .params({ id: v.number() })
            .handler(({ params }) => params);

        const response = await dispatch(route, "GET", "/api/users/:id", new Request("https://x/api/users/not-a-number"));

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toMatchObject({
            code: "BAD_REQUEST",
            docsUrl: "https://lunora.sh/docs/errors#bad_request",
            error: expect.stringContaining("params.id"),
        });
    });
});

describe("httpRoute body", () => {
    it("validates the JSON body and exposes it typed to the handler", async () => {
        expect.assertions(2);

        const route = httpRoute
            .post("/api/todos")
            .body({ text: v.string() })
            .handler(({ body }) => {
                return { created: body.text };
            });

        const response = await dispatch(
            route,
            "POST",
            "/api/todos",
            new Request("https://x/api/todos", { body: JSON.stringify({ text: "buy milk" }), method: "POST" }),
        );

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({ created: "buy milk" });
    });

    it("rejects a non-JSON body with a 400", async () => {
        expect.assertions(2);

        const route = httpRoute
            .post("/api/todos")
            .body({ text: v.string() })
            .handler(({ body }) => body);

        const response = await dispatch(route, "POST", "/api/todos", new Request("https://x/api/todos", { body: "not json", method: "POST" }));

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toMatchObject({ error: "Invalid JSON body" });
    });

    it("a body field that violates its validator fails with a 400 naming the field", async () => {
        expect.assertions(2);

        const route = httpRoute
            .post("/api/todos")
            .body({ text: v.string() })
            .handler(({ body }) => body);

        const response = await dispatch(
            route,
            "POST",
            "/api/todos",
            new Request("https://x/api/todos", { body: JSON.stringify({ text: 42 }), method: "POST" }),
        );

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toMatchObject({ error: expect.stringContaining("body.text") });
    });
});

describe("httpRoute body limit", () => {
    const LIMIT = 1_048_576;

    /** A `{"text":"a…"}` payload of exactly `bytes` bytes. */
    const payloadOf = (bytes: number): string => `{"text":"${"a".repeat(bytes - 11)}"}`;

    const echoLength = httpRoute
        .post("/api/notes")
        .body({ text: v.string() })
        .handler(({ body }) => {
            return { length: body.text.length };
        });

    const post = async (route: LunoraRouteHandler, body: BodyInit, headers?: Record<string, string>): Promise<Response> =>
        dispatch(route, "POST", "/api/notes", new Request("https://x/api/notes", { body, duplex: "half", headers, method: "POST" } as RequestInit));

    it("accepts a body of exactly 1 MiB and refuses one byte more with a 413", async () => {
        expect.assertions(3);

        await expect(post(echoLength, payloadOf(LIMIT))).resolves.toMatchObject({ status: 200 });

        const refused = await post(echoLength, payloadOf(LIMIT + 1));

        expect(refused.status).toBe(413);
        await expect(refused.json()).resolves.toStrictEqual({
            code: "PAYLOAD_TOO_LARGE",
            docsUrl: "https://lunora.sh/docs/errors#payload_too_large",
            error: "Request body is larger than the 1048576 bytes this route accepts",
        });
    });

    it("stops reading a streamed body at the limit instead of buffering all of it", async () => {
        expect.assertions(3);

        const chunk = new Uint8Array(64 * 1024).fill(97);
        const cancel = vi.fn<() => void>();
        let pulled = 0;
        const body = new ReadableStream<Uint8Array>({
            cancel,
            pull: (controller) => {
                pulled += 1;

                if (pulled > 64) {
                    controller.close();

                    return;
                }

                controller.enqueue(chunk);
            },
        });

        const response = await post(echoLength, body);

        expect(response.status).toBe(413);
        expect(cancel).toHaveBeenCalledTimes(1);
        // 16 chunks fill the limit; the 17th crosses it. Allow the stream's own read-ahead.
        expect(pulled).toBeLessThan(20);
    });

    it("does not trust a Content-Length that understates the body", async () => {
        expect.assertions(1);

        const response = await post(echoLength, payloadOf(LIMIT + 1), { "content-length": "10" });

        expect(response.status).toBe(413);
    });

    it("lets a route raise or lower its own limit, and keeps it across a later .body()", async () => {
        expect.assertions(4);

        const upload = httpRoute
            .post("/api/notes")
            .body({ text: v.string() }, { maxBytes: 2 * LIMIT })
            .handler(({ body }) => {
                return { length: body.text.length };
            });
        const tiny = httpRoute
            .post("/api/notes")
            .body({ text: v.string() }, { maxBytes: 32 })
            .body({ tag: v.optional(v.string()) })
            .handler(({ body }) => body);

        await expect(post(upload, payloadOf(2 * LIMIT))).resolves.toMatchObject({ status: 200 });
        await expect(post(upload, payloadOf(2 * LIMIT + 1))).resolves.toMatchObject({ status: 413 });
        await expect(post(tiny, payloadOf(32))).resolves.toMatchObject({ status: 200 });
        await expect(post(tiny, payloadOf(33))).resolves.toMatchObject({ status: 413 });
    });

    it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])("refuses maxBytes: %s when the route is defined", (maxBytes) => {
        expect.assertions(1);

        expect(() => httpRoute.post("/api/notes").body({ text: v.string() }, { maxBytes })).toThrow("maxBytes must be a positive integer");
    });

    it.each(["json", "arrayBuffer"] as const)("still reads and bounds a body a middleware already consumed with c.req.%s()", async (reader) => {
        expect.assertions(3);

        const app = httpRouter();

        app.use("*", async (c, next) => {
            await c.req[reader]();
            await next();
        });
        app.post("/api/notes", echoLength);

        const send = async (body: string): Promise<Response> =>
            app.fetch(new Request("https://x/api/notes", { body, method: "POST" }), { __lunoraCtx: context });

        const accepted = await send('{"text":"hi"}');

        expect(accepted.status).toBe(200);
        await expect(accepted.json()).resolves.toStrictEqual({ length: 2 });
        await expect(send(payloadOf(LIMIT + 1))).resolves.toMatchObject({ status: 413 });
    });

    it("leaves the body readable for a middleware that runs after the route", async () => {
        expect.assertions(2);

        const seen: unknown[] = [];
        const app = httpRouter();

        app.use("*", async (c, next) => {
            await next();
            const json: unknown = await c.req.json();
            const bytes = await c.req.arrayBuffer();

            seen.push(json, bytes.byteLength);
        });
        app.post("/api/notes", echoLength);

        const response = await app.fetch(new Request("https://x/api/notes", { body: '{"text":"hi"}', method: "POST" }), { __lunoraCtx: context });

        expect(response.status).toBe(200);
        expect(seen).toStrictEqual([{ text: "hi" }, 13]);
    });

    it("answers the 413 when a middleware holds an unread clone of the request", async () => {
        expect.assertions(1);

        const app = httpRouter();
        let discardCopy: (() => Promise<void> | undefined) | undefined;

        // A tee'd stream's cancel settles only once both branches are cancelled, so nothing may wait on it.
        app.use("*", async (c, next) => {
            const copy = c.req.raw.clone();

            discardCopy = async () => copy.body?.cancel();
            await next();
        });
        app.post("/api/notes", echoLength);

        const response = await app.fetch(new Request("https://x/api/notes", { body: payloadOf(LIMIT + 1), method: "POST" }), { __lunoraCtx: context });

        expect(response.status).toBe(413);

        await discardCopy?.();
    });

    it("leaves httpAction and plain router handlers to bound their own bodies", async () => {
        expect.assertions(2);

        const app = httpRouter();

        app.post(
            "/raw",
            httpAction(async (_context, request) => {
                const text = await request.text();

                return Response.json({ bytes: text.length });
            }),
        );
        app.post("/plain", async (c) => {
            const text = await c.req.text();

            return c.json({ bytes: text.length });
        });

        const send = async (path: string): Promise<unknown> => {
            const response = await app.fetch(new Request(`https://x${path}`, { body: "a".repeat(2 * LIMIT), method: "POST" }), {
                __lunoraCtx: context,
            });

            return response.json();
        };

        await expect(send("/raw")).resolves.toStrictEqual({ bytes: 2 * LIMIT });
        await expect(send("/plain")).resolves.toStrictEqual({ bytes: 2 * LIMIT });
    });
});

describe("httpRoute output", () => {
    it("strips undeclared keys before serialization when .strip() says so", async () => {
        expect.assertions(1);

        // The legitimate narrowing case, and why the escape hatch has to exist:
        // trimming an internal field off a row before it reaches a client.
        // `.strip()` makes that intent visible at the call site.
        const route = httpRoute
            .get("/api/me")
            .output(v.object({ id: v.string() }).strip())
            .handler(() => ({ id: "u1", secret: "leaked" }) as { id: string });

        const response = await dispatch(route, "GET", "/api/me", new Request("https://x/api/me"));

        await expect(response.json()).resolves.toEqual({ id: "u1" });
    });

    it("answers 500 when the result carries keys .output() does not declare", async () => {
        expect.assertions(2);

        // Without `.strip()` an undeclared key is a contract bug, not noise. The
        // alternative is what this replaced: the field silently absent from every
        // response the route serves.
        const route = httpRoute
            .get("/api/me")
            .output(v.object({ id: v.string() }))
            .handler(() => ({ id: "u1", secret: "leaked" }) as { id: string });

        const response = await dispatch(route, "GET", "/api/me", new Request("https://x/api/me"));

        expect(response.status).toBe(500);
        // Never the offending value — this path can carry server secrets.
        await expect(response.text()).resolves.not.toContain("leaked");
    });

    it("a result that violates .output() surfaces as a 500, not a 400", async () => {
        expect.assertions(3);

        const route = httpRoute
            .get("/api/me")
            .output(v.object({ id: v.string() }))
            .handler(() => ({ id: 123 }) as unknown as { id: string });

        const response = await dispatch(route, "GET", "/api/me", new Request("https://x/api/me"));
        const body = await response.json<{ error: string }>();

        expect(response.status).toBe(500);
        expect(body).toMatchObject({ code: "INTERNAL_SERVER_ERROR", error: "Internal error" });
        expect(body.error).not.toContain("Response did not match the declared output schema");
    });
});

describe("httpRoute error redaction", () => {
    it("an internal-coded thrown LunoraError is redacted to a generic message on the wire", async () => {
        expect.assertions(3);

        const route = httpRoute.get("/api/boom").handler(() => {
            throw new LunoraError("INTERNAL_SERVER_ERROR", "leaky details");
        });

        const response = await dispatch(route, "GET", "/api/boom", new Request("https://x/api/boom"));
        const body = await response.json<{ error: string }>();

        expect(response.status).toBe(500);
        expect(body).toEqual({ code: "INTERNAL_SERVER_ERROR", error: "Internal error" });
        expect(body.error).not.toContain("leaky details");
    });

    it("a non-internal thrown LunoraError still echoes its message", async () => {
        expect.assertions(2);

        const route = httpRoute.get("/api/bad").handler(() => {
            throw new LunoraError("BAD_REQUEST", "user-facing reason");
        });

        const response = await dispatch(route, "GET", "/api/bad", new Request("https://x/api/bad"));

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toEqual({
            code: "BAD_REQUEST",
            docsUrl: "https://lunora.sh/docs/errors#bad_request",
            error: "user-facing reason",
        });
    });
});

describe("httpRoute composition", () => {
    it("searchParams, body, and output compose regardless of declaration order", async () => {
        expect.assertions(2);

        const route = httpRoute
            .post("/api/search")
            .output(v.object({ echo: v.string(), page: v.number() }))
            .searchParams({ page: v.number() })
            .body({ query: v.string() })
            .handler(({ body, searchParams }) => {
                return { echo: body.query, page: searchParams.page };
            });

        const response = await dispatch(
            route,
            "POST",
            "/api/search",
            new Request("https://x/api/search?page=2", { body: JSON.stringify({ query: "cats" }), method: "POST" }),
        );

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({ echo: "cats", page: 2 });
    });

    it("a handler returning undefined with no .output() yields 204 No Content", async () => {
        expect.assertions(2);

        const route = httpRoute.post("/api/noop").handler(() => undefined);

        const response = await dispatch(route, "POST", "/api/noop", new Request("https://x/api/noop", { method: "POST" }));

        expect(response.status).toBe(204);
        await expect(response.text()).resolves.toBe("");
    });

    it("passes the action ctx through to the handler", async () => {
        expect.assertions(1);

        const seen: HttpActionContext[] = [];
        const route = httpRoute.get("/api/ctx").handler((options) => {
            seen.push(options.ctx);

            return { ok: true };
        });

        const marker = { auth: "marker" } as unknown as HttpActionContext;
        const app = httpRouter();

        app.get("/api/ctx", route);
        await app.fetch(new Request("https://x/api/ctx"), { __lunoraCtx: marker });

        expect(seen[0]).toBe(marker);
    });

    it("attaches Cache-Control, Cache-Tag, and Vary headers when declared on the route", async () => {
        expect.assertions(4);

        const route = httpRoute
            .get("/api/products/:id")
            .params({ id: v.string() })
            .cacheControl("public, max-age=300")
            .cacheTag("products")
            .vary("Accept-Encoding")
            .handler(({ params }) => {
                return { id: params.id };
            });

        const response = await dispatch(route, "GET", "/api/products/:id", new Request("https://x/api/products/123"));

        expect(response.status).toBe(200);
        expect(response.headers.get("cache-control")).toBe("public, max-age=300");
        expect(response.headers.get("cache-tag")).toBe("products");
        expect(response.headers.get("vary")).toBe("Accept-Encoding");
    });

    it("attaches cache headers on a 204 No Content response", async () => {
        expect.assertions(4);

        const route = httpRoute
            .delete("/api/cache")
            .cacheControl("private, no-store")
            .cacheTag("session")
            .handler(() => undefined);

        const response = await dispatch(route, "DELETE", "/api/cache", new Request("https://x/api/cache", { method: "DELETE" }));

        expect(response.status).toBe(204);
        expect(response.headers.get("cache-control")).toBe("private, no-store");
        expect(response.headers.get("cache-tag")).toBe("session");
        await expect(response.text()).resolves.toBe("");
    });

    it("narrows the declared Cache-Control to private for a verified service call, whose token the worker has already removed", async () => {
        expect.assertions(2);

        const route = httpRoute
            .get("/api/me")
            .cacheControl("public, max-age=300")
            .handler(() => {
                return { ok: true };
            });
        const app = httpRouter();

        app.on("GET", "/api/me", route);

        const asService = await app.fetch(new Request("https://x/api/me"), { __lunoraCtx: { ...context, caller: { app: "dashboard", depth: 1 } } });
        const anonymous = await app.fetch(new Request("https://x/api/me"), { __lunoraCtx: context });

        expect(asService.headers.get("cache-control")).toBe("private, max-age=300");
        expect(anonymous.headers.get("cache-control")).toBe("public, max-age=300");
    });

    it.each([
        ["cookie", { cookie: "session=abc" }, "public, max-age=300, stale-while-revalidate=3600", "private, max-age=300, stale-while-revalidate=3600"],
        ["authorization", { authorization: "Bearer t" }, "public, s-maxage=600, max-age=60, proxy-revalidate", "private, max-age=60"],
        ["a bare max-age with a cookie", { cookie: "session=abc" }, "max-age=300", "private, max-age=300"],
        ["cf-access-jwt-assertion", { "cf-access-jwt-assertion": "jwt" }, "PUBLIC, max-age=300", "private, max-age=300"],
    ])("narrows the declared Cache-Control to private for a request with %s", async (_label, headers, declared, sent) => {
        expect.assertions(1);

        const route = httpRoute
            .get("/api/me")
            .cacheControl(declared)
            .handler(() => {
                return { ok: true };
            });

        const response = await dispatch(route, "GET", "/api/me", new Request("https://x/api/me", { headers }));

        expect(response.headers.get("cache-control")).toBe(sent);
    });

    it.each([
        ["a field-qualified private", 'public, private="set-cookie", max-age=60', "private, max-age=60"],
        ["a quoted list that names private", 'public, no-cache="x-trace,private", max-age=60', 'private, no-cache="x-trace,private", max-age=60'],
    ])("narrows %s for a credentialed request", async (_label, declared, sent) => {
        expect.assertions(1);

        const route = httpRoute
            .get("/api/me")
            .cacheControl(declared)
            .handler(() => {
                return { ok: true };
            });

        const response = await dispatch(route, "GET", "/api/me", new Request("https://x/api/me", { headers: { cookie: "session=abc" } }));

        expect(response.headers.get("cache-control")).toBe(sent);
    });

    it("narrows for a credential header the route declares, and only then", async () => {
        expect.assertions(2);

        const handler = (): { ok: boolean } => {
            return { ok: true };
        };
        const undeclared = httpRoute.get("/api/me").cacheControl("public, max-age=300").handler(handler);
        const declared = httpRoute
            .get("/api/me")
            .cacheControl("public, max-age=300", { credentialHeaders: ["X-Api-Key"] })
            .handler(handler);
        const request = (): Request => new Request("https://x/api/me", { headers: { "x-api-key": "k" } });

        const anonymous = await dispatch(undeclared, "GET", "/api/me", request());
        const credentialed = await dispatch(declared, "GET", "/api/me", request());

        expect(anonymous.headers.get("cache-control")).toBe("public, max-age=300");
        expect(credentialed.headers.get("cache-control")).toBe("private, max-age=300");
    });

    it("refuses a credentialHeaders entry that is not a header name when the route is defined", () => {
        expect.assertions(1);

        expect(() => httpRoute.get("/api/me").cacheControl("public, max-age=300", { credentialHeaders: ["X Api Key"] })).toThrow(
            'credentialHeaders entry "X Api Key" is not a header name',
        );
    });

    it.each(["private, max-age=60", "no-store", "public, no-store"])("sends %s unchanged to a credentialed request", async (declared) => {
        expect.assertions(1);

        const route = httpRoute
            .get("/api/me")
            .cacheControl(declared)
            .handler(() => {
                return { ok: true };
            });

        const response = await dispatch(route, "GET", "/api/me", new Request("https://x/api/me", { headers: { cookie: "session=abc" } }));

        expect(response.headers.get("cache-control")).toBe(declared);
    });

    it("narrows a 204 response to a credentialed request too", async () => {
        expect.assertions(1);

        const route = httpRoute
            .get("/api/me")
            .cacheControl("public, max-age=300")
            .handler(() => undefined);

        const response = await dispatch(route, "GET", "/api/me", new Request("https://x/api/me", { headers: { authorization: "Bearer t" } }));

        expect(response.headers.get("cache-control")).toBe("private, max-age=300");
    });

    it("narrows the header when Cloudflare Access identified the caller on the ExecutionContext", async () => {
        expect.assertions(1);

        const route = httpRoute
            .get("/api/me")
            .cacheControl("public, max-age=300")
            .handler(() => {
                return { ok: true };
            });
        const app = httpRouter();

        app.on("GET", "/api/me", route);

        const executionContext = {
            access: { aud: "aud", getIdentity: async () => undefined },
            passThroughOnException: () => {},
            props: {},
            waitUntil: () => {},
        };
        const response = await app.fetch(new Request("https://x/api/me"), { __lunoraCtx: context }, executionContext);

        expect(response.headers.get("cache-control")).toBe("private, max-age=300");
    });

    it("warns once per route in development when it narrows the header, and not in production", async () => {
        expect.assertions(3);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const route = httpRoute
            .get("/api/me")
            .cacheControl("public, max-age=300")
            .handler(() => {
                return { ok: true };
            });
        const app = httpRouter();

        app.on("GET", "/api/me", route);

        const credentialed = (): Request => new Request("https://x/api/me", { headers: { cookie: "session=abc" } });

        await app.fetch(credentialed(), { __lunoraCtx: context });

        expect(warn).not.toHaveBeenCalled();

        await app.fetch(credentialed(), { __lunoraCtx: context, WORKER_ENV: "development" });
        await app.fetch(credentialed(), { __lunoraCtx: context, WORKER_ENV: "development" });

        expect(warn).toHaveBeenCalledTimes(1);
        expect(String(warn.mock.calls[0]?.[0])).toContain('instead of the declared "public, max-age=300"');

        warn.mockRestore();
    });
});

describe("httpRoute error mapping is structural, not instanceof", () => {
    // The errors that actually reach an HTTP-route handler are minted by several
    // different classes: `@lunora/errors`' `LunoraError` (the facade), the
    // runtime's own subclass (every shard-RPC error payload), and twins rebuilt
    // from the wire — which decode to a plain `Error` carrying the copied own
    // props. An `instanceof` test against any single class is false for all of
    // them, so `errorResponse` fell through to its rethrow, the rethrow escaped
    // hono, and the client got `500 text/plain "Internal Server Error"` with the
    // code, status, hint and `data` all lost.
    it("maps a wire-decoded LunoraError twin instead of rethrowing it as a 500", async () => {
        expect.assertions(3);

        const wireTwin = Object.assign(new Error("no such todo"), { code: "NOT_FOUND", status: 404, type: "VisulimaError" });

        const route = httpRoute.get("/api/todos/:id").handler(() => {
            throw wireTwin;
        });

        const response = await dispatch(route, "GET", "/api/todos/:id", new Request("https://x/api/todos/7"));

        expect(response.status).toBe(404);
        expect(response.headers.get("content-type")).toContain("application/json");
        await expect(response.json()).resolves.toEqual({ code: "NOT_FOUND", docsUrl: "https://lunora.sh/docs/errors#not_found", error: "no such todo" });
    });

    it("maps a foreign subclass of LunoraError the same way", async () => {
        expect.assertions(2);

        class RuntimeLunoraError extends LunoraError {}

        const route = httpRoute.get("/api/forbidden").handler(() => {
            throw new RuntimeLunoraError("FORBIDDEN", "not your document");
        });

        const response = await dispatch(route, "GET", "/api/forbidden", new Request("https://x/api/forbidden"));

        expect(response.status).toBe(403);
        await expect(response.json()).resolves.toEqual({ code: "FORBIDDEN", docsUrl: "https://lunora.sh/docs/errors#forbidden", error: "not your document" });
    });
});

describe("httpRoute QUERY", () => {
    it("reads a typed JSON body on a QUERY request, so a boolean stays a boolean", async () => {
        expect.assertions(2);

        const search = httpRoute
            .query("/api/todos/search")
            .body({ done: v.boolean(), limit: v.number() })
            .handler(({ body }) => body);

        const response = await dispatch(
            search,
            "QUERY",
            "/api/todos/search",
            new Request("https://x/api/todos/search", {
                body: JSON.stringify({ done: false, limit: 5 }),
                headers: { "content-type": "application/json" },
                method: "QUERY",
            }),
        );

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toStrictEqual({ done: false, limit: 5 });
    });

    it.each([
        ["no Content-Type", undefined, 400, "BAD_REQUEST", undefined],
        ["a non-JSON Content-Type", "text/plain", 415, "UNSUPPORTED_MEDIA_TYPE", "application/json"],
    ])("refuses a QUERY body with %s before parsing it", async (_label, contentType, status, code, acceptQuery) => {
        expect.assertions(4);

        const handler = vi.fn<() => unknown[]>(() => []);
        const search = httpRoute.query("/api/todos/search").body({ done: v.boolean() }).handler(handler);
        // A string body makes fetch default the type to text/plain, so the missing case passes a Blob without one.
        const body = contentType === undefined ? new Blob(['{"done":false}']) : '{"done":false}';
        const headers: Record<string, string> = contentType === undefined ? {} : { "content-type": contentType };

        const response = await dispatch(search, "QUERY", "/api/todos/search", new Request("https://x/api/todos/search", { body, headers, method: "QUERY" }));

        expect(response.status).toBe(status);
        await expect(response.json()).resolves.toMatchObject({ code, docsUrl: `https://lunora.sh/docs/errors#${code.toLowerCase()}` });
        expect(response.headers.get("accept-query") ?? undefined).toBe(acceptQuery);
        expect(handler).not.toHaveBeenCalled();
    });

    it("refuses a non-JSON QUERY body on a stream route before the stream starts", async () => {
        expect.assertions(2);

        const handler = vi.fn<() => AsyncGenerator<string, void, void>>(async function* chunks() {
            yield "chunk";
        });
        const search = httpRoute.query("/api/todos/stream").body({ done: v.boolean() }).stream(handler);

        const response = await dispatch(
            search,
            "QUERY",
            "/api/todos/stream",
            new Request("https://x/api/todos/stream", { body: '{"done":false}', headers: { "content-type": "text/plain" }, method: "QUERY" }),
        );

        expect(response.status).toBe(415);
        expect(handler).not.toHaveBeenCalled();
    });

    it("accepts a JSON Content-Type with parameters on a QUERY body", async () => {
        expect.assertions(1);

        const search = httpRoute
            .query("/api/todos/search")
            .body({ done: v.boolean() })
            .handler(({ body }) => body);

        const response = await dispatch(
            search,
            "QUERY",
            "/api/todos/search",
            new Request("https://x/api/todos/search", {
                body: '{"done":true}',
                headers: { "content-type": "Application/JSON; charset=utf-8" },
                method: "QUERY",
            }),
        );

        expect(response.status).toBe(200);
    });

    it("answers 405 naming QUERY when the route is mounted on POST", async () => {
        expect.assertions(2);

        const search = httpRoute.query("/api/todos/search").handler(() => []);

        const response = await dispatch(search, "POST", "/api/todos/search", new Request("https://x/api/todos/search", { method: "POST" }));

        expect(response.status).toBe(405);
        expect(response.headers.get("allow")).toBe("QUERY");
    });
});

describe("httpRoute method assertion", () => {
    // `httpRoute.post(...)` mounted as `app.get(...)` is a typo hono cannot
    // catch. Without the assertion the GET ran the POST handler and died in
    // `parseBody` with `400 "Invalid JSON body"` — a wrong diagnosis of a wrong
    // verb.
    it("answers 405 with an Allow header when mounted on the wrong verb", async () => {
        expect.assertions(3);

        const create = httpRoute
            .post("/api/todos")
            .body({ text: v.string() })
            .handler(({ body }) => body);

        const response = await dispatch(create, "GET", "/api/todos", new Request("https://x/api/todos"));

        expect(response.status).toBe(405);
        expect(response.headers.get("allow")).toBe("POST");
        await expect(response.json()).resolves.toMatchObject({ code: "METHOD_NOT_ALLOWED", docsUrl: "https://lunora.sh/docs/errors#method_not_allowed" });
    });

    it("accepts HEAD on a GET route (RFC 9110: HEAD is GET without a body)", async () => {
        expect.assertions(1);

        const route = httpRoute.get("/api/ping").handler(() => {
            return { ok: true };
        });

        // Mounted on GET, requested with HEAD — the shape a real app produces.
        // Registering the route on HEAD instead would 404 before reaching the
        // handler, since hono resolves a HEAD request against GET handlers.
        const response = await dispatch(route, "GET", "/api/ping", new Request("https://x/api/ping", { method: "HEAD" }));

        expect(response.status).toBe(200);
    });
});
