import { describe, expect, it, vi } from "vitest";

import { LunoraAdminClient } from "../src/admin/admin-client";
import { createAdminToken, getAdminTokenIdentity, listAdminTokens, revokeAdminToken } from "../src/admin/admin-tokens";
import { getCronJobs, runCronJob } from "../src/admin/functions";
import { listGlobalTables } from "../src/admin/global-tables";
import type { AdminHost } from "../src/admin/host";
import { deleteKvKey, listKvNamespaces } from "../src/admin/kv";
import { queryLogArchive, shardTraffic } from "../src/admin/observability";
import {
    cancelScheduledJob,
    getDeploymentPause,
    getScheduledJob,
    listCronRuns,
    listDeadJobs,
    listScheduledHistory,
    listScheduledJobs,
    listSchedulerInstances,
    removeDeadJob,
    retryDeadJob,
    schedulerStatus,
    setDeploymentPause,
} from "../src/admin/scheduler";
import { listStorageBuckets, uploadStorageObject } from "../src/admin/storage";
import { listVectorIndexes } from "../src/admin/vector-indexes";
import {
    ADMIN_TOKEN_SELF_PATH,
    ADMIN_TOKENS_PATH,
    CRON_JOBS_PATH,
    CRON_JOBS_RUN_PATH,
    GLOBAL_TABLES_PATH,
    KV_NAMESPACES_PATH,
    KV_VALUE_PATH,
    LOG_ARCHIVE_PATH,
    PAUSE_PATH,
    SCHEDULED_CANCEL_PATH,
    SCHEDULED_CRON_RUNS_PATH,
    SCHEDULED_HISTORY_PATH,
    SCHEDULED_JOB_PATH,
    SCHEDULED_PATH,
    SHARD_TRAFFIC_PATH,
    STORAGE_BUCKETS_PATH,
    STORAGE_PATH,
    VECTOR_INDEXES_PATH,
} from "../src/client-paths";

interface RecordedCall {
    contentType?: string;
    method: string;
    path: string;
    payload?: unknown;
}

/** A host that records every request and answers with `response`. `assertOpen` is a spy the test can read. */
const recordingHost = (response: unknown = {}, closed = false) => {
    const calls: RecordedCall[] = [];
    const assertOpen = vi.fn<() => void>(() => {
        if (closed) {
            throw new Error("client closed");
        }
    });
    const host: AdminHost = {
        adminFetch: async (path, method, payload, contentType) => {
            calls.push({ contentType, method, path, payload });

            return response;
        },
        assertOpen,
    };

    return { assertOpen, calls, host };
};

describe("admin modules: request shape", () => {
    it("shardTraffic posts the table and maps a missing body to zeroed totals", async () => {
        expect.assertions(4);

        const { assertOpen, calls, host } = recordingHost();

        await expect(shardTraffic(host, "todos")).resolves.toStrictEqual({ failed: 0, ok: 0, shards: [] });
        expect(calls).toStrictEqual([{ contentType: undefined, method: "POST", path: SHARD_TRAFFIC_PATH, payload: { table: "todos" } }]);
        expect(assertOpen).toHaveBeenCalledTimes(1);
        expect(calls).toHaveLength(1);
    });

    it("addresses the scheduler instance a call names", async () => {
        expect.assertions(1);

        const { calls, host } = recordingHost({ cancelled: true, records: [] });
        const options = { instance: "tenant/a" };

        await listScheduledJobs(host, options);
        await getScheduledJob(host, "job 1", options);
        await listScheduledHistory(host, { cursor: "c1", ...options });
        await cancelScheduledJob(host, "job-1", options);
        await listDeadJobs(host, options);
        await retryDeadJob(host, "job-1", options);
        await removeDeadJob(host, "job-1", options);
        await schedulerStatus(host, options);

        expect(calls.map((call) => call.path)).toStrictEqual([
            "/_lunora/admin/scheduled?instance=tenant%2Fa",
            // eslint-disable-next-line no-secrets/no-secrets -- false positive: an admin route with its query, not a credential
            "/_lunora/admin/scheduled/job?id=job%201&instance=tenant%2Fa",
            "/_lunora/admin/scheduled/history?cursor=c1&instance=tenant%2Fa",
            "/_lunora/admin/scheduled/cancel?instance=tenant%2Fa",
            "/_lunora/admin/scheduled/dead?instance=tenant%2Fa",
            "/_lunora/admin/scheduled/dead/retry?instance=tenant%2Fa",
            "/_lunora/admin/scheduled/dead/cancel?instance=tenant%2Fa",
            "/_lunora/admin/scheduled/status?instance=tenant%2Fa",
        ]);
    });

    it("listSchedulerInstances reads the list and defaults to none", async () => {
        expect.assertions(3);

        const listed = recordingHost({ instances: ["default", "tenant-a"] });

        await expect(listSchedulerInstances(listed.host)).resolves.toStrictEqual(["default", "tenant-a"]);
        await expect(listSchedulerInstances(recordingHost({}).host)).resolves.toStrictEqual([]);
        expect(listed.calls[0]).toMatchObject({ method: "GET", path: "/_lunora/admin/scheduled/instances" });
    });

    it("listScheduledJobs gets the schedule and defaults to no records", async () => {
        expect.assertions(2);

        const { calls, host } = recordingHost();

        await expect(listScheduledJobs(host)).resolves.toStrictEqual([]);
        expect(calls[0]).toMatchObject({ method: "GET", path: SCHEDULED_PATH });
    });

    it("getScheduledJob gets one job by id and answers null on a miss", async () => {
        expect.assertions(3);

        const miss = recordingHost();

        await expect(getScheduledJob(miss.host, "job 1")).resolves.toBeNull();
        expect(miss.calls[0]).toMatchObject({ method: "GET", path: `${SCHEDULED_JOB_PATH}?id=job%201` });

        const hit = recordingHost({ record: { args: {}, completedAt: 5, enqueuedAt: 1, id: "job-1", scheduledFor: 2, state: "succeeded" } });

        await expect(getScheduledJob(hit.host, "job-1")).resolves.toMatchObject({ completedAt: 5, state: "succeeded" });
    });

    it("getDeploymentPause reads the flag and defaults to running and unsupported", async () => {
        expect.assertions(2);

        const { calls, host } = recordingHost();

        await expect(getDeploymentPause(host)).resolves.toStrictEqual({ paused: false, supported: false });
        expect(calls[0]).toMatchObject({ method: "GET", path: PAUSE_PATH });
    });

    it("setDeploymentPause posts the flag with its reason", async () => {
        expect.assertions(2);

        const { calls, host } = recordingHost({ paused: true, pausedAt: 5, reason: "incident", supported: true });

        await expect(setDeploymentPause(host, true, "incident")).resolves.toStrictEqual({ paused: true, pausedAt: 5, reason: "incident", supported: true });
        expect(calls[0]).toMatchObject({ method: "POST", path: PAUSE_PATH, payload: { paused: true, reason: "incident" } });
    });

    it("listCronRuns gets the cron run history and defaults to empty lists", async () => {
        expect.assertions(2);

        const { calls, host } = recordingHost();

        await expect(listCronRuns(host)).resolves.toStrictEqual({ inFlight: [], runs: [] });
        expect(calls[0]).toMatchObject({ method: "GET", path: SCHEDULED_CRON_RUNS_PATH });
    });

    it("listScheduledHistory gets the finished jobs and defaults to none", async () => {
        expect.assertions(2);

        const { calls, host } = recordingHost();

        await expect(listScheduledHistory(host)).resolves.toStrictEqual({ records: [] });
        expect(calls[0]).toMatchObject({ method: "GET", path: SCHEDULED_HISTORY_PATH });
    });

    it("listScheduledHistory hands back the cursor of a truncated page and forwards it for the next", async () => {
        expect.assertions(2);

        const { calls, host } = recordingHost({ cursor: "dt:42:job", records: [], truncated: true });

        await expect(listScheduledHistory(host, { cursor: "dt:1:a" })).resolves.toStrictEqual({ cursor: "dt:42:job", records: [] });
        expect(calls[0]).toMatchObject({ path: `${SCHEDULED_HISTORY_PATH}?cursor=dt%3A1%3Aa` });
    });

    it("cancelScheduledJob posts the id and reports cancelled only on an explicit true", async () => {
        expect.assertions(3);

        const silent = recordingHost();

        await expect(cancelScheduledJob(silent.host, "job-1")).resolves.toStrictEqual({ cancelled: false });
        expect(silent.calls[0]).toMatchObject({ method: "POST", path: SCHEDULED_CANCEL_PATH, payload: { id: "job-1" } });

        const confirmed = recordingHost({ cancelled: true });

        await expect(cancelScheduledJob(confirmed.host, "job-1")).resolves.toStrictEqual({ cancelled: true });
    });

    it("listStorageBuckets gets the bucket list and defaults to none", async () => {
        expect.assertions(2);

        const { calls, host } = recordingHost();

        await expect(listStorageBuckets(host)).resolves.toStrictEqual([]);
        expect(calls[0]).toMatchObject({ method: "GET", path: STORAGE_BUCKETS_PATH });
    });

    it("listGlobalTables returns the server's array untouched", async () => {
        expect.assertions(2);

        const tables = [{ name: "orders" }];
        const { calls, host } = recordingHost(tables);

        await expect(listGlobalTables(host)).resolves.toBe(tables);
        expect(calls[0]).toMatchObject({ method: "GET", path: GLOBAL_TABLES_PATH });
    });

    it("admin-token calls hit the tokens route with the right verb", async () => {
        expect.assertions(4);

        const { calls, host } = recordingHost();

        await expect(listAdminTokens(host)).resolves.toStrictEqual([]);

        await createAdminToken(host, { name: "ci" });
        await revokeAdminToken(host, "ci");

        expect(calls[0]).toMatchObject({ method: "GET", path: ADMIN_TOKENS_PATH });
        expect(calls[1]).toMatchObject({ method: "POST", path: ADMIN_TOKENS_PATH, payload: { name: "ci" } });
        expect(calls[2]).toMatchObject({ method: "DELETE", path: `${ADMIN_TOKENS_PATH}?name=ci` });
    });

    it("getAdminTokenIdentity returns the server's answer about the presented credential", async () => {
        expect.assertions(2);

        const identity = { kind: "named", name: "ci", scopes: [] };
        const { calls, host } = recordingHost(identity);

        await expect(getAdminTokenIdentity(host)).resolves.toBe(identity);
        expect(calls[0]).toMatchObject({ method: "GET", path: ADMIN_TOKEN_SELF_PATH });
    });

    it("listKvNamespaces gets the namespaces and defaults to none", async () => {
        expect.assertions(2);

        const { calls, host } = recordingHost();

        await expect(listKvNamespaces(host)).resolves.toStrictEqual([]);
        expect(calls[0]).toMatchObject({ method: "GET", path: KV_NAMESPACES_PATH });
    });

    it("getCronJobs gets the jobs and defaults to none", async () => {
        expect.assertions(2);

        const { calls, host } = recordingHost();

        await expect(getCronJobs(host)).resolves.toStrictEqual([]);
        expect(calls[0]).toMatchObject({ method: "GET", path: CRON_JOBS_PATH });
    });

    it("runCronJob posts the name and falls back to the requested name and ran: false", async () => {
        expect.assertions(2);

        const { calls, host } = recordingHost();

        await expect(runCronJob(host, "nightly")).resolves.toStrictEqual({ name: "nightly", ran: false });
        expect(calls[0]).toMatchObject({ method: "POST", path: CRON_JOBS_RUN_PATH, payload: { name: "nightly" } });
    });

    it("queryLogArchive defaults to an empty query and falls back to no rows", async () => {
        expect.assertions(3);

        const { calls, host } = recordingHost();

        await expect(queryLogArchive(host)).resolves.toStrictEqual({ nextCursor: undefined, rows: [] });
        expect(calls[0]).toMatchObject({ method: "POST", path: LOG_ARCHIVE_PATH, payload: {} });
        expect(calls).toHaveLength(1);
    });

    it("deleteKvKey sends a DELETE whose path carries the key and namespace", async () => {
        expect.assertions(3);

        const { calls, host } = recordingHost();

        await deleteKvKey(host, { key: "k 1", namespace: "ns" });

        expect(calls[0]?.method).toBe("DELETE");
        expect(calls[0]?.path.startsWith(KV_VALUE_PATH)).toBe(true);
        expect(calls[0]?.path).toContain("namespace=ns");
    });

    it("uploadStorageObject PUTs the body with its content type and returns the stored key", async () => {
        expect.assertions(3);

        const body = new Blob(["hi"]);
        const { calls, host } = recordingHost({ etag: "e1" });

        await expect(uploadStorageObject(host, { body, contentType: "text/plain", key: "a.txt" })).resolves.toStrictEqual({ etag: "e1", key: "a.txt" });
        expect(calls[0]).toMatchObject({ contentType: "text/plain", method: "PUT", payload: body });
        expect(calls[0]?.path).toBe(`${STORAGE_PATH}?key=a.txt`);
    });

    it("listVectorIndexes gets the indexes and defaults to none", async () => {
        expect.assertions(2);

        const { calls, host } = recordingHost();

        await expect(listVectorIndexes(host)).resolves.toStrictEqual([]);
        expect(calls[0]).toMatchObject({ method: "GET", path: VECTOR_INDEXES_PATH });
    });
});

describe("admin modules: closed client", () => {
    it("rejects instead of throwing when the client is closed, so callers can await the failure", async () => {
        expect.assertions(3);

        const { calls, host } = recordingHost({}, true);

        const pending = listScheduledJobs(host);

        expect(pending).toBeInstanceOf(Promise);
        await expect(pending).rejects.toThrow("client closed");
        expect(calls).toHaveLength(0);
    });
});

describe("lunoraClient admin wiring", () => {
    it("rejects an admin call on a closed client through the real assertOpen, without reaching fetch", async () => {
        expect.assertions(2);

        const fetchMock = vi.fn<typeof fetch>();
        const client = new LunoraAdminClient({
            fetch: fetchMock,
            url: "https://app.example",
            WebSocket: vi.fn<() => void>() as unknown as typeof WebSocket,
        });

        client.close();

        await expect(client.listScheduledJobs()).rejects.toThrow("LunoraClient is closed");
        expect(fetchMock).not.toHaveBeenCalled();
    });
});
