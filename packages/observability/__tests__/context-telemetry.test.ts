import { describe, expect, it } from "vitest";

import type { MetricEvent } from "../../../shared/metric-event";
import type { SpanEvent } from "../../../shared/span-event";
import type { TracerDeps } from "../src/context-telemetry";
import { createMetrics, createSpanCollector, createTracedFetch, createTracer, dispatchRootSpan } from "../src/context-telemetry";

/**
 * Span redaction (finding b/b′ of plan 276): the span pipeline is the one
 * sink with third-party fan-out (`otlpSink`/`webhookSink`), so its error
 * messages and exception stacktraces must default to the same redacted
 * posture the request log and function-metrics sinks already have —
 * `captureRaw` (dev-only, mirroring `isDevEnvironment`) is the one escape
 * hatch, exactly as `request-log.ts` already established.
 */

const anchor = { rootSpanId: "root0000root0000", traceId: "trace00000000000000000000000000" };

/** Build a tracer over a captured `record`, with deps merged in. */
const setup = (overrides: Partial<TracerDeps> = {}) => {
    const recorded: SpanEvent[] = [];

    const trace = createTracer({
        anchor,
        functionPath: "messages:list",
        record: (span) => {
            recorded.push(span);
        },
        shardKey: "room-1",
        userId: () => "user-42",
        ...overrides,
    });

    return { recorded, trace };
};

describe("createTracer span options", () => {
    it("reads a bag with an UNKNOWN kind as attributes, not options", async () => {
        expect.assertions(3);

        const { recorded, trace } = setup();

        await trace("charge", () => undefined, { kind: "premium" });

        // `"premium"` is not a span kind. Read as options it produced a span with
        // NO kind on the wire (the encoder maps an unknown kind to `undefined`)
        // AND silently swallowed the caller's attribute — the value was simply
        // gone. Read as what it is, an attribute bag, both facts survive.
        expect(recorded[0]?.kind).toBeUndefined();
        expect(recorded[0]?.attributes?.["kind"]).toBe("premium");

        // A real kind still discriminates as options.
        await trace("stripe", () => undefined, { kind: "client" });

        expect(recorded[1]?.kind).toBe("client");
    });

    it("records a span under a caller-supplied identity", async () => {
        expect.assertions(2);

        const { recorded, trace } = setup();

        await trace("bridged", () => undefined, undefined, { parentSpanId: "aaaaaaaaaaaaaaaa", spanId: "bbbbbbbbbbbbbbbb" });

        // The `@opentelemetry/api` bridge publishes a span's `SpanContext`
        // synchronously, so the span has to be recorded under the id it published
        // or every downstream span parents to an id that never reaches a collector.
        expect(recorded[0]?.spanId).toBe("bbbbbbbbbbbbbbbb");
        expect(recorded[0]?.parentSpanId).toBe("aaaaaaaaaaaaaaaa");
    });

    it("puts the trace's sampling verdict on a span handle's context", async () => {
        expect.assertions(2);

        const sampledOut = createTracer({
            anchor: { ...anchor, sampled: false },
            functionPath: "messages:list",
            record: () => undefined,
            shardKey: undefined,
            userId: () => undefined,
        });

        let seen: { sampled?: boolean } | undefined;

        await sampledOut("span", (_trace, span) => {
            seen = span.spanContext();
        });

        // Anything that announces this span downstream from its ids alone — a
        // hand-built `traceparent`, an OTel `SpanContext` — needs the verdict in
        // the same breath, or it claims SAMPLED on a trace nobody kept.
        expect(seen?.sampled).toBe(false);
        expect(createSpanCollector({ sampled: true, spanId: "a".repeat(16), traceId: "b".repeat(32) }).handle.spanContext().sampled).toBe(true);
    });
});

describe("createTracer error-message redaction", () => {
    it("redacts a span body's thrown message by default", async () => {
        expect.assertions(2);

        const { recorded, trace } = setup();

        await expect(
            trace("span", () => {
                throw new Error("User 12345 not found");
            }),
        ).rejects.toThrow("User 12345 not found");

        // Redacted like the request log's `errorMessage` by default —
        // `@visulima/redact`'s `standardRules` masks a bare 5-digit run as `<DL>`.
        expect(recorded[0]?.error?.message).toBe("User <DL> not found");
    });

    it("keeps the raw message when captureRaw is true (the dev escape hatch)", async () => {
        expect.assertions(2);

        const { recorded, trace } = setup({ captureRaw: true });

        await expect(
            trace("span", () => {
                throw new Error("User 12345 not found");
            }),
        ).rejects.toThrow("User 12345 not found");

        expect(recorded[0]?.error?.message).toBe("User 12345 not found");
    });

    it("re-throws the original error untouched regardless of redaction", async () => {
        expect.assertions(1);

        const boom = new Error("User 12345 not found");
        const { trace } = setup();

        await expect(
            trace("span", () => {
                throw boom;
            }),
        ).rejects.toBe(boom);
    });
});

describe("createSpanCollector recordException redaction and stacktrace gating", () => {
    it("redacts exception.message and omits exception.stacktrace by default", () => {
        expect.assertions(2);

        const { collected, handle } = createSpanCollector({ spanId: "span0000span0000", traceId: anchor.traceId });

        const error = new Error("User 12345 not found");

        handle.recordException(error);

        const event = collected.events[0];

        expect(event?.attributes?.["exception.message"]).toBe("User <DL> not found");
        expect(event?.attributes?.["exception.stacktrace"]).toBeUndefined();
    });

    it("keeps the raw message and attaches exception.stacktrace when captureRaw is true", () => {
        expect.assertions(2);

        const { collected, handle } = createSpanCollector({ spanId: "span0000span0000", traceId: anchor.traceId }, true);

        const error = new Error("User 12345 not found");

        handle.recordException(error);

        const event = collected.events[0];

        expect(event?.attributes?.["exception.message"]).toBe("User 12345 not found");
        expect(typeof event?.attributes?.["exception.stacktrace"]).toBe("string");
    });
});

describe("dispatchRootSpan ray id", () => {
    it("stamps the anchor's cloudflare ray id on the dispatch span, and omits it when absent", () => {
        expect.assertions(2);

        const base = { durationMs: 1, failure: undefined, functionPath: "messages:list", shardKey: undefined, startTs: 1, userId: undefined };

        expect(dispatchRootSpan({ ...base, anchor: { ...anchor, rayId: "8f2a1b3c4d5e6f70" } }).rayId).toBe("8f2a1b3c4d5e6f70");
        expect(dispatchRootSpan({ ...base, anchor })).not.toHaveProperty("rayId");
    });
});

describe("dispatchRootSpan error-message redaction", () => {
    it("redacts the thrown failure's message by default", () => {
        expect.assertions(1);

        const span = dispatchRootSpan({
            anchor,
            durationMs: 12,
            failure: { thrown: new Error("User 12345 not found") },
            functionPath: "messages:list",
            shardKey: "room-1",
            startTs: 1000,
            userId: "user-42",
        });

        expect(span.error?.message).toBe("User <DL> not found");
    });

    it("keeps the raw message when captureRaw is true", () => {
        expect.assertions(1);

        const span = dispatchRootSpan({
            anchor,
            captureRaw: true,
            durationMs: 12,
            failure: { thrown: new Error("User 12345 not found") },
            functionPath: "messages:list",
            shardKey: "room-1",
            startTs: 1000,
            userId: "user-42",
        });

        expect(span.error?.message).toBe("User 12345 not found");
    });

    it("carries no error field on a successful dispatch", () => {
        expect.assertions(1);

        const span = dispatchRootSpan({
            anchor,
            durationMs: 12,
            failure: undefined,
            functionPath: "messages:list",
            shardKey: "room-1",
            startTs: 1000,
            userId: "user-42",
        });

        expect(span.error).toBeUndefined();
    });
});

describe("createTracedFetch error-message redaction", () => {
    /** Build `ctx.fetch` over a `base` that always throws, capturing the recorded span. */
    const setupFetch = (thrown: Error, captureRaw?: boolean) => {
        const recorded: SpanEvent[] = [];

        const fetch = createTracedFetch(
            {
                anchor,
                ...(captureRaw === undefined ? {} : { captureRaw }),
                functionPath: "messages:list",
                record: (span) => {
                    recorded.push(span);
                },
                shardKey: "room-1",
                userId: () => "user-42",
            },
            () => {
                throw thrown;
            },
        );

        return { fetch, recorded };
    };

    it("redacts the thrown message by default", async () => {
        expect.assertions(2);

        // A `fetch` TypeError embeds the request URL, so an un-redacted message
        // ships whatever is in the query string to the collector — on the very
        // span whose `url.full` is scrubbed by `redactUrl`.
        const { fetch, recorded } = setupFetch(new TypeError("fetch failed for user 12345"));

        await expect(fetch("https://api.example.com/v1")).rejects.toThrow(TypeError);
        expect(recorded[0]?.error?.message).toBe("fetch failed for user <DL>");
    });

    it("keeps the raw message when captureRaw is true", async () => {
        expect.assertions(2);

        const { fetch, recorded } = setupFetch(new TypeError("fetch failed for user 12345"), true);

        await expect(fetch("https://api.example.com/v1")).rejects.toThrow(TypeError);

        expect(recorded[0]?.error?.message).toBe("fetch failed for user 12345");
    });

    it("drops the query string of every URL inside the thrown message", async () => {
        expect.assertions(2);

        // `sig` has no credential-looking name, so only URL redaction catches it.
        const url = "https://api.example.com/v1/charge?sig=s1&api_key=k1";
        const { fetch, recorded } = setupFetch(new TypeError(`fetch failed: ${url} (after retry)`));

        await expect(fetch(url)).rejects.toThrow(TypeError);
        // `standardRules` masks the domain as well; the path stays readable.
        expect(recorded[0]?.error?.message).toBe("fetch failed: https://<DOMAIN>/v1/charge (after retry)");
    });
});

describe("createTracedFetch path credentials", () => {
    /** Build `ctx.fetch` over a `base` that answers 200, or throws `thrown`, capturing the recorded span. */
    const spanFor = async (url: string, thrown?: Error): Promise<SpanEvent | undefined> => {
        const recorded: SpanEvent[] = [];
        const fetch = createTracedFetch(
            {
                anchor,
                functionPath: "alerts:notify",
                record: (span) => {
                    recorded.push(span);
                },
                shardKey: undefined,
                userId: () => undefined,
            },
            async () => {
                if (thrown !== undefined) {
                    throw thrown;
                }

                return new Response("ok");
            },
        );

        await fetch(url, { body: "{}", method: "POST" }).catch(() => undefined);

        return recorded[0];
    };

    it.each([
        ["https://api.telegram.org/bot123:fake-token/sendMessage", "123:fake-token"],
        ["https://api.telegram.org/file/bot123:fake-token/photos/1.jpg", "123:fake-token"],
        ["https://hooks.slack.com/services/T0/B0/fake-secret", "T0/B0/fake-secret"],
        ["https://hooks.slack.com/triggers/T0/1/fake-secret", "T0/1/fake-secret"],
        ["https://discord.com/api/webhooks/1122/fake-token", "fake-token"],
        ["https://discordapp.com/api/v10/webhooks/1122/fake-token/slack", "fake-token"],
        ["https://canary.discord.com/api/webhooks/1122/fake-token/messages/9", "fake-token"],
        ["https://discord.com/api/v10/interactions/1122/fake-token/callback", "fake-token"],
        ["https://api.telegram.org./bot123:fake-token/sendMessage", "123:fake-token"],
        ["https://hooks.slack.com./services/T0/B0/fake-secret", "T0/B0/fake-secret"],
        ["https://discord.com./api/webhooks/1122/fake-token", "fake-token"],
    ])("masks the credential in the path of %s", async (url, secret) => {
        expect.assertions(1);

        const span = await spanFor(url);

        expect(span?.attributes?.["url.full"]).toBe(url.replace(secret, "<REDACTED>"));
    });

    it("masks the path credential and drops the query in a failed fetch's error message", async () => {
        expect.assertions(2);

        const span = await spanFor(
            "https://api.telegram.org/bot123:fake-token/sendMessage",
            new TypeError("request to https://api.telegram.org/bot123:fake-token/sendMessage?chat_id=555&text=hello failed"),
        );

        expect(span?.error?.message).not.toContain("fake-token");
        expect(span?.error?.message).not.toContain("chat_id");
    });

    it("drops the query of a URL that quotes a credential-bearing URL in a failed fetch's error message", async () => {
        expect.assertions(2);

        const span = await spanFor(
            "https://proxy.example/forward",
            new TypeError("request to https://proxy.example/forward?target=https://api.telegram.org/bot123:fake-token/x&opaque=hidden failed"),
        );

        expect(span?.error?.message).not.toContain("fake-token");
        expect(span?.error?.message).not.toContain("opaque");
    });

    it.each(["https://api.example.com/bot123/services/a/b", "https://api.telegram.org.example/bot123:fake-token/sendMessage"])(
        "keeps the path of a host that does not carry a credential there: %s",
        async (url) => {
            expect.assertions(1);

            const span = await spanFor(url);

            expect(span?.attributes?.["url.full"]).toBe(url);
        },
    );
});

describe("span attribute redaction", () => {
    const ORDER_ID = "3f2a1c7e-9b1d-4c2a-8e2f-1a2b3c4d5e6f";

    it("masks credential attributes on a ctx.trace span by default", async () => {
        expect.assertions(1);

        const { recorded, trace } = setup();

        await trace(
            "charge",
            (_span, handle) => {
                handle.setAttribute("stripeSecretKey", "sk_live_x");
            },
            { accessToken: "tok", id: 7, "order.id": ORDER_ID, plan: "pro", tokenCount: 42, url: "https://api.example.com/v1" },
        );

        // Only credentials are masked: ids and urls are what a trace is read by,
        // and the request log's PII rules would erase them.
        expect(recorded[0]!.attributes).toStrictEqual({
            accessToken: "<REDACTED>",
            id: 7,
            "order.id": ORDER_ID,
            plan: "pro",
            stripeSecretKey: "<REDACTED>",
            tokenCount: 42,
            url: "https://api.example.com/v1",
        });
    });

    it("keeps raw attributes when captureRaw is true", async () => {
        expect.assertions(1);

        const { recorded, trace } = setup({ captureRaw: true });

        await trace("charge", () => undefined, { accessToken: "tok" });

        expect(recorded[0]!.attributes).toStrictEqual({ accessToken: "tok" });
    });

    it("masks credential attributes a ctx.span wide event wrote onto the dispatch span", () => {
        expect.assertions(1);

        const collector = createSpanCollector({ spanId: "span000000000001", traceId: anchor.traceId });

        collector.handle.setAttributes({ plan: "pro", refreshToken: "rt-1" });

        const span = dispatchRootSpan({
            anchor,
            collected: collector.collected,
            durationMs: 1,
            failure: undefined,
            functionPath: "messages:list",
            shardKey: undefined,
            startTs: 0,
            userId: undefined,
        });

        expect(span.attributes).toStrictEqual({ plan: "pro", refreshToken: "<REDACTED>" });
    });
});

describe("ctx.trace start-attribute bound", () => {
    // The other bypass: start attributes were spread into the recorded span
    // uncapped, so `ctx.trace(name, fn, req.body)` shipped whatever the client
    // sent — a high-cardinality bag is what destroys a collector's aggregates,
    // and the cap only ever covered the post-hoc writers.
    it("bounds the start attributes a ctx.trace span records", async () => {
        expect.assertions(3);

        const { recorded, trace } = setup();

        await trace("scan", () => undefined, Object.fromEntries(Array.from({ length: 500 }, (_, index) => [`row.${String(index)}`, "done"])));

        expect(Object.keys(recorded[0]!.attributes!)).toHaveLength(128);
        expect(recorded[0]!.attributes!["row.0"]).toBe("done");
        expect(recorded[0]!.attributes!["row.499"]).toBeUndefined();
    });

    it("lets a post-hoc write win on a key the start bag already claimed", async () => {
        expect.assertions(1);

        const { recorded, trace } = setup();

        await trace(
            "scan",
            (_span, handle) => {
                handle.setAttribute("status", "settled");
            },
            { status: "pending" },
        );

        expect(recorded[0]!.attributes!["status"]).toBe("settled");
    });
});

describe("createSpanCollector attribute bound", () => {
    it("keeps the first 128 attribute keys and drops the rest", () => {
        expect.assertions(3);

        const { collected, handle } = createSpanCollector({ spanId: "span0000span0000", traceId: anchor.traceId });

        // The `addEvent`/`addLink` failure through the other door: a loop stamping
        // one attribute per row builds an unbounded bag inside the request and then
        // tries to ship it to OTLP.
        for (let index = 0; index < 500; index += 1) {
            handle.setAttribute(`row.${String(index)}`, "done");
        }

        expect(Object.keys(collected.attributes)).toHaveLength(128);
        expect(collected.attributes["row.0"]).toBe("done");
        expect(collected.attributes["row.499"]).toBeUndefined();
    });

    // The per-item bags on `addEvent`/`addLink` used to skip the bound entirely:
    // a handler that forwards a request body as event attributes could mint
    // unbounded keys through a door the "shared by all three writers" claim did
    // not actually cover.
    it("bounds the per-item attribute bag on addEvent and addLink", () => {
        expect.assertions(4);

        const { collected, handle } = createSpanCollector({ spanId: "span0000span0000", traceId: anchor.traceId });
        const bag = Object.fromEntries(Array.from({ length: 500 }, (_, index) => [`row.${String(index)}`, "done"]));

        handle.addEvent("rows.scanned", bag);
        handle.addLink({ attributes: bag, spanId: "span1111span1111", traceId: anchor.traceId });

        expect(Object.keys(collected.events[0]!.attributes!)).toHaveLength(128);
        expect(collected.events[0]!.attributes!["row.0"]).toBe("done");
        expect(Object.keys(collected.links[0]!.attributes!)).toHaveLength(128);
        expect(collected.links[0]!.attributes!["row.499"]).toBeUndefined();
    });

    it("still updates a key already in the bag once full", () => {
        expect.assertions(2);

        const { collected, handle } = createSpanCollector({ spanId: "span0000span0000", traceId: anchor.traceId });

        handle.setAttribute("status", "pending");

        for (let index = 0; index < 500; index += 1) {
            handle.setAttribute(`row.${String(index)}`, "done");
        }

        handle.setAttributes({ overflow: "dropped", status: "settled" });

        expect(collected.attributes["status"]).toBe("settled");
        expect(collected.attributes["overflow"]).toBeUndefined();
    });
});

describe("every telemetry sink drops URL query strings and masks credential attributes", () => {
    // eslint-disable-next-line no-secrets/no-secrets -- a fabricated credential-bearing fixture, not a secret
    const SIGNED = "https://api.example.test/cb?access_token=abc123&sig=deadbeef&X-Amz-Signature=cafe";
    const LEAKS = /abc123|deadbeef|cafe/;

    it("scrubs the URL in a ctx.trace span's error", async () => {
        expect.assertions(2);

        const { recorded, trace } = setup();

        await expect(
            trace("call", () => {
                throw new Error(`upstream failed: ${SIGNED}`);
            }),
        ).rejects.toThrow("upstream failed");
        expect(recorded[0]?.error?.message).not.toMatch(LEAKS);
    });

    it("scrubs the URL in a recorded exception and in the dispatch root span's error", () => {
        expect.assertions(2);

        const collector = createSpanCollector({ spanId: "span000000000001", traceId: anchor.traceId });

        collector.handle.recordException(new Error(`upstream failed: ${SIGNED}`));

        const root = dispatchRootSpan({
            anchor,
            durationMs: 1,
            failure: { thrown: new Error(`upstream failed: ${SIGNED}`) },
            functionPath: "messages:list",
            shardKey: undefined,
            startTs: 0,
            userId: undefined,
        });

        expect(JSON.stringify(collector.collected.events)).not.toMatch(LEAKS);
        expect(root.error?.message).not.toMatch(LEAKS);
    });

    it("masks credential attributes on span events and links", () => {
        expect.assertions(2);

        const collector = createSpanCollector({ spanId: "span000000000001", traceId: anchor.traceId });

        collector.handle.addEvent("retry", { attempt: 2, authorization: "Bearer abc.def" });
        collector.handle.addLink({ attributes: { apiKey: "k-1", kind: "follows" }, spanId: "span000000000002", traceId: anchor.traceId });

        expect(collector.collected.events[0]?.attributes).toStrictEqual({ attempt: 2, authorization: "<REDACTED>" });
        expect(collector.collected.links[0]?.attributes).toStrictEqual({ apiKey: "<REDACTED>", kind: "follows" });
    });

    it("masks credential attributes on a metric", () => {
        expect.assertions(1);

        const recorded: MetricEvent[] = [];
        const metrics = createMetrics({
            functionPath: "messages:send",
            record: (event) => {
                recorded.push(event);
            },
            shardKey: undefined,
        });

        metrics.count("notify.send", 1, { channel: "email", sessionId: "s-1" });

        expect(recorded[0]?.attributes).toStrictEqual({ channel: "email", sessionId: "<REDACTED>" });
    });
});

describe("an Error in span and metric attributes", () => {
    const failure = (): Error => new Error("charge failed", { cause: new Error("card declined") });

    it("writes Name: message without a stack outside captureRaw, on every span attribute door", async () => {
        expect.assertions(4);

        const { recorded, trace } = setup();
        const { collected, handle } = createSpanCollector({ spanId: "span0000span0000", traceId: anchor.traceId });

        await trace("charge", () => undefined, { err: failure() });
        handle.setAttribute("err", failure());
        handle.setAttributes({ nested: { err: failure() } });
        handle.addEvent("retry", { err: failure() });

        expect(recorded[0]?.attributes?.["err"]).toBe("Error: charge failed");
        expect(collected.attributes["err"]).toBe("Error: charge failed");
        expect(collected.attributes["nested"]).toBe('{"err":"Error: charge failed"}');
        expect(collected.events[0]?.attributes?.["err"]).toBe("Error: charge failed");
    });

    it("keeps the stack and cause under captureRaw", async () => {
        expect.assertions(3);

        const { recorded, trace } = setup({ captureRaw: true });

        await trace("charge", () => undefined, { err: failure() });

        const logged = JSON.parse(String(recorded[0]?.attributes?.["err"])) as { cause: { message: string }; stack: string };

        expect(logged.stack).toContain("charge failed");
        expect(logged.cause.message).toBe("card declined");
        expect(String(recorded[0]?.attributes?.["err"])).toContain("at ");
    });

    it("writes Name: message on a metric attribute", () => {
        expect.assertions(1);

        const recorded: MetricEvent[] = [];
        const metrics = createMetrics({
            functionPath: "orders:place",
            record: (event) => {
                recorded.push(event);
            },
            shardKey: undefined,
        });

        metrics.count("charge.failed", 1, { err: failure() });

        expect(recorded[0]?.attributes?.["err"]).toBe("Error: charge failed");
    });
});
