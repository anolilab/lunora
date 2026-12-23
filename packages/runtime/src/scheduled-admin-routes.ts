/**
 * The `/_lunora/admin/scheduled*` route cluster, extracted from `create-worker.ts`
 * (mirrors `./auth-admin-routes`). These back the studio's scheduled-jobs view:
 * list the pending jobs, read the SchedulerDO workpool status (the SLO view's
 * per-pool `{ queued, inFlight, maxConcurrency }` + app-wide totals), list the
 * dead-letter records, subscribe to the live job list over a WebSocket, and
 * cancel / retry / purge a job by id. Each one proxies a single SchedulerDO
 * route on one scheduler instance: the one `?instance=` names, else the primary.
 * An app with an instance per shard may have thousands, so the routes never read
 * them all; `/instances` lists their names and the operator picks one.
 *
 * Every handler is closure-free of the worker's internals — it reaches the
 * admin-token gate and the scheduler-namespace requirement
 * through the injected {@link ScheduledAdminRouteDeps}, so this module imports no
 * runtime values from `create-worker`.
 */
import { readLooseJsonBody } from "./body-readers";
import { LunoraError } from "./errors";
import type { ResolvedShard, ShardNamespaceLike } from "./resolve-shard";
import { resolveShard } from "./resolve-shard";

const SCHEDULED_PATH = "/_lunora/admin/scheduled";
const SCHEDULED_STATUS_PATH = "/_lunora/admin/scheduled/status";
const SCHEDULED_WS_PATH = "/_lunora/admin/scheduled/ws";
const SCHEDULED_CANCEL_PATH = "/_lunora/admin/scheduled/cancel";
const SCHEDULED_DEAD_PATH = "/_lunora/admin/scheduled/dead";
const SCHEDULED_HISTORY_PATH = "/_lunora/admin/scheduled/history";
const SCHEDULED_CRON_RUNS_PATH = "/_lunora/admin/scheduled/cron-runs";
const SCHEDULED_JOB_PATH = "/_lunora/admin/scheduled/job";
const SCHEDULED_DEAD_RETRY_PATH = "/_lunora/admin/scheduled/dead/retry";
const SCHEDULED_DEAD_CANCEL_PATH = "/_lunora/admin/scheduled/dead/cancel";
const SCHEDULED_INSTANCES_PATH = "/_lunora/admin/scheduled/instances";
const SCHEDULED_POOL_RELEASE_PATH = "/_lunora/admin/scheduled/pool/release";

/** The worker internals the scheduled routes reach through injection rather than closure. */
interface ScheduledAdminRouteDeps {
    /** Admin-gate the request, then answer the scheduler namespace (throws `SCHEDULER_NOT_CONFIGURED` without one). */
    authorizeSchedulerNamespace: (request: Request) => ShardNamespaceLike;
    /** Accept the admin credential from either the `Authorization` header or the `?token=` WS query param — the master token or an ephemeral minted sub-token (resolves `true` when authorized). Async because the sub-token verify is WebCrypto HMAC. */
    checkWsAdmin: (request: Request) => Promise<boolean>;
    /** The instance a request that names none addresses, which also holds the registry of the others. */
    primaryInstanceName: string;
    /** Require a configured `schedulerDO` namespace, else throw `SCHEDULER_NOT_CONFIGURED`. */
    requireSchedulerNamespace: () => ShardNamespaceLike;
}

/** Build the `/_lunora/admin/scheduled*` route map merged into the worker's internal route table. */
const buildScheduledAdminRoutes = (deps: ScheduledAdminRouteDeps): Record<string, (request: Request) => Promise<Response> | Response> => {
    const { authorizeSchedulerNamespace, checkWsAdmin, primaryInstanceName, requireSchedulerNamespace } = deps;

    /** The instance `?instance=` names, else the primary one. */
    const instanceStub = (namespace: ShardNamespaceLike, request: Request): ResolvedShard => {
        const named = new URL(request.url).searchParams.get("instance");

        return resolveShard(namespace, named === null || named === "" ? primaryInstanceName : named);
    };

    const resolveSchedulerStub = (request: Request): ResolvedShard => instanceStub(authorizeSchedulerNamespace(request), request);

    /**
     * Admin-gated GET proxy to one SchedulerDO route; `label` names the endpoint
     * in the 405.
     *
     * The DO's records are forwarded VERBATIM, `args` still wire-encoded, and
     * that is deliberate: re-serializing a decoded record here goes through
     * `JSON.stringify`, which throws on the `bigint` the encode exists to carry —
     * so decoding on the way through would turn any job with a `bigint` argument
     * into a 500. `@lunora/client`'s `listScheduledJobs` / `listDeadJobs` /
     * `subscribeScheduledJobs` decode at the consumer instead, which is also the
     * only place that covers the `/ws` push.
     */
    const proxyGet =
        (doPath: string, label: string) =>
        (request: Request): Promise<Response> => {
            if (request.method !== "GET") {
                throw new LunoraError(`${label} endpoint requires GET`, { code: "METHOD_NOT_ALLOWED", status: 405 });
            }

            // Forward the page cursor: `/list` and `/dead` answer one bounded page
            // plus a `cursor`, so without this the studio could never see past
            // the first page of a large backlog or dead-letter set.
            const cursor = new URL(request.url).searchParams.get("cursor");
            const query = cursor === null || cursor === "" ? "" : `?cursor=${encodeURIComponent(cursor)}`;

            return resolveSchedulerStub(request).fetch(new Request(`https://scheduler.internal${doPath}${query}`, { method: "GET" }));
        };

    /**
     * `GET /job?id=` — one job with its lifecycle state (pending, running, or a
     * terminal outcome within the scheduler's retention window), proxying the
     * DO's `/get`. Forwarded verbatim for the same reason as {@link proxyGet}.
     */
    const handleJob = (request: Request): Promise<Response> => {
        if (request.method !== "GET") {
            throw new LunoraError("Scheduled-job endpoint requires GET", { code: "METHOD_NOT_ALLOWED", status: 405 });
        }

        const stub = resolveSchedulerStub(request);
        const id = new URL(request.url).searchParams.get("id");

        if (id === null || id === "") {
            throw new LunoraError("Scheduled-job endpoint requires an `id`", { code: "BAD_REQUEST", status: 400 });
        }

        return stub.fetch(new Request(`https://scheduler.internal/get?id=${encodeURIComponent(id)}`, { method: "GET" }));
    };

    /**
     * Admin-gated `POST { id }` proxy to one SchedulerDO route — the shared
     * shape of cancel (`/cancel`), dead-letter retry (`/dead/retry`, resurrect a
     * job that exhausted its retry budget), and dead-letter cancel
     * (`/dead/cancel`, purge it). `label` names the endpoint in the id-missing
     * 400; `endpointLabel` (defaulting to it) names it in the 405.
     */
    const proxyPost =
        (doPath: string, label: string, endpointLabel: string = label) =>
        async (request: Request): Promise<Response> => {
            if (request.method !== "POST") {
                throw new LunoraError(`${endpointLabel} requires POST`, { code: "METHOD_NOT_ALLOWED", status: 405 });
            }

            const stub = resolveSchedulerStub(request);
            // Read under the shared byte budget, like every sibling admin route: a
            // bare `request.json()` drains whatever is sent, so a chunked body slips
            // the cap the `Content-Length` fast path only loosely enforces.
            const body = (await readLooseJsonBody(request, label)) as { id?: unknown } | undefined;

            if (typeof body?.id !== "string" || body.id === "") {
                throw new LunoraError(`${label} requires a string \`id\``, { code: "BAD_REQUEST", status: 400 });
            }

            return stub.fetch(
                new Request(`https://scheduler.internal${doPath}`, {
                    body: JSON.stringify({ id: body.id }),
                    headers: { "content-type": "application/json" },
                    method: "POST",
                }),
            );
        };

    /**
     * `POST /pool/release { pool, id? }` — release one held workpool concurrency
     * slot, by proxying the SchedulerDO's `/complete`.
     *
     * The way to free a slot sooner than the scheduler does on its own.
     * `releasePoolSlot` in `create-worker` is best-effort by design (a release
     * failure must not fail the dispatch the scheduler awaits), so a dispatch that
     * succeeds followed by a failed release — an isolate evicted at the invocation
     * boundary, a 500, a rotated binding — leaves the slot held until the
     * scheduler's claim ceiling reclaims it, fifteen minutes after the attempt
     * started. At the default `maxConcurrency: 1` every queued job waits that
     * long. `/status` diagnoses it (`inFlight` pinned with a growing `backlog`).
     *
     * `id` is OPTIONAL on purpose: `/status` reports slot counts, not the ids
     * holding them, so an operator staring at a wedged pool usually cannot name
     * the leaked job. Omitting it takes the DO's best-effort "drop one held slot"
     * path, which is precisely the recovery wanted here. With an id, the DO frees
     * every slot a job under that id holds once its kick went through; a job
     * under that id whose dispatch is still settling keeps its slot.
     */
    const handlePoolRelease = async (request: Request): Promise<Response> => {
        if (request.method !== "POST") {
            throw new LunoraError("Scheduled pool-release endpoint requires POST", { code: "METHOD_NOT_ALLOWED", status: 405 });
        }

        const stub = resolveSchedulerStub(request);
        const body = (await readLooseJsonBody(request, "Scheduled pool-release")) as { id?: unknown; pool?: unknown } | undefined;

        if (typeof body?.pool !== "string" || body.pool === "") {
            throw new LunoraError("Scheduled pool-release requires a string `pool`", { code: "BAD_REQUEST", status: 400 });
        }

        const id = typeof body.id === "string" && body.id !== "" ? body.id : undefined;

        return stub.fetch(
            new Request("https://scheduler.internal/complete", {
                body: JSON.stringify(id === undefined ? { pool: body.pool } : { id, pool: body.pool }),
                headers: { "content-type": "application/json" },
                method: "POST",
            }),
        );
    };

    /** `GET /instances` — every scheduler instance's name, the primary first. */
    const handleInstances = async (request: Request): Promise<Response> => {
        if (request.method !== "GET") {
            throw new LunoraError("Scheduled-instances endpoint requires GET", { code: "METHOD_NOT_ALLOWED", status: 405 });
        }

        const response = await resolveShard(authorizeSchedulerNamespace(request), primaryInstanceName).fetch(
            new Request("https://scheduler.internal/instances"),
        );

        if (!response.ok) {
            return response;
        }

        const { instances = [] }: { instances?: string[] } = await response.json();

        return Response.json({ instances: [primaryInstanceName, ...instances.filter((name) => name !== primaryInstanceName)] });
    };

    /**
     * Proxy a browser WebSocket upgrade to the SchedulerDO's `/ws` so the
     * studio can subscribe to the live job list. A browser `WebSocket` can't
     * set an `Authorization` header, so the gate reads an ephemeral minted
     * sub-token (`POST /_lunora/admin/ws-token`) from the `?token=` query
     * parameter, the only channel the constructor allows. The master token is
     * accepted only in the `Authorization` header, so it stays out of the URL.
     */
    const handleScheduledWebSocket = async (request: Request): Promise<Response> => {
        if (request.headers.get("Upgrade") !== "websocket") {
            throw new LunoraError("WebSocket upgrade header missing", { code: "BAD_REQUEST", status: 426 });
        }

        if (!(await checkWsAdmin(request))) {
            throw new LunoraError("admin authorization required", { code: "ADMIN_FORBIDDEN", status: 403 });
        }

        const stub = instanceStub(requireSchedulerNamespace(), request);

        return stub.fetch(new Request("https://scheduler.internal/ws", { headers: { Upgrade: "websocket" } }));
    };

    return {
        [SCHEDULED_CANCEL_PATH]: proxyPost("/cancel", "Scheduled-cancel", "Scheduled-cancel endpoint"),
        [SCHEDULED_CRON_RUNS_PATH]: proxyGet("/cron/runs", "Cron-runs"),
        [SCHEDULED_DEAD_CANCEL_PATH]: proxyPost("/dead/cancel", "Scheduled dead-letter action"),
        [SCHEDULED_DEAD_PATH]: proxyGet("/dead", "Scheduled dead-letter"),
        [SCHEDULED_DEAD_RETRY_PATH]: proxyPost("/dead/retry", "Scheduled dead-letter action"),
        [SCHEDULED_HISTORY_PATH]: proxyGet("/history", "Scheduled-history"),
        [SCHEDULED_INSTANCES_PATH]: handleInstances,
        [SCHEDULED_JOB_PATH]: handleJob,
        [SCHEDULED_PATH]: proxyGet("/list", "Scheduled-list"),
        [SCHEDULED_POOL_RELEASE_PATH]: handlePoolRelease,
        [SCHEDULED_STATUS_PATH]: proxyGet("/status", "Scheduler-status"),
        [SCHEDULED_WS_PATH]: handleScheduledWebSocket,
    };
};

export type { ScheduledAdminRouteDeps };
export {
    buildScheduledAdminRoutes,
    SCHEDULED_CANCEL_PATH,
    SCHEDULED_CRON_RUNS_PATH,
    SCHEDULED_DEAD_CANCEL_PATH,
    SCHEDULED_DEAD_PATH,
    SCHEDULED_DEAD_RETRY_PATH,
    SCHEDULED_HISTORY_PATH,
    SCHEDULED_INSTANCES_PATH,
    SCHEDULED_JOB_PATH,
    SCHEDULED_PATH,
    SCHEDULED_POOL_RELEASE_PATH,
    SCHEDULED_STATUS_PATH,
    SCHEDULED_WS_PATH,
};
