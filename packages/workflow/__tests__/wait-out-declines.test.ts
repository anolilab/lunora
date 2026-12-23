import { LunoraError } from "@lunora/errors";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { defineStep } from "../src/define-step";
import { isNonRetryableError } from "../src/errors";
import { createWorkflowRunContext } from "../src/run-context";
import type { RunFunctionOptions, WorkflowEventLike, WorkflowStepConfigLike, WorkflowStepLike } from "../src/types";

const ENV = { LUNORA_ADMIN_TOKEN: "secret", LUNORA_ORIGIN_URL: "https://app.example.com" };
const EVENT: WorkflowEventLike<Record<string, never>> = { instanceId: "inst-1", payload: {}, timestamp: new Date(0), workflowName: "order-pipeline" };

/** The body a shard answers a re-delivery with while the id's first run is still going. */
const declined = (): Response =>
    Response.json({ error: { code: "DISPATCH_IN_PROGRESS", message: "already running" } }, { headers: { "x-lunora-dispatch-declined": "1" }, status: 409 });

/** A dispatch origin that declines the first `declines` calls, then serves the result. */
const origin = (declines: number) => {
    let remaining = declines;

    return vi.fn<typeof fetch>(async () => {
        if (remaining > 0) {
            remaining -= 1;

            return declined();
        }

        return Response.json({ result: "charged" });
    });
};

const runner = (fetchImpl: typeof fetch) =>
    createWorkflowRunContext({ env: ENV, event: EVENT, exportName: "orderPipeline", fetchImpl, step: {} as WorkflowStepLike }).run;

describe("ctx.run — a DISPATCH_IN_PROGRESS decline", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("re-dispatches the same id until the first run's result is served, instead of throwing into the retry budget", async () => {
        expect.assertions(3);

        const fetchImpl = origin(3);
        const pending = runner(fetchImpl)({ __lunoraRef: "orders:charge" });

        await vi.advanceTimersByTimeAsync(1000 + 2000 + 4000);

        await expect(pending).resolves.toBe("charged");
        // COUNT: three declines, one serve — and every dispatch carried the one pinned id.
        expect(fetchImpl).toHaveBeenCalledTimes(4);
        expect(new Set(fetchImpl.mock.calls.map((call) => (JSON.parse(call[1]?.body as string) as { id: string }).id))).toStrictEqual(
            new Set(["orderPipeline/inst-1@0#body.1"]),
        );
    });

    it("gives up after the claim ceiling and rethrows the decline to the engine's ordinary retry", async () => {
        expect.assertions(3);

        const fetchImpl = origin(Number.POSITIVE_INFINITY);
        const pending = runner(fetchImpl)({ __lunoraRef: "orders:charge" }).catch((error: unknown) => error);

        await vi.advanceTimersByTimeAsync(15 * 60_000);

        const error = await pending;

        // Still a decline, never "done": the engine retries the step as for any retryable failure.
        expect(error).toBeInstanceOf(LunoraError);
        expect(error).toMatchObject({ code: "DISPATCH_IN_PROGRESS", status: 409 });

        // Bounded: 1s doubling to 30s pauses across fifteen minutes is a few dozen re-checks, not a spin.
        const calls = fetchImpl.mock.calls.length;

        await vi.advanceTimersByTimeAsync(60 * 60_000);

        expect(fetchImpl).toHaveBeenCalledTimes(calls);
    });

    it("rethrows instead of dispatching again when a late pause overran the claim ceiling", async () => {
        expect.assertions(2);

        const fetchImpl = origin(Number.POSITIVE_INFINITY);
        const pending = runner(fetchImpl)({ __lunoraRef: "orders:charge" }).catch((error: unknown) => error);

        // The first dispatch is declined and a 1s pause starts. The wall clock then
        // jumps past the ceiling before that timer fires: a timer that resumes late.
        await vi.advanceTimersByTimeAsync(0);
        vi.setSystemTime(Date.now() + 16 * 60_000);
        await vi.advanceTimersByTimeAsync(1000);

        await expect(pending).resolves.toMatchObject({ code: "DISPATCH_IN_PROGRESS" });
        // COUNT: only the first dispatch; nothing was sent after the overrun.
        expect(fetchImpl).toHaveBeenCalledTimes(1);
    });

    describe("inside ctx.runStep", () => {
        /** A native step double that runs the callback once, handing it `config` the way the engine does. */
        const stepApi = {
            do: async (name: string, config: unknown, callback: unknown) =>
                (callback as (context: unknown) => Promise<unknown>)({ attempt: 1, config, step: { count: 1, name } }),
        } as unknown as WorkflowStepLike;

        const runCharge = (fetchImpl: typeof fetch, config: WorkflowStepConfigLike, runOptions?: RunFunctionOptions) =>
            createWorkflowRunContext({ env: ENV, event: EVENT, exportName: "orderPipeline", fetchImpl, step: stepApi }).runStep(
                defineStep("charge", { args: {}, handler: async (context) => context.run({ __lunoraRef: "orders:charge" }, undefined, runOptions) }),
                {},
                { config },
            );

        it.each([
            // The wait gives up 2s before the timeout, keeping 1s for a last dispatch: re-checks
            // at 0s, 1s and 3s.
            ["6 seconds", 6000, 3],
            [6000, 6000, 3],
            // Unset: Cloudflare's ten-minute default. Re-checks at 0s, 1s, 3s, 7s, 15s and 31s, every
            // 30s after that to 571s, and a last one cut short to 598s.
            [undefined, 600_000, 25],
        ])("ends the wait with the decline before a %s timeout", async (timeout, timeoutMs, dispatches) => {
            expect.assertions(3);

            const fetchImpl = origin(Number.POSITIVE_INFINITY);
            const pending = runCharge(fetchImpl, timeout === undefined ? {} : { timeout }).catch((error: unknown) => error);

            await vi.advanceTimersByTimeAsync(timeoutMs - 2000);

            await expect(pending).resolves.toMatchObject({ code: "DISPATCH_IN_PROGRESS" });
            // COUNT, and nothing after: the abandoned attempt does not keep dispatching.
            expect(fetchImpl).toHaveBeenCalledTimes(dispatches);

            await vi.advanceTimersByTimeAsync(60 * 60_000);

            expect(fetchImpl).toHaveBeenCalledTimes(dispatches);
        });

        /** A fetch that never answers; a real fetch rejects when its signal aborts. */
        const hangingUntilAborted = (signals: AbortSignal[], decline: number) => {
            let calls = 0;

            return vi.fn<typeof fetch>(async (_url, init) => {
                calls += 1;

                if (calls <= decline) {
                    return declined();
                }

                signals.push(init?.signal as AbortSignal);

                return new Promise<Response>((_resolve, reject) => {
                    init?.signal?.addEventListener("abort", () => {
                        reject(init.signal?.reason as Error);
                    });
                });
            });
        };

        it.each([2_147_483_648, Number.NaN, -1])("fails the step for good on timeoutMs %j, without dispatching", async (timeoutMs) => {
            expect.assertions(3);

            const fetchImpl = vi.fn<typeof fetch>();
            const error: unknown = await runCharge(fetchImpl, { timeout: "5 seconds" }, { timeoutMs }).catch((error_: unknown) => error_);

            // The same value fails every attempt, so the engine must not retry the step.
            expect(isNonRetryableError(error)).toBe(true);
            expect((error as Error).cause).toMatchObject({ code: "VALIDATION_ERROR" });
            expect(fetchImpl).not.toHaveBeenCalled();
        });

        it.each([[{ timeoutMs: 5000 }], [undefined]])(
            "leaves the first dispatch its requested or default timeout in a step too short to cap it (%j)",
            async (runOptions) => {
                expect.assertions(2);

                // A 1s step is already past its deadline (timeout minus the 2s margin), so a cap
                // would be 0ms and abort the dispatch at once.
                const signals: AbortSignal[] = [];
                const fetchImpl = vi.fn<typeof fetch>(async (_url, init) => {
                    signals.push(init?.signal as AbortSignal);

                    return new Promise<Response>((resolve) => {
                        setTimeout(() => {
                            resolve(Response.json({ result: "ok" }));
                        }, 500);
                    });
                });
                const pending = runCharge(fetchImpl, { timeout: "1 second" }, runOptions);

                await vi.advanceTimersByTimeAsync(500);

                expect(signals.map((signal) => signal.aborted)).toStrictEqual([false]);
                await expect(pending).resolves.toBeDefined();
            },
        );

        it("keeps the requested timeoutMs on the first dispatch, past the step deadline", async () => {
            expect.assertions(2);

            const signals: AbortSignal[] = [];
            // Deadline: 5s step timeout minus the 2s margin, so 3s. The Node host does not enforce step
            // timeouts, so capping here would abort a call the step would still have let finish.
            const pending = runCharge(hangingUntilAborted(signals, 0), { timeout: "5 seconds" }, { timeoutMs: 10_000 }).catch((error: unknown) => error);

            await vi.advanceTimersByTimeAsync(3000);

            expect(signals.map((signal) => signal.aborted)).toStrictEqual([false]);

            await vi.advanceTimersByTimeAsync(7000);

            expect(signals.map((signal) => signal.aborted)).toStrictEqual([true]);

            await pending;
        });

        it("keeps a requested timeoutMs shorter than the time left on a re-check after a decline", async () => {
            expect.assertions(2);

            const signals: AbortSignal[] = [];
            const pending = runCharge(hangingUntilAborted(signals, 1), { timeout: "60 seconds" }, { timeoutMs: 1500 }).catch((error: unknown) => error);

            // Declined at 0s, re-dispatched at 1s: the requested 1.5s ends it at 2.5s, not after the ~57s left.
            await vi.advanceTimersByTimeAsync(2499);

            expect(signals.map((signal) => signal.aborted)).toStrictEqual([false]);

            await vi.advanceTimersByTimeAsync(1);

            expect(signals.map((signal) => signal.aborted)).toStrictEqual([true]);

            await pending;
        });

        it("gives a re-check that may run the call no more timeoutMs than the attempt has left", async () => {
            expect.assertions(2);

            // Declines at +0s and +1s, then the claim is gone and the call runs:
            // with 3s of the 4s window left, that dispatch must not get its 30s.
            const signals: AbortSignal[] = [];
            let calls = 0;
            const fetchImpl = vi.fn<typeof fetch>(async (_url, init) => {
                calls += 1;

                if (calls <= 2) {
                    return declined();
                }

                signals.push(init?.signal as AbortSignal);

                // A real fetch rejects when its signal aborts.
                return new Promise<Response>((_resolve, reject) => {
                    init?.signal?.addEventListener("abort", () => {
                        reject(init.signal?.reason as Error);
                    });
                });
            });

            const pending = runCharge(fetchImpl, { timeout: "6 seconds" }).catch((error: unknown) => error);

            await vi.advanceTimersByTimeAsync(4000);

            expect(signals.map((signal) => signal.aborted)).toStrictEqual([true]);
            // Ended by the bounded dispatch timeout, a retryable failure — inside the attempt.
            await expect(pending).resolves.toMatchObject({ status: 503 });
        });
    });

    // The engine hands a rollback the FORWARD step's context: on the local
    // Workflows engine, `timeout: "1 hour"` with `rollbackConfig: { timeout:
    // "7 seconds" }` gave the rollback `ctx.config.timeout === "1 hour"`. So the
    // rollback's wait has to be bounded by `rollbackConfig`, not by `ctx.config`.
    describe("inside a rollback", () => {
        /**
         * Run a step whose body makes no call, then its rollback, which makes one —
         * handing the rollback the forward `config` the way the engine does.
         */
        const rollbackOf = async (fetchImpl: typeof fetch, forward: WorkflowStepConfigLike, rollbackConfig: WorkflowStepConfigLike): Promise<void> => {
            let rollback: ((context: unknown) => Promise<void>) | undefined;
            const stepApi = {
                do: async (name: string, config: unknown, callback: unknown, options?: { rollback?: (context: unknown) => Promise<void> }) => {
                    rollback = options?.rollback;

                    return (callback as (context: unknown) => Promise<unknown>)({ attempt: 1, config, step: { count: 1, name } });
                },
            } as unknown as WorkflowStepLike;

            await createWorkflowRunContext({ env: ENV, event: EVENT, exportName: "orderPipeline", fetchImpl, step: stepApi }).runStep(
                defineStep("charge", {
                    args: {},
                    handler: async () => "charged",
                    rollback: async (context) => {
                        await context.run({ __lunoraRef: "orders:refund" });
                    },
                    rollbackConfig,
                }),
                {},
                { config: forward },
            );

            await rollback?.({
                ctx: { attempt: 1, config: forward, step: { count: 1, name: "charge" } },
                error: new Error("later step"),
                output: "charged",
                stepName: "charge",
            });
        };

        it("ends the wait before the rollback's own timeout when the forward step's is longer", async () => {
            expect.assertions(2);

            const fetchImpl = origin(Number.POSITIVE_INFINITY);
            const pending = rollbackOf(fetchImpl, { timeout: "1 hour" }, { timeout: "6 seconds" }).catch((error: unknown) => error);

            await vi.advanceTimersByTimeAsync(4000);

            await expect(pending).resolves.toMatchObject({ code: "DISPATCH_IN_PROGRESS" });
            // COUNT: +0s, +1s and +3s — the rollback's 6s window, not the forward step's hour.
            expect(fetchImpl).toHaveBeenCalledTimes(3);
        });

        it("keeps waiting past the forward step's timeout when the rollback's is longer", async () => {
            expect.assertions(2);

            // Five declines (+0s … +15s), served on the sixth re-check at +31s:
            // well past the forward step's 6s, well inside the rollback's hour.
            const fetchImpl = origin(5);
            const pending = rollbackOf(fetchImpl, { timeout: "6 seconds" }, { timeout: "1 hour" });

            await vi.advanceTimersByTimeAsync(31_000);

            await expect(pending).resolves.toBeUndefined();
            expect(fetchImpl).toHaveBeenCalledTimes(6);
        });
    });

    it("rethrows any other failure at once", async () => {
        expect.assertions(2);

        const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ error: { code: "INTERNAL", message: "boom" } }, { status: 500 }));

        await expect(runner(fetchImpl)({ __lunoraRef: "orders:charge" })).rejects.toMatchObject({ status: 500 });
        expect(fetchImpl).toHaveBeenCalledTimes(1);
    });
});
