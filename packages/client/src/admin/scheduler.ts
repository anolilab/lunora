import { LunoraError } from "@lunora/errors";
import { decodeWire } from "@lunora/wire";

import { collectPages } from "../../../../shared/collect-pages";
import {
    PAUSE_PATH,
    SCHEDULED_CANCEL_PATH,
    SCHEDULED_CRON_RUNS_PATH,
    SCHEDULED_DEAD_CANCEL_PATH,
    SCHEDULED_DEAD_PATH,
    SCHEDULED_DEAD_RETRY_PATH,
    SCHEDULED_HISTORY_PATH,
    SCHEDULED_INSTANCES_PATH,
    SCHEDULED_JOB_PATH,
    SCHEDULED_PATH,
    SCHEDULED_STATUS_PATH,
    WORKFLOWS_CREATE_PATH,
    WORKFLOWS_EVENT_PATH,
    WORKFLOWS_INSTANCE_PATH,
    WORKFLOWS_INSTANCES_PATH,
    WORKFLOWS_STATUS_PATH,
} from "../client-paths";
import type {
    CronRunsResult,
    DeploymentPauseStatus,
    ScheduledJobView,
    ScheduleRecord,
    SchedulerInstanceOptions,
    SchedulerStatus,
    WorkflowInstanceCreated,
    WorkflowInstanceDetail,
    WorkflowInstancePage,
    WorkflowInstanceStatus,
} from "../types";
import type { LunoraAdminClient } from "./admin-client";
import type { AdminHost } from "./host";

const toPauseStatus = (body: Partial<DeploymentPauseStatus>): DeploymentPauseStatus => {
    return {
        paused: body.paused === true,
        ...(typeof body.pausedAt === "number" ? { pausedAt: body.pausedAt } : {}),
        ...(typeof body.reason === "string" ? { reason: body.reason } : {}),
        supported: body.supported === true,
    };
};

/** `path` with the defined `query` entries appended. The worker addresses its primary instance when `instance` is absent. */
export const schedulerPath = (path: string, query: Record<string, string | undefined>): string => {
    const entries = Object.entries(query).filter((entry): entry is [string, string] => entry[1] !== undefined);

    return entries.length === 0 ? path : `${path}?${entries.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join("&")}`;
};

/**
 * Undo the scheduler's `encodeWire(args)` on a record read back off the admin
 * routes, so `listScheduledJobs` / `listDeadJobs` / `subscribeScheduledJobs`
 * answer the same values `@lunora/scheduler`'s `createScheduler.list()` answers
 * a shard-side reader for the SAME record.
 *
 * The decode has to happen HERE and not in the worker's admin proxy: that proxy
 * re-serializes with `JSON.stringify`, which throws on the very `bigint` the
 * encode exists to carry, so decoding on the way through would turn a job with a
 * `bigint` argument into a 500. Identity for pure-JSON args.
 */
export const decodeRecordArgs = <T extends ScheduleRecord>(record: T): T =>
    "args" in record ? { ...record, args: decodeWire(record.args) as Record<string, unknown> } : record;

export const listScheduledJobs = async (host: AdminHost, { instance }: SchedulerInstanceOptions = {}): ReturnType<LunoraAdminClient["listScheduledJobs"]> => {
    host.assertOpen();

    const body = (await host.adminFetch(schedulerPath(SCHEDULED_PATH, { instance }), "GET")) as { records?: ScheduleRecord[] };

    return (body.records ?? []).map((record) => decodeRecordArgs(record));
};

export const listSchedulerInstances = async (host: AdminHost): ReturnType<LunoraAdminClient["listSchedulerInstances"]> => {
    host.assertOpen();

    const body = (await host.adminFetch(SCHEDULED_INSTANCES_PATH, "GET")) as { instances?: string[] };

    return body.instances ?? [];
};

export const getScheduledJob = async (
    host: AdminHost,
    id: string,
    { instance }: SchedulerInstanceOptions = {},
): ReturnType<LunoraAdminClient["getScheduledJob"]> => {
    host.assertOpen();

    const body = (await host.adminFetch(schedulerPath(SCHEDULED_JOB_PATH, { id, instance }), "GET")) as { record?: ScheduledJobView };

    // eslint-disable-next-line unicorn/no-null -- `null` is the documented "never scheduled, or past retention" answer
    return body.record === undefined ? null : decodeRecordArgs(body.record);
};

export const listScheduledHistory = async (
    host: AdminHost,
    options: SchedulerInstanceOptions & { cursor?: string } = {},
): ReturnType<LunoraAdminClient["listScheduledHistory"]> => {
    host.assertOpen();

    // One page per call, not every page: seven days of outcomes is unbounded,
    // so the caller asks for older ones with the returned `cursor`.
    const path = schedulerPath(SCHEDULED_HISTORY_PATH, { cursor: options.cursor, instance: options.instance });
    const body = (await host.adminFetch(path, "GET")) as { cursor?: string; records?: ScheduledJobView[]; truncated?: boolean };
    const records = (body.records ?? []).map((record) => decodeRecordArgs(record));

    return body.truncated === true && body.cursor !== undefined ? { cursor: body.cursor, records } : { records };
};

export const listCronRuns = async (host: AdminHost): ReturnType<LunoraAdminClient["listCronRuns"]> => {
    host.assertOpen();

    const body = (await host.adminFetch(SCHEDULED_CRON_RUNS_PATH, "GET")) as Partial<CronRunsResult>;

    return { inFlight: body.inFlight ?? [], runs: body.runs ?? [] };
};

export const getDeploymentPause = async (host: AdminHost): ReturnType<LunoraAdminClient["getDeploymentPause"]> => {
    host.assertOpen();

    return toPauseStatus((await host.adminFetch(PAUSE_PATH, "GET")) as Partial<DeploymentPauseStatus>);
};

export const setDeploymentPause = async (host: AdminHost, paused: boolean, reason?: string): ReturnType<LunoraAdminClient["setDeploymentPause"]> => {
    host.assertOpen();

    return toPauseStatus((await host.adminFetch(PAUSE_PATH, "POST", reason === undefined ? { paused } : { paused, reason })) as Partial<DeploymentPauseStatus>);
};

export const schedulerStatus = async (host: AdminHost, { instance }: SchedulerInstanceOptions = {}): ReturnType<LunoraAdminClient["schedulerStatus"]> => {
    host.assertOpen();

    const body = (await host.adminFetch(schedulerPath(SCHEDULED_STATUS_PATH, { instance }), "GET")) as Partial<SchedulerStatus>;

    return {
        backlog: body.backlog ?? 0,
        inFlight: body.inFlight ?? 0,
        pools: body.pools ?? [],
    };
};

export const cancelScheduledJob = async (
    host: AdminHost,
    id: Parameters<LunoraAdminClient["cancelScheduledJob"]>[0],
    { instance }: SchedulerInstanceOptions = {},
): ReturnType<LunoraAdminClient["cancelScheduledJob"]> => {
    host.assertOpen();

    const body = (await host.adminFetch(schedulerPath(SCHEDULED_CANCEL_PATH, { instance }), "POST", { id })) as { cancelled?: boolean };

    return { cancelled: body.cancelled === true };
};

export const listDeadJobs = async (host: AdminHost, { instance }: SchedulerInstanceOptions = {}): ReturnType<LunoraAdminClient["listDeadJobs"]> => {
    host.assertOpen();

    // Walk every page. `/dead` became a bounded, cursored read so a shard
    // that dead-lettered thousands of jobs over a weekend cannot fail to
    // serialize them in one response — but the studio's dead-letter panel is
    // the ONLY view of a permanently-failed job and the only way to requeue
    // one, so stopping at the first page would hide exactly the backlog the
    // operator opened it for. Returning `records` alone made this silently
    // truncate the moment the route grew its limit.
    const records = await collectPages<ScheduleRecord>(
        async (cursor) =>
            (await host.adminFetch(schedulerPath(SCHEDULED_DEAD_PATH, { cursor, instance }), "GET")) as {
                cursor?: string;
                records?: ScheduleRecord[];
                truncated?: boolean;
            },
    );

    return records.map((record) => decodeRecordArgs(record));
};

export const retryDeadJob = async (
    host: AdminHost,
    id: Parameters<LunoraAdminClient["retryDeadJob"]>[0],
    { instance }: SchedulerInstanceOptions = {},
): ReturnType<LunoraAdminClient["retryDeadJob"]> => {
    host.assertOpen();

    const body = (await host.adminFetch(schedulerPath(SCHEDULED_DEAD_RETRY_PATH, { instance }), "POST", { id })) as { retried?: boolean };

    return { retried: body.retried === true };
};

export const removeDeadJob = async (
    host: AdminHost,
    id: Parameters<LunoraAdminClient["removeDeadJob"]>[0],
    { instance }: SchedulerInstanceOptions = {},
): ReturnType<LunoraAdminClient["removeDeadJob"]> => {
    host.assertOpen();

    const body = (await host.adminFetch(schedulerPath(SCHEDULED_DEAD_CANCEL_PATH, { instance }), "POST", { id })) as { removed?: boolean };

    return { removed: body.removed === true };
};

export const listWorkflowInstances = async (
    host: AdminHost,
    options: Parameters<LunoraAdminClient["listWorkflowInstances"]>[0],
): ReturnType<LunoraAdminClient["listWorkflowInstances"]> => {
    host.assertOpen();

    const query = new URLSearchParams({ name: options.name });

    if (options.status !== undefined) {
        query.set("status", options.status);
    }

    if (options.page !== undefined) {
        query.set("page", String(options.page));
    }

    if (options.perPage !== undefined) {
        query.set("perPage", String(options.perPage));
    }

    const body = (await host.adminFetch(`${WORKFLOWS_INSTANCES_PATH}?${query.toString()}`, "GET")) as Partial<WorkflowInstancePage>;

    return {
        configured: body.configured,
        instances: body.instances ?? [],
        page: body.page ?? 1,
        perPage: body.perPage ?? options.perPage ?? 0,
        totalCount: body.totalCount,
    };
};

export const getWorkflowInstance = async (
    host: AdminHost,
    options: Parameters<LunoraAdminClient["getWorkflowInstance"]>[0],
): ReturnType<LunoraAdminClient["getWorkflowInstance"]> => {
    host.assertOpen();

    const query = new URLSearchParams({ id: options.id, name: options.name });
    const body = (await host.adminFetch(`${WORKFLOWS_INSTANCE_PATH}?${query.toString()}`, "GET")) as Partial<WorkflowInstanceDetail>;

    return {
        createdOn: body.createdOn,
        endedOn: body.endedOn,
        error: body.error,
        id: body.id ?? options.id,
        output: body.output,
        params: body.params,
        startedOn: body.startedOn,
        status: body.status ?? "unknown",
        steps: body.steps ?? [],
    };
};

export const createWorkflowInstance = async (
    host: AdminHost,
    options: Parameters<LunoraAdminClient["createWorkflowInstance"]>[0],
): ReturnType<LunoraAdminClient["createWorkflowInstance"]> => {
    host.assertOpen();

    const body = (await host.adminFetch(WORKFLOWS_CREATE_PATH, "POST", {
        id: options.id,
        name: options.name,
        params: options.params,
    })) as Partial<WorkflowInstanceCreated>;

    const id = body.id ?? options.id;

    if (id === undefined) {
        throw new LunoraError("WORKFLOWS_REST_ERROR", "Workflows create response carried no instance id", { status: 502 });
    }

    return { id, status: body.status ?? "unknown" };
};

export const sendWorkflowEvent = async (
    host: AdminHost,
    options: Parameters<LunoraAdminClient["sendWorkflowEvent"]>[0],
): ReturnType<LunoraAdminClient["sendWorkflowEvent"]> => {
    host.assertOpen();

    const body = (await host.adminFetch(WORKFLOWS_EVENT_PATH, "POST", {
        id: options.id,
        name: options.name,
        payload: options.payload,
        type: options.type,
    })) as { instanceId?: string; timestamp?: string };

    return { instanceId: body.instanceId ?? options.id, timestamp: body.timestamp };
};

export const setWorkflowInstanceStatus = async (
    host: AdminHost,
    options: Parameters<LunoraAdminClient["setWorkflowInstanceStatus"]>[0],
): ReturnType<LunoraAdminClient["setWorkflowInstanceStatus"]> => {
    host.assertOpen();

    const body = (await host.adminFetch(WORKFLOWS_STATUS_PATH, "POST", { action: options.action, id: options.id, name: options.name })) as {
        status?: WorkflowInstanceStatus;
    };

    return { status: body.status ?? "unknown" };
};
