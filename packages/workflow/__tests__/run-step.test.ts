import { createDispatchRunner } from "@lunora/dispatch";
import { LunoraError } from "@lunora/errors";
import { v, ValidationError } from "@lunora/values";
import { describe, expect, it, vi } from "vitest";

import { defineStep } from "../src/define-step";
import type { NativeNonRetryableErrorConstructor } from "../src/errors";
import { isNonRetryableError, NonRetryableError } from "../src/errors";
import { createRunStep } from "../src/run-step";
import type {
    RunFunctionOptions,
    WorkflowLogger,
    WorkflowRunFunction,
    WorkflowStepConfigLike,
    WorkflowStepContextLike,
    WorkflowStepLike,
    WorkflowStepRollbackOptionsLike,
} from "../src/types";

const noopLog: WorkflowLogger = { debug: () => {}, error: () => {}, info: () => {}, warn: () => {} };

interface DoCall {
    config?: WorkflowStepConfigLike;
    name: string;
    rollback?: WorkflowStepRollbackOptionsLike;
}

/** A fake native step that runs the callback and records the config + rollback options per `do`. */
const makeFakeStep = (contextOverride?: Partial<WorkflowStepContextLike>) => {
    const calls: DoCall[] = [];
    const step = {
        do: (name: string, a: unknown, b?: unknown, c?: unknown) => {
            const hasConfig = typeof a !== "function";
            const config = hasConfig ? (a as WorkflowStepConfigLike) : undefined;
            const callback = (hasConfig ? b : a) as (context: WorkflowStepContextLike) => Promise<unknown>;
            const rollback = (hasConfig ? c : b) as WorkflowStepRollbackOptionsLike | undefined;

            calls.push({ config, name, rollback });

            return callback({ attempt: 1, config: config ?? {}, step: { count: 1, name }, ...contextOverride });
        },
        sleep: vi.fn<(name: string, duration: number | string) => Promise<void>>(),
        sleepUntil: vi.fn<(name: string, timestamp: Date | number) => Promise<void>>(),
        waitForEvent: vi.fn<(name: string, options: { timeout?: number | string; type: string }) => Promise<{ payload: Readonly<unknown>; type: string }>>(),
    } as unknown as WorkflowStepLike;

    return { calls, step };
};

const make = (overrides?: { nonRetryableErrorClass?: NativeNonRetryableErrorConstructor; step?: ReturnType<typeof makeFakeStep> }) => {
    const fake = overrides?.step ?? makeFakeStep();
    const run = vi.fn<WorkflowRunFunction>(async () => undefined);
    const runStep = createRunStep({
        env: { BUCKET: "bucket" },
        dedupNamespace: "orderPipeline/inst-1",
        log: noopLog,
        nonRetryableErrorClass: overrides?.nonRetryableErrorClass,
        run,
        step: fake.step,
    });

    return { calls: fake.calls, run, runStep };
};

/**
 * Produce a real dispatch failure through `@lunora/dispatch`'s own error path
 * (rather than hand-constructing a `LunoraError`) so it carries the same
 * dispatch-origin brand a genuine `ctx.run` failure would — the thing
 * `isDeterministicDispatchFailure` now checks in addition to `status`.
 */
const realDispatchFailure = async (status: number, code: string, message: string): Promise<unknown> =>
    createDispatchRunner({
        env: { LUNORA_ADMIN_TOKEN: "tok", LUNORA_ORIGIN_URL: "https://app.example.com" },
        fetchImpl: async () => Response.json({ error: { code, message } }, { status }),
        label: "@lunora/workflow",
    })({ __lunoraRef: "flaky" }).then(
        () => undefined,
        (error: unknown) => error,
    );

describe("createRunStep", () => {
    it("validates args, runs the body, and returns the result", async () => {
        expect.assertions(2);

        const { calls, runStep } = make();
        const greet = defineStep("greet", {
            args: { name: v.string() },
            handler: async (_ctx, { name }) => `hello ${name}`,
        });

        await expect(runStep(greet, { name: "ada" })).resolves.toBe("hello ada");
        expect(calls[0]?.name).toBe("greet");
    });

    it("takes the args schema's input and hands the body its output", async () => {
        expect.assertions(1);

        // Defaults `draft`: the caller may omit it, the body always gets it.
        const draftSchema = {
            "~standard": {
                types: undefined as unknown as { input: { draft?: boolean; title: string }; output: { draft: boolean; title: string } },
                validate: (value: unknown) => {
                    return { value: { draft: false, ...(value as { draft?: boolean; title: string }) } };
                },
                vendor: "test",
                version: 1 as const,
            },
        };
        const { runStep } = make();
        const publish = defineStep("publish", {
            args: { post: v.object({ body: v.from(draftSchema) }) },
            handler: async (_ctx, { post }) => post.body.draft,
        });

        // Compiles only because `runStep` takes the input: `draft` is omitted.
        await expect(runStep(publish, { post: { body: { title: "hi" } } })).resolves.toBe(false);
    });

    it("rejects invalid args with a field-prefixed ValidationError before the body runs", async () => {
        expect.assertions(3);

        const { runStep } = make();
        const body = vi.fn<() => Promise<string>>(async () => "ok");
        const greet = defineStep("greet", { args: { name: v.string() }, handler: body });

        await expect(runStep(greet, { name: 123 as unknown as string })).rejects.toThrow(ValidationError);
        await expect(runStep(greet, { name: 123 as unknown as string })).rejects.toThrow(/step args\.name:/);
        expect(body).not.toHaveBeenCalled();
    });

    it("fails a `returns` mismatch as a non-retryable error (deterministic — retrying is pointless)", async () => {
        // A result-validation failure is deterministic: the body produced the same
        // bad output, so re-running it would fail `returns.parse` identically every
        // attempt. We therefore convert it to a (native, when available)
        // NonRetryableError so the instance fails fast instead of burning retries.
        expect.assertions(4);

        class FakeNative extends Error {
            public constructor(message: string, _name?: string) {
                super(message);
                this.name = "NonRetryableError";
            }
        }
        const { runStep } = make({ nonRetryableErrorClass: FakeNative });
        const liar = defineStep("liar", {
            args: {},
            handler: async () => ({ ok: "not-a-boolean" }) as unknown as { ok: boolean },
            returns: v.object({ ok: v.boolean() }),
        });

        const error = await runStep(liar, {}).then(
            () => undefined,
            (error_: unknown) => error_,
        );

        expect(error).toBeInstanceOf(FakeNative);
        // It must NOT surface as a (retryable) ValidationError.
        expect(error).not.toBeInstanceOf(ValidationError);
        expect((error as Error).message).toMatch(/returns validation failed/);
        // The original ValidationError is preserved as the cause for diagnostics.
        expect((error as Error).cause).toBeInstanceOf(ValidationError);
    });

    it("surfaces a portable NonRetryableError for a `returns` mismatch in Node (no native constructor)", async () => {
        expect.assertions(2);

        const { runStep } = make();
        const liar = defineStep("liar", {
            args: {},
            handler: async () => ({ ok: "not-a-boolean" }) as unknown as { ok: boolean },
            returns: v.object({ ok: v.boolean() }),
        });

        const error = await runStep(liar, {}).then(
            () => undefined,
            (error_: unknown) => error_,
        );

        expect(isNonRetryableError(error)).toBe(true);
        expect((error as Error).cause).toBeInstanceOf(ValidationError);
    });

    it("keeps a step-body throw retryable (rethrows it unchanged, not wrapped non-retryable)", async () => {
        // A body throw may be transient (network blip, contended write) — it must
        // stay retryable, so it is rethrown as-is and never wrapped into a
        // NonRetryableError. (Only post-execution returns-validation is fatal.)
        expect.assertions(2);

        class FakeNative extends Error {
            public constructor(message: string, _name?: string) {
                super(message);
                this.name = "NonRetryableError";
            }
        }
        const { runStep } = make({ nonRetryableErrorClass: FakeNative });
        const transient = new Error("transient upstream failure");
        const flaky = defineStep("flaky", {
            args: {},
            handler: async () => {
                throw transient;
            },
        });

        const error = await runStep(flaky, {}).then(
            () => undefined,
            (error_: unknown) => error_,
        );

        expect(error).toBe(transient);
        expect(isNonRetryableError(error)).toBe(false);
    });

    it("converts a deterministic dispatch failure (status 400) to a non-retryable error, portable and native", async () => {
        // A `ctx.run` dispatch that failed with a deterministic status (the
        // dispatched function's own validation, say) fails identically on every
        // retry — the step must fail fast instead of burning its retry budget
        // re-running the handler's side effects.
        expect.assertions(4);

        const dispatchFailure = await realDispatchFailure(400, "VALIDATION_ERROR", "bad args");
        const flaky = defineStep("flaky", {
            args: {},
            handler: async () => {
                throw dispatchFailure;
            },
        });

        // Portable (no native constructor injected — Node test doubles).
        const { runStep: portableRunStep } = make();
        const portableError = await portableRunStep(flaky, {}).then(
            () => undefined,
            (error_: unknown) => error_,
        );

        expect(isNonRetryableError(portableError)).toBe(true);
        expect((portableError as Error).cause).toBe(dispatchFailure);

        // Native (constructor injected — mirrors the `src/do` boundary).
        class FakeNative extends Error {
            public constructor(message: string, _name?: string) {
                super(message);
                this.name = "NonRetryableError";
            }
        }
        const { runStep: nativeRunStep } = make({ nonRetryableErrorClass: FakeNative });
        const nativeError = await nativeRunStep(flaky, {}).then(
            () => undefined,
            (error_: unknown) => error_,
        );

        expect(nativeError).toBeInstanceOf(FakeNative);
        expect((nativeError as Error).message).toBe("bad args");
    });

    it("keeps a Lunora-shaped 404 that did NOT come from a dispatch retryable — rethrown unchanged", async () => {
        // Same allowlisted status (404) as a deterministic dispatch failure, but
        // this is a plain `LunoraError` a step body threw directly (e.g. a
        // genuine storage lookup miss) — it never carries the dispatch-origin
        // brand, so it must stay retryable rather than being misclassified as a
        // dispatch failure just because the status matches.
        expect.assertions(2);

        const notFound = new LunoraError("STORAGE_OBJECT_NOT_FOUND", "object missing", { status: 404 });
        const flakyNotFound = defineStep("flakyNotFound", {
            args: {},
            handler: async () => {
                throw notFound;
            },
        });

        const { runStep } = make();
        const error = await runStep(flakyNotFound, {}).then(
            () => undefined,
            (error_: unknown) => error_,
        );

        expect(error).toBe(notFound);
        expect(isNonRetryableError(error)).toBe(false);
    });

    it("keeps a 429 (rate limit) and a 500 dispatch failure retryable — rethrown unchanged", async () => {
        expect.assertions(2);

        const rateLimited = new LunoraError("TOO_MANY_REQUESTS", "slow down", { status: 429 });
        const flakyRateLimited = defineStep("flakyRateLimited", {
            args: {},
            handler: async () => {
                throw rateLimited;
            },
        });

        const { runStep: runStepA } = make();

        await expect(runStepA(flakyRateLimited, {})).rejects.toBe(rateLimited);

        const upstream500 = new LunoraError("INTERNAL", "upstream blew up", { status: 500 });
        const flaky500 = defineStep("flaky500", {
            args: {},
            handler: async () => {
                throw upstream500;
            },
        });

        const { runStep: runStepB } = make();

        await expect(runStepB(flaky500, {})).rejects.toBe(upstream500);
    });

    it("exposes attempt / env / run on the step context", async () => {
        expect.assertions(5);

        const fake = makeFakeStep({ attempt: 3 });
        const { run, runStep } = make({ step: fake });
        const probe = defineStep("probe", {
            args: {},
            handler: async (ctx) => {
                expect(ctx.attempt).toBe(3);
                expect(ctx.env).toEqual({ BUCKET: "bucket" });
                expect(ctx.step.name).toBe("probe");

                // `ctx.run` is the dedup-pinned wrapper, not the bare runner —
                // it delegates each call with this step's replay-dedup id.
                await ctx.run({ __lunoraRef: "a:b" });

                expect(run).toHaveBeenCalledWith({ __lunoraRef: "a:b" }, undefined, { dedupId: "orderPipeline/inst-1#step0.1" });

                return "done";
            },
        });

        await expect(runStep(probe, {})).resolves.toBe("done");
    });

    it("passes the step's config to native do, and lets a per-call override win", async () => {
        expect.assertions(2);

        const { calls, runStep } = make();
        const step = defineStep("cfg", { args: {}, config: { retries: { limit: 2 } }, handler: async () => 1 });

        await runStep(step, {});

        expect(calls[0]?.config).toEqual({ retries: { limit: 2 } });

        await runStep(step, {}, { config: { timeout: "10 seconds" } });

        expect(calls[1]?.config).toEqual({ timeout: "10 seconds" });
    });

    it("forwards a rollback handler to native do and maps its context", async () => {
        expect.assertions(4);

        const { calls, runStep } = make();
        const rollback = vi.fn<(context: unknown) => Promise<undefined>>(async (_context: unknown) => undefined);
        const publish = defineStep("publish", {
            args: { key: v.string() },
            handler: async () => "published",
            rollback,
            rollbackConfig: { retries: { limit: 1 } },
        });

        await runStep(publish, { key: "k1" });

        const options = calls[0]?.rollback;

        expect(options).toBeDefined();
        expect(options?.rollbackConfig).toEqual({ retries: { limit: 1 } });

        const failure = new Error("later step failed");

        await options?.rollback?.({
            ctx: { attempt: 1, config: {}, step: { count: 1, name: "publish" } },
            error: failure,
            output: "published",
            stepName: "publish",
        });

        expect(rollback).toHaveBeenCalledTimes(1);
        expect(rollback.mock.calls[0]?.[0]).toEqual({
            args: { key: "k1" },
            env: { BUCKET: "bucket" },
            error: failure,
            log: noopLog,
            output: "published",
            // The dedup-pinned wrapper over `run`, not the runner itself — its own
            // ids are pinned by the "pins the rollback's own ids" case below.
            run: expect.any(Function),
        });
    });

    it("omits rollback options when the step declares no rollback", async () => {
        expect.assertions(1);

        const { calls, runStep } = make();
        const step = defineStep("plain", { args: {}, handler: async () => 1 });

        await runStep(step, {});

        expect(calls[0]?.rollback).toBeUndefined();
    });

    it("converts a portable NonRetryableError to the native one when a constructor is injected", async () => {
        expect.assertions(1);

        class FakeNative extends Error {
            public constructor(message: string, _name?: string) {
                super(message);
            }
        }
        const { runStep } = make({ nonRetryableErrorClass: FakeNative });
        const step = defineStep("boom", {
            args: {},
            handler: async () => {
                throw new NonRetryableError("fatal");
            },
        });

        await expect(runStep(step, {})).rejects.toThrow(FakeNative);
    });

    it("rethrows a portable NonRetryableError unchanged in Node (no native constructor)", async () => {
        expect.assertions(1);

        const { runStep } = make();
        const portable = new NonRetryableError("fatal");
        const step = defineStep("boom", {
            args: {},
            handler: async () => {
                throw portable;
            },
        });

        await expect(runStep(step, {})).rejects.toBe(portable);
    });
});

describe("durable step names", () => {
    it("runs one StepDefinition repeatedly, and honors a per-call `name` override", async () => {
        expect.assertions(4);

        // Cloudflare keys a durable step by (name, type, occurrence) — `step.count`
        // is "how many times step.do has been called with this name in the current
        // run" — so a loop reusing one step name is a supported pattern and each
        // occurrence caches independently. `name` is an opt-in override for callers
        // who want distinct, addressable step names (e.g. for `instance.restart`).
        const { calls, runStep } = make();
        const greet = defineStep("greet", {
            args: { name: v.string() },
            handler: async (_ctx, { name }) => `hello ${name}`,
        });

        await expect(runStep(greet, { name: "ada" })).resolves.toBe("hello ada");
        await expect(runStep(greet, { name: "bob" })).resolves.toBe("hello bob");
        await expect(runStep(greet, { name: "cy" }, { name: "greet:2" })).resolves.toBe("hello cy");
        expect(calls.map((call) => call.name)).toStrictEqual(["greet", "greet", "greet:2"]);
    });

    it("rejects a reserved framework name from either the override or the definition, without dispatching", async () => {
        expect.assertions(3);

        const { calls, runStep } = make();
        const greet = defineStep("greet", { args: {}, handler: async () => "ok" });
        // The resolved name is checked, so omitting the override does not slip past.
        const reserved = defineStep("lunora:spawn:x", { args: {}, handler: async () => "ok" });

        // `lunora:*` is the fan-out protocol's own durable-step namespace.
        await expect(runStep(greet, {}, { name: "lunora:spawn:x" })).rejects.toThrow(/reserved/);
        await expect(runStep(reserved, {})).rejects.toThrow(/reserved/);
        expect(calls).toStrictEqual([]);
    });
});

/**
 * A fake native step that re-invokes the callback `attempts` times, the way
 * Cloudflare retries a failing step body IN PLACE — the workflow body is not
 * replayed between attempts. Returns the last attempt's result.
 */
const makeRetryingStep = (attempts: number): WorkflowStepLike =>
    ({
        do: async (name: string, a: unknown, b?: unknown) => {
            const callback = (typeof a === "function" ? a : b) as (context: WorkflowStepContextLike) => Promise<unknown>;
            let last: unknown;

            for (let attempt = 1; attempt <= attempts; attempt += 1) {
                // eslint-disable-next-line no-await-in-loop -- attempts are sequential by definition
                last = await callback({ attempt, config: {}, step: { count: 1, name } });
            }

            return last;
        },
        sleep: vi.fn<(name: string, duration: number | string) => Promise<void>>(),
        sleepUntil: vi.fn<(name: string, timestamp: Date | number) => Promise<void>>(),
        waitForEvent: vi.fn<(name: string, options: { timeout?: number | string; type: string }) => Promise<{ payload: Readonly<unknown>; type: string }>>(),
    }) as unknown as WorkflowStepLike;

/** The `dedupId` each recorded `ctx.run` call carried, in call order. */
const dedupIds = (run: ReturnType<typeof vi.fn>): (string | undefined)[] =>
    (run.mock.calls as unknown as [unknown, unknown, RunFunctionOptions | undefined][]).map((call) => call[2]?.dedupId);

describe("createRunStep — replay-dedup ids", () => {
    it("re-issues the same dedup id on a retried attempt, so the mutation applies once", async () => {
        expect.assertions(1);

        // The shard dedups a dispatch on `(identity, mutationId)`, and every
        // server-initiated dispatch shares the one `"system:"` identity — so this
        // id is the only thing standing between a retried step body and a second
        // charge.
        const run = vi.fn<WorkflowRunFunction>(async () => undefined);
        const runStep = createRunStep({ dedupNamespace: "orderPipeline/inst-1", env: {}, log: noopLog, run, step: makeRetryingStep(2) });
        const charge = defineStep("charge", {
            args: {},
            handler: async (context) => {
                await context.run({ __lunoraRef: "payments:charge" });

                return "ok";
            },
        });

        await runStep(charge, {});

        expect(dedupIds(run)).toStrictEqual(["orderPipeline/inst-1#step0.1", "orderPipeline/inst-1#step0.1"]);
    });

    it("forwards a per-call timeoutMs to the runner alongside the pinned dedup id", async () => {
        expect.assertions(1);

        const run = vi.fn<WorkflowRunFunction>(async () => undefined);
        const runStep = createRunStep({ dedupNamespace: "orderPipeline/inst-1", env: {}, log: noopLog, run, step: makeRetryingStep(1) });
        const charge = defineStep("charge", {
            args: {},
            handler: async (context) => {
                await context.run({ __lunoraRef: "payments:charge" }, undefined, { timeoutMs: 5000 });

                return "ok";
            },
        });

        await runStep(charge, {});

        expect(run.mock.calls[0]?.[2]).toStrictEqual({ dedupId: "orderPipeline/inst-1#step0.1", timeoutMs: 5000 });
    });

    it("gives each step call, and each call inside it, a distinct id — including two calls of one step name", async () => {
        expect.assertions(1);

        // Two ids that collide are worse than none: the shard answers the second
        // call with the FIRST one's cached result and never executes it.
        const run = vi.fn<WorkflowRunFunction>(async () => undefined);
        const runStep = createRunStep({ dedupNamespace: "orderPipeline/inst-1", env: {}, log: noopLog, run, step: makeRetryingStep(1) });
        const charge = defineStep("charge", {
            args: {},
            handler: async (context) => {
                await context.run({ __lunoraRef: "payments:charge" });
                await context.run({ __lunoraRef: "payments:receipt" });

                return "ok";
            },
        });

        await runStep(charge, {});
        await runStep(charge, {});

        expect(dedupIds(run)).toStrictEqual([
            "orderPipeline/inst-1#step0.1",
            "orderPipeline/inst-1#step0.2",
            "orderPipeline/inst-1#step1.1",
            "orderPipeline/inst-1#step1.2",
        ]);
    });

    it("pins the rollback's own ids — stable across a retried rollback, distinct from the forward step", async () => {
        expect.assertions(1);

        // A rollback is a second durable replay with its own retry budget, so the
        // refund it issues needs the same treatment the forward call gets. It must
        // NOT reuse the forward call's id either, or the refund would dedup against
        // the charge and silently never run.
        const run = vi.fn<WorkflowRunFunction>(async () => undefined);
        const fake = makeFakeStep();
        const runStep = createRunStep({ dedupNamespace: "orderPipeline/inst-1", env: {}, log: noopLog, run, step: fake.step });
        const charge = defineStep("charge", {
            args: {},
            handler: async (context) => {
                await context.run({ __lunoraRef: "payments:charge" });

                return "ok";
            },
            rollback: async (context) => {
                await context.run({ __lunoraRef: "payments:refund" });
            },
        });

        await runStep(charge, {});

        const rollback = fake.calls[0]?.rollback?.rollback;
        const rollbackContext = (attempt: number) => {
            return {
                ctx: { attempt, config: {}, step: { count: 1, name: "charge" } },
                error: new Error("later step failed"),
                output: "ok",
                stepName: "charge",
            };
        };

        await rollback?.(rollbackContext(1));
        await rollback?.(rollbackContext(2));

        expect(dedupIds(run)).toStrictEqual(["orderPipeline/inst-1#step0.1", "orderPipeline/inst-1#step0rollback.1", "orderPipeline/inst-1#step0rollback.1"]);
    });
});
