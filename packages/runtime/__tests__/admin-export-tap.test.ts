import { describe, expect, it, vi } from "vitest";

import { createWorker } from "../src/create-worker";
import { createMemoryCursorStore, defineExportSink } from "../src/export-tap";
import { fakeContext, noopNamespace } from "./helpers/admin-fixtures";

const ADMIN_TOKEN = "admin-bear";
const sink = defineExportSink({ deliver: async () => undefined, name: "warehouse" });

type CdcRequest = { limit?: number };

const setup = (options: { exportSinks?: Record<string, typeof sink>; withCursorStore?: boolean } = {}) => {
    const orchestrateCdcSync = vi.fn<(namespace: unknown, request: CdcRequest) => Promise<unknown>>(async () => {
        return { failed: 0, ok: 0, shards: [] };
    });
    const worker = createWorker({
        adminToken: ADMIN_TOKEN,
        exportCursorStore: options.withCursorStore === false ? undefined : createMemoryCursorStore(),
        exportSinks: "exportSinks" in options ? options.exportSinks : { warehouse: sink },
        queryCoordinator: { orchestrateCdcSync, registry: {} } as never,
        shardDO: noopNamespace,
    });
    const post = (body: unknown) =>
        worker.fetch(
            new Request("https://app.example/_lunora/admin/export-tap/run", {
                body: JSON.stringify(body),
                headers: { authorization: `Bearer ${ADMIN_TOKEN}`, "content-type": "application/json" },
                method: "POST",
            }),
            {},
            fakeContext,
        );

    return { orchestrateCdcSync, post };
};

describe("createWorker — admin export-tap run endpoint", () => {
    it.each([
        ["no sinks are configured", { exportSinks: undefined }],
        ["the configured sinks are empty", { exportSinks: {} }],
        ["no cursor store is configured", { withCursorStore: false }],
    ])("answers 400 when %s", async (_name, options) => {
        expect.assertions(3);

        const { orchestrateCdcSync, post } = setup(options);
        const response = await post({ sink: "warehouse", tables: ["t"] });

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toMatchObject({ error: { code: "EXPORT_TAP_NOT_CONFIGURED" } });
        expect(orchestrateCdcSync).not.toHaveBeenCalled();
    });

    it.each([
        ["a body without a sink", {}],
        ["a sink that is not a string", { sink: 7 }],
    ])("answers 400 for %s", async (_name, body) => {
        expect.assertions(3);

        const { orchestrateCdcSync, post } = setup();
        const response = await post(body);

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toMatchObject({ error: { code: "BAD_REQUEST" } });
        expect(orchestrateCdcSync).not.toHaveBeenCalled();
    });

    it("answers 404 for a sink that is not configured", async () => {
        expect.assertions(3);

        const { orchestrateCdcSync, post } = setup();
        const response = await post({ sink: "other", tables: ["t"] });

        expect(response.status).toBe(404);
        await expect(response.json()).resolves.toMatchObject({ error: { code: "NOT_FOUND" } });
        expect(orchestrateCdcSync).not.toHaveBeenCalled();
    });

    it("forwards a positive numeric limit to the drain", async () => {
        expect.assertions(2);

        const { orchestrateCdcSync, post } = setup();
        const response = await post({ limit: 25, sink: "warehouse", tables: ["t"] });

        expect(response.status).toBe(200);
        expect(orchestrateCdcSync.mock.calls[0]?.[1].limit).toBe(25);
    });

    it.each([
        ["zero", 0],
        ["negative", -3],
        ["a string", "25"],
    ])("drops a limit that is %s", async (_name, limit) => {
        expect.assertions(2);

        const { orchestrateCdcSync, post } = setup();
        const response = await post({ limit, sink: "warehouse", tables: ["t"] });

        expect(response.status).toBe(200);
        expect(orchestrateCdcSync.mock.calls[0]?.[1].limit).toBeUndefined();
    });
});
