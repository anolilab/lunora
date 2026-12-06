/**
 * Real-workerd boot smoke for `@lunora/workflow`.
 *
 * The Node unit suite exercises the context/dispatch glue against doubles;
 * this suite proves the generated-entrypoint shape actually runs on the real
 * Workflows engine (Miniflare-backed via `@cloudflare/vitest-plugin`).
 * Covered: the `LunoraWorkflow`-based `WorkflowEntrypoint` subclass boots in
 * workerd and executes its named durable steps to completion; the typed
 * `ctx.workflows` binding surface (`createWorkflows`) creates and reads
 * instances through a real `Workflow` binding; and the `__lunoraBranch`
 * reserved-params guard plus the unknown-name error fire at the real binding
 * boundary.
 *
 * Boundary: `ctx.run` (Lunora function dispatch from inside a step) needs a
 * running Lunora origin worker + admin bearer, so the smoke handler sticks to
 * native `step.do` work — the dispatch runner itself is covered by the Node
 * suite and `@lunora/dispatch`'s own tests.
 */
import { env, introspectWorkflowInstance } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";

import { BRANCH_MARKER_KEY } from "../../../../shared/branch-marker";
import { createWorkflowContext } from "../../src/create-workflow-context";
import createWorkflows from "../../src/create-workflows";
import type { WorkflowBindingLike } from "../../src/types";
import { orderParamsLog } from "../order-params-schema";
import type { SmokeParams } from "./test-worker";
import { declineLog, lazyLog, paramsLog, rollbackLog } from "./test-worker";

const workflows = createWorkflows({ bindings: { smokeWorkflow: env.WORKFLOW_SMOKE as unknown as WorkflowBindingLike } });

describe("@lunora/workflow (workerd)", () => {
    it("runs a generated LunoraWorkflow entrypoint to completion on the real engine", async () => {
        expect.hasAssertions();

        const id = "smoke-run-1";
        const instance = await introspectWorkflowInstance(env.WORKFLOW_SMOKE, id);

        try {
            const handle = workflows.get<SmokeParams>("smokeWorkflow");
            const created = await handle.create({ id, params: { orderId: "42" } });

            expect(created.id).toBe(id);

            await instance.waitForStatus("complete");

            // Both named durable steps ran, in order, with the params threaded
            // through the Lunora run context.
            await expect(instance.waitForStepResult({ name: "load" })).resolves.toBe("order:42");
            await expect(instance.waitForStepResult({ name: "charge" })).resolves.toBe("order:42:charged");
            await expect(instance.getOutput()).resolves.toEqual({ charged: "order:42:charged", loaded: "order:42" });
        } finally {
            await instance.dispose();
        }
    });

    it("runs an entrypoint whose definition is a loader, loading it when the run starts", async () => {
        expect.hasAssertions();

        const id = "lazy-run-1";
        const instance = await introspectWorkflowInstance(env.WORKFLOW_LAZY, id);
        const loadsBefore = lazyLog.loads;

        try {
            await env.WORKFLOW_LAZY.create({ id, params: { orderId: "7" } });
            await instance.waitForStatus("complete");

            await expect(instance.getOutput()).resolves.toBe("lazy:7");
            expect(lazyLog.loads).toBeGreaterThan(loadsBefore);
        } finally {
            await instance.dispose();
        }
    });

    it("signals a branch parent when a lazy definition fails to load", async () => {
        expect.hasAssertions();

        const parent = await introspectWorkflowInstance(env.WORKFLOW_BRANCH_PARENT, "branch-parent-1");
        const child = await introspectWorkflowInstance(env.WORKFLOW_LAZY_FAIL, "branch-child-1");

        try {
            await env.WORKFLOW_BRANCH_PARENT.create({ id: "branch-parent-1", params: {} });
            await env.WORKFLOW_LAZY_FAIL.create({
                id: "branch-child-1",
                params: {
                    [BRANCH_MARKER_KEY]: { eventType: "lunora:branch:fail", index: 0, parentClassName: "BranchParentWorkflow", parentId: "branch-parent-1" },
                },
            });

            await parent.waitForStatus("complete");

            // The parent got the child's failure instead of waiting out its `waitForEvent` timeout.
            await expect(parent.getOutput()).resolves.toMatchObject({ error: { message: "lazy module failed to evaluate" }, status: "error" });
        } finally {
            await parent.dispose();
            await child.dispose();
        }
    });

    it("hands the handler the params schema's output", async () => {
        expect.hasAssertions();

        const id = "params-valid-1";
        const instance = await introspectWorkflowInstance(env.WORKFLOW_PARAMS, id);

        try {
            await env.WORKFLOW_PARAMS.create({ id, params: { orderId: "9" } });
            await instance.waitForStatus("complete");

            await expect(instance.getOutput()).resolves.toStrictEqual({ instanceId: id, params: { orderId: "9", priority: "normal" } });
        } finally {
            await instance.dispose();
        }
    });

    it("errors an instance whose params fail the schema before the handler runs", async () => {
        expect.hasAssertions();

        const id = "params-invalid-1";
        const instance = await introspectWorkflowInstance(env.WORKFLOW_PARAMS, id);
        const runsBefore = paramsLog.runs;
        const validationsBefore = orderParamsLog.validations;

        try {
            // Bypasses the typed surface on purpose: a dashboard or REST start is not type-checked.
            await env.WORKFLOW_PARAMS.create({ id, params: { orderId: 9 } as unknown as { orderId: string } });
            await instance.waitForStatus("errored");

            await expect(instance.getError()).resolves.toMatchObject({
                // The engine prefixes the error's name.
                message: expect.stringContaining('@lunora/workflow: workflow "paramsWorkflow" rejected its params: orderId: Expected string'),
            });
            expect(paramsLog.runs).toBe(runsBefore);
            // Checked once: the failure is not retried.
            expect(orderParamsLog.validations).toBe(validationsBefore + 1);
        } finally {
            await instance.dispose();
        }
    });

    it("signals a branch parent when a branch child's params fail the schema", async () => {
        expect.hasAssertions();

        const parent = await introspectWorkflowInstance(env.WORKFLOW_BRANCH_PARENT, "branch-parent-2");
        const child = await introspectWorkflowInstance(env.WORKFLOW_PARAMS, "branch-child-2");

        try {
            await env.WORKFLOW_BRANCH_PARENT.create({ id: "branch-parent-2", params: {} });
            await env.WORKFLOW_PARAMS.create({
                id: "branch-child-2",
                params: {
                    [BRANCH_MARKER_KEY]: { eventType: "lunora:branch:fail", index: 0, parentClassName: "BranchParentWorkflow", parentId: "branch-parent-2" },
                } as unknown as { orderId: string },
            });

            await parent.waitForStatus("complete");

            await expect(parent.getOutput()).resolves.toMatchObject({ error: { message: expect.stringContaining("rejected its params") }, status: "error" });
        } finally {
            await parent.dispose();
            await child.dispose();
        }
    });

    it("resolves a workflow declared in wrangler exports through ctx.exports, keyed by class", async () => {
        expect.hasAssertions();

        const id = "smoke-exports-1";
        const instance = await introspectWorkflowInstance(env.WORKFLOW_SMOKE, id);

        try {
            // No env binding under the class name: only `ctx.exports` can supply it.
            const viaExports = createWorkflowContext({}, [{ className: "SmokeWorkflow", exportName: "smokeWorkflow" }], exports);

            await viaExports.get<SmokeParams>("smokeWorkflow").create({ id, params: { orderId: "7" } });
            await instance.waitForStatus("complete");

            await expect(instance.getOutput()).resolves.toEqual({ charged: "order:7:charged", loaded: "order:7" });
        } finally {
            await instance.dispose();
        }
    });

    // The shape the deprecated array form lost: an entry the engine refuses is reported at its index, and the rest are created.
    it("createBatch through ctx.exports reports a duplicate id in errors and still creates the other instances", async () => {
        expect.hasAssertions();

        const viaExports = createWorkflowContext({}, [{ className: "SmokeWorkflow", exportName: "smokeWorkflow" }], exports);
        const handle = viaExports.get<SmokeParams>("smokeWorkflow");

        const result = await handle.createBatch({
            instances: [
                { id: "batch-dup-a", params: { orderId: "a" } },
                { id: "batch-dup-a", params: { orderId: "a" } },
                { id: "batch-dup-c", params: { orderId: "c" } },
            ],
        });

        expect(result.created.map((instance) => instance.id).toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["batch-dup-a", "batch-dup-c"]);
        expect(result.errors).toStrictEqual([expect.objectContaining({ id: "batch-dup-a", index: 1 })]);
    });

    it("createBatch({ count }) through ctx.exports creates count instances that share their params", async () => {
        expect.hasAssertions();

        const viaExports = createWorkflowContext({}, [{ className: "SmokeWorkflow", exportName: "smokeWorkflow" }], exports);
        const result = await viaExports.get<SmokeParams>("smokeWorkflow").createBatch({ count: 2, params: { orderId: "n" } });

        expect(result.created).toHaveLength(2);
        expect(result.errors).toStrictEqual([]);
    });

    it("ctx.workflows.get(name).get(id) reads a real instance's status", async () => {
        expect.hasAssertions();

        const id = "smoke-run-2";
        const instance = await introspectWorkflowInstance(env.WORKFLOW_SMOKE, id);

        try {
            const handle = workflows.get<SmokeParams>("smokeWorkflow");

            await handle.create({ id, params: { orderId: "7" } });
            await instance.waitForStatus("complete");

            const fetched = await handle.get(id);
            const status = await fetched.status();

            expect(fetched.id).toBe(id);
            expect(status.status).toBe("complete");
        } finally {
            await instance.dispose();
        }
    });

    it("rejects the reserved branch-marker key at the real binding boundary", async () => {
        expect.hasAssertions();

        const handle = workflows.get("smokeWorkflow");

        await expect(handle.create({ params: { [BRANCH_MARKER_KEY]: { forged: true } } })).rejects.toThrow(
            /may not contain the reserved workflow branch-marker key/,
        );
    });

    it("throws a directed error for an undeclared workflow name", () => {
        expect.hasAssertions();

        expect(() => workflows.get("nope")).toThrow(/no workflow named "nope".*known workflows: smokeWorkflow/);
    });

    // A `409 DISPATCH_IN_PROGRESS` is the shard saying the step's own earlier
    // attempt is still running the call. Thrown out of the step, the engine
    // charges it as a failed attempt — so a call slower than the step's retry
    // ladder errored the instance while its work was still in flight. Handled
    // inside the step instead, it is waited out and never touches the budget.
    it("waits out a DISPATCH_IN_PROGRESS decline inside the step without spending its retry budget", async () => {
        expect.hasAssertions();

        const id = "decline-run-1";
        const instance = await introspectWorkflowInstance(env.WORKFLOW_DECLINE, id);

        declineLog.attempts.length = 0;
        declineLog.dispatches = 0;

        try {
            // Three declines against a step allowed two retries: every attempt the
            // engine has would be spent on a decline.
            await env.WORKFLOW_DECLINE.create({ id, params: { declines: 3 } });

            await instance.waitForStatus("complete");

            await expect(instance.getOutput()).resolves.toBe("charged");
            // COUNTS: the step body was entered once (attempt 1), and the one call
            // it made was re-checked until the origin answered.
            expect(declineLog.attempts).toStrictEqual([1]);
            expect(declineLog.dispatches).toBe(4);
        } finally {
            await instance.dispose();
        }
    }, 60_000);

    // The wait above can outlast a step's own `timeout`. Cut short by the engine,
    // the attempt fails either way, but the abandoned wait keeps re-dispatching
    // next to the retry. It has to end with the decline before the timeout, so
    // the attempt is charged once and nothing from it runs on afterwards.
    it("ends a decline wait before the step's timeout, so the attempt fails once and stops dispatching", async () => {
        expect.hasAssertions();

        const id = "timed-decline-run-1";
        const instance = await introspectWorkflowInstance(env.WORKFLOW_TIMED_DECLINE, id);

        declineLog.attempts.length = 0;
        declineLog.configs.length = 0;
        declineLog.dispatchedBy.length = 0;

        try {
            // Eight declines outlast two 6s attempts (each wait gives up 2s before
            // its timeout) and are gone by the third.
            await env.WORKFLOW_TIMED_DECLINE.create({ id, params: { declines: 8 } });

            await instance.waitForStatus("complete");

            await expect(instance.getOutput()).resolves.toBe("charged");
            // The engine hands the step its timeout, which is what the wait reads.
            expect(declineLog.configs).toHaveLength(3);
            expect(declineLog.configs).toStrictEqual(Array.from({ length: 3 }, () => expect.objectContaining({ timeout: "6 seconds" })));
            // COUNTS: attempts 1 and 2 each dispatched at +0s, +1s and +3s, then
            // gave up with the decline (keeping 1s of the 4s window for a last
            // dispatch); attempt 3 met the last two declines and was served on
            // its third call. No attempt dispatched after the next one began.
            expect(declineLog.attempts).toStrictEqual([1, 2, 3]);
            expect(declineLog.dispatchedBy).toStrictEqual([1, 1, 1, 2, 2, 2, 3, 3, 3]);
        } finally {
            await instance.dispose();
        }
    }, 60_000);

    // A rollback's decline wait is bounded by `rollbackConfig.timeout` because
    // of what this pins: the engine hands the rollback the FORWARD step's
    // config, not its own. If this ever reads "7 seconds", `run-step.ts` can go
    // back to reading `ctx.config`.
    it("hands a rollback the forward step's config, not its rollbackConfig", async () => {
        expect.hasAssertions();

        const id = "rollback-config-run-1";
        const instance = await introspectWorkflowInstance(env.WORKFLOW_ROLLBACK_CONFIG, id);

        rollbackLog.length = 0;

        try {
            await env.WORKFLOW_ROLLBACK_CONFIG.create({ id, params: {} });

            await vi.waitFor(
                () => {
                    expect(rollbackLog).toHaveLength(1);
                },
                { interval: 100, timeout: 20_000 },
            );

            expect(rollbackLog).toStrictEqual([expect.objectContaining({ timeout: "1 hour" })]);
        } finally {
            await instance.dispose();
        }
    }, 60_000);
});
