/**
 * Scheduled tenant data backups (docs/RESTORE.md).
 *
 * `./sweep.ts` backs up the control plane's own D1; this backs up the tenants.
 * Each hourly tick it snapshots the projects whose production data is due (no
 * successful snapshot in the last day), through the same admin export `lunora
 * cloud eject` reads, into the private `TENANT_BACKUPS` bucket — then applies
 * each plan's retention and removes the snapshots of deleted projects.
 *
 * Expressed over injected ports like the other sweeps (`../deploy/sweeps.ts`,
 * `../uptime/sweep.ts`), so the selection, isolation and retention are testable
 * against a fake store and bucket. `src/server.ts` supplies the real D1, R2 and
 * each deployment's target driver.
 *
 * One tenant never takes the sweep down: every snapshot runs in its own
 * try/catch and lands as a `failed` row with a bounded reason. Snapshots run one
 * at a time — each holds one multipart part in memory while it streams, so
 * running them concurrently multiplies the peak rather than the throughput.
 *
 * With an off-site bucket (`./offsite.ts`), each snapshot is also copied to a
 * second account and the copy's outcome lands on the same row
 * (`offsiteStatus` / `offsiteError`); a failed copy leaves the snapshot
 * `succeeded`. Retention deletes the off-site object along with the primary.
 */
import { toSubscription } from "../../lunora/entitlements";
import { plansByReference } from "../billing/plan-of";
import type { StoredAdminToken } from "../deploy/admin-token";
import type { ControlPlaneDatabase } from "../store";
import { drainTable } from "../store";
import type { CopyOutcome } from "./multipart";
import type { OffsiteBucket } from "./offsite";
import type { TenantBackupRecord } from "./tenant-policy";
import {
    backupRetentionFor,
    isDueForBackup,
    isInFlight,
    lastSuccessAt,
    RECORD_RETENTION_MS,
    snapshotsPastRetention,
    tenantBackupKey,
    throttledHeartbeat,
} from "./tenant-policy";
import type { TenantBackupBucket, TenantSend } from "./tenant-transport";
import { captureTenantSnapshot, withHeartbeat } from "./tenant-transport";

/** A live production deployment the sweep can snapshot. */
export interface BackupTargetRow extends StoredAdminToken {
    _id: string;
    alias?: string;
    createdAt: number;
    kind: string;
    organizationId: string;
    projectId: string;
    /** The deployment's handle on its target; absent on rows that predate it (the script name serves). */
    resourceRef?: string;
    /** `worker` for a plain Cloudflare Worker, which has no admin export to snapshot; absent (or SQL NULL) is a Lunora app. */
    runtime?: null | string;
    scriptName: string;
    status: string;
    /** Absent on rows that predate targets (`cloudflare-wfp`). */
    target?: string;
    url?: string;
}

interface StoredBackupRow extends TenantBackupRecord {
    organizationId: string;
}

export interface TenantBackupSweepDeps {
    bucket: TenantBackupBucket;
    database: ControlPlaneDatabase;
    /** Operational log line. Receives ids and counts only — never a token or snapshot bytes. */
    log?: (line: string) => void;
    now: number;
    /** The off-site copy; absent → primary only, exactly as before it existed. */
    offsite?: OffsiteBucket;
    /** Reach one deployment's admin API (the token unsealed in-process), or `null` when it has no usable token. */
    senderFor: (deployment: BackupTargetRow) => Promise<null | TenantSend>;
}

export interface TenantBackupSweepResult {
    failed: number;
    /** Objects + rows removed by retention and deleted-project cleanup. */
    pruned: number;
    /** Stale `running` rows marked failed. */
    reaped: number;
    succeeded: number;
}

/**
 * Snapshots per tick. Hourly ticks at this bound cover ~480 projects a day; a
 * larger fleet needs a higher bound or more cells. Each snapshot is two
 * subrequests plus two D1 writes, far inside one invocation's budget.
 */
export const MAX_BACKUPS_PER_TICK = 20;

/** Retention deletions per tick, so a backlog (a plan downgrade, a mass project delete) drains over ticks. */
export const MAX_PRUNES_PER_TICK = 200;

const MAX_ERROR_LENGTH = 500;

const describe = (error: unknown): string => (error instanceof Error ? error.message : "backup failed").slice(0, MAX_ERROR_LENGTH);

/** The row fields an off-site copy outcome records — none when no copy was attempted. */
export const offsiteFields = (outcome: CopyOutcome | undefined): { offsiteError?: string; offsiteStatus?: CopyOutcome["status"] } => {
    if (!outcome) {
        return {};
    }

    return outcome.error === undefined ? { offsiteStatus: outcome.status } : { offsiteError: outcome.error, offsiteStatus: outcome.status };
};

/** Mark `running` rows whose owner died (request killed, isolate evicted) as failed, so they stop blocking their project. */
const reapStale = async (database: ControlPlaneDatabase, rows: StoredBackupRow[], now: number): Promise<number> => {
    const stale = rows.filter((row) => row.status === "running" && !isInFlight(row, now));

    for (const row of stale) {
        // eslint-disable-next-line no-await-in-loop -- a handful of rows at most; sequential keeps the writer simple
        await database.patch("tenantBackups", row._id, { completedAt: now, error: "interrupted before it finished", status: "failed" });
        row.status = "failed";
    }

    return stale.length;
};

/** Take one scheduled snapshot, recording its outcome. Never throws. */
const snapshotOne = async (deps: TenantBackupSweepDeps, deployment: BackupTargetRow & { alias: string }): Promise<boolean> => {
    const { bucket, database, now } = deps;
    const key = tenantBackupKey(deployment.organizationId, deployment.alias, now);
    // Unset while the row is not written: a failed insert leaves nothing to mark failed.
    let recorded: string | undefined;

    try {
        const id = String(
            await database.insert("tenantBackups", {
                alias: deployment.alias,
                createdAt: now,
                deploymentId: deployment._id,
                key,
                operation: "backup",
                organizationId: deployment.organizationId,
                projectId: deployment.projectId, // secret-scanner:allow -- domain field name
                status: "running",
                trigger: "scheduled",
            }),
        );

        recorded = id;

        const send = await deps.senderFor(deployment);

        if (!send) {
            throw new Error("deployment has no usable admin token");
        }

        const beat = throttledHeartbeat(() => database.patch("tenantBackups", id, { heartbeatAt: Date.now() }));
        const { bytes, offsite } = await captureTenantSnapshot({
            bucket,
            key,
            ...(deps.offsite ? { offsite: deps.offsite } : {}),
            send: withHeartbeat(send, beat),
        });

        if (offsite?.status === "failed") {
            deps.log?.(`[tenant-backup] ${deployment.alias} off-site copy failed: ${offsite.error ?? "unknown error"}`);
        }

        await database.patch("tenantBackups", id, { bytes, completedAt: Date.now(), status: "succeeded", ...offsiteFields(offsite) });

        return true;
    } catch (error) {
        const reason = describe(error);

        deps.log?.(`[tenant-backup] ${deployment.alias} failed: ${reason}`);

        if (recorded !== undefined) {
            await database.patch("tenantBackups", recorded, { completedAt: Date.now(), error: reason, status: "failed" }).catch(() => undefined);
        }

        return false;
    }
};

/**
 * Apply retention and cleanup. Deletes the R2 object — primary, then off-site —
 * before its row, so a crash or an off-site outage between them leaves a row
 * pointing at nothing (retried next tick) rather than an object no row can find:
 * the off-site copy of a deleted project must not outlive it either.
 */
const prune = async (deps: TenantBackupSweepDeps, rows: StoredBackupRow[], liveProjects: Set<string>, planByOrg: Map<string, string>): Promise<number> => {
    const { bucket, database, now } = deps;
    const doomed = new Map<string, StoredBackupRow>();

    for (const row of rows) {
        // A deleted project (or purged org — the purge deletes its projects) takes
        // its snapshots with it: a backup must not outlive a right-to-erasure request.
        const orphaned = !liveProjects.has(row.projectId);
        // Failed attempts and restore records hold no data of their own; keep them a month for the UI.
        const expiredRecord = (row.status === "failed" || row.operation === "restore") && row.createdAt < now - RECORD_RETENTION_MS;

        if ((orphaned && row.status !== "running") || expiredRecord) {
            doomed.set(row._id, row);
        }
    }

    // A project lives in exactly one organization, so any of its rows names it.
    for (const [projectId, organizationId] of new Map(rows.map((row) => [row.projectId, row.organizationId]))) {
        for (const row of snapshotsPastRetention(rows, projectId, backupRetentionFor(planByOrg.get(organizationId)))) {
            doomed.set(row._id, row);
        }
    }

    let pruned = 0;

    for (const row of [...doomed.values()].slice(0, MAX_PRUNES_PER_TICK)) {
        try {
            if (row.operation === "backup" && row.key) {
                // eslint-disable-next-line no-await-in-loop -- bounded by MAX_PRUNES_PER_TICK; sequential keeps object-before-row ordering per row
                await bucket.delete(row.key);
                // eslint-disable-next-line no-await-in-loop -- see above
                await deps.offsite?.delete([row.key]);
            }

            // eslint-disable-next-line no-await-in-loop -- see above
            await database.delete("tenantBackups", row._id);
            pruned += 1;
        } catch (error) {
            deps.log?.(`[tenant-backup] prune of ${row._id} failed: ${describe(error)}`);
        }
    }

    return pruned;
};

/** A subscription row as `toSubscription` reads it. */
type SubscriptionRow = Parameters<typeof toSubscription>[0];

/** One tick: reap dead operations, snapshot the due projects, apply retention. */
export const runTenantBackupSweep = async (deps: TenantBackupSweepDeps): Promise<TenantBackupSweepResult> => {
    const { database, now } = deps;
    const [rows, deployments, projects, subscriptions] = await Promise.all([
        drainTable<StoredBackupRow>(database, "tenantBackups"),
        drainTable<BackupTargetRow>(database, "deployments", { where: { status: "live" } }),
        drainTable<{ _id: string }>(database, "projects"),
        drainTable<SubscriptionRow>(database, "payment_subscriptions"),
    ]);

    const reaped = await reapStale(database, rows, now);

    // Newest live production release per project — the one on the alias's Worker.
    const targets = new Map<string, BackupTargetRow & { alias: string }>();

    for (const row of deployments) {
        // `!= null`: D1 answers SQL NULL, never `undefined`, for an unset optional column.
        // A plain Worker serves no admin export: its "snapshot" would be whatever its own routes answer.
        if (row.kind === "production" && row.alias != null && row.runtime !== "worker" && (targets.get(row.projectId)?.createdAt ?? -1) < row.createdAt) {
            targets.set(row.projectId, row as BackupTargetRow & { alias: string });
        }
    }

    const due = [...targets.values()]
        .filter((target) => isDueForBackup(rows, target.projectId, now))
        .toSorted((a, b) => lastSuccessAt(rows, a.projectId) - lastSuccessAt(rows, b.projectId))
        .slice(0, MAX_BACKUPS_PER_TICK);

    let succeeded = 0;

    for (const target of due) {
        // eslint-disable-next-line no-await-in-loop -- one snapshot in memory at a time (see the module note)
        succeeded += (await snapshotOne(deps, target)) ? 1 : 0;
    }

    const pruned = await prune(deps, rows, new Set(projects.map((project) => project._id)), plansByReference(subscriptions.map((row) => toSubscription(row))));

    return { failed: due.length - succeeded, pruned, reaped, succeeded };
};
