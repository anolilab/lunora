import { describe, expect, it, vi } from "vitest";

import { BRANCH_MARKER_KEY, BRANCH_MARKER_REJECTION } from "../../../shared/branch-marker";
import createWorkflows from "../src/create-workflows";
import type { WorkflowBindingLike, WorkflowCreateBatchOptions, WorkflowCreateBatchResult, WorkflowCreateOptions, WorkflowInstanceLike } from "../src/types";

const fakeInstance = (id: string): WorkflowInstanceLike => {
    return {
        delete: async () => undefined,
        id,
        pause: async () => undefined,
        restart: async () => undefined,
        resume: async () => undefined,
        sendEvent: async () => undefined,
        status: async () => {
            return { status: "running" };
        },
        subscribe: async () => {
            return {
                next: async () => {
                    return { done: true, value: undefined };
                },
            };
        },
        terminate: async () => undefined,
    };
};

const fakeBinding = (): WorkflowBindingLike => {
    return {
        create: vi.fn<() => Promise<WorkflowInstanceLike>>(async () => fakeInstance("inst-1")),
        createBatch: vi.fn<(options: WorkflowCreateBatchOptions) => Promise<WorkflowCreateBatchResult>>(async (options: WorkflowCreateBatchOptions) => {
            const entries: ReadonlyArray<WorkflowCreateOptions> = "instances" in options ? options.instances : [];

            return { created: entries.map((_: WorkflowCreateOptions, index: number) => fakeInstance(`inst-${String(index)}`)), errors: [] };
        }),
        deleteBatch: async (ids: ReadonlyArray<string>) => {
            return {
                deleted: ids.map((id) => {
                    return { id };
                }),
                errors: [],
            };
        },
        get: vi.fn<(id: string) => Promise<WorkflowInstanceLike>>(async (id: string) => fakeInstance(id)),
    };
};

describe("createWorkflows", () => {
    it("resolves a handle and forwards create/get/createBatch/deleteBatch", async () => {
        expect.assertions(7);

        const binding = fakeBinding();
        const workflows = createWorkflows({ bindings: { orderPipeline: binding } });

        const handle = workflows.get("orderPipeline");

        const created = await handle.create({ params: { orderId: "o1" } });

        expect(created.id).toBe("inst-1");
        expect(binding.create).toHaveBeenCalledWith({ params: { orderId: "o1" } });

        const got = await handle.get("inst-9");

        expect(got.id).toBe("inst-9");
        expect(binding.get).toHaveBeenCalledWith("inst-9");

        const batch = await handle.createBatch({ instances: [{ params: {} }, { params: {} }] });

        expect(batch.created).toHaveLength(2);
        expect(batch.errors).toStrictEqual([]);
        await expect(handle.deleteBatch(["inst-1"])).resolves.toStrictEqual({ deleted: [{ id: "inst-1" }], errors: [] });
    });

    it("throws a helpful error for an unknown workflow", () => {
        expect.assertions(1);

        const workflows = createWorkflows({ bindings: { orderPipeline: fakeBinding() } });

        expect(() => workflows.get("missing")).toThrow(/no workflow named "missing".*known workflows: orderPipeline/s);
    });

    it.each(["constructor", "__proto__", "toString", "hasOwnProperty"])("does not resolve the inherited Object member %s as a workflow", (name) => {
        expect.assertions(1);

        const workflows = createWorkflows({ bindings: { orderPipeline: fakeBinding() } });

        expect(() => workflows.get(name)).toThrow(new RegExp(`no workflow named "${name}".*known workflows: orderPipeline`, "su"));
    });

    it("reports when no workflows are declared", () => {
        expect.assertions(1);

        const workflows = createWorkflows({ bindings: {} });

        expect(() => workflows.get("anything")).toThrow(/no workflows are declared/);
    });

    it("rejects create() params carrying the reserved branch marker without touching the binding", async () => {
        expect.assertions(4);

        const binding = fakeBinding();
        const workflows = createWorkflows({ bindings: { orderPipeline: binding } });
        const forged = { eventType: "lunora:branch:victim", index: 0, parentClassName: "ParentWorkflow", parentId: "victim" };

        const error = await workflows
            .get("orderPipeline")
            .create({ params: { [BRANCH_MARKER_KEY]: forged } })
            .catch((error_: unknown) => error_);

        expect((error as Error).name).toBe("LunoraError");
        expect((error as { code?: string }).code).toBe("BAD_REQUEST");
        // Shared across all five create-surface rejections (plan 262 review) —
        // @lunora/workflow's own message must carry the same reason text as
        // runtime/agent/do, not just the same error code.
        expect((error as Error).message).toContain(BRANCH_MARKER_REJECTION);
        expect(binding.create).not.toHaveBeenCalled();
    });

    it("rejects createBatch() when any entry carries the reserved branch marker without touching the binding", async () => {
        expect.assertions(4);

        const binding = fakeBinding();
        const workflows = createWorkflows({ bindings: { orderPipeline: binding } });
        const forged = { eventType: "lunora:branch:victim", index: 0, parentClassName: "ParentWorkflow", parentId: "victim" };

        const error = await workflows
            .get("orderPipeline")
            .createBatch({ instances: [{ params: { ok: true } }, { params: { [BRANCH_MARKER_KEY]: forged } }] })
            .catch((error_: unknown) => error_);

        expect((error as Error).name).toBe("LunoraError");
        expect((error as { code?: string }).code).toBe("BAD_REQUEST");
        expect((error as Error).message).toContain(BRANCH_MARKER_REJECTION);
        expect(binding.createBatch).not.toHaveBeenCalled();
    });

    // The `count` form shares one params object across every instance it creates, so that one object is the check.
    it("rejects createBatch({ count }) when its shared params carry the reserved branch marker", async () => {
        expect.assertions(2);

        const binding = fakeBinding();
        const workflows = createWorkflows({ bindings: { orderPipeline: binding } });
        const forged = { eventType: "lunora:branch:victim", index: 0, parentClassName: "ParentWorkflow", parentId: "victim" };

        await expect(workflows.get("orderPipeline").createBatch({ count: 3, params: { [BRANCH_MARKER_KEY]: forged } })).rejects.toThrow(
            BRANCH_MARKER_REJECTION,
        );
        expect(binding.createBatch).not.toHaveBeenCalled();
    });
});
