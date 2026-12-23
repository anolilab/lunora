/**
 * `lunora dev --remote-data <env>`: a local shard that follows the DEPLOYED shard of the same name, read-only
 * (plan 798). The follow loop is the region replica's (`./replica`); what differs is how a frame travels and what
 * the shard refuses.
 *
 * A frame goes to a loopback proxy the `lunora dev` process runs, which adds the deployed admin bearer and posts
 * it as `__lunora_admin__:replicaFrame` to the deployed worker. The worker therefore holds only a loopback URL and
 * a per-session key, never the admin token. With `--allow-remote-writes` the same channel carries a mutation's
 * write set (`./remote-writes`) to `__lunora_admin__:commitRemoteWrites`.
 */
import { LunoraError } from "@lunora/errors";
import { decodeWire, encodeWire } from "@lunora/wire";

import { parseRelayName } from "../../../shared/relay-name";
import {
    REMOTE_DATA_ENVIRONMENT_VAR,
    REMOTE_DATA_KEY_VAR,
    REMOTE_DATA_MAX_WRITE_BYTES,
    REMOTE_DATA_PROXY_VAR,
    REMOTE_DATA_WRITES_VAR,
} from "../../../shared/remote-data-env";
import { parseReplicaName } from "../../../shared/replica-name";
import { envPositiveInt } from "./env-int";
import { ADMIN_FUNCTIONS } from "./introspect";
import type { RemoteWriteSet } from "./remote-writes";
import type { ReplicaFollowerHost, ReplicaFrame, ReplicaTransport } from "./replica";
import { ShardReplica } from "./replica";

const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(["127.0.0.1", "[::1]", "localhost"]);

interface RemoteDataConfig {
    environment: string;
    key: string;
    proxyUrl: string;
    /** How many times a conflicting mutation runs again before its caller sees the conflict. */
    retries: number;
    /** `--allow-remote-writes`: mutations commit to the deployed shard instead of being refused. */
    writes: boolean;
}

const stringVariable = (env: unknown, name: string): string | undefined => {
    const value = (env as Record<string, unknown> | undefined)?.[name];

    return typeof value === "string" && value !== "" ? value : undefined;
};

/**
 * How many times an `--allow-remote-writes` mutation runs again after a write conflict, read from the local worker
 * env: each conflict pulls the deployed change it collided with, so one retry usually succeeds, and running out
 * means the table is written faster than a round trip from the developer's machine.
 */
const remoteWriteRetries = (env: unknown): number => envPositiveInt(env, "LUNORA_REMOTE_WRITE_RETRIES", 3);

/**
 * The session's remote-data settings, or `undefined` when the worker was not started with `--remote-data`.
 * @throws LunoraError `REMOTE_DATA_UNAVAILABLE` when the proxy variable is set but the rest is missing or the URL is
 * not loopback: the key must never leave the machine, and a half-configured shard must not quietly serve local rows
 * under a banner that says they are deployed ones.
 */
const readRemoteDataConfig = (env: unknown): RemoteDataConfig | undefined => {
    const proxyUrl = stringVariable(env, REMOTE_DATA_PROXY_VAR);

    if (proxyUrl === undefined) {
        return undefined;
    }

    const key = stringVariable(env, REMOTE_DATA_KEY_VAR);
    const environment = stringVariable(env, REMOTE_DATA_ENVIRONMENT_VAR);

    if (key === undefined || environment === undefined) {
        throw new LunoraError(
            "REMOTE_DATA_UNAVAILABLE",
            `${REMOTE_DATA_PROXY_VAR} is set without ${REMOTE_DATA_KEY_VAR} and ${REMOTE_DATA_ENVIRONMENT_VAR}; start the session with \`lunora dev --remote-data <env>\``,
        );
    }

    if (!URL.canParse(proxyUrl) || new URL(proxyUrl).protocol !== "http:" || !LOOPBACK_HOSTS.has(new URL(proxyUrl).hostname)) {
        throw new LunoraError("REMOTE_DATA_UNAVAILABLE", `${REMOTE_DATA_PROXY_VAR} must be an http:// loopback URL`);
    }

    return { environment, key, proxyUrl, retries: remoteWriteRetries(env), writes: stringVariable(env, REMOTE_DATA_WRITES_VAR) === "1" };
};

/**
 * What the deployed shard made of a write set: committed at a changelog cursor (`replayed`: by an earlier request
 * with the same replay key, whose result it answers), refused as a conflict (pull and retry; `cursor` is the
 * deployed position to pull to, when it said), or failed for any other reason. `unsent`: refused here, before the
 * request, so the deployed shard never saw this set (an earlier run with the same key may still have committed).
 */
type RemoteCommitAnswer = { committed: number; replayed?: { result: unknown } } | { conflict: string; cursor?: number } | { error: LunoraError; unsent?: true };

/** A transport that also remembers why its last frame failed, so a refused read can say what to change. */
interface RemoteDataTransport {
    /** Ship a write set to the deployed shard. Never rejects. */
    commit: (set: RemoteWriteSet) => Promise<RemoteCommitAnswer>;
    lastFailure: () => string | undefined;
    send: ReplicaTransport;
}

/** The answer to a refused write set, from the proxy's error envelope. */
const refusedCommit = (
    environment: string,
    status: number,
    body: { error?: { code?: unknown; data?: unknown; message?: unknown } } | undefined,
): RemoteCommitAnswer => {
    const message = typeof body?.error?.message === "string" ? body.error.message : `HTTP ${String(status)}`;
    const code = typeof body?.error?.code === "string" ? body.error.code : "REMOTE_DATA_UNAVAILABLE";

    if (code === "REMOTE_WRITE_CONFLICT") {
        const cursor = (body?.error?.data as { cursor?: unknown } | undefined)?.cursor;

        return { conflict: message, ...(typeof cursor === "number" ? { cursor } : {}) };
    }

    return { error: new LunoraError(code, `the ${environment} shard refused the write: ${message}`, { status }) };
};

/**
 * How long one frame may take, proxy hop included. The follower joins every read to one in-flight pull, so a request
 * that never answers would hold every read on the shard until the platform's socket timeout. The proxy gives up on
 * the deployed worker first (`lunora dev`'s own limit is shorter), so its answer names the cause.
 */
const REMOTE_DATA_FRAME_TIMEOUT_MS = 30_000;

/** Aborts one frame after {@link REMOTE_DATA_FRAME_TIMEOUT_MS}: a timer rather than `AbortSignal.timeout`, whose clock a test cannot drive. */
const frameDeadline = (): { clear: () => void; signal: AbortSignal } => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
        controller.abort(new Error(`no answer within ${String(REMOTE_DATA_FRAME_TIMEOUT_MS / 1000)}s`));
    }, REMOTE_DATA_FRAME_TIMEOUT_MS);

    return {
        clear: () => {
            clearTimeout(timer);
        },
        signal: controller.signal,
    };
};

/** Why the proxy could not be reached: the deadline's own reason when it fired. */
const proxyUnreachable = (environment: string, signal: AbortSignal, error: unknown): string => {
    const reason = signal.aborted && signal.reason instanceof Error ? signal.reason : error;

    return `the lunora dev proxy for ${environment} could not be reached: ${reason instanceof Error ? reason.message : String(reason)}`;
};

/** Post frames for `shardKey` to the session proxy. Never rejects (see {@link ReplicaTransport}). */
const createRemoteDataTransport = (config: RemoteDataConfig, shardKey: string, fetchImpl: typeof fetch = fetch): RemoteDataTransport => {
    let failure: string | undefined;

    const send = async (frame: ReplicaFrame): Promise<unknown> => {
        const deadline = frameDeadline();

        try {
            const response = await fetchImpl(config.proxyUrl, {
                body: JSON.stringify({ frame, shardKey }),
                headers: { authorization: `Bearer ${config.key}`, "content-type": "application/json" },
                method: "POST",
                signal: deadline.signal,
            });

            if (!response.ok) {
                const body = (await response.json().catch(() => undefined)) as { error?: { message?: unknown } } | undefined;
                const message = typeof body?.error?.message === "string" ? body.error.message : `HTTP ${String(response.status)}`;

                failure = `the ${config.environment} shard "${shardKey}" refused to be followed: ${message}`;

                return undefined;
            }

            const body = (await response.json()) as unknown;

            // The follower only learns that the bootstrap was refused; the reason, and what to do instead, is here.
            failure =
                frame.type === "replica_bootstrap" && (body as { truncated?: unknown } | undefined)?.truncated === true
                    ? `the ${config.environment} shard "${shardKey}" has more rows than its LUNORA_REPLICA_MAX_BOOTSTRAP_ROWS lets it copy; restart \`lunora dev\` without \`--remote-data\`, then copy the tables with \`lunora pull --from ${config.environment} --tables …\``
                    : undefined;

            return body;
        } catch (error) {
            failure = proxyUnreachable(config.environment, deadline.signal, error);

            return undefined;
        } finally {
            deadline.clear();
        }
    };

    const commit = async (set: RemoteWriteSet): Promise<RemoteCommitAnswer> => {
        let frame: string;

        // Wire-encoded: a written document can hold a bigint or bytes, which plain JSON would break. The codec refuses
        // a value nested past its depth cap or a non-plain object, which may sit in the handler's result.
        try {
            frame = JSON.stringify({ frame: { set: encodeWire(set), type: "remote_write" }, shardKey });
        } catch (error) {
            return {
                error: new LunoraError(
                    "WIRE_ENCODE_FAILED",
                    `the write set could not be encoded for ${config.environment}, so nothing from this run was sent: ${error instanceof Error ? error.message : String(error)}`,
                    { cause: error },
                ),
                unsent: true,
            };
        }

        const bytes = new TextEncoder().encode(frame).byteLength;

        // The proxy reads no more than this, so a larger set would only come back as a malformed frame.
        if (bytes > REMOTE_DATA_MAX_WRITE_BYTES) {
            return {
                error: new LunoraError(
                    "REMOTE_DATA_READ_ONLY",
                    `a write set of ${String(set.writes.length)} row(s) encodes to ${String(bytes)} bytes, above the ${String(REMOTE_DATA_MAX_WRITE_BYTES)}-byte limit this dev session replays to ${config.environment} in one commit, so nothing from this run was sent; split the mutation into smaller ones`,
                ),
                unsent: true,
            };
        }

        const deadline = frameDeadline();

        try {
            const response = await fetchImpl(config.proxyUrl, {
                body: frame,
                headers: { authorization: `Bearer ${config.key}`, "content-type": "application/json" },
                method: "POST",
                signal: deadline.signal,
            });
            const body = (await response.json().catch(() => undefined)) as
                | { cursor?: unknown; error?: { code?: unknown; data?: unknown; message?: unknown } }
                | undefined;

            if (!response.ok) {
                return refusedCommit(config.environment, response.status, body);
            }

            const { cursor, replayed, result } = (decodeWire(body) ?? {}) as { cursor?: unknown; replayed?: unknown; result?: unknown };

            return typeof cursor === "number"
                ? { committed: cursor, ...(replayed === true ? { replayed: { result } } : {}) }
                : { error: new LunoraError("REMOTE_DATA_UNAVAILABLE", `the ${config.environment} shard answered a write without a changelog cursor`) };
        } catch (error) {
            return { error: new LunoraError("REMOTE_DATA_UNAVAILABLE", proxyUnreachable(config.environment, deadline.signal, error)) };
        } finally {
            deadline.clear();
        }
    };

    return { commit, lastFailure: () => failure, send };
};

/** A shard in remote-data mode: its follower, how to explain a read it cannot serve, and how it writes. */
interface RemoteDataLink {
    /** Ship a mutation's write set to the deployed shard (only reached when `writes` is set). */
    commit: (set: RemoteWriteSet) => Promise<RemoteCommitAnswer>;
    environment: string;
    /** Why reads are unavailable, for the `REMOTE_DATA_UNAVAILABLE` message. */
    failure: () => string | undefined;
    replica: ShardReplica;
    /** How many times a conflicting mutation runs again before its caller sees the conflict. */
    retries: number;
    /** `--allow-remote-writes`: mutations commit to the deployed shard instead of being refused. */
    writes: boolean;
}

/**
 * Build the remote-data follower for a DO, or `undefined` when the session is not in remote-data mode or the DO
 * is a relay or a region replica (those keep their own roles; only an owner holds the rows a handler reads).
 * `ownerKey` is the name the deployed worker addresses the same shard by.
 */
const createRemoteDataLink = (host: ReplicaFollowerHost, ownerKey: string, fetchImpl?: typeof fetch): RemoteDataLink | undefined => {
    const config = readRemoteDataConfig(host.env());
    const name = host.doName();

    if (config === undefined || (name !== undefined && (parseRelayName(name) !== undefined || parseReplicaName(name) !== undefined))) {
        return undefined;
    }

    const transport = createRemoteDataTransport(config, ownerKey, fetchImpl);

    return {
        commit: transport.commit,
        environment: config.environment,
        failure: transport.lastFailure,
        replica: new ShardReplica(host, ownerKey, undefined, transport.send),
        retries: config.retries,
        writes: config.writes,
    };
};

/**
 * Admin ops a remote-data shard still serves: reads of the mirror and of its own logs and metrics, and the dev
 * catchers' telemetry. Anything else
 * (row edits, imports, CDC apply, migrations, `runAs`, `runInternal`, `runSql`, admin-token issue, expiry and
 * revocation, AI helpers that call out) is refused, because a
 * write to the mirror would never reach the deployed shard and would make the copy disagree with it silently.
 */
const REMOTE_DATA_ADMIN_READS: ReadonlySet<string> = new Set([
    ADMIN_FUNCTIONS.backRelationCounts,
    ADMIN_FUNCTIONS.clearCapturedMail,
    ADMIN_FUNCTIONS.clearQueueMessages,
    ADMIN_FUNCTIONS.describeTable,
    ADMIN_FUNCTIONS.describeTables,
    ADMIN_FUNCTIONS.exportShard,
    ADMIN_FUNCTIONS.facetColumn,
    ADMIN_FUNCTIONS.findRelated,
    ADMIN_FUNCTIONS.getAdvisories,
    ADMIN_FUNCTIONS.getAlerts,
    ADMIN_FUNCTIONS.getAuditLog,
    ADMIN_FUNCTIONS.getAuthMetrics,
    ADMIN_FUNCTIONS.getCapturedMail,
    ADMIN_FUNCTIONS.getFanoutMetrics,
    ADMIN_FUNCTIONS.getFunctionStats,
    ADMIN_FUNCTIONS.getIssues,
    ADMIN_FUNCTIONS.getLogs,
    ADMIN_FUNCTIONS.getMetricHistory,
    ADMIN_FUNCTIONS.getMetrics,
    ADMIN_FUNCTIONS.getMetricSeries,
    ADMIN_FUNCTIONS.getPitrBookmark,
    ADMIN_FUNCTIONS.getQueryInsights,
    ADMIN_FUNCTIONS.getQueueMessages,
    ADMIN_FUNCTIONS.getRequestLog,
    ADMIN_FUNCTIONS.getScheduleOutbox,
    ADMIN_FUNCTIONS.getSecurityAudit,
    ADMIN_FUNCTIONS.getSettings,
    ADMIN_FUNCTIONS.getTraces,
    ADMIN_FUNCTIONS.getVectorSyncQueue,
    ADMIN_FUNCTIONS.lintSql,
    ADMIN_FUNCTIONS.listFlags,
    ADMIN_FUNCTIONS.listQueues,
    ADMIN_FUNCTIONS.listReactors,
    ADMIN_FUNCTIONS.listSubscriptions,
    ADMIN_FUNCTIONS.listTableIndexes,
    ADMIN_FUNCTIONS.listTables,
    ADMIN_FUNCTIONS.listTablesIndexes,
    ADMIN_FUNCTIONS.listWorkflows,
    ADMIN_FUNCTIONS.maskPolicies,
    ADMIN_FUNCTIONS.migrationStatus,
    ADMIN_FUNCTIONS.rankBefore,
    ADMIN_FUNCTIONS.rankPage,
    ADMIN_FUNCTIONS.readTablePage,
    // The dev mail, queue, auth and container catchers: framework telemetry in the shard's own `__` tables, which
    // the changelog never carries, so recording it cannot make the mirror disagree with the deployed shard.
    ADMIN_FUNCTIONS.recordAuthEvent,
    ADMIN_FUNCTIONS.recordContainerEvent,
    ADMIN_FUNCTIONS.recordMail,
    ADMIN_FUNCTIONS.recordQueueMessage,
    ADMIN_FUNCTIONS.rlsPolicies,
    ADMIN_FUNCTIONS.schemaHistory,
    ADMIN_FUNCTIONS.schemaVersion,
    ADMIN_FUNCTIONS.storageOrphans,
    ADMIN_FUNCTIONS.storageReferences,
    ADMIN_FUNCTIONS.storageRules,
    ADMIN_FUNCTIONS.studioFeatures,
    ADMIN_FUNCTIONS.verifyAdminToken,
]);

/** The admin reads above that read rows, and so catch the mirror up first. */
const REMOTE_DATA_ADMIN_ROW_READS: ReadonlySet<string> = new Set([
    ADMIN_FUNCTIONS.backRelationCounts,
    ADMIN_FUNCTIONS.exportShard,
    ADMIN_FUNCTIONS.facetColumn,
    ADMIN_FUNCTIONS.findRelated,
    ADMIN_FUNCTIONS.listTables,
    ADMIN_FUNCTIONS.rankBefore,
    ADMIN_FUNCTIONS.rankPage,
    ADMIN_FUNCTIONS.readTablePage,
    ADMIN_FUNCTIONS.storageOrphans,
    ADMIN_FUNCTIONS.storageReferences,
]);

/** How a remote-data shard treats one dispatch. */
type RemoteDataVerdict = "follow" | "refuse" | "serve";

/**
 * Classify a dispatch: `follow` (catch the mirror up, then run it), `serve` (run it as is) or `refuse` (a write).
 * `kind` is the registered function's kind; an admin path is classified by the allowlists above. A mutation is
 * refused unless the session allows remote writes, and then follows: its write set is validated against the
 * position its reads were answered at, so they should be as fresh as a query's. Admin writes stay refused either way.
 *
 * An action follows like a query: its `ctx.runQuery` reads the mirror in-process, past this gate, so a mirror
 * nobody had queried yet would answer it empty. The reserved `__lunora_relation__:*` reads are registered as no
 * function, so they arrive as actions, and read child rows.
 */
const remoteDataVerdict = (functionPath: string, kind: "action" | "mutation" | "query", writes: boolean): RemoteDataVerdict => {
    if (functionPath.startsWith("__lunora_admin__:")) {
        if (!REMOTE_DATA_ADMIN_READS.has(functionPath)) {
            return "refuse";
        }

        return REMOTE_DATA_ADMIN_ROW_READS.has(functionPath) ? "follow" : "serve";
    }

    if (kind === "mutation") {
        return writes ? "follow" : "refuse";
    }

    return "follow";
};

/**
 * The refusal a write gets, naming the environment so nobody reads it as a local bug. An admin op stays refused with
 * `--allow-remote-writes` (see {@link remoteDataVerdict}), so it is not pointed there.
 */
const remoteDataReadOnlyError = (environment: string, functionPath?: string): LunoraError =>
    new LunoraError(
        "REMOTE_DATA_READ_ONLY",
        `${functionPath === undefined ? "a mutation" : `"${functionPath}"`} writes, and this dev session reads live data from ${environment} read-only; restart \`lunora dev\` without --remote-data to write local data${functionPath?.startsWith("__lunora_admin__:") === true ? "" : `, or with --allow-remote-writes to write ${environment}`}`,
    );

/**
 * The refusal a write gets that a remote-writes session still cannot send: `what` says which write and why it
 * cannot be replayed (an action's direct write, a scheduled or lifecycle mutation, a `.global()` table).
 */
const remoteWriteRefusedError = (environment: string, what: string): LunoraError =>
    new LunoraError("REMOTE_DATA_READ_ONLY", `${what}: this dev session writes ${environment} only from a mutation a client called, so it was refused`);

/**
 * The refusal a call gets that reaches outside the mirror's rolled-back transaction: `call` names it
 * (`ctx.storage.store`), `why` says what it would do wrong.
 */
const remoteDataSideEffectError = (environment: string, call: string, why: string): LunoraError =>
    new LunoraError("REMOTE_DATA_SIDE_EFFECT", `${call} was refused: this dev session reads live data from ${environment}, and ${why}`);

/** The refusal a read gets when the mirror cannot be brought up to date. */
const remoteDataUnavailableError = (link: RemoteDataLink): LunoraError =>
    new LunoraError(
        "REMOTE_DATA_UNAVAILABLE",
        link.replica.isDivergent()
            ? (link.failure() ??
                  `the ${link.environment} shard can no longer be followed in this session: it was restored or reset, or its rows do not fit the local schema (a required field the deployed rows lack, say); align the schema with the deployed one, then restart \`lunora dev --remote-data ${link.environment}\``)
            : (link.failure() ?? `the ${link.environment} shard could not be followed`),
    );

/** How often a shard with open sockets pulls: the staleness window reads are held to. */
const remoteDataPollIntervalMs = (env: unknown): number => envPositiveInt(env, "LUNORA_REPLICA_MAX_STALENESS_MS", 1000);

export type { RemoteCommitAnswer, RemoteDataConfig, RemoteDataLink, RemoteDataTransport, RemoteDataVerdict };
export {
    createRemoteDataLink,
    createRemoteDataTransport,
    readRemoteDataConfig,
    remoteDataPollIntervalMs,
    remoteDataReadOnlyError,
    remoteDataSideEffectError,
    remoteDataUnavailableError,
    remoteDataVerdict,
    remoteWriteRefusedError,
    remoteWriteRetries,
};
