import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { recordRuntimeEnvironment, resetJurisdictionPinState } from "../../../shared/jurisdiction-pin";
import createScheduler from "../src/create-scheduler";
import type { DurableObjectNamespaceLike, FunctionReference } from "../src/types";

const WORKERD_ERROR = "Jurisdiction restrictions are not implemented in workerd.";
const fnRef: FunctionReference<"mutation"> = { __lunoraRef: "tasks:run" };

/** A SchedulerDO namespace that, like the local runtime, throws when asked to pin. */
const localRuntimeNamespace = (): { namespace: DurableObjectNamespaceLike } => {
    return {
        namespace: {
            get: () => {
                return {
                    fetch: async () => Response.json({ id: "id-1", scheduledFor: 1 }),
                };
            },
            idFromName: (name) => name,
            jurisdiction: () => {
                throw new Error(WORKERD_ERROR);
            },
        },
    };
};

describe("createScheduler with a jurisdiction the local runtime cannot pin", () => {
    let warn: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        resetJurisdictionPinState();
        warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    afterEach(() => {
        warn.mockRestore();
        resetJurisdictionPinState();
    });

    it("schedules against the un-pinned namespace in development, warning once", async () => {
        expect.assertions(2);

        recordRuntimeEnvironment({ WORKER_ENV: "development" });

        const { namespace } = localRuntimeNamespace();
        const scheduler = createScheduler({ jurisdiction: "eu", namespace });

        await expect(scheduler.runAfter(1000, fnRef, {})).resolves.toBeDefined();
        expect(warn).toHaveBeenCalledTimes(1);
    });

    it("propagates the error when the worker is deployed", async () => {
        expect.assertions(2);

        recordRuntimeEnvironment({ WORKER_ENV: "production" });

        const { namespace } = localRuntimeNamespace();
        const scheduler = createScheduler({ jurisdiction: "eu", namespace });

        await expect(scheduler.runAfter(1000, fnRef, {})).rejects.toThrow(WORKERD_ERROR);
        expect(warn).not.toHaveBeenCalled();
    });

    it("propagates the error when no environment was recorded", async () => {
        expect.assertions(1);

        const { namespace } = localRuntimeNamespace();

        await expect(createScheduler({ jurisdiction: "eu", namespace }).runAfter(1000, fnRef, {})).rejects.toThrow(WORKERD_ERROR);
    });
});
