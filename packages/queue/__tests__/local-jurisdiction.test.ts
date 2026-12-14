import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetJurisdictionPinState } from "../../../shared/jurisdiction-pin";
import { createQueueCaptureSink } from "../src/capture";
import type { CapturedQueueMessage } from "../src/dispatch";

const WORKERD_ERROR = "Jurisdiction restrictions are not implemented in workerd.";

const record = (): CapturedQueueMessage => {
    return {
        attempts: 1,
        body: { ok: true },
        deadLettered: false,
        exportName: "myQueue",
        messageId: "m-1",
        outcome: "ack",
        queue: "my-queue",
        timestamp: 0,
    };
};

/** A SHARD namespace that, like the local runtime, throws when asked to pin. */
const localRuntimeShard = () => {
    const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(() => Promise.resolve(new Response(null, { status: 200 })));

    return {
        fetch,
        shard: {
            get: () => {
                return { fetch };
            },
            idFromName: (name: string) => name,
            jurisdiction: () => {
                throw new Error(WORKERD_ERROR);
            },
        },
    };
};

describe("queue capture with a jurisdiction the local runtime cannot pin", () => {
    let warn: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        resetJurisdictionPinState();
        warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    afterEach(() => {
        warn.mockRestore();
        resetJurisdictionPinState();
    });

    it("records into the un-pinned shard in development, warning once", async () => {
        expect.assertions(2);

        const { fetch, shard } = localRuntimeShard();

        await createQueueCaptureSink({ LUNORA_ADMIN_TOKEN: "tok", SHARD: shard, WORKER_ENV: "development" }, { jurisdiction: "eu" })([record()]);

        expect(fetch).toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalledTimes(1);
    });

    it("propagates the error for a worker that is not in development, and records nothing", async () => {
        expect.assertions(2);

        const { fetch, shard } = localRuntimeShard();

        await expect(
            createQueueCaptureSink({ LUNORA_ADMIN_TOKEN: "tok", SHARD: shard, WORKER_ENV: "production" }, { jurisdiction: "eu" })([record()]),
        ).rejects.toThrow(WORKERD_ERROR);
        expect(fetch).not.toHaveBeenCalled();
    });
});
