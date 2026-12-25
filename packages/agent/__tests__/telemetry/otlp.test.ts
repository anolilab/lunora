import { estimateModelCost } from "@lunora/ai/create";
import { generateText, streamText } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { defineAgent } from "../../src/define-agent";
import { createAgentGenerate, createStreamGenerate } from "../../src/generate";
import type { OtlpTelemetryOptions } from "../../src/telemetry/otlp";
import { otlpTelemetry as createOtlpTelemetry } from "../../src/telemetry/otlp";
import type { GenerateResult } from "./model-fixtures";
import { drain, failedGenerateModel, failedStreamModel, generatingModel, reportedUsage, STOP, streamingModel, usageOf, withTelemetry } from "./model-fixtures";

/** A model the price table covers, so a cost assertion can fail rather than pass vacuously. */
const PRICED_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

/** Every integration the test built, so `flushAll` can export what each still buffers. */
const created: ReturnType<typeof createOtlpTelemetry>[] = [];

const otlpTelemetry = (options: OtlpTelemetryOptions): ReturnType<typeof createOtlpTelemetry> => {
    const telemetry = createOtlpTelemetry(options);

    created.push(telemetry);

    return telemetry;
};

/** Run `count` fake tool executions through the integration, each closing one span. */
const runTools = async (telemetry: ReturnType<typeof createOtlpTelemetry>, count: number): Promise<void> => {
    const runOne = async (_: unknown, index: number): Promise<unknown> => {
        const id = String(index);

        return telemetry.executeTool?.({
            callId: `c-${id}`,
            execute: () => Promise.resolve("v"),
            toolCall: { dynamic: true, input: {}, toolCallId: `tc-${id}`, toolName: "lookup", type: "tool-call" },
            toolCallId: `tc-${id}`,
        });
    };

    await Promise.all(Array.from({ length: count }, runOne));
};

/**
 * Flush every integration, as the agent loop does at run end. The stubbed `fetch`
 * records each POST synchronously, so the export is captured once this returns.
 * Callers first await the SDK promise that settles after the span's closing
 * callback — `generateText`, `stream.usage` / `finishReason`, the drained stream —
 * because a span still open at flush time is simply not in the export.
 */
const flushAll = (): void => {
    for (const telemetry of created.splice(0)) {
        telemetry.flush();
    }
};

interface CapturedPost {
    body: { resourceSpans: unknown[] };
    headers: Record<string, string>;
    url: string;
}

/** Stub the global `fetch`, recording each OTLP POST with its parsed JSON body. */
const captureFetch = (): CapturedPost[] => {
    const calls: CapturedPost[] = [];

    vi.stubGlobal(
        "fetch",
        vi.fn((url: string, init: { body: string; headers: Record<string, string>; method: string }) => {
            calls.push({ body: JSON.parse(init.body) as CapturedPost["body"], headers: init.headers, url });

            return Promise.resolve(new Response(null, { status: 200 }));
        }),
    );

    return calls;
};

/** One captured OTLP span. */
interface CapturedSpan {
    attributes: { key: string; value: Record<string, unknown> }[];
    endTimeUnixNano: string;
    name: string;
    startTimeUnixNano: string;
    status: { code: number };
    traceId: string;
}

/** The single span in a captured OTLP trace body. */
const spansOf = (post: CapturedPost): CapturedSpan[] => {
    const resource = post.body.resourceSpans[0] as { scopeSpans: { spans: unknown[] }[] };

    return (resource.scopeSpans[0]?.spans ?? []) as CapturedSpan[];
};

const spanOf = (post: CapturedPost): CapturedSpan => spansOf(post)[0] as CapturedSpan;

/** Read one attribute's scalar value off a span by key. */
const attribute = (span: CapturedSpan, key: string): unknown => {
    const found = span.attributes.find((entry) => entry.key === key);

    if (!found) {
        return undefined;
    }

    return Object.values(found.value)[0];
};

/**
 * A span's wall-clock duration in milliseconds, from the OTLP nanosecond stamps.
 * Subtracted as bigints: an epoch in nanoseconds is past 2^53, so `Number` would
 * round each stamp before the difference is taken.
 */
const durationMs = (span: CapturedSpan): number => Number(BigInt(span.endTimeUnixNano) - BigInt(span.startTimeUnixNano)) / 1e6;

// A fixed 32-hex trace id used to assert span grouping. Not a credential — the
// `no-secrets` heuristic just sees a high-entropy hex run.
// eslint-disable-next-line no-secrets/no-secrets -- fake test trace id, not a real secret
const FIXED_TRACE_ID = "0123456789abcdef0123456789abcdef";

describe(otlpTelemetry, () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("emits a language-model span with model + token attributes through generateText", async () => {
        const calls = captureFetch();

        const result = await generateText({
            model: generatingModel(),
            prompt: "hi",
            telemetry: withTelemetry(otlpTelemetry({ endpoint: "https://collector.test/", token: "ingest-key" })),
        });

        flushAll();

        expect(result.text).toBe("answer");
        expect(calls).toHaveLength(1);
        expect(calls[0]?.url).toBe("https://collector.test/v1/traces");
        expect(calls[0]?.headers.authorization).toBe("Bearer ingest-key");

        const span = spanOf(calls[0] as CapturedPost);

        expect(span.name).toBe("chat mock-model-id");
        expect(span.status.code).toBe(1);
        expect(attribute(span, "gen_ai.request.model")).toBe("mock-model-id");
        expect(attribute(span, "gen_ai.system")).toBe("mock-provider");
        // Usage is read off the SDK's NORMALIZED end event, not off the raw value
        // the provider call resolved with — a LanguageModelV4 provider reports
        // `{ inputTokens: { total } }`, which the flat reader saw as no usage at all.
        // OTLP encodes int64 as a decimal string (proto3 JSON).
        expect(attribute(span, "gen_ai.usage.input_tokens")).toBe("12");
        expect(attribute(span, "gen_ai.usage.output_tokens")).toBe("3");
    });

    it("measures a STREAMED call to the end of the stream, with its usage", async () => {
        // Only `Date` is faked: the model advances it 30 ms per delta, so a span
        // that runs to the end of the stream lasts exactly 3 x 30 ms.
        vi.useFakeTimers({ toFake: ["Date"] });
        onTestFinished(() => {
            vi.useRealTimers();
        });

        const calls = captureFetch();

        const stream = streamText({
            model: streamingModel({ chunks: 3, gapMs: 30 }),
            prompt: "hi",
            telemetry: withTelemetry(otlpTelemetry({ endpoint: "https://collector.test" })),
        });

        let text = "";

        for await (const delta of stream.textStream) {
            text += delta;
        }

        await stream.usage;
        flushAll();

        const span = spanOf(calls[0] as CapturedPost);

        expect(text).toBe("xxx");
        // `execute()` resolves the moment `doStream` returns, so a span closed
        // there measured ~1 ms of a ~100 ms call and reported no tokens at all.
        expect(durationMs(span)).toBe(3 * 30);
        expect(attribute(span, "gen_ai.usage.input_tokens")).toBe("12");
        expect(attribute(span, "gen_ai.usage.output_tokens")).toBe("3");
    });

    it("marks a stream that dies mid-way as failed", async () => {
        expect.assertions(3);

        const calls = captureFetch();

        const stream = streamText({
            model: streamingModel({ chunks: 3, failAfter: 1 }),
            prompt: "hi",
            telemetry: withTelemetry(otlpTelemetry({ endpoint: "https://collector.test" })),
        });

        // The error arrives as a stream part, so the text stream ends rather than
        // throwing; `finishReason` is what carries the failure.
        let drained = 0;

        for await (const delta of stream.textStream) {
            drained += delta.length;
        }

        expect(drained).toBeGreaterThan(0);

        await expect(stream.finishReason).resolves.toBe("error");

        flushAll();

        // The old shape reported status 1 for this: `execute()` had already
        // resolved successfully at first byte, so the failure never reached a span.
        expect(spanOf(calls[0] as CapturedPost).status.code).toBe(2);
    });

    it("marks the span errored when the provider call itself rejects", async () => {
        const calls = captureFetch();

        await expect(
            generateText({
                model: new MockLanguageModelV4({ doGenerate: () => Promise.reject(new Error("model down")) }),
                maxRetries: 0,
                prompt: "hi",
                telemetry: withTelemetry(otlpTelemetry({ endpoint: "https://collector.test" })),
            }),
        ).rejects.toThrow("model down");

        flushAll();

        expect(spanOf(calls[0] as CapturedPost).status.code).toBe(2);
    });

    it("meters the usage a non-streamed attempt was billed before it failed, on an errored span", async () => {
        const calls = captureFetch();
        const agent = defineAgent({ model: failedGenerateModel(), telemetry: withTelemetry(otlpTelemetry({ endpoint: "https://collector.test" })) });

        await expect(createAgentGenerate(agent, {})({ messages: [{ content: "hi", role: "user" }] })).rejects.toThrow("model finished with an error reason");

        flushAll();

        const span = spanOf(calls[0] as CapturedPost);

        expect(span.status.code).toBe(2);
        expect(attribute(span, "gen_ai.usage.input_tokens")).toBe("2");
        expect(attribute(span, "gen_ai.usage.output_tokens")).toBe("1");
        expect(attribute(span, "lunora.usage.status")).toBe("complete");
    });

    it("meters the usage a streamed attempt that fails in-band was billed, on an errored span", async () => {
        const calls = captureFetch();
        const agent = defineAgent({ model: failedStreamModel(), telemetry: withTelemetry(otlpTelemetry({ endpoint: "https://collector.test" })) });

        await expect(createStreamGenerate(agent, {})({ messages: [{ content: "hi", role: "user" }] }, () => undefined)).rejects.toThrow(
            "model finished with an error reason",
        );

        flushAll();

        const span = spanOf(calls[0] as CapturedPost);

        expect(span.status.code).toBe(2);
        expect(attribute(span, "gen_ai.usage.input_tokens")).toBe("2");
        expect(attribute(span, "gen_ai.usage.output_tokens")).toBe("1");
    });

    it("tags the generation span with gen_ai.conversation.id when a conversation id is set", async () => {
        const calls = captureFetch();

        await generateText({
            model: generatingModel(),
            prompt: "hi",
            telemetry: withTelemetry(otlpTelemetry({ conversationId: "thread-42", endpoint: "https://collector.test" })),
        });
        flushAll();

        expect(attribute(spanOf(calls[0] as CapturedPost), "gen_ai.conversation.id")).toBe("thread-42");
    });

    it("omits gen_ai.conversation.id when no conversation id is set", async () => {
        const calls = captureFetch();

        await generateText({ model: generatingModel(), prompt: "hi", telemetry: withTelemetry(otlpTelemetry({ endpoint: "https://collector.test" })) });
        flushAll();

        expect(attribute(spanOf(calls[0] as CapturedPost), "gen_ai.conversation.id")).toBeUndefined();
    });

    it("groups every span under a shared traceId when one is given", async () => {
        const calls = captureFetch();
        const telemetry = otlpTelemetry({ endpoint: "https://collector.test", traceId: FIXED_TRACE_ID });

        await generateText({ model: generatingModel(), prompt: "hi", telemetry: withTelemetry(telemetry) });
        await telemetry.executeTool?.({ callId: "c-1", execute: () => Promise.resolve("ok"), toolCallId: "tc-1" });
        flushAll();

        expect(calls.flatMap((post) => spansOf(post)).map((span) => span.traceId)).toStrictEqual([FIXED_TRACE_ID, FIXED_TRACE_ID]);
    });

    it("does not record the prompt unless recordInputs is set", async () => {
        const calls = captureFetch();

        await generateText({
            model: generatingModel(),
            prompt: "SENSITIVE",
            telemetry: withTelemetry(otlpTelemetry({ endpoint: "https://collector.test" })),
        });
        flushAll();

        expect(JSON.stringify(calls)).not.toContain("SENSITIVE");
        expect(attribute(spanOf(calls[0] as CapturedPost), "gen_ai.prompt")).toBeUndefined();
    });

    it("records the prompt as a serialized attribute when recordInputs is set", async () => {
        const calls = captureFetch();

        await generateText({
            model: generatingModel(),
            prompt: "hello",
            telemetry: withTelemetry(otlpTelemetry({ endpoint: "https://collector.test", recordInputs: true })),
        });
        flushAll();

        expect(attribute(spanOf(calls[0] as CapturedPost), "gen_ai.prompt")).toContain("hello");
    });

    it("attaches AI Gateway cost/cache/log-id from providerMetadata when present", async () => {
        const calls = captureFetch();

        await generateText({
            model: generatingModel({ providerMetadata: { gateway: { cached: false, cost: 0.000_123, logId: "aig-log-42" } } }),
            prompt: "hi",
            telemetry: withTelemetry(otlpTelemetry({ endpoint: "https://collector.test" })),
        });
        flushAll();

        const span = spanOf(calls[0] as CapturedPost);

        // Fractional USD cost is a double — encoded as a JSON number, not a string.
        expect(attribute(span, "gen_ai.usage.cost")).toBe(0.000_123);
        expect(attribute(span, "gen_ai.response.cached")).toBe(false);
        expect(attribute(span, "cf.aig.log_id")).toBe("aig-log-42");
    });

    it("derives cached + log-id from the gateway's cf-aig-* response headers", async () => {
        const calls = captureFetch();

        await generateText({
            model: generatingModel({ response: { headers: { "cf-aig-cache-status": "HIT", "cf-aig-log-id": "aig-log-7" } } }),
            prompt: "hi",
            telemetry: withTelemetry(otlpTelemetry({ endpoint: "https://collector.test" })),
        });
        flushAll();

        const span = spanOf(calls[0] as CapturedPost);

        // The headers ride the value `execute()` resolved with and nowhere else, so
        // this is what pins the wrapper's result being kept alongside the end event.
        expect(attribute(span, "gen_ai.response.cached")).toBe(true);
        expect(attribute(span, "cf.aig.log_id")).toBe("aig-log-7");
    });

    it("estimates the cost from token usage when no gateway reported one", async () => {
        const calls = captureFetch();

        await generateText({
            model: new MockLanguageModelV4({
                doGenerate: (): Promise<GenerateResult> =>
                    Promise.resolve({
                        content: [{ text: "answer", type: "text" }],
                        finishReason: STOP,
                        usage: usageOf(1_000_000, 0),
                        warnings: [],
                    }),
                modelId: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
            }),
            prompt: "hi",
            telemetry: withTelemetry(otlpTelemetry({ endpoint: "https://collector.test" })),
        });
        flushAll();

        const span = spanOf(calls[0] as CapturedPost);

        // Without this the chat/generation path — the one every agent runs — emitted
        // no cost at all unless an AI Gateway happened to report one.
        expect(attribute(span, "gen_ai.usage.cost")).toBeGreaterThan(0);
        // An estimate is never presented as a measurement.
        expect(attribute(span, "lunora.usage.cost.source")).toBe("estimated");
    });

    it("prefers a gateway-reported cost over the estimate and says so", async () => {
        const calls = captureFetch();

        await generateText({
            model: new MockLanguageModelV4({
                doGenerate: (): Promise<GenerateResult> =>
                    Promise.resolve({
                        content: [{ text: "answer", type: "text" }],
                        finishReason: STOP,
                        providerMetadata: { gateway: { cost: 0.5 } },
                        usage: usageOf(1_000_000, 0),
                        warnings: [],
                    }),
                modelId: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
            }),
            prompt: "hi",
            telemetry: withTelemetry(otlpTelemetry({ endpoint: "https://collector.test" })),
        });
        flushAll();

        const span = spanOf(calls[0] as CapturedPost);

        expect(attribute(span, "gen_ai.usage.cost")).toBe(0.5);
        expect(attribute(span, "lunora.usage.cost.source")).toBe("provider");
    });

    it("carries every reported usage bucket, each inside its total", async () => {
        const calls = captureFetch();

        await generateText({
            model: new MockLanguageModelV4({
                doGenerate: (): Promise<GenerateResult> =>
                    Promise.resolve({
                        content: [{ text: "answer", type: "text" }],
                        finishReason: STOP,
                        usage: reportedUsage({ input: 12, output: 3, cacheRead: 4, cacheWrite: 2, reasoning: 2 }),
                        warnings: [],
                    }),
                modelId: PRICED_MODEL,
            }),
            prompt: "hi",
            telemetry: withTelemetry(otlpTelemetry({ endpoint: "https://collector.test" })),
        });
        flushAll();

        const span = spanOf(calls[0] as CapturedPost);

        expect(attribute(span, "lunora.usage.status")).toBe("complete");
        expect(attribute(span, "gen_ai.usage.input_tokens")).toBe("12");
        expect(attribute(span, "gen_ai.usage.output_tokens")).toBe("3");
        expect(attribute(span, "gen_ai.usage.cache_read.input_tokens")).toBe("4");
        expect(attribute(span, "gen_ai.usage.cache_creation.input_tokens")).toBe("2");
        expect(attribute(span, "gen_ai.usage.reasoning.output_tokens")).toBe("2");
    });

    it("reports only the totals when no breakdown was reported, with no bucket attributes", async () => {
        const calls = captureFetch();

        await generateText({
            model: new MockLanguageModelV4({
                doGenerate: (): Promise<GenerateResult> =>
                    Promise.resolve({
                        content: [{ text: "answer", type: "text" }],
                        finishReason: STOP,
                        // The provider sends the breakdowns as explicit zeros, which the SDK keeps.
                        usage: usageOf(12, 3),
                        warnings: [],
                    }),
                modelId: PRICED_MODEL,
            }),
            prompt: "hi",
            telemetry: withTelemetry(otlpTelemetry({ endpoint: "https://collector.test" })),
        });
        flushAll();

        const span = spanOf(calls[0] as CapturedPost);

        expect(attribute(span, "lunora.usage.status")).toBe("complete");
        expect(attribute(span, "gen_ai.usage.input_tokens")).toBe("12");
        // A zero breakdown is absence, never a counted zero.
        expect(attribute(span, "gen_ai.usage.cache_read.input_tokens")).toBeUndefined();
        expect(attribute(span, "gen_ai.usage.cache_creation.input_tokens")).toBeUndefined();
        expect(attribute(span, "gen_ai.usage.reasoning.output_tokens")).toBeUndefined();
        expect(attribute(span, "lunora.usage.cost.source")).toBe("estimated");
    });

    it("does not estimate a cost from a partial report", async () => {
        const calls = captureFetch();

        await generateText({
            model: new MockLanguageModelV4({
                doGenerate: (): Promise<GenerateResult> =>
                    Promise.resolve({
                        content: [{ text: "answer", type: "text" }],
                        finishReason: STOP,
                        usage: reportedUsage({ input: 1_000_000 }),
                        warnings: [],
                    }),
                modelId: PRICED_MODEL,
            }),
            prompt: "hi",
            telemetry: withTelemetry(otlpTelemetry({ endpoint: "https://collector.test" })),
        });
        flushAll();

        const span = spanOf(calls[0] as CapturedPost);

        // Input only: the output side is unknown, so a price would understate the call.
        expect(attribute(span, "lunora.usage.status")).toBe("partial");
        expect(attribute(span, "gen_ai.usage.cost")).toBeUndefined();
        expect(attribute(span, "lunora.usage.cost.source")).toBeUndefined();
    });

    it("reports unavailable and no cost when the provider reported no usage", async () => {
        const calls = captureFetch();

        await generateText({
            model: new MockLanguageModelV4({
                doGenerate: (): Promise<GenerateResult> =>
                    Promise.resolve({ content: [{ text: "answer", type: "text" }], finishReason: STOP, usage: reportedUsage({}), warnings: [] }),
                modelId: PRICED_MODEL,
            }),
            prompt: "hi",
            telemetry: withTelemetry(otlpTelemetry({ endpoint: "https://collector.test" })),
        });
        flushAll();

        const span = spanOf(calls[0] as CapturedPost);

        expect(attribute(span, "lunora.usage.status")).toBe("unavailable");
        expect(attribute(span, "gen_ai.usage.cost")).toBeUndefined();
    });

    it("does not add reasoning into the output total when pricing", async () => {
        const calls = captureFetch();

        await generateText({
            model: new MockLanguageModelV4({
                doGenerate: (): Promise<GenerateResult> =>
                    Promise.resolve({
                        content: [{ text: "answer", type: "text" }],
                        finishReason: STOP,
                        usage: reportedUsage({ input: 1_000_000, output: 1_000_000, reasoning: 500_000 }),
                        warnings: [],
                    }),
                modelId: PRICED_MODEL,
            }),
            prompt: "hi",
            telemetry: withTelemetry(otlpTelemetry({ endpoint: "https://collector.test" })),
        });
        flushAll();

        const span = spanOf(calls[0] as CapturedPost);

        // Reasoning is a subset of the output total: priced once, inside the output rate.
        expect(attribute(span, "gen_ai.usage.cost")).toBe(estimateModelCost(PRICED_MODEL, { inputTokens: 1_000_000, outputTokens: 1_000_000 }));
    });

    it("emits no gateway attributes when the call did not route through a gateway", async () => {
        const calls = captureFetch();

        await generateText({ model: generatingModel(), prompt: "hi", telemetry: withTelemetry(otlpTelemetry({ endpoint: "https://collector.test" })) });
        flushAll();

        const span = spanOf(calls[0] as CapturedPost);

        expect(attribute(span, "gen_ai.response.cached")).toBeUndefined();
        expect(attribute(span, "cf.aig.log_id")).toBeUndefined();
    });

    it("emits a tool-execution span named from the tool", async () => {
        const calls = captureFetch();

        const result = await otlpTelemetry({ endpoint: "https://collector.test" }).executeTool?.({
            callId: "c-1",
            execute: () => Promise.resolve("tool-value"),
            toolCall: { dynamic: true, input: {}, toolCallId: "tc-1", toolName: "lookup", type: "tool-call" },
            toolCallId: "tc-1",
        });

        flushAll();

        expect(result).toBe("tool-value");

        const span = spanOf(calls[0] as CapturedPost);

        expect(span.name).toBe("execute_tool lookup");
        expect(attribute(span, "gen_ai.tool.name")).toBe("lookup");
    });

    it("exports N model + tool spans as ONE POST on flush", async () => {
        const calls = captureFetch();
        const telemetry = otlpTelemetry({ endpoint: "https://collector.test" });

        await Promise.all(
            Array.from({ length: 10 }, async () => generateText({ model: generatingModel(), prompt: "hi", telemetry: withTelemetry(telemetry) })),
        );

        await runTools(telemetry, 20);

        expect(calls).toHaveLength(0);

        telemetry.flush();

        expect(calls).toHaveLength(1);
        expect(spansOf(calls[0] as CapturedPost)).toHaveLength(30);
    });

    it("splits 120 spans into 50/50/20 exports", async () => {
        const calls = captureFetch();
        const telemetry = otlpTelemetry({ endpoint: "https://collector.test" });

        await runTools(telemetry, 120);

        telemetry.flush();

        expect(calls.map((post) => spansOf(post).length)).toStrictEqual([50, 50, 20]);
    });

    it("flush with an empty buffer sends nothing", () => {
        const calls = captureFetch();

        otlpTelemetry({ endpoint: "https://collector.test" }).flush();

        expect(calls).toHaveLength(0);
    });

    it("hands every flush promise to waitUntil", async () => {
        captureFetch();

        const waitUntil = vi.fn<(promise: Promise<unknown>) => void>();
        const telemetry = otlpTelemetry({ endpoint: "https://collector.test", waitUntil });

        await runTools(telemetry, 51);

        telemetry.flush();

        // 50-span threshold flush + the final flush of the remaining span.
        expect(waitUntil).toHaveBeenCalledTimes(2);
    });

    it("an abort in one run does not close a concurrent run's span on a SHARED integration", async () => {
        const calls = captureFetch();
        // The documented app-wired shape — `defineAgent({ telemetry: { integrations:
        // [otlpTelemetry(...)] } })` — evaluates once at module scope, so ONE
        // integration instance (and one in-flight map) is shared by every
        // concurrent agent run in the isolate.
        const shared = otlpTelemetry({ endpoint: "https://collector.test" });

        const abortController = new AbortController();
        const aborted = streamText({
            abortSignal: abortController.signal,
            model: streamingModel({ chunks: 20 }),
            prompt: "A",
            telemetry: withTelemetry(shared),
        });
        // The healthy call stays open until the sibling's abort has been handled,
        // so the abort always lands while it is in flight.
        const abortHandled = Promise.withResolvers<undefined>();
        const healthy = streamText({
            model: streamingModel({ chunks: 4, holdFinish: abortHandled.promise }),
            prompt: "B",
            telemetry: withTelemetry(shared),
        });

        await Promise.all([
            drain(aborted.textStream, (index) => {
                if (index === 2) {
                    abortController.abort();
                }
            }).finally(() => {
                // The SDK awaits `onAbort` before it closes the aborted stream.
                abortHandled.resolve(undefined);
            }),
            drain(healthy.textStream),
        ]);
        // The SDK awaits `onAbort` before it closes the aborted stream, so the drain
        // covers that run; the healthy call closes on its step end, which settles
        // before `finishReason` does.
        await healthy.finishReason;
        flushAll();

        const spans = calls.flatMap((post) => spansOf(post));
        const ok = spans.filter((span) => span.status.code === 1);
        const failed = spans.filter((span) => span.status.code === 2);

        // Closing every open call on abort reported the healthy run as aborted too
        // and dropped its real span — two failures, no success.
        expect(failed).toHaveLength(1);
        expect(ok).toHaveLength(1);
        // The surviving span is the healthy run's, with its real token usage.
        expect(attribute(ok[0] as CapturedSpan, "gen_ai.usage.input_tokens")).toBe("12");
    });
});

describe("a rejected OTLP export", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it("is reported once per rejection streak, naming the status and host but never the path", async () => {
        expect.assertions(5);

        const fetchMock = vi.fn<typeof fetch>(async () => new Response("", { status: 401 }));

        vi.stubGlobal("fetch", fetchMock);

        const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const collected: Promise<unknown>[] = [];
        const telemetry = otlpTelemetry({
            endpoint: "https://collector.test/secret-path",
            waitUntil: (promise) => {
                collected.push(promise);
            },
        });

        const exportOnce = async (): Promise<void> => {
            await runTools(telemetry, 1);
            telemetry.flush();
            await Promise.all(collected.splice(0));
        };

        await exportOnce();
        await exportOnce();

        const reports = errorSpy.mock.calls.map((call) => call.map(String).join(" "));

        expect(reports).toHaveLength(1);
        expect(reports[0]).toContain("401");
        expect(reports[0]).toContain("collector.test");
        expect(reports[0]).not.toContain("secret-path");

        // A successful export ends the streak, so the next rejection is reported again.
        fetchMock.mockResolvedValueOnce(new Response("", { status: 200 }));
        await exportOnce();
        await exportOnce();

        expect(errorSpy).toHaveBeenCalledTimes(2);
    });
});

describe("an OTLP export deadline", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("bounds each export so an unresponsive collector cannot hold the request open", async () => {
        expect.assertions(2);

        const fetchMock = vi.fn<typeof fetch>(async () => new Response(null, { status: 200 }));

        vi.stubGlobal("fetch", fetchMock);

        const collected: Promise<unknown>[] = [];
        const telemetry = otlpTelemetry({
            endpoint: "https://collector.test",
            waitUntil: (promise) => {
                collected.push(promise);
            },
        });

        await runTools(telemetry, 1);
        telemetry.flush();
        await Promise.all(collected);

        const init = fetchMock.mock.calls[0]![1]!;

        expect(init.signal).toBeInstanceOf(AbortSignal);
        expect(init.signal?.aborted).toBe(false);
    });
});
