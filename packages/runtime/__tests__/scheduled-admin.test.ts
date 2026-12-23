import { describe, expect, it } from "vitest";

import type { ExecutionContextLike } from "../src/create-worker";
import { createWorker } from "../src/create-worker";
import type { ShardNamespaceLike } from "../src/resolve-shard";

const fakeContext: ExecutionContextLike = {
    passThroughOnException: () => undefined,
    waitUntil: () => undefined,
};

const noopNamespace: ShardNamespaceLike = {
    get: () => {
        return { fetch: async () => new Response("not used", { status: 200 }) };
    },
    idFromName: (name) => {
        return { __name: name };
    },
};

const ADMIN_TOKEN = "admin-bear";

const RECORDS = [{ args: {}, enqueuedAt: 1, functionPath: "email:send", id: "j1", scheduledFor: 2000 }];

const STATUS = { backlog: 5, inFlight: 2, pools: [{ inFlight: 2, maxConcurrency: 3, name: "mail", queued: 5 }] };

const DEAD_RECORDS = [{ args: {}, attempts: 6, enqueuedAt: 1, functionPath: "email:send", id: "j9", scheduledFor: 2000 }];

/** A scheduler namespace whose stub records the requests it receives. */
const recordingScheduler = (): { calls: { body: string; method: string; pathname: string }[]; idArgs: string[]; namespace: ShardNamespaceLike } => {
    const calls: { body: string; method: string; pathname: string }[] = [];
    const idArgs: string[] = [];

    const stub = {
        fetch: async (request: Request): Promise<Response> => {
            const url = new URL(request.url);
            const body = request.method === "POST" ? await request.text() : "";

            calls.push({ body, method: request.method, pathname: url.pathname });

            if (url.pathname === "/list") {
                return Response.json({ records: RECORDS });
            }

            if (url.pathname === "/status") {
                return Response.json(STATUS);
            }

            if (url.pathname === "/dead") {
                return Response.json({ records: DEAD_RECORDS });
            }

            if (url.pathname === "/cron/runs") {
                return Response.json({ inFlight: [], runs: [{ name: "digest", status: "skipped" }] });
            }

            if (url.pathname === "/history") {
                return Response.json({ records: [{ ...RECORDS[0], completedAt: 3000, state: "succeeded" }], truncated: false });
            }

            if (url.pathname === "/get") {
                return Response.json({ record: { ...RECORDS[0], id: url.searchParams.get("id"), state: "running" } });
            }

            if (url.pathname === "/dead/retry") {
                return Response.json({ id: "j9", retried: true, scheduledFor: 3000 });
            }

            if (url.pathname === "/dead/cancel") {
                return Response.json({ removed: true });
            }

            if (url.pathname === "/complete") {
                return Response.json({ inFlight: 0 });
            }

            return Response.json({ cancelled: true });
        },
    };

    const namespace: ShardNamespaceLike = {
        get: () => stub,
        idFromName: (name) => {
            idArgs.push(name);

            return { __name: name };
        },
    };

    return { calls, idArgs, namespace };
};

describe("createWorker — scheduled admin endpoints", () => {
    it("list rejects without a valid admin bearer (403)", async () => {
        expect.assertions(1);

        const { namespace } = recordingScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: namespace, shardDO: noopNamespace });

        const response = await worker.fetch(new Request("https://app.example/_lunora/admin/scheduled", { method: "GET" }), {}, fakeContext);

        expect(response.status).toBe(403);
    });

    it("list reports SCHEDULER_NOT_CONFIGURED when no namespace is bound (400)", async () => {
        expect.assertions(2);

        const worker = createWorker({ adminToken: ADMIN_TOKEN, shardDO: noopNamespace });

        const response = await worker.fetch(
            new Request("https://app.example/_lunora/admin/scheduled", { headers: { authorization: `Bearer ${ADMIN_TOKEN}` }, method: "GET" }),
            {},
            fakeContext,
        );

        expect(response.status).toBe(400);

        const body: { error: { code: string } } = await response.json();

        expect(body.error.code).toBe("SCHEDULER_NOT_CONFIGURED");
    });

    it("list forwards GET /list to the default scheduler instance", async () => {
        expect.assertions(4);

        const { calls, idArgs, namespace } = recordingScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: namespace, shardDO: noopNamespace });

        const response = await worker.fetch(
            new Request("https://app.example/_lunora/admin/scheduled", { headers: { authorization: `Bearer ${ADMIN_TOKEN}` }, method: "GET" }),
            {},
            fakeContext,
        );

        expect(response.status).toBe(200);

        const body: { records: unknown } = await response.json();

        expect(body.records).toEqual(RECORDS);
        expect(calls).toEqual([{ body: "", method: "GET", pathname: "/list" }]);
        expect(idArgs).toEqual(["default"]);
    });

    it("list targets a named scheduler instance", async () => {
        expect.assertions(1);

        const { idArgs, namespace } = recordingScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: namespace, schedulerInstanceName: "tenant-a", shardDO: noopNamespace });

        await worker.fetch(
            new Request("https://app.example/_lunora/admin/scheduled", { headers: { authorization: `Bearer ${ADMIN_TOKEN}` }, method: "GET" }),
            {},
            fakeContext,
        );

        expect(idArgs).toEqual(["tenant-a"]);
    });

    it("list rejects non-GET (405)", async () => {
        expect.assertions(1);

        const { namespace } = recordingScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: namespace, shardDO: noopNamespace });

        const response = await worker.fetch(
            new Request("https://app.example/_lunora/admin/scheduled", { headers: { authorization: `Bearer ${ADMIN_TOKEN}` }, method: "POST" }),
            {},
            fakeContext,
        );

        expect(response.status).toBe(405);
    });

    it("status rejects without a valid admin bearer (403)", async () => {
        expect.assertions(2);

        const { calls, namespace } = recordingScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: namespace, shardDO: noopNamespace });

        const response = await worker.fetch(new Request("https://app.example/_lunora/admin/scheduled/status", { method: "GET" }), {}, fakeContext);

        expect(response.status).toBe(403);
        // The admin gate rejects before the request ever reaches the DO stub.
        expect(calls).toEqual([]);
    });

    it("status reports SCHEDULER_NOT_CONFIGURED when no namespace is bound (400)", async () => {
        expect.assertions(2);

        const worker = createWorker({ adminToken: ADMIN_TOKEN, shardDO: noopNamespace });

        const response = await worker.fetch(
            new Request("https://app.example/_lunora/admin/scheduled/status", { headers: { authorization: `Bearer ${ADMIN_TOKEN}` }, method: "GET" }),
            {},
            fakeContext,
        );

        expect(response.status).toBe(400);

        const body: { error: { code: string } } = await response.json();

        expect(body.error.code).toBe("SCHEDULER_NOT_CONFIGURED");
    });

    it("status forwards GET /status to the default scheduler instance and returns the backlog", async () => {
        expect.assertions(4);

        const { calls, idArgs, namespace } = recordingScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: namespace, shardDO: noopNamespace });

        const response = await worker.fetch(
            new Request("https://app.example/_lunora/admin/scheduled/status", { headers: { authorization: `Bearer ${ADMIN_TOKEN}` }, method: "GET" }),
            {},
            fakeContext,
        );

        expect(response.status).toBe(200);

        const body: unknown = await response.json();

        expect(body).toEqual(STATUS);
        expect(calls).toEqual([{ body: "", method: "GET", pathname: "/status" }]);
        expect(idArgs).toEqual(["default"]);
    });

    it("status targets a named scheduler instance", async () => {
        expect.assertions(1);

        const { idArgs, namespace } = recordingScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: namespace, schedulerInstanceName: "tenant-a", shardDO: noopNamespace });

        await worker.fetch(
            new Request("https://app.example/_lunora/admin/scheduled/status", { headers: { authorization: `Bearer ${ADMIN_TOKEN}` }, method: "GET" }),
            {},
            fakeContext,
        );

        expect(idArgs).toEqual(["tenant-a"]);
    });

    it("status rejects non-GET (405)", async () => {
        expect.assertions(1);

        const { namespace } = recordingScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: namespace, shardDO: noopNamespace });

        const response = await worker.fetch(
            new Request("https://app.example/_lunora/admin/scheduled/status", { headers: { authorization: `Bearer ${ADMIN_TOKEN}` }, method: "POST" }),
            {},
            fakeContext,
        );

        expect(response.status).toBe(405);
    });

    it("cancel forwards POST /cancel with the id", async () => {
        expect.assertions(3);

        const { calls, namespace } = recordingScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: namespace, shardDO: noopNamespace });

        const response = await worker.fetch(
            new Request("https://app.example/_lunora/admin/scheduled/cancel", {
                body: JSON.stringify({ id: "j1" }),
                headers: { authorization: `Bearer ${ADMIN_TOKEN}`, "content-type": "application/json" },
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(response.status).toBe(200);

        const body: { cancelled: boolean } = await response.json();

        expect(body.cancelled).toBe(true);
        expect(calls).toEqual([{ body: JSON.stringify({ id: "j1" }), method: "POST", pathname: "/cancel" }]);
    });

    it("cancel rejects a missing id (400)", async () => {
        expect.assertions(2);

        const { calls, namespace } = recordingScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: namespace, shardDO: noopNamespace });

        const response = await worker.fetch(
            new Request("https://app.example/_lunora/admin/scheduled/cancel", {
                body: JSON.stringify({}),
                headers: { authorization: `Bearer ${ADMIN_TOKEN}`, "content-type": "application/json" },
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(response.status).toBe(400);
        expect(calls).toEqual([]);
    });

    it("dead-letter list forwards GET /dead and returns the parked records", async () => {
        expect.assertions(3);

        const { calls, namespace } = recordingScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: namespace, shardDO: noopNamespace });

        const response = await worker.fetch(
            new Request("https://app.example/_lunora/admin/scheduled/dead", { headers: { authorization: `Bearer ${ADMIN_TOKEN}` }, method: "GET" }),
            {},
            fakeContext,
        );

        expect(response.status).toBe(200);

        const body: { records: unknown[] } = await response.json();

        expect(body.records).toEqual(DEAD_RECORDS);
        expect(calls).toEqual([{ body: "", method: "GET", pathname: "/dead" }]);
    });

    it("history forwards GET /history and returns the finished jobs", async () => {
        expect.assertions(2);

        const { calls, namespace } = recordingScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: namespace, shardDO: noopNamespace });

        const response = await worker.fetch(
            new Request("https://app.example/_lunora/admin/scheduled/history", { headers: { authorization: `Bearer ${ADMIN_TOKEN}` }, method: "GET" }),
            {},
            fakeContext,
        );

        await expect(response.json()).resolves.toMatchObject({ records: [{ id: "j1", state: "succeeded" }] });
        expect(calls).toEqual([{ body: "", method: "GET", pathname: "/history" }]);
    });

    it("cron-runs forwards GET /cron/runs", async () => {
        expect.assertions(2);

        const { calls, namespace } = recordingScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: namespace, shardDO: noopNamespace });

        const response = await worker.fetch(
            new Request("https://app.example/_lunora/admin/scheduled/cron-runs", { headers: { authorization: `Bearer ${ADMIN_TOKEN}` } }),
            {},
            fakeContext,
        );

        await expect(response.json()).resolves.toMatchObject({ runs: [{ name: "digest", status: "skipped" }] });
        expect(calls).toEqual([{ body: "", method: "GET", pathname: "/cron/runs" }]);
    });

    it("job forwards GET /get with the id, and refuses a missing id (400) or no bearer (403)", async () => {
        expect.assertions(4);

        const { calls, namespace } = recordingScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: namespace, shardDO: noopNamespace });
        const authorization = `Bearer ${ADMIN_TOKEN}`;

        const hit = await worker.fetch(new Request("https://app.example/_lunora/admin/scheduled/job?id=j1", { headers: { authorization } }), {}, fakeContext);
        const missing = await worker.fetch(new Request("https://app.example/_lunora/admin/scheduled/job", { headers: { authorization } }), {}, fakeContext);
        const anonymous = await worker.fetch(new Request("https://app.example/_lunora/admin/scheduled/job?id=j1"), {}, fakeContext);

        await expect(hit.json()).resolves.toMatchObject({ record: { id: "j1", state: "running" } });
        expect(missing.status).toBe(400);
        expect(anonymous.status).toBe(403);
        expect(calls).toEqual([{ body: "", method: "GET", pathname: "/get" }]);
    });

    it("dead-letter list rejects non-GET (405)", async () => {
        expect.assertions(1);

        const { namespace } = recordingScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: namespace, shardDO: noopNamespace });

        const response = await worker.fetch(
            new Request("https://app.example/_lunora/admin/scheduled/dead", { headers: { authorization: `Bearer ${ADMIN_TOKEN}` }, method: "POST" }),
            {},
            fakeContext,
        );

        expect(response.status).toBe(405);
    });

    it("dead-letter retry forwards POST /dead/retry with the id", async () => {
        expect.assertions(3);

        const { calls, namespace } = recordingScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: namespace, shardDO: noopNamespace });

        const response = await worker.fetch(
            new Request("https://app.example/_lunora/admin/scheduled/dead/retry", {
                body: JSON.stringify({ id: "j9" }),
                headers: { authorization: `Bearer ${ADMIN_TOKEN}`, "content-type": "application/json" },
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(response.status).toBe(200);

        const body: { retried: boolean } = await response.json();

        expect(body.retried).toBe(true);
        expect(calls).toEqual([{ body: JSON.stringify({ id: "j9" }), method: "POST", pathname: "/dead/retry" }]);
    });

    it("dead-letter cancel forwards POST /dead/cancel with the id", async () => {
        expect.assertions(3);

        const { calls, namespace } = recordingScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: namespace, shardDO: noopNamespace });

        const response = await worker.fetch(
            new Request("https://app.example/_lunora/admin/scheduled/dead/cancel", {
                body: JSON.stringify({ id: "j9" }),
                headers: { authorization: `Bearer ${ADMIN_TOKEN}`, "content-type": "application/json" },
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(response.status).toBe(200);

        const body: { removed: boolean } = await response.json();

        expect(body.removed).toBe(true);
        expect(calls).toEqual([{ body: JSON.stringify({ id: "j9" }), method: "POST", pathname: "/dead/cancel" }]);
    });

    it("dead-letter actions reject a missing id (400) without reaching the DO", async () => {
        expect.assertions(3);

        const { calls, namespace } = recordingScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: namespace, shardDO: noopNamespace });

        const retry = await worker.fetch(
            new Request("https://app.example/_lunora/admin/scheduled/dead/retry", {
                body: JSON.stringify({}),
                headers: { authorization: `Bearer ${ADMIN_TOKEN}`, "content-type": "application/json" },
                method: "POST",
            }),
            {},
            fakeContext,
        );
        const cancel = await worker.fetch(
            new Request("https://app.example/_lunora/admin/scheduled/dead/cancel", {
                body: JSON.stringify({}),
                headers: { authorization: `Bearer ${ADMIN_TOKEN}`, "content-type": "application/json" },
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(retry.status).toBe(400);
        expect(cancel.status).toBe(400);
        expect(calls).toEqual([]);
    });

    it("ws proxies the upgrade to the scheduler's /ws with a valid bearer", async () => {
        expect.assertions(1);

        const { calls, namespace } = recordingScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: namespace, shardDO: noopNamespace });

        await worker.fetch(
            new Request("https://app.example/_lunora/admin/scheduled/ws", { headers: { authorization: `Bearer ${ADMIN_TOKEN}`, Upgrade: "websocket" } }),
            {},
            fakeContext,
        );

        expect(calls).toEqual([{ body: "", method: "GET", pathname: "/ws" }]);
    });

    it("ws refuses the raw master token in ?token= (no opt-out)", async () => {
        expect.assertions(2);

        const { calls, namespace } = recordingScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: namespace, shardDO: noopNamespace });

        const response = await worker.fetch(
            new Request(`https://app.example/_lunora/admin/scheduled/ws?token=${ADMIN_TOKEN}`, { headers: { Upgrade: "websocket" } }),
            {},
            fakeContext,
        );

        expect(response.status).toBe(403);
        expect(calls).toEqual([]);
    });

    it("ws rejects an upgrade with no admin credentials (403)", async () => {
        expect.assertions(2);

        const { calls, namespace } = recordingScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: namespace, shardDO: noopNamespace });

        const response = await worker.fetch(
            new Request("https://app.example/_lunora/admin/scheduled/ws", { headers: { Upgrade: "websocket" } }),
            {},
            fakeContext,
        );

        expect(response.status).toBe(403);
        expect(calls).toEqual([]);
    });

    it("ws rejects a non-upgrade request (426)", async () => {
        expect.assertions(1);

        const { namespace } = recordingScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: namespace, shardDO: noopNamespace });

        const response = await worker.fetch(
            new Request(`https://app.example/_lunora/admin/scheduled/ws?token=${ADMIN_TOKEN}`, { method: "GET" }),
            {},
            fakeContext,
        );

        expect(response.status).toBe(426);
    });

    it("pool release forwards POST /complete with the id and pool", async () => {
        expect.assertions(3);

        const { calls, namespace } = recordingScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: namespace, shardDO: noopNamespace });

        const response = await worker.fetch(
            new Request("https://app.example/_lunora/admin/scheduled/pool/release", {
                body: JSON.stringify({ id: "j1", pool: "mail" }),
                headers: { authorization: `Bearer ${ADMIN_TOKEN}`, "content-type": "application/json" },
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(response.status).toBe(200);

        const body: { inFlight: number } = await response.json();

        expect(body.inFlight).toBe(0);
        expect(calls).toEqual([{ body: JSON.stringify({ id: "j1", pool: "mail" }), method: "POST", pathname: "/complete" }]);
    });

    it("pool release rejects a missing pool (400)", async () => {
        expect.assertions(2);

        const { calls, namespace } = recordingScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: namespace, shardDO: noopNamespace });

        const response = await worker.fetch(
            new Request("https://app.example/_lunora/admin/scheduled/pool/release", {
                body: JSON.stringify({ id: "j1" }),
                headers: { authorization: `Bearer ${ADMIN_TOKEN}`, "content-type": "application/json" },
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(response.status).toBe(400);
        expect(calls).toEqual([]);
    });

    it("pool release rejects without a valid admin bearer (403)", async () => {
        expect.assertions(2);

        const { calls, namespace } = recordingScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: namespace, shardDO: noopNamespace });

        const response = await worker.fetch(
            new Request("https://app.example/_lunora/admin/scheduled/pool/release", {
                body: JSON.stringify({ id: "j1", pool: "mail" }),
                headers: { "content-type": "application/json" },
                method: "POST",
            }),
            {},
            fakeContext,
        );

        expect(response.status).toBe(403);
        expect(calls).toEqual([]);
    });
});

describe("scheduler instances", () => {
    /** SchedulerDO instances by name: a registry on each, and the requests every one received. */
    const instancedScheduler = (
        paused = false,
    ): { namespace: ShardNamespaceLike; registered: string[]; requests: { body: unknown; name: string; path: string }[] } => {
        const registered: string[] = [];
        const requests: { body: unknown; name: string; path: string }[] = [];

        return {
            namespace: {
                get: (id) => {
                    const name = (id as { __name: string }).__name;

                    return {
                        fetch: async (request: Request) => {
                            const { pathname, search } = new URL(request.url);
                            const body: unknown = request.method === "POST" ? await request.json() : undefined;

                            requests.push({ body, name, path: `${pathname}${search}` });

                            if (pathname === "/instances") {
                                return Response.json({ instances: registered });
                            }

                            if (pathname === "/instances/register") {
                                registered.push((body as { name: string }).name);

                                return Response.json(paused ? { paused: true, reason: "incident" } : { paused: false });
                            }

                            return Response.json(pathname === "/schedule" ? { id: "job-1" } : { cancelled: true, records: [] });
                        },
                    };
                },
                idFromName: (name) => {
                    return { __name: name };
                },
            },
            registered,
            requests,
        };
    };

    const adminRequest = (path: string, body?: unknown): Request =>
        new Request(`https://app.example${path}`, {
            headers: { authorization: `Bearer ${ADMIN_TOKEN}`, "content-type": "application/json" },
            ...(body === undefined ? {} : { body: JSON.stringify(body), method: "POST" }),
        });

    it("lists every instance, the primary first", async () => {
        expect.assertions(1);

        const scheduler = instancedScheduler();

        scheduler.registered.push("tenant-a", "tenant-b");

        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: scheduler.namespace, shardDO: noopNamespace });
        const response = await worker.fetch(adminRequest("/_lunora/admin/scheduled/instances"), {}, fakeContext);

        await expect(response.json()).resolves.toStrictEqual({ instances: ["default", "tenant-a", "tenant-b"] });
    });

    it("refuses the instance list without the admin token", async () => {
        expect.assertions(2);

        const scheduler = instancedScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: scheduler.namespace, shardDO: noopNamespace });
        const response = await worker.fetch(new Request("https://app.example/_lunora/admin/scheduled/instances"), {}, fakeContext);

        expect(response.status).toBe(403);
        expect(scheduler.requests).toStrictEqual([]);
    });

    it.each([
        ["", undefined, "/list"],
        ["/status", undefined, "/status"],
        ["/dead", undefined, "/dead"],
        ["/history", undefined, "/history"],
        ["/job?id=job-1", undefined, "/get?id=job-1"],
        ["/cancel", { id: "job-1" }, "/cancel"],
        ["/dead/retry", { id: "job-1" }, "/dead/retry"],
        ["/dead/cancel", { id: "job-1" }, "/dead/cancel"],
        ["/pool/release", { pool: "mail" }, "/complete"],
    ])("sends `/scheduled%s` to the instance the request names, else to the primary", async (route, body, path) => {
        expect.assertions(1);

        const scheduler = instancedScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: scheduler.namespace, shardDO: noopNamespace });
        const url = `/_lunora/admin/scheduled${route}`;

        await worker.fetch(adminRequest(`${url}${url.includes("?") ? "&" : "?"}instance=tenant-a`, body), {}, fakeContext);
        await worker.fetch(adminRequest(url, body), {}, fakeContext);

        expect(scheduler.requests.map((request) => [request.name, request.path])).toStrictEqual([
            ["tenant-a", path],
            ["default", path],
        ]);
    });

    it("opens the live job list on the instance the socket names", async () => {
        expect.assertions(1);

        const scheduler = instancedScheduler();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, schedulerDO: scheduler.namespace, shardDO: noopNamespace });

        await worker.fetch(
            new Request("https://app.example/_lunora/admin/scheduled/ws?instance=tenant-a", {
                headers: { authorization: `Bearer ${ADMIN_TOKEN}`, upgrade: "websocket" },
            }),
            {},
            fakeContext,
        );

        expect(scheduler.requests.map((request) => request.name)).toStrictEqual(["tenant-a"]);
    });

    it("schedules an HTTP action's job through the default shard's instance, registered first and once", async () => {
        expect.assertions(2);

        const scheduler = instancedScheduler(true);
        const worker = createWorker({
            httpRouter: {
                fetch: async (_request: Request, env: { __lunoraCtx: { scheduler: { runAfter: (...arguments_: unknown[]) => Promise<string> } } }) => {
                    const { scheduler: jobs } = env.__lunoraCtx;

                    await jobs.runAfter(0, { __lunoraRef: "mail:send" }, {}, { shardKey: null });
                    await jobs.runAfter(0, { __lunoraRef: "mail:send" }, {});

                    return new Response("ok");
                },
            },
            schedulerDO: scheduler.namespace,
            schedulerInstanceForShard: (shardKey) => `shard:${shardKey}`,
            shardDO: noopNamespace,
        });

        await worker.fetch(new Request("https://app.example/hook", { method: "POST" }), {}, fakeContext);

        // An instance first used while the deployment is paused starts paused.
        expect(scheduler.requests.map((request) => [request.name, request.path])).toStrictEqual([
            ["default", "/instances/register"],
            ["shard:__root__", "/pause"],
            ["shard:__root__", "/schedule"],
            ["shard:__root__", "/schedule"],
        ]);
        expect(scheduler.requests.at(-1)?.body).toMatchObject({ functionPath: "mail:send", instanceName: "shard:__root__" });
    });
});
