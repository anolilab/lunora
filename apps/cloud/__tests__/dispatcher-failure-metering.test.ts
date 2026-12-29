import { describe, expect, it, vi } from "vitest";

import dispatcher from "../src/dispatcher/worker";
import type { AnalyticsEngineDatasetLike } from "../src/targets/cloudflare-wfp/analytics";
import { dispatcherEnv } from "./_helpers/dispatcher-env";

/** A dispatch that rejects must still write a 5xx data point: missing rows read as healthy. */

/** No control plane here on purpose: this is the `development` free tier (plan 475). */
const makeEnv = (fetchImpl: (request: Request) => Promise<Response>, analytics: AnalyticsEngineDatasetLike) =>
    dispatcherEnv({ development: true, tenant: fetchImpl, USAGE_ANALYTICS: analytics });

const request = (): Request => new Request("https://acme-app.lunora.app/api/orders");

describe("dispatcher metering on a failed dispatch", () => {
    it("writes a 5xx data point when the tenant worker throws", async () => {
        const writeDataPoint = vi.fn<AnalyticsEngineDatasetLike["writeDataPoint"]>();
        const env = makeEnv(() => Promise.reject(new Error("tenant exploded")), { writeDataPoint });

        await expect(dispatcher.fetch(request(), env)).rejects.toThrow("tenant exploded");

        expect(writeDataPoint).toHaveBeenCalledTimes(1);

        const point = writeDataPoint.mock.calls[0]?.[0] as { blobs: string[]; indexes: string[] };

        // blob3 is the outcome class the rollout guard reads. Without this the
        // candidate simply had no rows, and "no rows" reads as "nothing wrong".
        expect(point.blobs[2]).toBe("5xx");
        expect(point.indexes[0]).toBe("acme-app");
    });

    it("writes a data point when the script is missing from the namespace", async () => {
        const writeDataPoint = vi.fn<AnalyticsEngineDatasetLike["writeDataPoint"]>();
        const env = makeEnv(() => Promise.reject(new Error("Worker not found: acme-app")), { writeDataPoint });

        const response = await dispatcher.fetch(request(), env);

        expect(response.status).toBe(404);
        expect(writeDataPoint).toHaveBeenCalledTimes(1);
        expect((writeDataPoint.mock.calls[0]?.[0] as { blobs: string[] }).blobs[2]).toBe("5xx");
    });

    it("still meters exactly once on the ordinary success path", async () => {
        const writeDataPoint = vi.fn<AnalyticsEngineDatasetLike["writeDataPoint"]>();
        const env = makeEnv(() => Promise.resolve(new Response("ok", { status: 200 })), { writeDataPoint });

        await dispatcher.fetch(request(), env);

        expect(writeDataPoint).toHaveBeenCalledTimes(1);
        expect((writeDataPoint.mock.calls[0]?.[0] as { blobs: string[] }).blobs[2]).toBe("2xx");
    });

    it("does not fail the request when metering itself throws", async () => {
        const env = makeEnv(() => Promise.resolve(new Response("ok")), {
            writeDataPoint: () => {
                throw new Error("analytics binding unavailable");
            },
        });

        await expect(dispatcher.fetch(request(), env)).resolves.toMatchObject({ status: 200 });
    });
});
