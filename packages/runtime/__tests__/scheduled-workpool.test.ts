import { createHash } from "node:crypto";

import { encodeWire } from "@lunora/wire";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BRANCH_MARKER_REJECTION } from "../../../shared/branch-marker";
import { DISPATCH_CLAIM_CEILING_MS } from "../../../shared/dispatch-claim";
import type { ExecutionContextLike } from "../src/create-worker";
import { createWorker } from "../src/create-worker";
import type { ShardNamespaceLike } from "../src/resolve-shard";

const ADMIN = "s3cret-admin";

/** The shard mutation id a scheduled function dispatch should carry, computed independently of the helper the routes use. */
const expectedMutationId = (functionPath: string, dedupScope: string | undefined, key: string): string =>
    createHash("sha256")
        .update(`${functionPath}\u0000${dedupScope ?? ""}\u0000${key}`)
        .digest("hex");

const USER_1_SCOPE = "c6c289e49e9c05b2145860387b73bcb1";
const USER_2_SCOPE = "d92b69cfb82cecab45c753f56002b2c0";

/** How often a running pooled job renews its slot: a third of the ceiling it lapses at. */
const RENEW_MS = DISPATCH_CLAIM_CEILING_MS / 3;

const fakeContext: ExecutionContextLike = {
    passThroughOnException: () => undefined,
    waitUntil: () => undefined,
};

const okShard = (): ShardNamespaceLike => {
    return {
        get: () => {
            return {
                fetch: async () => Response.json({ result: null }, { status: 200 }),
            };
        },
        idFromName: (name) => {
            return { __name: name };
        },
    };
};

interface SchedulerCall {
    body: { id?: string; pool?: string };
    instance: string;
    path: string;
}

interface SchedulerSpy {
    calls: SchedulerCall[];
    namespace: ShardNamespaceLike;
}

const schedulerSpy = (): SchedulerSpy => {
    const calls: SchedulerCall[] = [];

    const namespace: ShardNamespaceLike = {
        get: (id) => {
            const instance = (id as { __name: string }).__name;

            return {
                fetch: async (request: Request) => {
                    const body: { id?: string; pool?: string } = await request.clone().json();

                    calls.push({ body, instance, path: new URL(request.url).pathname });

                    return Response.json({ released: true }, { status: 200 });
                },
            };
        },
        idFromName: (name) => {
            return { __name: name };
        },
    };

    return { calls, namespace };
};

const dispatch = (worker: ReturnType<typeof createWorker>, body: Record<string, unknown>): Promise<Response> =>
    worker.fetch(
        new Request("https://app.example/_lunora/scheduler/dispatch", {
            body: JSON.stringify(body),
            headers: { authorization: `Bearer ${ADMIN}`, "content-type": "application/json" },
            method: "POST",
        }),
        {},
        fakeContext,
    );

describe("createWorker — workpool slot renewal", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("renews the slot while the pooled handler runs, and stops once it settles", async () => {
        expect.assertions(3);

        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });

        const sched = schedulerSpy();
        let settle: (response: Response) => void = () => {};
        const reached = Promise.withResolvers<undefined>();
        const heldShard: ShardNamespaceLike = {
            get: () => {
                return {
                    fetch: async () => {
                        reached.resolve(undefined);

                        return new Promise<Response>((resolve) => {
                            settle = resolve;
                        });
                    },
                };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };
        const worker = createWorker({ adminToken: ADMIN, schedulerDO: sched.namespace, shardDO: heldShard });
        const renewals = () => sched.calls.filter((call) => call.path === "/pool/renew");
        const running = dispatch(worker, { args: {}, attempt: "attempt-1", dedupKey: "job-1-first", functionPath: "jobs:sweep", id: "job-1", pool: "stripe" });

        await reached.promise;
        await vi.advanceTimersByTimeAsync(RENEW_MS * 2);

        expect(renewals().map((call) => call.body)).toStrictEqual([
            { attempt: "attempt-1", dedupKey: "job-1-first", id: "job-1", pool: "stripe" },
            { attempt: "attempt-1", dedupKey: "job-1-first", id: "job-1", pool: "stripe" },
        ]);

        settle(Response.json({ result: null }, { status: 200 }));
        await running;
        await vi.advanceTimersByTimeAsync(RENEW_MS * 2);

        expect(renewals()).toHaveLength(2);
        expect(sched.calls.filter((call) => call.path === "/complete")).toHaveLength(1);
    });

    it("logs a renewal the scheduler refuses, and stops renewing on a 4xx", async () => {
        expect.assertions(2);

        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });

        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        let renewals = 0;
        const scheduler: ShardNamespaceLike = {
            get: () => {
                return {
                    fetch: async (request: Request) => {
                        if (new URL(request.url).pathname !== "/pool/renew") {
                            return Response.json({ released: true }, { status: 200 });
                        }

                        renewals += 1;

                        return Response.json({ error: { code: "NOT_FOUND", message: "no such route" } }, { status: 404 });
                    },
                };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };
        let settle: (response: Response) => void = () => {};
        const reached = Promise.withResolvers<undefined>();
        const heldShard: ShardNamespaceLike = {
            get: () => {
                return {
                    fetch: async () => {
                        reached.resolve(undefined);

                        return new Promise<Response>((resolve) => {
                            settle = resolve;
                        });
                    },
                };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };
        const worker = createWorker({ adminToken: ADMIN, schedulerDO: scheduler, shardDO: heldShard });
        const running = dispatch(worker, { args: {}, attempt: "attempt-1", dedupKey: "job-1-first", functionPath: "jobs:sweep", id: "job-1", pool: "stripe" });

        await reached.promise;
        await vi.advanceTimersByTimeAsync(RENEW_MS * 3);

        expect(renewals).toBe(1);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining("404"));

        settle(Response.json({ result: null }, { status: 200 }));
        await running;
        warn.mockRestore();
    });
});

describe("createWorker — workpool slot release", () => {
    it("releases a pooled job's slot via the routed SchedulerDO /complete", async () => {
        expect.assertions(3);

        const sched = schedulerSpy();
        const worker = createWorker({ adminToken: ADMIN, schedulerDO: sched.namespace, shardDO: okShard() });

        await dispatch(worker, {
            args: {},
            attempt: "attempt-1",
            dedupKey: "job-1-first",
            functionPath: "jobs:sweep",
            id: "job-1",
            instanceName: "tenant-a",
            pool: "stripe",
        });

        const complete = sched.calls.find((call) => call.path === "/complete");

        // The key names the scheduling that owns the slot (a later job under the same id owns another),
        // and the attempt its share of it (a re-fire sharing the slot holds a share of its own).
        expect(complete?.body).toStrictEqual({ attempt: "attempt-1", dedupKey: "job-1-first", id: "job-1", pool: "stripe" });
        expect(complete?.instance).toBe("tenant-a");
        expect(sched.calls.filter((call) => call.path === "/complete")).toHaveLength(1);
    });

    it("keeps the slot when the shard declines the dispatch in-progress, but not on a handler's own 409", async () => {
        expect.assertions(4);

        const answers = [
            // The claim path's decline: the record's first attempt is still running, and its completion is still coming.
            Response.json({ error: { code: "DISPATCH_IN_PROGRESS", message: "running" } }, { headers: { "x-lunora-dispatch-declined": "1" }, status: 409 }),
            // A handler that threw the same code itself: a real failure, so the slot is freed.
            Response.json({ error: { code: "DISPATCH_IN_PROGRESS", message: "nested" } }, { status: 409 }),
        ];
        const shardDO: ShardNamespaceLike = {
            get: () => {
                return { fetch: async () => answers.shift() ?? Response.json({ result: null }) };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };
        const sched = schedulerSpy();
        const worker = createWorker({ adminToken: ADMIN, schedulerDO: sched.namespace, shardDO });

        const declined = await dispatch(worker, { args: {}, functionPath: "jobs:sync", id: "job-busy", pool: "sync" });

        expect(declined.status).toBe(409);
        expect(sched.calls.filter((call) => call.path === "/complete")).toHaveLength(0);

        const failed = await dispatch(worker, { args: {}, functionPath: "jobs:sync", id: "job-busy", pool: "sync" });

        expect(failed.status).toBe(409);
        expect(sched.calls.filter((call) => call.path === "/complete")).toHaveLength(1);
    });

    it("does not call /complete for a non-pooled job", async () => {
        expect.assertions(1);

        const sched = schedulerSpy();
        const worker = createWorker({ adminToken: ADMIN, schedulerDO: sched.namespace, shardDO: okShard() });

        await dispatch(worker, { args: {}, functionPath: "jobs:once", id: "job-2" });

        expect(sched.calls.some((call) => call.path === "/complete")).toBe(false);
    });
});

/** POST a dispatch body with a custom `env` (for the workflow-binding path). */
const dispatchWithEnv = (worker: ReturnType<typeof createWorker>, body: Record<string, unknown>, env: unknown): Promise<Response> =>
    worker.fetch(
        new Request("https://app.example/_lunora/scheduler/dispatch", {
            body: JSON.stringify(body),
            headers: { authorization: `Bearer ${ADMIN}`, "content-type": "application/json" },
            method: "POST",
        }),
        env,
        fakeContext,
    );

describe("createWorker — scheduled workflow/agent dispatch", () => {
    it("starts an instance of the workflow binding with the job args as params", async () => {
        expect.assertions(3);

        const created: { id?: string; params?: Record<string, unknown> }[] = [];
        const env = {
            AGENT_SUPPORT: {
                create: async (options: { id?: string; params?: Record<string, unknown> }) => {
                    created.push(options);

                    return { id: "wf-1" };
                },
            },
        };
        const sched = schedulerSpy();
        const worker = createWorker({ adminToken: ADMIN, schedulerDO: sched.namespace, shardDO: okShard() });

        const response = await dispatchWithEnv(worker, { args: { prompt: "digest" }, id: "job-3", workflow: "AGENT_SUPPORT" }, env);

        expect(response.status).toBe(200);
        // The binding is `create()`d with the scheduled args as its `params`, under
        // the record id as its instance id.
        expect(created).toStrictEqual([{ id: "job-3", params: { prompt: "digest" } }]);
        // This job carries no `pool`, so there is no slot to release.
        expect(sched.calls.some((call) => call.path === "/complete")).toBe(false);
    });

    it("starts a scheduled agent run on the record's shard, ignoring a shardKey in its args", async () => {
        expect.assertions(1);

        const created: Record<string, unknown>[] = [];
        const binding = {
            create: async (options: { params?: Record<string, unknown> }) => {
                created.push(options.params ?? {});

                return { id: "wf-1" };
            },
        };
        const env = { ReportWorkflow: binding, SupportAgentWorkflow: binding };
        const worker = createWorker({ adminToken: ADMIN, agentWorkflows: ["SupportAgentWorkflow"], schedulerDO: schedulerSpy().namespace, shardDO: okShard() });
        // The args can come from a public mutation forwarding a client's input, so a
        // `shardKey` in them is forged; the record's own `shardKey` was stamped by the
        // scheduling shard and is signed with the dispatch.
        const forged = { input: "follow up", shardKey: "org-b", threadKey: "t-1" };

        await dispatchWithEnv(worker, { args: forged, id: "job-a", shardKey: "org-a", workflow: "SupportAgentWorkflow" }, env);
        await dispatchWithEnv(worker, { args: forged, id: "job-b", workflow: "SupportAgentWorkflow" }, env);
        // A plain workflow's params are its own; a `shardKey` among them is not a run shard.
        await dispatchWithEnv(worker, { args: forged, id: "job-c", shardKey: "org-a", workflow: "ReportWorkflow" }, env);

        expect(created).toStrictEqual([{ input: "follow up", shardKey: "org-a", threadKey: "t-1" }, { input: "follow up", threadKey: "t-1" }, forged]);
    });

    it("starts a scheduled agent run owned by the record's scheduling user, ignoring an owner in its args", async () => {
        expect.assertions(1);

        const created: Record<string, unknown>[] = [];
        const binding = {
            create: async (options: { params?: Record<string, unknown> }) => {
                created.push(options.params ?? {});

                return { id: "wf-1" };
            },
        };
        const env = { ReportWorkflow: binding, SupportAgentWorkflow: binding };
        const worker = createWorker({ adminToken: ADMIN, agentWorkflows: ["SupportAgentWorkflow"], schedulerDO: schedulerSpy().namespace, shardDO: okShard() });
        // A public mutation may schedule a client's args verbatim, `owner` included; the
        // record's `runOwner` is the user the scheduling side ran for.
        const forged = { input: "follow up", owner: "victim", threadKey: "t-1" };

        await dispatchWithEnv(worker, { args: forged, id: "job-a", runOwner: "attacker", workflow: "SupportAgentWorkflow" }, env);
        await dispatchWithEnv(
            worker,
            { args: { input: "follow up", owner: "user-a", threadKey: "t-1" }, id: "job-b", runOwner: "user-a", workflow: "SupportAgentWorkflow" },
            env,
        );
        // No user scheduled it: the run is ownerless, whatever the args claim.
        await dispatchWithEnv(worker, { args: forged, id: "job-c", workflow: "SupportAgentWorkflow" }, env);
        // A plain workflow's params are its own; an `owner` among them is not a run owner.
        await dispatchWithEnv(worker, { args: forged, id: "job-d", runOwner: "attacker", workflow: "ReportWorkflow" }, env);

        expect(created).toStrictEqual([
            { input: "follow up", owner: "attacker", threadKey: "t-1" },
            { input: "follow up", owner: "user-a", threadKey: "t-1" },
            { input: "follow up", threadKey: "t-1" },
            forged,
        ]);
    });

    it("does not trust a shardKey in a scheduled workflow's args when the worker declares no agent list", async () => {
        expect.assertions(1);

        // A hand-written worker does not say which of its workflows are agents, so no workflow's args can carry a shard.
        const created: Record<string, unknown>[] = [];
        const binding = {
            create: async (options: { params?: Record<string, unknown> }) => {
                created.push(options.params ?? {});

                return { id: "wf-1" };
            },
        };
        const env = { SupportAgentWorkflow: binding };
        const worker = createWorker({ adminToken: ADMIN, schedulerDO: schedulerSpy().namespace, shardDO: okShard() });
        const forged = { input: "follow up", shardKey: "org-b" };

        await dispatchWithEnv(worker, { args: forged, id: "job-a", shardKey: "org-a", workflow: "SupportAgentWorkflow" }, env);
        await dispatchWithEnv(worker, { args: forged, id: "job-b", workflow: "SupportAgentWorkflow" }, env);

        expect(created).toStrictEqual([{ input: "follow up", shardKey: "org-a" }, { input: "follow up" }]);
    });

    it("hands the workflow binding JSON-safe params, leaving the wire form intact", async () => {
        expect.assertions(2);

        // Workflow `params` are JSON-serialised into durable storage, so the wire
        // form has to survive this hop untouched — decoding here would fail
        // creation on a bigint and flatten a Date to a string. `createRunContext`
        // decodes it where the handler reads `params`; see the workflow suite.
        const created: { params?: Record<string, unknown> }[] = [];
        const env = {
            AGENT_SUPPORT: {
                create: async (options: { params?: Record<string, unknown> }) => {
                    created.push(options);

                    return { id: "wf-2" };
                },
            },
        };
        const worker = createWorker({ adminToken: ADMIN, schedulerDO: schedulerSpy().namespace, shardDO: okShard() });

        const response = await dispatchWithEnv(
            worker,
            { args: encodeWire({ at: new Date(0), total: 9_007_199_254_740_993n }), id: "job-wire", workflow: "AGENT_SUPPORT" },
            env,
        );

        expect(response.status).toBe(200);
        // Still the wire form at the boundary — JSON-safe, so `create()` can store it.
        expect(created[0]?.params).toStrictEqual(encodeWire({ at: new Date(0), total: 9_007_199_254_740_993n }));
    });

    it("passes the scheduler record id as the workflow instance id so a re-fire is idempotent", async () => {
        expect.assertions(2);

        // The SchedulerDO's retry loop is at-least-once: a DO eviction, an edge
        // 502 or a transport blip after the origin already started the workflow
        // makes `dispatch()` report failure, `recordRetry` re-arms, and the SAME
        // record fires again — up to MAX_RETRY_ATTEMPTS times. Without an
        // instance id Cloudflare mints a fresh random one every call, so each
        // re-fire runs a second full pipeline. The record id is already on the
        // wire and already constrained to a safe key segment, which is exactly
        // what `create({ id })` accepts.
        const created: { id?: string; params?: Record<string, unknown> }[] = [];
        const env = {
            AGENT_SUPPORT: {
                create: async (options: { id?: string; params?: Record<string, unknown> }) => {
                    created.push(options);

                    return { id: options.id ?? "wf-1" };
                },
            },
        };
        const sched = schedulerSpy();
        const worker = createWorker({ adminToken: ADMIN, schedulerDO: sched.namespace, shardDO: okShard() });

        const response = await dispatchWithEnv(worker, { args: { prompt: "digest" }, id: "job-idem", workflow: "AGENT_SUPPORT" }, env);

        expect(response.status).toBe(200);
        expect(created).toStrictEqual([{ id: "job-idem", params: { prompt: "digest" } }]);
    });

    it("treats a duplicate-instance rejection as a successful dispatch and still releases the pool slot", async () => {
        expect.assertions(3);

        // The re-fire itself: the first attempt's create landed, so the second
        // one is rejected with "already exists". That is the idempotency signal,
        // not a failure — reporting it as a 500 would send the record back
        // through `recordRetry` and leave its pool slot held.
        const env = {
            AGENT_SUPPORT: {
                create: async (): Promise<never> => {
                    throw new Error('instance with id "job-idem" already exists');
                },
            },
        };
        const sched = schedulerSpy();
        const worker = createWorker({ adminToken: ADMIN, schedulerDO: sched.namespace, shardDO: okShard() });

        const response = await dispatchWithEnv(worker, { args: {}, id: "job-idem", instanceName: "tenant-a", pool: "digests", workflow: "AGENT_SUPPORT" }, env);

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toStrictEqual({ ok: true });
        expect(sched.calls.filter((call) => call.path === "/complete")).toHaveLength(1);
    });

    it("still fails a non-duplicate create rejection so the record stays retryable", async () => {
        expect.assertions(1);

        const env = {
            AGENT_SUPPORT: {
                create: async (): Promise<never> => {
                    throw new Error("Workflows service unavailable");
                },
            },
        };
        const sched = schedulerSpy();
        const worker = createWorker({ adminToken: ADMIN, schedulerDO: sched.namespace, shardDO: okShard() });

        const response = await dispatchWithEnv(worker, { args: {}, id: "job-boom", workflow: "AGENT_SUPPORT" }, env);

        expect(response.status).toBe(500);
    });

    it("releases the workpool slot of a POOLED workflow job", async () => {
        expect.assertions(3);

        // `Scheduler.runAt` accepts a `WorkflowReference` together with
        // `RunOptions.pool`, and the SchedulerDO's `reservePoolSlot` reserves for
        // any record carrying `pool` — so a workflow target DOES hold a slot. The
        // workflow branch used to return before the release, and with the default
        // `maxConcurrency: 1` that wedged the pool permanently: nothing
        // reconciles a missing `/complete`.
        const env = {
            AGENT_SUPPORT: {
                create: async () => {
                    return { id: "wf-1" };
                },
            },
        };
        const sched = schedulerSpy();
        const worker = createWorker({ adminToken: ADMIN, schedulerDO: sched.namespace, shardDO: okShard() });

        const response = await dispatchWithEnv(
            worker,
            { args: { prompt: "digest" }, id: "job-pooled", instanceName: "tenant-a", pool: "digests", workflow: "AGENT_SUPPORT" },
            env,
        );

        const complete = sched.calls.find((call) => call.path === "/complete");

        expect(response.status).toBe(200);
        expect(complete?.body).toStrictEqual({ id: "job-pooled", pool: "digests" });
        expect(complete?.instance).toBe("tenant-a");
    });

    it("fails with a 500 when the workflow binding is missing from env", async () => {
        expect.assertions(1);

        const sched = schedulerSpy();
        const worker = createWorker({ adminToken: ADMIN, schedulerDO: sched.namespace, shardDO: okShard() });

        const response = await dispatchWithEnv(worker, { args: {}, id: "job-4", workflow: "AGENT_MISSING" }, {});

        expect(response.status).toBe(500);
    });

    it("rejects (400) scheduled workflow args carrying the reserved branch-marker key, and never calls create()", async () => {
        expect.assertions(3);

        const created: { params?: Record<string, unknown> }[] = [];
        const env = {
            AGENT_SUPPORT: {
                create: async (options: { params?: Record<string, unknown> }) => {
                    created.push(options);

                    return { id: "wf-1" };
                },
            },
        };
        const sched = schedulerSpy();
        const worker = createWorker({ adminToken: ADMIN, schedulerDO: sched.namespace, shardDO: okShard() });

        // A forged marker in the scheduled args (e.g. forwarded from a public
        // mutation's `ctx.scheduler.runAfter(workflowRef, args)`) must be rejected
        // at this trust boundary, the same as every other workflow create surface.
        const response = await dispatchWithEnv(
            worker,
            {
                args: { __lunoraBranch: { eventType: "lunora:branch:x", index: 0, parentBinding: "WORKFLOW_X", parentId: "p" }, prompt: "digest" },
                id: "job-5",
                workflow: "AGENT_SUPPORT",
            },
            env,
        );

        expect(response.status).toBe(400);
        expect(created).toHaveLength(0);

        // Shared across all five create-surface rejections (plan 262 review) —
        // the runtime's message must carry the same reason text as
        // workflow/agent/do, not just the same status code.
        const body: { error: { message: string } } = await response.json();

        expect(body.error.message).toContain(BRANCH_MARKER_REJECTION);
    });

    it("starts an ordinary scheduled workflow unaffected by the branch-marker guard", async () => {
        expect.assertions(2);

        const created: { id?: string; params?: Record<string, unknown> }[] = [];
        const env = {
            AGENT_SUPPORT: {
                create: async (options: { id?: string; params?: Record<string, unknown> }) => {
                    created.push(options);

                    return { id: "wf-1" };
                },
            },
        };
        const sched = schedulerSpy();
        const worker = createWorker({ adminToken: ADMIN, schedulerDO: sched.namespace, shardDO: okShard() });

        const response = await dispatchWithEnv(worker, { args: { prompt: "digest" }, id: "job-6", workflow: "AGENT_SUPPORT" }, env);

        expect(response.status).toBe(200);
        expect(created).toStrictEqual([{ id: "job-6", params: { prompt: "digest" } }]);
    });
});

describe("createWorker — scheduled dispatch idempotency key", () => {
    it("spends the scheduler record id as the shard's replay-dedup mutation id", async () => {
        expect.assertions(4);

        const seen: Headers[] = [];
        const shardDO: ShardNamespaceLike = {
            get: () => {
                return {
                    fetch: async (request: Request) => {
                        seen.push(new Headers(request.headers));

                        return Response.json({ result: null }, { status: 200 });
                    },
                };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };
        const sched = schedulerSpy();
        const worker = createWorker({ adminToken: ADMIN, schedulerDO: sched.namespace, shardDO });

        await dispatch(worker, { args: {}, functionPath: "jobs:sweep", id: "job-dedupe" });

        // This header IS what makes the scheduler's at-least-once contract
        // survivable: `@lunora/do` keys `__idempotency` on
        // `(namespace, mutationId)`, so an id derived from the record id alone (a
        // body with no key) is what makes a re-fired mutation exactly-once and what
        // lets a settled action short-circuit instead of running again.
        expect(seen).toHaveLength(1);
        expect(seen[0]?.get("x-lunora-mutation-id")).toBe(expectedMutationId("jobs:sweep", undefined, "job-dedupe"));

        // And the namespace those ids live in. A scheduler dispatch carries no
        // end-user identity, so `idempotencyNamespace()` answers `"system:"`
        // only because this flag is set — an identity-less dispatch without it
        // gets NO namespace and skips the dedup cache entirely (fail-open).
        expect(seen[0]?.get("x-lunora-system")).toBe("1");
        expect(seen[0]?.get("x-lunora-userid")).toBeNull();
    });
});

describe("createWorker — scheduled dispatch per-record dedup key", () => {
    it("derives the shard mutation id from the function, the scope and the dedupKey, and releases the slot under the body's key", async () => {
        expect.assertions(2);

        const seen: Headers[] = [];
        const shardDO: ShardNamespaceLike = {
            get: () => {
                return {
                    fetch: async (request: Request) => {
                        seen.push(new Headers(request.headers));

                        return Response.json({ result: null }, { status: 200 });
                    },
                };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };
        const sched = schedulerSpy();
        const worker = createWorker({ adminToken: ADMIN, schedulerDO: sched.namespace, shardDO });

        await dispatch(worker, {
            args: {},
            dedupKey: "sync-user-1700000000000",
            dedupScope: USER_1_SCOPE,
            functionPath: "jobs:sync",
            id: "sync-user",
            pool: "sync",
        });

        expect(seen[0]?.get("x-lunora-mutation-id")).toBe(expectedMutationId("jobs:sync", USER_1_SCOPE, "sync-user-1700000000000"));
        // The pool slot is owned by the key the scheduler wrote, not by the derived id.
        expect(sched.calls.find((call) => call.path === "/complete")?.body).toStrictEqual({
            dedupKey: "sync-user-1700000000000",
            id: "sync-user",
            pool: "sync",
        });
    });

    it("gives one fixed key a different shard mutation id per target function and per scheduling user, and the same id on a retry", async () => {
        expect.assertions(4);

        const seen: (string | null)[] = [];
        const shardDO: ShardNamespaceLike = {
            get: () => {
                return {
                    fetch: async (request: Request) => {
                        seen.push(request.headers.get("x-lunora-mutation-id"));

                        return Response.json({ result: null }, { status: 200 });
                    },
                };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };
        const worker = createWorker({ adminToken: ADMIN, schedulerDO: schedulerSpy().namespace, shardDO });
        const job = { args: {}, dedupKey: "daily-digest", id: "job-1" };

        await dispatch(worker, { ...job, dedupScope: USER_1_SCOPE, functionPath: "jobs:digest" });
        await dispatch(worker, { ...job, dedupScope: USER_1_SCOPE, functionPath: "jobs:sweep" });
        await dispatch(worker, { ...job, dedupScope: USER_2_SCOPE, functionPath: "jobs:digest" });
        await dispatch(worker, { ...job, dedupScope: USER_1_SCOPE, functionPath: "jobs:digest" });

        const [user1Digest, user1Sweep, user2Digest, retry] = seen;

        expect(user1Sweep).not.toBe(user1Digest);
        expect(user2Digest).not.toBe(user1Digest);
        expect(retry).toBe(user1Digest);
        expect(new Set(seen).size).toBe(3);
    });

    it("derives the id the Node dispatch route derives for the same body", async () => {
        expect.assertions(1);

        const seen: (string | null)[] = [];
        const shardDO: ShardNamespaceLike = {
            get: () => {
                return {
                    fetch: async (request: Request) => {
                        seen.push(request.headers.get("x-lunora-mutation-id"));

                        return Response.json({ result: null }, { status: 200 });
                    },
                };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };
        const worker = createWorker({ adminToken: ADMIN, schedulerDO: schedulerSpy().namespace, shardDO });

        await dispatch(worker, { args: {}, dedupKey: "sync-user-1700000000000", dedupScope: USER_1_SCOPE, functionPath: "notes:add", id: "sync-user" });

        // The vector `@lunora/platform-node`'s node-dispatch-route test holds its route to.
        expect(seen).toStrictEqual(["e026610c1c20b5a37102fc06f76d7251d7d48c3f16ef46c646a793116e4c4a25"]);
    });

    it("refuses a dedupScope the SchedulerDO would not have written with 400 INVALID_INPUT, never reaching the shard", async () => {
        expect.assertions(3);

        let shardCalls = 0;
        const shardDO: ShardNamespaceLike = {
            get: () => {
                return {
                    fetch: async () => {
                        shardCalls += 1;

                        return Response.json({ result: null }, { status: 200 });
                    },
                };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };
        const worker = createWorker({ adminToken: ADMIN, schedulerDO: schedulerSpy().namespace, shardDO });
        const response = await dispatch(worker, { args: {}, dedupKey: "k", dedupScope: "user-1", functionPath: "jobs:sync", id: "sync-user" });
        const body: { error: { code: string } } = await response.json();

        expect(response.status).toBe(400);
        expect(body.error.code).toBe("INVALID_INPUT");
        expect(shardCalls).toBe(0);
    });

    it("refuses a dedupKey the SchedulerDO would not have written with 400 INVALID_INPUT, never reaching the shard", async () => {
        expect.assertions(3);

        let shardCalls = 0;
        const shardDO: ShardNamespaceLike = {
            get: () => {
                return {
                    fetch: async () => {
                        shardCalls += 1;

                        return Response.json({ result: null }, { status: 200 });
                    },
                };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };
        const worker = createWorker({ adminToken: ADMIN, schedulerDO: schedulerSpy().namespace, shardDO });

        // A newline is header-illegal: spent as the mutation id it made the shard forward's `new Request` throw a 500.
        const response = await dispatch(worker, { args: {}, dedupKey: "bad\nkey", functionPath: "jobs:sync", id: "sync-user" });
        const body: { error: { code: string } } = await response.json();

        expect(response.status).toBe(400);
        expect(body.error.code).toBe("INVALID_INPUT");
        expect(shardCalls).toBe(0);
    });

    it("starts a scheduled workflow under the dedupKey as its instance id", async () => {
        expect.assertions(2);

        const created: { id?: string; params?: Record<string, unknown> }[] = [];
        const env = {
            AGENT_SUPPORT: {
                create: async (options: { id?: string; params?: Record<string, unknown> }) => {
                    created.push(options);

                    return { id: options.id ?? "wf-1" };
                },
            },
        };
        const sched = schedulerSpy();
        const worker = createWorker({ adminToken: ADMIN, schedulerDO: sched.namespace, shardDO: okShard() });

        await dispatchWithEnv(worker, { args: {}, dedupKey: "digest-1700000000000", id: "digest", pool: "digests", workflow: "AGENT_SUPPORT" }, env);

        expect(created).toStrictEqual([{ id: "digest-1700000000000", params: {} }]);
        expect(sched.calls.find((call) => call.path === "/complete")?.body).toStrictEqual({ dedupKey: "digest-1700000000000", id: "digest", pool: "digests" });
    });
});

describe("createWorker — scheduled dispatch due time", () => {
    it("forwards the job's due time to the shard for its lag metric", async () => {
        expect.assertions(1);

        const seen: Headers[] = [];
        const shardDO: ShardNamespaceLike = {
            get: () => {
                return {
                    fetch: async (request: Request) => {
                        seen.push(new Headers(request.headers));

                        return Response.json({ result: null }, { status: 200 });
                    },
                };
            },
            idFromName: (name) => {
                return { __name: name };
            },
        };
        const worker = createWorker({ adminToken: ADMIN, schedulerDO: schedulerSpy().namespace, shardDO });

        await dispatch(worker, { args: {}, functionPath: "jobs:sweep", id: "job-lag", scheduledFor: 1_700_000_000_000 });

        expect(seen[0]?.get("x-lunora-scheduled-for")).toBe("1700000000000");
    });
});
