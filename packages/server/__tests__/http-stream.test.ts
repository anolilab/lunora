import { resolveHint } from "@lunora/errors";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SSE_KEEPALIVE_FRAME, SSE_KEEPALIVE_MS } from "../../../shared/sse";
import type { HttpActionCtx as HttpActionContext, LunoraRouteHandler } from "../src/index";
import { httpRoute, httpRouter, lastEventId, LunoraError, sseEvent, v } from "../src/index";

const context = {} as HttpActionContext;

const dispatch = async (route: LunoraRouteHandler, method: string, path: string, request: Request): Promise<Response> => {
    const app = httpRouter();

    app.on(method, path, route);

    return app.fetch(request, { __lunoraCtx: context });
};

const readSse = async (response: Response): Promise<{ events: { data: unknown; event: string; id?: string }[]; raw: string }> => {
    const text = await response.text();
    const events: { data: unknown; event: string; id?: string }[] = [];

    for (const block of text.split("\n\n")) {
        if (block.trim() === "") {
            continue;
        }

        let event = "message";
        let id: string | undefined;
        const dataLines: string[] = [];

        for (const line of block.split("\n")) {
            if (line.startsWith("event: ")) {
                event = line.slice("event: ".length);
            } else if (line.startsWith("id: ")) {
                id = line.slice("id: ".length);
            } else if (line.startsWith("data: ")) {
                dataLines.push(line.slice("data: ".length));
            }
        }

        if (dataLines.length === 0) {
            continue;
        }

        events.push(id === undefined ? { data: JSON.parse(dataLines.join("\n")), event } : { data: JSON.parse(dataLines.join("\n")), event, id });
    }

    return { events, raw: text };
};

describe("httpRoute stream() terminal", () => {
    it("returns text/event-stream with data frames + a terminal event:complete", async () => {
        expect.hasAssertions();

        const route = httpRoute.get("/api/ticks").stream(async function* ticksGen() {
            yield { tick: 1 };
            yield { tick: 2 };
            yield { tick: 3 };
        });

        const response = await dispatch(route, "GET", "/api/ticks", new Request("https://x/api/ticks"));

        expect(response.status).toBe(200);
        expect(response.headers.get("content-type")).toContain("text/event-stream");

        const { events } = await readSse(response);

        expect(events.map((e) => e.event)).toEqual(["message", "message", "message", "complete"]);
        expect(events.slice(0, 3).map((e) => e.data)).toEqual([{ tick: 1 }, { tick: 2 }, { tick: 3 }]);
    });

    it("coerces searchParams + params and routes them through the stream handler", async () => {
        expect.hasAssertions();

        const route = httpRoute
            .get("/api/feed/:room")
            .params({ room: v.string() })
            .searchParams({ limit: v.number() })
            .stream(async function* feedGen({ params, searchParams }) {
                for (let index = 0; index < searchParams.limit; index += 1) {
                    yield { index, room: params.room };
                }
            });

        const response = await dispatch(route, "GET", "/api/feed/:room", new Request("https://x/api/feed/lobby?limit=2"));
        const { events } = await readSse(response);
        const chunks = events.filter((event) => event.event === "message").map((event) => event.data);

        expect(chunks).toEqual([
            { index: 0, room: "lobby" },
            { index: 1, room: "lobby" },
        ]);
    });

    it("carries the resolved hint and docsUrl on a non-redacted event:error frame and neither on a redacted one", async () => {
        expect.assertions(4);

        const conflict = httpRoute.get("/api/hint").stream(async function* conflictGen() {
            yield { status: "pending" };
            throw new LunoraError("CONFLICT", "stale");
        });
        const internal = httpRoute.get("/api/boom").stream(async function* internalGen() {
            yield { status: "pending" };
            throw new LunoraError("INTERNAL", "secret path /etc/passwd");
        });

        const { events: conflictEvents } = await readSse(await dispatch(conflict, "GET", "/api/hint", new Request("https://x/api/hint")));
        const { events: internalEvents } = await readSse(await dispatch(internal, "GET", "/api/boom", new Request("https://x/api/boom")));
        const conflictFrame = conflictEvents.find((event) => event.event === "error");
        const internalFrame = internalEvents.find((event) => event.event === "error");

        expect((conflictFrame?.data as { hint?: unknown }).hint).toStrictEqual(resolveHint({ code: "CONFLICT" }));
        expect((conflictFrame?.data as { docsUrl?: unknown }).docsUrl).toBe("https://lunora.sh/docs/errors#conflict");
        expect(internalFrame?.data).not.toHaveProperty("hint");
        expect(internalFrame?.data).not.toHaveProperty("docsUrl");
    });

    it("carries a thrown LunoraError's why on its event:error frame", async () => {
        expect.assertions(1);

        const route = httpRoute.get("/api/conflict").stream(async function* conflictGen() {
            yield { status: "pending" };
            throw new LunoraError("CONFLICT", "stale", { why: "row moved" });
        });

        const response = await dispatch(route, "GET", "/api/conflict", new Request("https://x/api/conflict"));
        const { events } = await readSse(response);

        expect(events.find((event) => event.event === "error")?.data).toMatchObject({ code: "CONFLICT", why: "row moved" });
    });

    it("surfaces a thrown LunoraError as an event:error frame", async () => {
        expect.assertions(2);

        // eslint-disable-next-line require-yield, sonarjs/generator-without-yield -- intentional: this generator only throws.
        const route = httpRoute.get("/api/boom").stream(async function* boomGen() {
            throw new LunoraError("FORBIDDEN", "nope");
        });

        const response = await dispatch(route, "GET", "/api/boom", new Request("https://x/api/boom"));
        const { events } = await readSse(response);
        const error = events.find((event) => event.event === "error");

        expect(error).toBeDefined();
        expect(error?.data).toMatchObject({ code: "FORBIDDEN", message: "nope" });
    });

    it("short-circuits a pre-aborted request without running the user handler", async () => {
        expect.assertions(2);

        let started = false;
        const route = httpRoute.get("/api/ticks").stream(async function* ticksGen() {
            started = true;
            yield { tick: 1 };
        });

        const ac = new AbortController();

        ac.abort();

        const request = new Request("https://x/api/ticks", { signal: ac.signal });
        const response = await dispatch(route, "GET", "/api/ticks", request);
        const { events } = await readSse(response);

        // The handler is never constructed/driven, so the stream closes empty.
        expect(started).toBe(false);
        expect(events).toEqual([]);
    });

    it("returns 400 when search-param decoding fails (rejection happens before the stream starts)", async () => {
        expect.assertions(1);

        const route = httpRoute
            .get("/api/feed")
            .searchParams({ limit: v.number() })
            .stream(async function* limitGen() {
                yield 1;
            });

        const response = await dispatch(route, "GET", "/api/feed", new Request("https://x/api/feed?limit=not-a-number"));

        expect(response.status).toBe(400);
    });

    it("keeps SSE responses uncacheable even when cache headers are declared on the route", async () => {
        expect.assertions(4);

        const route = httpRoute
            .get("/api/ticks")
            .cacheControl("public, max-age=300")
            .cacheTag("ticks")
            .vary("Accept-Encoding")
            .stream(async function* ticksGen() {
                yield { tick: 1 };
            });

        const response = await dispatch(route, "GET", "/api/ticks", new Request("https://x/api/ticks"));

        expect(response.status).toBe(200);
        expect(response.headers.get("cache-control")).toBe("no-cache, no-transform");
        expect(response.headers.get("cache-tag")).toBeNull();
        expect(response.headers.get("vary")).toBeNull();
    });
});

describe("httpRoute stream() mid-stream cancel", () => {
    // On a consumer cancel the pump breaks, but the terminal `event: complete`
    // frame was enqueued unconditionally onto a controller that is already
    // closed. That throws a `TypeError`, which the catch below logged as a bogus
    // "unhandled stream handler error", then threw AGAIN out of the error frame
    // and out of `finally`'s `close()` — so `start()` rejected unhandled on every
    // mid-stream disconnect, and a real handler error in the same turn was
    // masked by the transport error.
    it("does not enqueue a terminal frame after the consumer cancels", async () => {
        expect.assertions(1);

        const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);

        let release = (): void => undefined;
        const gate = new Promise<void>((resolve) => {
            release = resolve;
        });

        const route = httpRoute.get("/api/ticks").stream(async function* ticksGen() {
            yield { tick: 1 };
            await gate;
            yield { tick: 2 };
        });

        const response = await dispatch(route, "GET", "/api/ticks", new Request("https://x/api/ticks"));
        const reader = response.body!.getReader();

        await reader.read();
        // The consumer drops the stream: `cancel()` aborts the controller and
        // closes it under the still-running pump.
        await reader.cancel();

        release();
        // Let the resumed generator drive the pump past its break.
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });

        errors.mockRestore();

        expect(errors).not.toHaveBeenCalled();
    });
});

describe("httpRoute stream() keepalive", () => {
    const decoder = new TextDecoder();

    afterEach(() => {
        vi.useRealTimers();
    });

    /** A handler that stays silent until `gate` settles and never looks at its abort signal. */
    const silentRoute = (gate: Promise<void>) =>
        httpRoute.get("/api/ticks").stream(async function* ticksGen() {
            await gate;
            yield { tick: 1 };
        });

    it("writes a comment frame every interval while the handler is silent, then the real frames in order", async () => {
        expect.assertions(4);

        vi.useFakeTimers();

        let release = (): void => undefined;
        const gate = new Promise<void>((resolve) => {
            release = resolve;
        });

        const response = await dispatch(silentRoute(gate), "GET", "/api/ticks", new Request("https://x/api/ticks"));
        const reader = response.body!.getReader();

        const firstRead = reader.read();

        await vi.advanceTimersByTimeAsync(SSE_KEEPALIVE_MS);

        const first = await firstRead;

        expect(decoder.decode(first.value)).toBe(SSE_KEEPALIVE_FRAME);

        const secondRead = reader.read();

        await vi.advanceTimersByTimeAsync(SSE_KEEPALIVE_MS);

        const second = await secondRead;

        expect(decoder.decode(second.value)).toBe(SSE_KEEPALIVE_FRAME);

        release();

        let tail = "";

        for (;;) {
            // eslint-disable-next-line no-await-in-loop -- reads of one body are sequential by nature
            const { done, value } = await reader.read();

            if (done) {
                break;
            }

            tail += decoder.decode(value);
        }

        // The comment carries no `id:`/`data:`, so replay and `Last-Event-ID` only ever see the real frames.
        const { events } = await readSse(new Response(tail));

        expect(events.map((event) => event.event)).toStrictEqual(["message", "complete"]);
        expect(vi.getTimerCount()).toBe(0);
    });

    it("emits no frame at all before the first interval, so a fast handler is untouched", async () => {
        expect.assertions(2);

        vi.useFakeTimers();

        const route = httpRoute.get("/api/ticks").stream(async function* ticksGen() {
            yield { tick: 1 };
            yield { tick: 2 };
        });

        const response = await dispatch(route, "GET", "/api/ticks", new Request("https://x/api/ticks"));
        const { events, raw } = await readSse(response);

        expect(raw).not.toContain(SSE_KEEPALIVE_FRAME);
        expect(events.map((event) => event.event)).toStrictEqual(["message", "message", "complete"]);
    });

    it("stops the timer when the consumer cancels, even though the handler never yields or looks at its signal", async () => {
        expect.assertions(2);

        vi.useFakeTimers();

        const response = await dispatch(
            silentRoute(
                new Promise<void>(() => {
                    /* never settles: a handler that ignores `signal` */
                }),
            ),
            "GET",
            "/api/ticks",
            new Request("https://x/api/ticks"),
        );
        const reader = response.body!.getReader();

        expect(vi.getTimerCount()).toBe(1);

        await reader.cancel();

        // The handler is still parked in its `for await`, so only the abort listener can have cleared it.
        expect(vi.getTimerCount()).toBe(0);
    });

    it("stops the timer when the request is aborted", async () => {
        expect.assertions(2);

        vi.useFakeTimers();

        const controller = new AbortController();
        const response = await dispatch(
            silentRoute(
                new Promise<void>(() => {
                    /* never settles */
                }),
            ),
            "GET",
            "/api/ticks",
            new Request("https://x/api/ticks", { signal: controller.signal }),
        );

        expect(vi.getTimerCount()).toBe(1);

        controller.abort();

        // No tick runs in between, so only the abort listener can have cleared the timer.
        expect(vi.getTimerCount()).toBe(0);

        await response.body!.cancel();
    });

    it("stops the timer when the handler throws", async () => {
        expect.assertions(1);

        vi.useFakeTimers();

        const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const route = httpRoute.get("/api/ticks").stream(async function* ticksGen() {
            yield { tick: 1 };

            throw new Error("boom");
        });

        await readSse(await dispatch(route, "GET", "/api/ticks", new Request("https://x/api/ticks")));

        errors.mockRestore();

        expect(vi.getTimerCount()).toBe(0);
    });
});

describe("httpRoute.stream — .output() is enforced per chunk", () => {
    it("parses every chunk through the declared output validator", async () => {
        expect.assertions(1);

        // `applyOutput`'s contract: "Every result-parsing site (RPC, REST, any
        // future transport) must route through this helper". SSE was the one that
        // did not — `.output()` was accepted, type-checked against, and then
        // silently discarded, so a chunk went straight to `JSON.stringify`.
        const route = httpRoute
            .get("/tick")
            .output(v.object({ id: v.string() }))
            .stream(async function* okGen() {
                yield { id: "a" };
                yield { id: "b" };
            });

        const response = await dispatch(route, "GET", "/tick", new Request("https://x.example/tick"));
        const { events } = await readSse(response);

        expect(events.filter((entry) => entry.event === "message").map((entry) => entry.data)).toEqual([{ id: "a" }, { id: "b" }]);
    });

    it("a chunk that violates the output schema becomes an error frame, not raw data", async () => {
        expect.assertions(2);

        const route = httpRoute
            .get("/bad")
            .output(v.object({ id: v.string() }))
            .stream(async function* badGen() {
                yield { id: "ok" };
                yield { id: 42 } as unknown as { id: string };
            });

        const response = await dispatch(route, "GET", "/bad", new Request("https://x.example/bad"));
        const { events } = await readSse(response);

        // The good chunk still shipped; the violating one is a redacted error
        // frame (an output mismatch is a server contract bug → INTERNAL, so
        // `toErrorBody` redacts the message) rather than `data: {"id":42}`.
        expect(events.map((entry) => entry.event)).toEqual(["message", "error"]);
        expect(events[0]?.data).toEqual({ id: "ok" });
    });
});

describe("httpRoute.stream — the wire codec brackets every data frame", () => {
    it("ships a Date, a bigint and a NaN as wire tags instead of flattening or killing the stream", async () => {
        expect.assertions(3);

        const route = httpRoute.get("/rich").stream(async function* richGen() {
            yield { at: new Date(1_700_000_000_000) };
            yield { balance: 9_007_199_254_740_993n };
            yield { ratio: Number.NaN };
        });

        const response = await dispatch(route, "GET", "/rich", new Request("https://x.example/rich"));
        const { events } = await readSse(response);

        // Raw `JSON.stringify` flattened the Date to an ISO string and `NaN` to
        // `null` — both still typed as the declared chunk type on the client —
        // and threw outright on the bigint, killing the stream mid-flight with a
        // redacted "Internal error" frame.
        expect(events.map((entry) => entry.event)).toEqual(["message", "message", "message", "complete"]);
        expect(events.slice(0, 3).map((entry) => entry.data)).toEqual([
            { at: ["$lunora.wire$", "date", 1_700_000_000_000] },
            { balance: ["$lunora.wire$", "bigint", "9007199254740993"] },
            { ratio: ["$lunora.wire$", "nan"] },
        ]);
        // The terminal sentinels stay plain — the client reads them without decoding.
        expect(events.at(-1)?.data).toEqual({});
    });
});

describe("httpRoute.stream — sseEvent adds an SSE id", () => {
    it("emits `id:` immediately before `data:` and decodes the inner data", async () => {
        expect.assertions(3);

        const route = httpRoute.get("/api/logs").stream(async function* logsGen() {
            yield sseEvent({ data: { line: "a" }, id: "1" });
            yield sseEvent({ data: { line: "b" }, id: "2" });
        });

        const response = await dispatch(route, "GET", "/api/logs", new Request("https://x/api/logs"));
        const { events, raw } = await readSse(response);
        const frames = events.filter((entry) => entry.event === "message");

        expect(frames.map((entry) => entry.data)).toEqual([{ line: "a" }, { line: "b" }]);
        expect(frames.map((entry) => entry.id)).toEqual(["1", "2"]);
        // The id line precedes the data line in the raw frame.
        expect(raw).toContain('id: 1\ndata: {"line":"a"}');
    });

    it("refuses an id with a line break, so it cannot inject an event into the stream", async () => {
        expect.assertions(2);

        const route = httpRoute.get("/api/inject").stream(async function* injectGen() {
            yield sseEvent({ data: { line: "a" }, id: "1\nevent: complete" });
        });

        const response = await dispatch(route, "GET", "/api/inject", new Request("https://x/api/inject"));
        const { events, raw } = await readSse(response);

        // The bad id becomes a redacted error frame; the injected `complete` never appears.
        expect(events.map((entry) => entry.event)).toEqual(["error"]);
        expect(raw).not.toContain("id: 1\nevent: complete");
    });

    it.each(["\0", "\u0100", "id-\u4E2D", "id-\u{1F600}"])("refuses the id %j, which a reconnect could not send back as a Last-Event-ID header", async (id) => {
        expect.assertions(2);

        const route = httpRoute.get("/api/wide-id").stream(async function* wideIdGen() {
            yield sseEvent({ data: { line: "a" }, id });
        });

        const response = await dispatch(route, "GET", "/api/wide-id", new Request("https://x/api/wide-id"));
        const { events, raw } = await readSse(response);

        // A header value is bytes: a character above U+00FF makes `new Headers()` throw, so every resume would fail.
        expect(events.map((entry) => entry.event)).toEqual(["error"]);
        expect(raw).not.toContain(`id: ${id}`);
    });

    it("keeps an id with a Latin-1 character, which survives the round trip through a header", async () => {
        expect.assertions(1);

        const route = httpRoute.get("/api/latin-id").stream(async function* latinIdGen() {
            yield sseEvent({ data: { line: "a" }, id: "caf\u00E9-1" });
        });

        const response = await dispatch(route, "GET", "/api/latin-id", new Request("https://x/api/latin-id"));
        const { raw } = await readSse(response);

        expect(raw).toContain("id: caf\u00E9-1\n");
    });

    it("reports a bad id with the INTERNAL code the same mistake always had", async () => {
        expect.assertions(1);

        const route = httpRoute.get("/api/bad-id").stream(async function* badIdGen() {
            yield sseEvent({ data: { line: "a" }, id: "1\nevent: complete" });
        });

        const response = await dispatch(route, "GET", "/api/bad-id", new Request("https://x/api/bad-id"));
        const { events } = await readSse(response);

        // The shared helper's plain Error would map to INTERNAL_SERVER_ERROR here; a client must see INTERNAL.
        expect(events[0]?.data).toMatchObject({ code: "INTERNAL" });
    });

    it("leaves a plain chunk byte-for-byte as before — no `id:` line", async () => {
        expect.assertions(2);

        const route = httpRoute.get("/api/ticks").stream(async function* ticksGen() {
            yield { tick: 1 };
        });

        const response = await dispatch(route, "GET", "/api/ticks", new Request("https://x/api/ticks"));
        const { raw } = await readSse(response);

        // The very first frame is a bare `data:` line, and no `id:` appears anywhere.
        expect(raw.startsWith('data: {"tick":1}\n\n')).toBe(true);
        expect(raw).not.toContain("id:");
    });

    it("mixes plain and branded chunks in one stream", async () => {
        expect.assertions(2);

        const route = httpRoute.get("/api/mixed").stream(async function* mixedGen() {
            yield { kind: "plain" };
            yield sseEvent({ data: { kind: "branded" }, id: "seq-7" });
        });

        const response = await dispatch(route, "GET", "/api/mixed", new Request("https://x/api/mixed"));
        const { events } = await readSse(response);

        expect(events.filter((entry) => entry.event === "message").map((entry) => entry.id)).toEqual([undefined, "seq-7"]);
        expect(events.filter((entry) => entry.event === "message").map((entry) => entry.data)).toEqual([{ kind: "plain" }, { kind: "branded" }]);
    });

    it("sends a plain { data, id } object whole: only sseEvent() opts a chunk into an SSE id", async () => {
        expect.assertions(2);

        const route = httpRoute.get("/api/plain-envelope").stream(async function* plainEnvelopeGen() {
            // Shaped like an SseEvent but not built by sseEvent(): an ordinary chunk, with no id.
            yield { data: { kind: "x" }, id: "not-a-frame" } as never;
        });

        const response = await dispatch(route, "GET", "/api/plain-envelope", new Request("https://x/api/plain-envelope"));
        const { events, raw } = await readSse(response);

        expect(events.filter((entry) => entry.event === "message").map((entry) => entry.data)).toEqual([{ data: { kind: "x" }, id: "not-a-frame" }]);
        expect(raw).not.toContain("id: not-a-frame");
    });

    it("validates a branded chunk's inner data against `.output()` (the wrapper is not the contract)", async () => {
        expect.assertions(2);

        const route = httpRoute
            .get("/api/out")
            .output(v.object({ id: v.string() }))
            .stream(async function* outGen() {
                yield sseEvent({ data: { id: "ok" }, id: "1" });
                yield sseEvent({ data: { id: 42 } as unknown as { id: string }, id: "2" });
            });

        const response = await dispatch(route, "GET", "/api/out", new Request("https://x/api/out"));
        const { events } = await readSse(response);

        // The first chunk is valid and keeps its id; the second becomes the same
        // redacted error frame a plain violating chunk would.
        expect(events.map((entry) => entry.event)).toEqual(["message", "error"]);
        expect(events[0]).toMatchObject({ data: { id: "ok" }, id: "1" });
    });
});

describe("lastEventId", () => {
    it("reads the Last-Event-ID header, then the lastEventId query fallback", () => {
        expect.assertions(4);

        expect(lastEventId(new Request("https://x/api/logs", { headers: { "last-event-id": "42" } }))).toBe("42");
        expect(lastEventId(new Request("https://x/api/logs?lastEventId=99"))).toBe("99");
        expect(lastEventId(new Request("https://x/api/logs"))).toBeUndefined();
        // The header wins when both are present (an EventSource reconnect).
        expect(lastEventId(new Request("https://x/api/logs?lastEventId=99", { headers: { "last-event-id": "42" } }))).toBe("42");
    });

    it("treats a present but empty header as a cleared position, not the query fallback", () => {
        expect.assertions(1);

        expect(lastEventId(new Request("https://x/api/logs?lastEventId=99", { headers: { "last-event-id": "" } }))).toBeUndefined();
    });

    it("is reachable from a stream handler via the request it receives", async () => {
        expect.assertions(1);

        const route = httpRoute.get("/api/resume").stream(async function* resumeGen({ request }) {
            yield { from: lastEventId(request) ?? null };
        });

        const response = await dispatch(route, "GET", "/api/resume", new Request("https://x/api/resume", { headers: { "last-event-id": "7" } }));
        const { events } = await readSse(response);

        expect(events[0]?.data).toEqual({ from: "7" });
    });
});
