import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setImmediate as nextMacrotask } from "node:timers/promises";

import { branch, createWorkflowContext, defineWorkflow, NonRetryableError } from "@lunora/workflow";
import type { WorkflowStore } from "@visulima/workflow";
import { MemoryStore } from "@visulima/workflow";
import Database from "better-sqlite3";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { createNodeWorkflowHost } from "../src/node-workflow-host";
import { createNodeWorkflowStore } from "../src/node-workflow-store";

/** Moves `Date.now()` forward so a suspended sleep or wait timeout is due, without waiting for it. */
const elapse = (ms: number): void => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.advanceTimersByTime(ms);
};

const temporaryDirectories: string[] = [];

/**
 * Every behavioural test runs against BOTH stores.
 *
 * `MemoryStore` round-trips snapshots with `structuredClone`; the SQLite store
 * — the durable one, and the one a real deployment uses — round-trips them as
 * JSON, which is what the engine's contract actually promises. Running the
 * suite only on the in-memory store is how a `Date`, `Map` or `undefined` in a
 * workflow's params or output passes in CI and flattens in production.
 */
const STORES: { make: () => WorkflowStore; name: string }[] = [
    { make: () => new MemoryStore(), name: "MemoryStore" },
    {
        make: () => {
            const directory = mkdtempSync(join(tmpdir(), "lunora-wf-suite-"));

            temporaryDirectories.push(directory);

            return createNodeWorkflowStore(new Database(join(directory, "workflows.sqlite3")));
        },
        name: "createNodeWorkflowStore",
    },
];

describe.each(STORES)("createNodeWorkflowHost — $name", ({ make: freshStore }) => {
    afterEach(() => {
        vi.useRealTimers();
    });

    afterAll(() => {
        for (const directory of temporaryDirectories) {
            rmSync(directory, { force: true, recursive: true });
        }
    });

    it("runs a workflow synchronously to completion and exposes the output", async () => {
        expect.hasAssertions();

        const greet = defineWorkflow<{ name: string }, string>({
            handler: async (ctx) => {
                const prefix = await ctx.step.do("prefix", async () => "hello");

                return `${prefix} ${ctx.params.name}`;
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { greet } });
        const instance = await host.bindings.greet.create({ params: { name: "world" } });
        const status = await instance.status();

        expect(status.status).toBe("complete");
        expect(status.output).toBe("hello world");
        expect(status.error).toBeUndefined();
        expect(typeof instance.id).toBe("string");
        await expect(host.bindings.greet.get(instance.id)).resolves.toMatchObject({ id: instance.id });
    });

    it("memoizes step results across a sleep-and-resume replay", async () => {
        expect.hasAssertions();

        let loadCount = 0;
        const replayed = defineWorkflow<Record<string, never>, number>({
            handler: async (ctx) => {
                const doubled = await ctx.step.do("load", async () => {
                    loadCount += 1;

                    return 21 * 2;
                });
                await ctx.step.sleep("wait", 5);

                return doubled;
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { replayed } });
        const instance = await host.bindings.replayed.create({});

        const status1 = await instance.status();

        expect(status1.status).toBe("waiting");
        expect(loadCount).toBe(1);

        elapse(15);
        await instance.resume();

        const status2 = await instance.status();

        expect(status2.status).toBe("complete");
        // The sleep suspended the run, then the engine replayed the body — the
        // recorded step result is returned without re-running the side effect.
        expect(loadCount).toBe(1);
    });

    it("gives every activation of a run the same event.timestamp, its creation time", async () => {
        expect.hasAssertions();

        // `@lunora/workflow` builds the replay-dedup ids of `ctx.run` from it, so
        // a value that moved per activation would give a replayed body new ids and
        // apply its calls again.
        const seen: number[] = [];
        const stamped = defineWorkflow<Record<string, never>, undefined>({
            handler: async (ctx) => {
                seen.push(ctx.event.timestamp.getTime());
                await ctx.step.sleep("wait", 5);

                return undefined;
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { stamped } });
        const instance = await host.bindings.stamped.create({});

        elapse(15);
        await instance.resume();

        await expect(instance.status()).resolves.toMatchObject({ status: "complete" });
        expect(seen).toHaveLength(2);
        expect(seen[1]).toBe(seen[0]);
    });

    it("supports waitForEvent + sendEvent and rejects a mismatched event", async () => {
        expect.hasAssertions();

        const poked = defineWorkflow<Record<string, unknown>, { payload: unknown; type: string }>({
            handler: async (ctx) => ctx.step.waitForEvent("ping", { type: "poke" }),
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { poked } });
        const instance = await host.bindings.poked.create({});

        const status1 = await instance.status();

        expect(status1.status).toBe("waiting");

        await expect(instance.sendEvent({ payload: "nope", type: "wrong" })).rejects.toMatchObject({ code: "BAD_REQUEST" });

        await instance.sendEvent({ payload: { n: 42 }, type: "poke" });

        const status2 = await instance.status();

        expect(status2.status).toBe("complete");
        expect(status2.output).toStrictEqual({ payload: { n: 42 }, type: "poke" });

        // A completed instance is no longer waiting — further events are rejected.
        await expect(instance.sendEvent({ payload: 1, type: "poke" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });

    it("fails the run when a waitForEvent times out and the body does not catch it", async () => {
        expect.hasAssertions();

        const timed = defineWorkflow({
            handler: async (ctx) => ctx.step.waitForEvent("ping", { timeout: 5, type: "poke" }),
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { timed } });
        const instance = await host.bindings.timed.create({});

        await expect(instance.status()).resolves.toMatchObject({ status: "waiting" });

        elapse(15);
        await instance.resume();

        await expect(instance.status()).resolves.toMatchObject({ error: { name: "WorkflowTimeoutError" }, status: "errored" });
    });

    it("lets a body catch a waitForEvent timeout and continue", async () => {
        expect.hasAssertions();

        const timed = defineWorkflow<Record<string, unknown>, string>({
            handler: async (ctx) => {
                try {
                    await ctx.step.waitForEvent("approval", { timeout: 5, type: "approved" });

                    return "approved";
                } catch (error) {
                    return `not approved: ${(error as Error).name}`;
                }
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { timed } });
        const instance = await host.bindings.timed.create({});

        elapse(15);
        await instance.resume();

        await expect(instance.status()).resolves.toMatchObject({ output: "not approved: WorkflowTimeoutError", status: "complete" });
    });

    it("does not take an event sent without a payload for a timeout", async () => {
        expect.hasAssertions();

        const poked = defineWorkflow<Record<string, unknown>, string>({
            handler: async (ctx) => {
                const event = await ctx.step.waitForEvent("ping", { timeout: "1 hour", type: "poke" });

                return `${event.type}: ${typeof event.payload}`;
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { poked } });
        const instance = await host.bindings.poked.create({});

        await instance.sendEvent({ payload: undefined, type: "poke" });

        await expect(instance.status()).resolves.toMatchObject({ output: "poke: undefined", status: "complete" });
    });

    it("returns the payload of an event signalled through the engine directly", async () => {
        expect.hasAssertions();

        const poked = defineWorkflow({
            handler: async (ctx) => {
                const event = await ctx.step.waitForEvent("ping", { type: "poke" });

                return event.payload;
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { poked } });
        const instance = await host.bindings.poked.create({});

        await host.runtime.signal(instance.id, "poke", { n: 1 });

        await expect(instance.status()).resolves.toMatchObject({ output: { n: 1 }, status: "complete" });
    });

    it("maps a failed run to errored with the error message", async () => {
        expect.hasAssertions();

        const crashing = defineWorkflow<Record<string, never>, never>({
            handler: async () => {
                throw new Error("boom");
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { crashing } });
        const instance = await host.bindings.crashing.create({});
        const status = await instance.status();

        expect(status.status).toBe("errored");
        expect(status.error?.name).toBe("Error");
        expect(status.error?.message).toBe("boom");
    });

    it("validates params against the definition's schema before the handler runs", async () => {
        expect.hasAssertions();

        const handler = vi.fn<(context: { params: unknown }) => unknown>((context) => context.params);
        let validations = 0;
        const ordered = defineWorkflow({
            handler,
            params: {
                "~standard": {
                    validate: (value: unknown) => {
                        validations += 1;

                        return typeof (value as { orderId?: unknown } | undefined)?.orderId === "string"
                            ? { value: { orderId: (value as { orderId: string }).orderId, priority: "normal" } }
                            : { issues: [{ message: "Expected string", path: ["orderId"] }] };
                    },
                    vendor: "lunora-test",
                    version: 1 as const,
                },
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { ordered } });

        const validInstance = await host.bindings.ordered.create({ params: { orderId: "1" } });
        const valid = await validInstance.status();

        expect(valid.status).toBe("complete");
        expect(valid.output).toStrictEqual({ orderId: "1", priority: "normal" });

        handler.mockClear();
        validations = 0;

        const invalidInstance = await host.bindings.ordered.create({ params: { orderId: 1 } });
        const invalid = await invalidInstance.status();

        expect(invalid.status).toBe("errored");
        expect(invalid.error?.message).toBe('@lunora/workflow: workflow "ordered" rejected its params: orderId: Expected string');
        expect(handler).not.toHaveBeenCalled();
        // Checked once: the failure is not retried.
        expect(validations).toBe(1);
    });

    it("createBatch starts every instance", async () => {
        expect.hasAssertions();

        const double = defineWorkflow<{ value: number }, number>({
            handler: async (ctx) => ctx.params.value * 2,
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { double } });
        const { created: instances, errors } = await host.bindings.double.createBatch({ instances: [{ params: { value: 2 } }, { params: { value: 3 } }] });

        expect(errors).toStrictEqual([]);
        expect(instances).toHaveLength(2);
        await expect(
            Promise.all(
                instances.map(async (instance) => {
                    const status = await instance.status();

                    return status.output;
                }),
            ),
        ).resolves.toStrictEqual([4, 6]);
    });

    it("createBatch reports a refused entry in errors at its index and still starts the rest", async () => {
        expect.hasAssertions();

        const double = defineWorkflow<{ value: number }, number>({
            handler: async (ctx) => ctx.params.value * 2,
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { double } });
        const existing = await host.bindings.double.create({ params: { value: 1 } });

        // An id that already names a real run is refused, not aliased over.
        const result = await host.bindings.double.createBatch({
            instances: [{ id: existing.id, params: { value: 2 } }, { params: { value: 3 } }],
        });

        expect(result.created).toHaveLength(1);
        expect(result.errors).toStrictEqual([expect.objectContaining({ code: 409, id: existing.id, index: 0 })]);
    });

    it("createBatch reports a repeated id inside the batch at its index and starts only the first", async () => {
        expect.hasAssertions();

        const double = defineWorkflow<{ value: number }, number>({
            handler: async (ctx) => ctx.params.value * 2,
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { double } });
        const result = await host.bindings.double.createBatch({
            instances: [
                { id: "dup", params: { value: 1 } },
                { id: "dup", params: { value: 2 } },
            ],
        });

        expect(result.created).toHaveLength(1);
        expect(result.errors).toStrictEqual([expect.objectContaining({ code: 409, id: "dup", index: 1 })]);
    });

    it("createBatch takes 1 to 100 instances in either form", async () => {
        expect.hasAssertions();

        const double = defineWorkflow<{ value: number }, number>({
            handler: async (ctx) => ctx.params.value * 2,
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { double } });

        await expect(host.bindings.double.createBatch({ instances: [] })).rejects.toThrow("takes 1 to 100 instances, got 0");
        await expect(host.bindings.double.createBatch({ count: 0 })).rejects.toThrow("takes 1 to 100 instances, got 0");
        await expect(host.bindings.double.createBatch({ count: 101 })).rejects.toThrow("takes 1 to 100 instances, got 101");
    });

    it("createBatch removes a run whose alias could not be saved, so the entry is an error and a retry starts one run", async () => {
        expect.hasAssertions();

        const double = defineWorkflow<{ value: number }, number>({
            handler: async (ctx) => ctx.params.value * 2,
        });

        const store = freshStore();
        const realSave = store.save.bind(store);
        let failed = false;

        store.save = async (row) => {
            if (!failed && row.definitionId === "@lunora/platform-node:alias") {
                failed = true;

                throw new Error("alias write failed");
            }

            return realSave(row);
        };

        const host = createNodeWorkflowHost({ store, workflows: { double } });
        const first = await host.bindings.double.createBatch({ instances: [{ id: "retry-me", params: { value: 2 } }] });

        expect(first.created).toHaveLength(0);
        expect(first.errors).toStrictEqual([expect.objectContaining({ code: 500, id: "retry-me", index: 0 })]);

        const retry = await host.bindings.double.createBatch({ instances: [{ id: "retry-me", params: { value: 2 } }] });

        expect(retry.errors).toStrictEqual([]);
        expect(retry.created).toHaveLength(1);
    });

    it("createBatch({ count }) starts count instances that share their params", async () => {
        expect.hasAssertions();

        const double = defineWorkflow<{ value: number }, number>({
            handler: async (ctx) => ctx.params.value * 2,
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { double } });
        const result = await host.bindings.double.createBatch({ count: 3, params: { value: 5 } });

        expect(result.errors).toStrictEqual([]);
        expect(result.created).toHaveLength(3);
    });

    it("get on an unknown id reports unknown status", async () => {
        expect.hasAssertions();

        const trivial = defineWorkflow<Record<string, never>, string>({
            handler: async () => "done",
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { trivial } });
        const instance = await host.bindings.trivial.get("missing-run");

        const status = await instance.status();

        expect(status.status).toBe("unknown");
    });

    it("pause, restart and subscribe are not implemented; terminate reports terminated, not unknown", async () => {
        expect.hasAssertions();

        const trivial = defineWorkflow<Record<string, never>, string>({
            handler: async () => "done",
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { trivial } });
        const instance = await host.bindings.trivial.create({});

        await expect(instance.pause()).rejects.toMatchObject({ code: "NOT_IMPLEMENTED" });
        await expect(instance.restart()).rejects.toMatchObject({ code: "NOT_IMPLEMENTED" });
        await expect(instance.subscribe()).rejects.toMatchObject({ code: "NOT_IMPLEMENTED" });

        await instance.terminate();

        const status = await instance.status();

        expect(status.status).toBe("terminated");

        // The distinction the tombstone exists for: an id that was never a run
        // still reads back as unknown.
        await expect(host.bindings.trivial.get("never-existed").then(async (missing) => missing.status())).resolves.toStrictEqual({ status: "unknown" });
    });

    it("terminate holds against an activation already in flight", async () => {
        expect.hasAssertions();

        let release: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => {
            release = resolve;
        });

        const slow = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) => {
                await ctx.step.waitForEvent("go", { type: "go" });

                return ctx.step.do("slow", async () => {
                    await gate;

                    return "COMPLETED-AFTER-TERMINATE";
                });
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { slow } });
        const instance = await host.bindings.slow.create({});

        await expect(instance.status()).resolves.toMatchObject({ status: "waiting" });

        // Starts an activation and leaves it parked inside the step.
        const sending = instance.sendEvent({ payload: {}, type: "go" });

        await instance.terminate();

        await expect(instance.status()).resolves.toStrictEqual({ status: "terminated" });

        // Let the in-flight activation finish. Its `save` used to land after the
        // tombstone and un-terminate the run, output and all. It now finds the
        // run gone, so whether it settles or rejects is the engine's business —
        // what matters is that the terminal state holds.
        release();
        await sending.catch(() => undefined);

        await expect(instance.status()).resolves.toStrictEqual({ status: "terminated" });
    });

    it("terminating an id that was never a run writes nothing", async () => {
        expect.hasAssertions();

        const trivial = defineWorkflow<Record<string, never>, string>({
            handler: async () => "done",
        });

        const store = freshStore();
        const host = createNodeWorkflowHost({ store, workflows: { trivial } });
        const ghost = await host.bindings.trivial.get("never-existed");

        await ghost.terminate();

        // An unconditional tombstone would both misreport this as terminated and
        // leave a row behind for every id anyone ever passed to `get()`.
        await expect(ghost.status()).resolves.toStrictEqual({ status: "unknown" });
        await expect(store.load("never-existed")).resolves.toBeUndefined();
    });

    it("delete drops the run and its state, so it reads back as unknown", async () => {
        expect.hasAssertions();

        const trivial = defineWorkflow<Record<string, never>, string>({
            handler: async () => "done",
        });

        const store = freshStore();
        const host = createNodeWorkflowHost({ store, workflows: { trivial } });
        const instance = await host.bindings.trivial.create({});

        await instance.delete();

        await expect(instance.status()).resolves.toStrictEqual({ status: "unknown" });
        await expect(store.load(instance.id)).resolves.toBeUndefined();
    });

    it("delete frees a caller-supplied id, so a later create with it starts a new run", async () => {
        expect.hasAssertions();

        const trivial = defineWorkflow<Record<string, never>, string>({
            handler: async () => "done",
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { trivial } });
        const first = await host.bindings.trivial.create({ id: "order-1" });

        await first.delete();

        const second = await host.bindings.trivial.create({ id: "order-1" });

        expect(second.id).not.toBe(first.id);
        await expect(second.status()).resolves.toMatchObject({ status: "complete" });
    });

    it("deleting by the run id also frees the caller-supplied id", async () => {
        expect.hasAssertions();

        const trivial = defineWorkflow<Record<string, never>, string>({
            handler: async () => "done",
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { trivial } });
        const first = await host.bindings.trivial.create({ id: "order-2" });

        // `first.id` is the engine run id, not "order-2".
        const byRunId = await host.bindings.trivial.get(first.id);

        await byRunId.delete();

        const second = await host.bindings.trivial.create({ id: "order-2" });

        expect(second.id).not.toBe(first.id);
    });

    it("keeps a terminated caller id bound to its original workflow definition", async () => {
        expect.assertions(3);

        const firstDefinition = defineWorkflow<Record<string, never>, string>({ handler: async () => "first", name: "first-flow" });
        const secondDefinition = defineWorkflow<Record<string, never>, string>({ handler: async () => "second", name: "second-flow" });
        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { firstDefinition, secondDefinition } });
        const original = await host.bindings.firstDefinition.create({ id: "reserved-id" });

        await original.terminate();

        await expect(host.bindings.secondDefinition.create({ id: "reserved-id" })).rejects.toThrow(/another workflow definition/u);

        const retried = await host.bindings.firstDefinition.create({ id: "reserved-id" });

        expect(retried.id).toBe(original.id);
        await expect(retried.status()).resolves.toStrictEqual({ status: "terminated" });
    });

    it("deleteBatch reports one entry per input position: duplicates deleted once, unknown ids as errors", async () => {
        expect.hasAssertions();

        const trivial = defineWorkflow<Record<string, never>, string>({
            handler: async () => "done",
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { trivial } });
        const aliased = await host.bindings.trivial.create({ id: "order-1" });
        const plain = await host.bindings.trivial.create({});

        const result = await host.bindings.trivial.deleteBatch(["order-1", plain.id, "order-1", "missing"]);

        expect(result.deleted).toStrictEqual([{ id: "order-1" }, { id: plain.id }, { id: "order-1" }]);
        expect(result.errors).toStrictEqual([{ code: 404, id: "missing", message: 'workflow instance "missing" not found' }]);
        await expect(aliased.status()).resolves.toStrictEqual({ status: "unknown" });
        await expect(plain.status()).resolves.toStrictEqual({ status: "unknown" });
        await expect(host.bindings.trivial.deleteBatch(Array.from({ length: 101 }, (_, index) => String(index)))).rejects.toMatchObject({
            code: "VALIDATION_ERROR",
        });
    });

    it("honours a caller-supplied instance id: one run, findable by that id", async () => {
        expect.hasAssertions();

        let runs = 0;
        const counted = defineWorkflow<Record<string, never>, number>({
            handler: async (ctx) =>
                ctx.step.do("count", async () => {
                    runs += 1;

                    return runs;
                }),
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { counted } });
        const first = await host.bindings.counted.create({ id: "my-own-id" });

        // `get` by the caller's id resolves the alias — this is the pair
        // `ctx.spawn` relies on (create({ id }), then get(id)).
        const fetched = await host.bindings.counted.get("my-own-id");

        expect(fetched.id).toBe(first.id);
        await expect(fetched.status()).resolves.toMatchObject({ output: 1, status: "complete" });

        // A retried create with the same id is the same run, not a second one.
        const retried = await host.bindings.counted.create({ id: "my-own-id" });

        expect(retried.id).toBe(first.id);
        expect(runs).toBe(1);
    });

    it("drives ctx.spawn end to end", async () => {
        expect.hasAssertions();

        const child = defineWorkflow<{ n: number }, number>({
            handler: async (ctx) => ctx.params.n * 2,
        });
        const parent = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) => {
                const handle = await ctx.spawn("child", { n: 21 });

                return handle.id;
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { child, parent } });
        const instance = await host.bindings.parent.create({});
        const status = await instance.status();

        // `ctx.spawn` mints its own child id and calls create({ id }) — refusing
        // the option instead of resolving it takes fan-out out entirely.
        expect(status.status).toBe("complete");

        const childInstance = await host.bindings.child.get(status.output as string);

        await expect(childInstance.status()).resolves.toMatchObject({ output: 42, status: "complete" });
    });

    it("joins ctx.parallel branches that finished inside create()", async () => {
        expect.hasAssertions();

        const double = defineWorkflow<{ n: number }, number>({
            handler: async (ctx) => ctx.params.n * 2,
        });
        const parent = defineWorkflow<Record<string, never>, number[]>({
            handler: async (ctx) => ctx.parallel([branch<number>("double", { n: 1 }), branch<number>("double", { n: 2 })]),
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { double, parent } });
        const instance = await host.bindings.parent.create({});

        // The Node host runs each child to completion inside `create()`, before
        // the parent could wait — the join must read the child's status instead.
        await expect(instance.status()).resolves.toMatchObject({ output: [2, 4], status: "complete" });
    });

    it("reports a ctx.parallel branch error when the branch finished inside create()", async () => {
        expect.hasAssertions();

        const ok = defineWorkflow<Record<string, never>, string>({
            handler: async () => "ok",
        });
        const boom = defineWorkflow<Record<string, never>, string>({
            handler: async () => {
                throw new Error("branch exploded");
            },
        });
        const parent = defineWorkflow<Record<string, never>, string[]>({
            handler: async (ctx) => ctx.parallel([branch<string>("ok"), branch<string>("boom")]),
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { boom, ok, parent } });
        const instance = await host.bindings.parent.create({});
        const status = await instance.status();

        expect(status.status).toBe("errored");
        expect(status.error?.message).toContain("branch exploded");
    });

    it("rejects non-finite sleep durations rather than passing them to the engine", async () => {
        expect.hasAssertions();

        const durations: (number | string)[] = [Number.NaN, Number.POSITIVE_INFINITY, "1e400 ms"];
        // Without the guard these reach `context.sleep` as a wake-at of `NaN`,
        // and the run parks in `waiting` forever with nothing to explain it.
        const statuses = await Promise.all(
            durations.map(async (duration) => {
                const sleeper = defineWorkflow<Record<string, never>, string>({
                    handler: async (ctx) => {
                        await ctx.step.sleep("wait", duration);

                        return "done";
                    },
                });

                const host = createNodeWorkflowHost({ store: freshStore(), workflows: { sleeper } });
                const instance = await host.bindings.sleeper.create({});
                const status = await instance.status();

                return status.status;
            }),
        );

        expect(statuses).toStrictEqual(["errored", "errored", "errored"]);

        const untilWorkflow = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) => {
                await ctx.step.sleepUntil("wait", new Date("not a date"));

                return "done";
            },
        });

        const untilHost = createNodeWorkflowHost({ store: freshStore(), workflows: { untilWorkflow } });
        const untilInstance = await untilHost.bindings.untilWorkflow.create({});

        await expect(untilInstance.status()).resolves.toMatchObject({ status: "errored" });
    });

    it("survives a process restart when backed by the SQLite store", async () => {
        expect.hasAssertions();

        const directory = mkdtempSync(join(tmpdir(), "lunora-platform-node-workflow-"));
        const path = join(directory, "workflows.sqlite3");

        const waiter = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) => {
                const event = await ctx.step.waitForEvent<{ ok: boolean }>("await-approval", { type: "approved" });

                return event.payload.ok ? "approved" : "rejected";
            },
        });

        try {
            const firstDatabase = new Database(path);
            const first = createNodeWorkflowHost({ store: createNodeWorkflowStore(firstDatabase), workflows: { waiter } });
            const instance = await first.bindings.waiter.create({});

            await expect(instance.status()).resolves.toMatchObject({ status: "waiting" });

            firstDatabase.close();

            // A second host over the same file — the restart the MemoryStore
            // default could never survive.
            const secondDatabase = new Database(path);
            const second = createNodeWorkflowHost({ store: createNodeWorkflowStore(secondDatabase), workflows: { waiter } });
            const restored = await second.bindings.waiter.get(instance.id);

            await expect(restored.status()).resolves.toMatchObject({ status: "waiting" });

            await restored.sendEvent({ payload: { ok: true }, type: "approved" });

            await expect(restored.status()).resolves.toMatchObject({ output: "approved", status: "complete" });

            secondDatabase.close();
        } finally {
            rmSync(directory, { force: true, recursive: true });
        }
    });

    it("retries a failing step up to its config limit and memoizes only the attempt that succeeded", async () => {
        expect.hasAssertions();

        const attempts: number[] = [];
        const flaky = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) =>
                ctx.step.do("charge", { retries: { backoff: "constant", delay: 1, limit: 3 } }, async (stepContext) => {
                    attempts.push(stepContext.attempt);

                    if (stepContext.attempt < 3) {
                        throw new Error(`attempt ${String(stepContext.attempt)} failed`);
                    }

                    return "charged";
                }),
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { flaky } });
        const instance = await host.bindings.flaky.create({});
        const status = await instance.status();

        expect(status.status).toBe("complete");
        expect(status.output).toBe("charged");
        // `attempt` is the 1-based counter Cloudflare passes, not a fresh 1 each time.
        expect(attempts).toStrictEqual([1, 2, 3]);
    });

    it("waits the duration a retries.delay function returns, given the failed attempt and its error", async () => {
        expect.hasAssertions();

        const delayInputs: { attempt: number; message: string }[] = [];
        const flaky = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) =>
                ctx.step.do(
                    "sync",
                    {
                        retries: {
                            delay: ({ ctx: stepContext, error }) => {
                                delayInputs.push({ attempt: stepContext.attempt, message: error.message });

                                return "1 millisecond";
                            },
                            limit: 3,
                        },
                    },
                    async (stepContext) => {
                        if (stepContext.attempt < 3) {
                            throw new Error(`rate limit ${String(stepContext.attempt)}`);
                        }

                        return "synced";
                    },
                ),
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { flaky } });
        const instance = await host.bindings.flaky.create({});
        const status = await instance.status();

        expect(status.output).toBe("synced");
        expect(delayInputs).toStrictEqual([
            { attempt: 1, message: "rate limit 1" },
            { attempt: 2, message: "rate limit 2" },
        ]);
    });

    it("gives up after the last attempt and errors the run", async () => {
        expect.hasAssertions();

        let runs = 0;
        const doomed = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) =>
                ctx.step.do("doomed", { retries: { delay: 1, limit: 2 } }, async () => {
                    runs += 1;

                    throw new Error("always fails");
                }),
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { doomed } });
        const instance = await host.bindings.doomed.create({});
        const status = await instance.status();

        expect(status.status).toBe("errored");
        expect(runs).toBe(2);
        expect(status.error?.message).toBe("always fails");
    });

    it("runs rollbacks in reverse declaration order when a later step fails", async () => {
        expect.hasAssertions();

        const unwound: { output: unknown; stepName: string }[] = [];
        const saga = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) => {
                await ctx.step.do("reserve", async () => "reservation-1", {
                    rollback: async (rollbackContext) => {
                        unwound.push({ output: rollbackContext.output, stepName: rollbackContext.stepName });
                    },
                });
                await ctx.step.do("charge", async () => "charge-1", {
                    rollback: async (rollbackContext) => {
                        unwound.push({ output: rollbackContext.output, stepName: rollbackContext.stepName });
                    },
                });

                return ctx.step.do(
                    "ship",
                    async () => {
                        throw new Error("carrier down");
                    },
                    {
                        rollback: async (rollbackContext) => {
                            unwound.push({ output: rollbackContext.output, stepName: rollbackContext.stepName });
                        },
                    },
                );
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { saga } });
        const instance = await host.bindings.saga.create({});
        const status = await instance.status();

        expect(status.status).toBe("errored");
        // The failing step compensates first, with no output — it never produced
        // one — then the completed steps unwind newest-first with theirs.
        expect(unwound).toStrictEqual([
            { output: undefined, stepName: "ship" },
            { output: "charge-1", stepName: "charge" },
            { output: "reservation-1", stepName: "reserve" },
        ]);
    });

    it("compensates a step that completed before a suspension", async () => {
        expect.hasAssertions();

        const unwound: string[] = [];
        const resumed = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) => {
                await ctx.step.do("reserve", async () => "reservation-1", {
                    rollback: async (rollbackContext) => {
                        unwound.push(rollbackContext.stepName);
                    },
                });
                await ctx.step.sleep("wait", 5);

                return ctx.step.do("ship", async () => {
                    throw new Error("carrier down");
                });
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { resumed } });
        const instance = await host.bindings.resumed.create({});

        const suspended = await instance.status();

        expect(suspended.status).toBe("waiting");
        expect(unwound).toStrictEqual([]);

        elapse(15);
        await instance.resume();

        // The failure happens in a second activation, after the engine replayed
        // the body — the replayed `reserve` re-registers its rollback, which is
        // the only reason the earlier step is compensable at all.
        const failed = await instance.status();

        expect(failed.status).toBe("errored");
        expect(unwound).toStrictEqual(["reserve"]);
    });

    it("does not let a throwing rollback mask the step error or strand the rest of the unwind", async () => {
        expect.hasAssertions();

        const unwound: string[] = [];
        const messy = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) => {
                await ctx.step.do("reserve", async () => "reservation-1", {
                    rollback: async () => {
                        unwound.push("reserve");
                    },
                });
                await ctx.step.do("charge", async () => "charge-1", {
                    rollback: async () => {
                        throw new Error("compensation exploded");
                    },
                });

                return ctx.step.do("ship", async () => {
                    throw new Error("carrier down");
                });
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { messy } });
        const instance = await host.bindings.messy.create({});
        const status = await instance.status();

        expect(status.status).toBe("errored");
        expect(status.error?.message).toBe("carrier down");
        expect(unwound).toStrictEqual(["reserve"]);
    });

    it("unwinds concurrent steps in declaration order, not completion order", async () => {
        expect.hasAssertions();

        const unwound: string[] = [];
        const record = (name: string) => {
            return {
                rollback: async (): Promise<void> => {
                    unwound.push(name);
                },
            };
        };
        // `ctx.parallel` and a hand-rolled `Promise.all` of `ctx.runStep` both
        // reach the one shared adapter this way, so the compensation list sees
        // the steps in COMPLETION order while the saga contract is declaration
        // order reversed.
        const raced = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) => {
                const fastFinished = Promise.withResolvers<undefined>();

                // "slow" only completes once "fast" has fully completed, so completion order is fixed.
                await Promise.all([
                    ctx.step.do(
                        "slow",
                        async () => {
                            await fastFinished.promise;

                            return "slow-1";
                        },
                        record("slow"),
                    ),
                    (async (): Promise<void> => {
                        await ctx.step.do("fast", async () => "fast-1", record("fast"));
                        fastFinished.resolve(undefined);
                    })(),
                ]);

                return ctx.step.do(
                    "ship",
                    async () => {
                        throw new Error("carrier down");
                    },
                    record("ship"),
                );
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { raced } });
        const instance = await host.bindings.raced.create({});
        const status = await instance.status();

        expect(status.status).toBe("errored");
        // "fast" finished first but was declared second, so it must compensate
        // before "slow" — reversing completion order would give ["slow", "fast"].
        expect(unwound).toStrictEqual(["ship", "fast", "slow"]);
    });

    // `Infinity` and `NaN` both survive `Math.trunc` and `Math.max`, so an
    // unguarded `limit` leaves `attempt >= limit` forever false. The bodies here
    // succeed on their first attempt on purpose: a regression then reports a
    // COMPLETE run these assertions reject, rather than spinning the attempt
    // loop until the suite is killed.
    it.each([
        ["Infinity", Number.POSITIVE_INFINITY],
        ["NaN", Number.NaN],
    ])("rejects a %s retry limit instead of looping forever", async (_label, limit) => {
        expect.hasAssertions();

        let runs = 0;
        const endless = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) =>
                ctx.step.do("charge", { retries: { limit } } as never, async () => {
                    runs += 1;

                    return "charged";
                }),
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { endless } });
        const instance = await host.bindings.endless.create({});
        const status = await instance.status();

        expect(status.status).toBe("errored");
        expect(status.error?.message).toMatch(/retries\.limit must be a finite number/);
        // Rejected at the adapter boundary, before the callback can run at all.
        expect(runs).toBe(0);
    });

    it("caps a backoff that would overflow Node's timer ceiling", async () => {
        expect.hasAssertions();

        const waits: number[] = [];
        const realSetTimeout = globalThis.setTimeout;

        // Every timer in the activation fires immediately, so the run finishes
        // in test time while the delay the adapter ASKED for is still observable.
        vi.spyOn(globalThis, "setTimeout").mockImplementation(((callback: () => void, ms: number) => {
            waits.push(ms);

            return realSetTimeout(callback, 0);
        }) as never);

        let runs = 0;
        // "1 month" is 2_592_000_000 ms, past the 2_147_483_647 Node honours —
        // above that a `setTimeout` fires on the next tick, so an unclamped
        // backoff is no backoff at all.
        const slowBackoff = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) =>
                ctx.step.do("charge", { retries: { delay: "1 month", limit: 2 } }, async () => {
                    runs += 1;

                    if (runs === 1) {
                        throw new Error("transient");
                    }

                    return "charged";
                }),
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { slowBackoff } });
        const instance = await host.bindings.slowBackoff.create({});
        const status = await instance.status();

        vi.restoreAllMocks();

        expect(status.status).toBe("complete");
        expect(runs).toBe(2);
        expect(waits).toContain(2_147_483_647);
        expect(waits).not.toContain(2_592_000_000);
    });

    it("binds each workflow on env under its class name so createWorkflowContext resolves the seam", async () => {
        expect.hasAssertions();

        const orderPipeline = defineWorkflow<{ orderId: string }, string>({
            handler: async (ctx) => `order-${ctx.params.orderId}`,
        });

        const host = createNodeWorkflowHost({ store: freshStore(), env: { EXTRA: "kept" }, workflows: { orderPipeline } });

        expect(host.env.EXTRA).toBe("kept");
        expect(host.env.OrderPipelineWorkflow).toBe(host.bindings.orderPipeline);

        const workflows = createWorkflowContext(host.env, [{ className: "OrderPipelineWorkflow", exportName: "orderPipeline" }]);
        const instance = await workflows.get("orderPipeline").create({ params: { orderId: "123" } });

        const status2 = await instance.status();

        expect(status2.output).toBe("order-123");
    });

    it("rejects a value that is not a defineWorkflow result", () => {
        expect.hasAssertions();

        expect(() => createNodeWorkflowHost({ store: freshStore(), workflows: { notAWorkflow: { handler: async () => 1 } as never } })).toThrow(
            /is not a defineWorkflow result/,
        );
    });

    it("does not retry a step that throws a NonRetryableError", async () => {
        expect.hasAssertions();

        let attempts = 0;
        const refused = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) =>
                ctx.step.do("charge", { retries: { limit: 5 } }, async () => {
                    attempts += 1;

                    // The second argument renames it, as Cloudflare's class allows.
                    throw new NonRetryableError("card declined", "CardDeclined");
                }),
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { refused } });
        const instance = await host.bindings.refused.create({});

        await expect(instance.status()).resolves.toMatchObject({ error: { message: "card declined" }, status: "errored" });
        expect(attempts).toBe(1);
    });

    it("runs a step name reused in a loop once per use, across a replay", async () => {
        expect.hasAssertions();

        const counts: number[] = [];
        const looped = defineWorkflow<Record<string, never>, string[]>({
            handler: async (ctx) => {
                const outputs: string[] = [];

                for (const item of ["a", "b", "c"]) {
                    outputs.push(
                        // eslint-disable-next-line no-await-in-loop -- the loop is the case under test
                        await ctx.step.do("item", async (stepContext) => {
                            counts.push(stepContext.step.count);

                            return item.toUpperCase();
                        }),
                    );
                    // eslint-disable-next-line no-await-in-loop -- see above
                    await ctx.step.sleep("pause", 5);
                }

                return outputs;
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { looped } });
        const instance = await host.bindings.looped.create({});

        for (let wake = 1; wake <= 3; wake += 1) {
            elapse(wake * 1000);
            // eslint-disable-next-line no-await-in-loop -- each wake-up replays the ones before it
            await instance.resume();
        }

        await expect(instance.status()).resolves.toMatchObject({ output: ["A", "B", "C"], status: "complete" });
        expect(counts).toStrictEqual([1, 2, 3]);
    });

    it("keeps the bare name as the first use's engine id, so stored runs replay", async () => {
        expect.hasAssertions();

        const twice = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) => {
                await ctx.step.do("item", async () => 1);
                await ctx.step.do("item", async () => 2);

                return "done";
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { twice } });
        const instance = await host.bindings.twice.create({});
        const run = await host.runtime.getRun(instance.id);
        // Minus the entry where the host records the run's creation time.
        const bodySteps = run?.history.filter((entry) => entry.id !== "\u001FcreatedAt");

        expect(bodySteps).toHaveLength(2);
        expect(bodySteps?.[0]).toMatchObject({ id: "item", output: 1 });
        expect(bodySteps?.[1]).toMatchObject({ output: 2 });
    });

    it("keeps a step apart from one of the same name inside a memoized step", async () => {
        expect.hasAssertions();

        const counts: string[] = [];
        const nested = defineWorkflow<Record<string, never>, string[]>({
            handler: async (ctx) => {
                const outer = await ctx.step.do("outer", async () =>
                    ctx.step.do("item", async ({ step }) => {
                        counts.push(`nested ${String(step.count)}`);

                        return "from outer";
                    }),
                );
                const item = await ctx.step.do("item", async ({ step }) => {
                    counts.push(`body ${String(step.count)}`);

                    return "from body";
                });

                await ctx.step.sleep("wait", 5);

                return [outer, item];
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { nested } });
        const instance = await host.bindings.nested.create({});

        elapse(15);
        await instance.resume();

        await expect(instance.status()).resolves.toMatchObject({ output: ["from outer", "from body"], status: "complete" });
        expect(counts).toStrictEqual(["nested 1", "body 1"]);
    });

    it("waits out a sleep named like one inside a memoized step", async () => {
        expect.hasAssertions();

        const nested = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) => {
                await ctx.step.do("outer", async () => {
                    await ctx.step.sleep("wait", 5);
                });
                await ctx.step.sleep("between", 5);
                await ctx.step.sleep("wait", "1 hour");

                return "done";
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { nested } });
        const instance = await host.bindings.nested.create({});

        // Wakes the nested sleep, then "between", whose activation is the first to replay "outer" from history.
        elapse(1000);
        await instance.resume();
        elapse(2000);
        await instance.resume();

        await expect(instance.status()).resolves.toMatchObject({ status: "waiting" });

        elapse(2 * 3_600_000);
        await instance.resume();

        await expect(instance.status()).resolves.toMatchObject({ output: "done", status: "complete" });
    });

    it("does not answer a waitForEvent with the event a memoized step received under that name", async () => {
        expect.hasAssertions();

        const nested = defineWorkflow<Record<string, never>>({
            handler: async (ctx) => {
                await ctx.step.do("review", async () => {
                    await ctx.step.waitForEvent("approval", { type: "reviewed" });
                });
                await ctx.step.sleep("between", 5);

                const { payload } = await ctx.step.waitForEvent("approval", { type: "approved" });

                return payload;
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { nested } });
        const instance = await host.bindings.nested.create({});

        await instance.sendEvent({ payload: "reviewer", type: "reviewed" });
        elapse(15);
        await instance.resume();

        await expect(instance.status()).resolves.toMatchObject({ status: "waiting" });

        await instance.sendEvent({ payload: "approver", type: "approved" });

        await expect(instance.status()).resolves.toMatchObject({ output: "approver", status: "complete" });
    });

    it("runs a rollback handler's step though a memoized step ran one of that name", async () => {
        expect.hasAssertions();

        const refunds: string[] = [];
        const saga = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) => {
                await ctx.step.do(
                    "charge",
                    async () =>
                        ctx.step.do("refund", async () => {
                            refunds.push("of the old charge");
                        }),
                    {
                        rollback: async () => {
                            await ctx.step.do("refund", async () => {
                                refunds.push("of the new charge");
                            });
                        },
                    },
                );
                await ctx.step.sleep("wait", 5);

                throw new Error("out of stock");
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { saga } });
        const instance = await host.bindings.saga.create({});

        elapse(15);
        await instance.resume();

        await expect(instance.status()).resolves.toMatchObject({ error: { message: "out of stock" }, status: "errored" });
        expect(refunds).toStrictEqual(["of the old charge", "of the new charge"]);
    });

    it("does not let the body observe a suspension", async () => {
        expect.hasAssertions();

        const observed: string[] = [];
        const guarded = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) => {
                try {
                    await ctx.step.sleep("wait", 5);
                    observed.push("woke");
                } catch {
                    observed.push("catch");
                } finally {
                    observed.push("finally");
                }

                return "done";
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { guarded } });
        const instance = await host.bindings.guarded.create({});

        await expect(instance.status()).resolves.toMatchObject({ status: "waiting" });
        expect(observed).toStrictEqual([]);

        elapse(15);
        await instance.resume();

        await expect(instance.status()).resolves.toMatchObject({ output: "done", status: "complete" });
        expect(observed).toStrictEqual(["woke", "finally"]);
    });

    it("records steps that finish, and steps they lead to, while a sibling suspends", async () => {
        expect.hasAssertions();

        const ran: string[] = [];
        const suspended = Promise.withResolvers<undefined>();
        const branches = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) => {
                const chain = async (): Promise<string> => {
                    const first = await ctx.step.do("first", async () => {
                        await suspended.promise;
                        ran.push("first");

                        return "1";
                    });

                    return ctx.step.do("second", async () => {
                        ran.push("second");

                        return `${first}2`;
                    });
                };
                const [, output] = await Promise.all([ctx.step.sleep("wait", 5), chain()]);

                return output;
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { branches } });
        const creating = host.bindings.branches.create({});

        // Two macrotasks: the sleep has suspended the body well before "first" may finish.
        await nextMacrotask();
        await nextMacrotask();
        suspended.resolve(undefined);

        const instance = await creating;

        await expect(instance.status()).resolves.toMatchObject({ status: "waiting" });
        expect(ran).toStrictEqual(["first", "second"]);

        elapse(15);
        await instance.resume();

        await expect(instance.status()).resolves.toMatchObject({ output: "12", status: "complete" });
        expect(ran).toStrictEqual(["first", "second"]);
    });

    it("completes when the body finishes without the sleep it raced", async () => {
        expect.hasAssertions();

        const raced = defineWorkflow<Record<string, never>>({
            handler: async (ctx) => Promise.race([ctx.step.sleep("deadline", "1 hour"), ctx.step.do("work", async () => "worked")]),
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { raced } });
        const instance = await host.bindings.raced.create({});

        await expect(instance.status()).resolves.toMatchObject({ output: "worked", status: "complete" });
    });

    it("suspends on a sleep made inside a step's callback", async () => {
        expect.hasAssertions();

        const nested = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) =>
                ctx.step.do("outer", async () => {
                    await ctx.step.do("inner", async () => {
                        await ctx.step.sleep("wait", 5);

                        return "inner";
                    });

                    return "outer";
                }),
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { nested } });
        const instance = await host.bindings.nested.create({});

        await expect(instance.status()).resolves.toMatchObject({ status: "waiting" });

        elapse(15);
        await instance.resume();

        await expect(instance.status()).resolves.toMatchObject({ output: "outer", status: "complete" });
    });

    it("starts no step from a branch abandoned at a suspension", async () => {
        expect.hasAssertions();

        const outside = Promise.withResolvers<undefined>();
        let charges = 0;
        const abandoned = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) => {
                const [, charged] = await Promise.all([
                    ctx.step.sleep("wait", 5),
                    (async () => {
                        // Not a step, so nothing waits for it before the run suspends.
                        await outside.promise;

                        return ctx.step.do("charge", async () => {
                            charges += 1;

                            return "charged";
                        });
                    })(),
                ]);

                return charged;
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { abandoned } });
        const instance = await host.bindings.abandoned.create({});

        outside.resolve(undefined);
        await nextMacrotask();

        // The suspended run's history is already stored: a charge made now would be made again on resume.
        expect(charges).toBe(0);

        elapse(15);
        await instance.resume();

        await expect(instance.status()).resolves.toMatchObject({ output: "charged", status: "complete" });
        expect(charges).toBe(1);
    });

    it("refuses a ctx.parallel branch that sleeps, with the reason", async () => {
        expect.hasAssertions();

        const sleepy = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) => {
                await ctx.step.sleep("wait", "1 hour");

                return "late";
            },
        });
        const parent = defineWorkflow<Record<string, never>, string[]>({
            handler: async (ctx) => ctx.parallel([branch<string>("sleepy")]),
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { parent, sleepy } });
        const instance = await host.bindings.parent.create({});
        const status = await instance.status();

        expect(status.status).toBe("errored");
        expect(status.error?.message).toContain("ctx.parallel branches which sleep or wait are not supported on the Node host");
        expect(status.error?.message).not.toContain("workflow suspended");
    });

    it("does not compensate for a step failure the body handles", async () => {
        expect.hasAssertions();

        let refunds = 0;
        const tolerant = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) => {
                await ctx.step.do("charge", async () => "charge-1", {
                    rollback: async () => {
                        refunds += 1;
                    },
                });

                try {
                    await ctx.step.do("notify", async () => {
                        throw new Error("mail down");
                    });
                } catch {
                    return "charged, not notified";
                }

                return "unreachable";
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { tolerant } });
        const instance = await host.bindings.tolerant.create({});

        await expect(instance.status()).resolves.toMatchObject({ output: "charged, not notified", status: "complete" });
        expect(refunds).toBe(0);
    });

    it("compensates once when the body itself throws, including steps replayed from history", async () => {
        expect.hasAssertions();

        const refunds: unknown[] = [];
        const thrown = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) => {
                await ctx.step.do("charge", async () => "charge-1", {
                    rollback: async ({ output }) => {
                        refunds.push(output);
                    },
                });
                await ctx.step.sleep("wait", 5);

                throw new Error("out of stock");
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { thrown } });
        const instance = await host.bindings.thrown.create({});

        await expect(instance.status()).resolves.toMatchObject({ status: "waiting" });
        expect(refunds).toStrictEqual([]);

        elapse(15);
        await instance.resume();

        await expect(instance.status()).resolves.toMatchObject({ error: { message: "out of stock" }, status: "errored" });
        expect(refunds).toStrictEqual(["charge-1"]);
    });

    it("lets a rollback handler run a step", async () => {
        expect.hasAssertions();

        let refunds = 0;
        const refunding = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) => {
                await ctx.step.do("charge", async () => "charge-1", {
                    rollback: async () => {
                        await ctx.step.do("refund", async () => {
                            refunds += 1;
                        });
                    },
                });

                throw new Error("out of stock");
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { refunding } });
        const instance = await host.bindings.refunding.create({});

        await expect(instance.status()).resolves.toMatchObject({ status: "errored" });
        expect(refunds).toBe(1);
    });

    it("lets a running step finish before it is compensated, and starts no step from it", async () => {
        expect.hasAssertions();

        const landed = Promise.withResolvers<undefined>();
        const failed = Promise.withResolvers<undefined>();
        const events: string[] = [];
        const failing = defineWorkflow<Record<string, never>>({
            handler: async (ctx) =>
                Promise.all([
                    ctx.step.do(
                        "charge",
                        async () => {
                            await landed.promise;
                            events.push("charged");

                            return "charge-1";
                        },
                        {
                            rollback: async ({ output }) => {
                                events.push(`refund ${String(output)}`);
                            },
                        },
                    ),
                    ctx.step.do("notify", async () => {
                        await landed.promise;
                        // The instance has failed, so this never returns, and the unwind must not wait for it.
                        await ctx.step.do("mail", async () => events.push("mailed"));
                    }),
                    ctx.step.do("reserve", async () => {
                        failed.resolve(undefined);

                        throw new Error("out of stock");
                    }),
                ]),
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { failing } });
        const creating = host.bindings.failing.create({});

        await failed.promise;
        await nextMacrotask();
        landed.resolve(undefined);

        const instance = await creating;

        await expect(instance.status()).resolves.toMatchObject({ error: { message: "out of stock" }, status: "errored" });
        expect(events).toStrictEqual(["charged", "refund charge-1"]);
    });

    it("does not retry a step after the instance failed and was compensated", async () => {
        expect.hasAssertions();

        const backoff = Promise.withResolvers<number>();
        const events: string[] = [];
        const failing = defineWorkflow<Record<string, never>>({
            handler: async (ctx) =>
                Promise.all([
                    ctx.step.do(
                        "charge",
                        { retries: { delay: async () => backoff.promise, limit: 2 } },
                        async () => {
                            events.push("charge");

                            throw new Error("gateway timeout");
                        },
                        {
                            rollback: async ({ output }) => {
                                events.push(`refund ${String(output)}`);
                            },
                        },
                    ),
                    ctx.step.do("reserve", async () => {
                        throw new Error("out of stock");
                    }),
                ]),
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { failing } });
        const instance = await host.bindings.failing.create({});

        await expect(instance.status()).resolves.toMatchObject({ error: { message: "out of stock" }, status: "errored" });

        backoff.resolve(0);
        await nextMacrotask();

        expect(events).toStrictEqual(["charge", "refund undefined"]);
    });

    it("concurrent creates with one id start one run", async () => {
        expect.hasAssertions();

        let runs = 0;
        const counted = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) =>
                ctx.step.do("count", async () => {
                    runs += 1;

                    return "counted";
                }),
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { counted } });
        const [first, second, batch] = await Promise.all([
            host.bindings.counted.create({ id: "order-1" }),
            host.bindings.counted.create({ id: "order-1" }),
            host.bindings.counted.createBatch({ instances: [{ id: "order-1" }] }),
        ]);

        expect(second.id).toBe(first.id);
        // A batch refuses an id that is taken, and one being created is.
        expect(batch.errors).toStrictEqual([expect.objectContaining({ code: 409, id: "order-1" })]);
        expect(runs).toBe(1);
    });

    it("a failed create does not hold its id", async () => {
        expect.hasAssertions();

        const trivial = defineWorkflow<Record<string, never>, string>({
            handler: async () => "done",
        });
        const store = freshStore();

        vi.spyOn(store, "save").mockRejectedValueOnce(new Error("disk full"));

        const host = createNodeWorkflowHost({ store, workflows: { trivial } });

        await expect(host.bindings.trivial.create({ id: "order-1" })).rejects.toThrow("disk full");

        const retried = await host.bindings.trivial.create({ id: "order-1" });

        await expect(retried.status()).resolves.toMatchObject({ status: "complete" });
    });

    it("poll() resumes every due sleep, past one page of the engine's sweep", async () => {
        expect.hasAssertions();

        const sleeper = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) => {
                await ctx.step.sleep("wait", "1 minute");

                return "woke";
            },
        });

        const host = createNodeWorkflowHost({ store: freshStore(), workflows: { sleeper } });
        const batches = await Promise.all([host.bindings.sleeper.createBatch({ count: 100 }), host.bindings.sleeper.createBatch({ count: 50 })]);

        await expect(host.poll()).resolves.toBe(0);

        elapse(61_000);

        await expect(host.poll()).resolves.toBe(150);

        const statuses = await Promise.all(batches.flatMap((batch) => batch.created).map(async (instance) => instance.status()));

        expect(new Set(statuses.map((status) => status.output))).toStrictEqual(new Set(["woke"]));
    });

    it("poll() logs a run it cannot resume once and leaves it due", async () => {
        expect.hasAssertions();

        const sleeper = defineWorkflow<Record<string, never>, string>({
            handler: async (ctx) => {
                await ctx.step.sleep("wait", 5);

                return "woke";
            },
        });
        const store = freshStore();
        const before = createNodeWorkflowHost({ store, workflows: { sleeper } });
        const instance = await before.bindings.sleeper.create({});
        // The next deploy no longer declares the workflow.
        const after = createNodeWorkflowHost({ store, workflows: {} });
        const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);

        elapse(15);

        await expect(after.poll()).resolves.toBe(0);
        await expect(after.poll()).resolves.toBe(0);

        const calls = logged.mock.calls.map((call) => String(call[0]));

        logged.mockRestore();

        expect(calls).toStrictEqual([expect.stringContaining(instance.id)]);
        await expect(instance.status()).resolves.toMatchObject({ status: "waiting" });
    });
});
