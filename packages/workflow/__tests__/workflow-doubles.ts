import { vi } from "vitest";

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

export { fakeBinding, fakeInstance };
