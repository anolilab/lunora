/**
 * Rolling a `lunora-hostd` release out across boxes (plan 458 W7, G17) — the
 * first production caller of the fleet-upgrade planner (`src/fleet/upgrade.ts`).
 *
 * A box is "on" a release when it reports that release's three versions. The
 * planner canaries one box, then upgrades in batches, and halts the moment the
 * failure rate breaks its threshold — everything not yet attempted keeps
 * running what it runs. Each upgrade is an `upgrade` job over the box's
 * session; the box fetches the signed manifest itself, verifies it against the
 * keys compiled into it, and restarts onto the new binaries.
 *
 * The durable intent is `boxes.desiredReleaseId`, set before anything runs:
 *
 * - `POST /v1/hostd/rollout` plans, answers 202 with the batches, and starts
 *   the run on the request's `waitUntil` — which the runtime ends about 30 s
 *   after the response, long before a fleet of 15-minute upgrades is through.
 * - So the hourly scheduled sweep ({@link resumeHostdRollouts}) re-plans every
 *   release some box still desires and runs it again, from a cron invocation
 *   (15 minutes of wall time). The planner skips boxes already on the release,
 *   so a re-run picks up exactly where the last one stopped, canary first.
 * - A box that is offline is not planned: its session hands it the upgrade the
 *   moment it authenticates (`BoxSessionDO`).
 * - What a box answers its `upgrade` job is up to the box, so failures are
 *   counted per organization: an organization whose boxes break the threshold
 *   is halted alone, and the intent is withdrawn from its boxes the run did not
 *   upgrade. The canary is a box of an operator organization
 *   (`LUNORA_OPERATOR_ORGANIZATION_IDS`) when one needs the release; a failure
 *   there halts the whole run and withdraws the intent from every box it did
 *   not upgrade, so neither the sweep nor a reconnect spreads a release that
 *   failed its canary. Rolling it out again is a new `POST /v1/hostd/rollout`.
 * - A rollback is the same rollout with `allowDowngrade` (`boxes.allowDowngrade`
 *   beside the intent): its `upgrade` jobs carry `allowDowngrade: true`, which
 *   is what lets a box install an older `lunora-hostd` (protocol §5.2). The
 *   sweep and the reconnect replay carry the flag on; a normal rollout never
 *   sets it.
 */
import type { ControlPlaneStore } from "../d1-store";
import type { FleetUpgradePlan, FleetUpgradeResult } from "../fleet/upgrade";
import { planFleetUpgrade, runFleetUpgrade } from "../fleet/upgrade";
import type { BoxVersions, UpgradeJob } from "../hostd/protocol";
import { drainTable } from "../store";
import { versionKey } from "./hostd-releases";
import type { JobOutcome } from "./jobs";
import { isRevoked } from "./revocation";
import type { BoxSessionNamespace } from "./session-client";
import { boxSession } from "./session-client";

/** How long one box may take to download, verify and restart onto a release. */
const UPGRADE_TIMEOUT_MS = 15 * 60 * 1000;

/** Run an `upgrade` job over a box's session; a refusal before the box saw it is a failed upgrade. */
export const upgradeDispatch =
    (namespace: BoxSessionNamespace) =>
    (boxId: string, job: UpgradeJob): Promise<JobOutcome> =>
        boxSession(namespace, boxId)
            .dispatch(job, { timeoutMs: UPGRADE_TIMEOUT_MS })
            .catch((error: unknown) => {
                return { error: { code: "DISPATCH_FAILED", message: error instanceof Error ? error.message : String(error) }, ok: false };
            });

export interface RolloutTarget {
    boxId: string;
    organizationId?: string;
    status: string;
    versions?: BoxVersions;
}

/** The operator's own organizations, from `LUNORA_OPERATOR_ORGANIZATION_IDS` (comma-separated). */
export const operatorOrganizations = (configured: string | undefined): ReadonlySet<string> =>
    new Set(
        (configured ?? "")
            .split(",")
            .map((id) => id.trim())
            .filter((id) => id !== ""),
    );

/**
 * The failure-accounting group of a box: its organization, unless the operator owns it. A target without an
 * organization (none is stored without one) is counted fleet-wide, as the operator's own are.
 */
const groupOf = (box: RolloutTarget, operators: ReadonlySet<string>): string | undefined =>
    box.organizationId === undefined || operators.has(box.organizationId) ? undefined : box.organizationId;

/** A planned rollout: what {@link runHostdRollout} executes, and what the route answers. */
export interface PlannedRollout {
    /** Box ids, canary batch first. */
    batches: string[][];
    /** Boxes not online now: they upgrade when they next connect. */
    deferred: number;
    job: UpgradeJob;
    plan: FleetUpgradePlan;
    /** Boxes already on the release. */
    skipped: number;
    /** Every box of the rollout not yet on the release — whose intent a halt withdraws — with its group. */
    stale: { boxId: string; group?: string }[];
}

export interface RolloutResult extends FleetUpgradeResult {
    /** Boxes whose `desiredReleaseId` a halt cleared. */
    withdrawn: number;
}

export const planHostdRollout = (input: {
    /** A rollback: the jobs may install an older `lunora-hostd`. Only ever an operator's explicit choice. */
    allowDowngrade?: boolean;
    batchSize?: number;
    boxes: ReadonlyArray<RolloutTarget>;
    canarySize?: number;
    manifestUrl: string;
    /** Organizations whose boxes canary the rollout and whose failures halt all of it. */
    operatorOrganizationIds?: ReadonlySet<string>;
    release: { releaseId: string; versions: BoxVersions };
}): PlannedRollout => {
    const target = versionKey(input.release.versions);
    const operators = input.operatorOrganizationIds ?? new Set<string>();
    const online = input.boxes.filter((box) => box.status === "online");
    const plan = planFleetUpgrade({
        ...(input.batchSize === undefined ? {} : { batchSize: input.batchSize }),
        ...(input.canarySize === undefined ? {} : { canarySize: input.canarySize }),
        // One "deployment" per box: the planner's unit is whatever is upgraded one at a time.
        deployments: online.map((box) => {
            const group = groupOf(box, operators);

            return {
                deploymentId: box.boxId,
                projectId: box.boxId,
                ...(group === undefined ? {} : { group }),
                ...(box.versions === undefined ? {} : { runtimeVersion: versionKey(box.versions) }),
            };
        }),
        targetVersion: target,
    });

    return {
        batches: plan.batches.map((batch) => batch.map((box) => box.deploymentId)),
        deferred: input.boxes.length - online.length,
        job: {
            kind: "upgrade",
            manifestUrl: input.manifestUrl,
            releaseId: input.release.releaseId,
            ...(input.allowDowngrade === true ? { allowDowngrade: true } : {}),
        },
        plan,
        skipped: plan.skipped,
        stale: input.boxes
            .filter((box) => box.versions === undefined || versionKey(box.versions) !== target)
            .map((box) => {
                const group = groupOf(box, operators);

                return { boxId: box.boxId, ...(group === undefined ? {} : { group }) };
            }),
    };
};

/**
 * Execute a planned rollout. A halted organization has the intent withdrawn from its boxes the run did not
 * upgrade as soon as it halts; a run halted whole withdraws it from every such box.
 */
export const runHostdRollout = async (
    planned: PlannedRollout,
    ports: {
        /** True while the box still names this run's release, with its `allowDowngrade`, as its desired one. */
        desires: (boxId: string) => Promise<boolean>;
        /** Run one job on one box; a refusal (offline, busy) is a failed upgrade, not an error. */
        dispatch: (boxId: string, job: UpgradeJob) => Promise<JobOutcome>;
        maxFailureRate?: number;
        /** Clear `desiredReleaseId` on these boxes, where it is still this run's intent. */
        withdraw: (boxIds: string[]) => Promise<void>;
    },
): Promise<RolloutResult> => {
    const upgraded = new Set<string>();
    const withdrawn = new Set<string>();
    const withdrawWhere = async (selects: (box: { boxId: string; group?: string }) => boolean): Promise<void> => {
        const boxIds = planned.stale.filter((box) => selects(box) && !upgraded.has(box.boxId) && !withdrawn.has(box.boxId)).map((box) => box.boxId);

        for (const boxId of boxIds) {
            withdrawn.add(boxId);
        }

        await ports.withdraw(boxIds);
    };
    const result = await runFleetUpgrade(planned.plan, {
        ...(ports.maxFailureRate === undefined ? {} : { maxFailureRate: ports.maxFailureRate }),
        onGroupHalt: (group) => withdrawWhere((box) => box.group === group),
        release: async (box) => {
            // Asked per box, not once per plan: a run waits up to a batch's timeout between batches, and a
            // newer rollout, a rollback or another run's halt may have re-pointed the box meanwhile. Such a
            // box is not this run's to upgrade; it counts as done so it neither fails nor halts the run.
            if (!(await ports.desires(box.deploymentId))) {
                return true;
            }

            const outcome = await ports.dispatch(box.deploymentId, planned.job);

            if (outcome.ok) {
                upgraded.add(box.deploymentId);
            }

            return outcome.ok;
        },
    });

    if (result.halted) {
        await withdrawWhere(() => true);
    }

    return { ...result, withdrawn: withdrawn.size };
};

/** True while the row names `job`'s release with its `allowDowngrade`: a rollout and a rollback onto one release are different intents. */
const desiresJob = (row: null | { allowDowngrade?: boolean | null; desiredReleaseId?: null | string }, job: UpgradeJob): boolean =>
    row?.desiredReleaseId === job.releaseId && (row.allowDowngrade === true) === (job.allowDowngrade === true);

/**
 * A {@link runHostdRollout} `withdraw` port over the control-plane store: clears the intent only where it is still
 * `job`'s. Matching the release id alone would let a halted rollout clear a rollback an operator started onto the
 * same release since. The match and the clear are one conditional write, so a rollout started between a read and
 * the write keeps its intent.
 */
export const withdrawDesiredRelease =
    (database: ControlPlaneStore, job: UpgradeJob) =>
    async (boxIds: string[]): Promise<void> => {
        // `desiresJob` as a `where`: a box that never had a rollback stores no `allowDowngrade`.
        const where =
            job.allowDowngrade === true
                ? { allowDowngrade: true, desiredReleaseId: job.releaseId }
                : { desiredReleaseId: job.releaseId, OR: [{ allowDowngrade: false }, { allowDowngrade: null }] };

        for (const boxId of boxIds) {
            // eslint-disable-next-line no-await-in-loop -- one box at a time keeps the writer simple; a halt withdraws a handful
            await database.patchIf("boxes", boxId, { patch: { allowDowngrade: false, desiredReleaseId: null }, where });
        }
    };

/** A {@link runHostdRollout} `desires` port over the control-plane store, read fresh for each box. */
export const desiresRelease =
    (database: ControlPlaneStore, job: UpgradeJob) =>
    async (boxId: string): Promise<boolean> =>
        desiresJob((await database.get("boxes", boxId)) as null | { allowDowngrade?: boolean | null; desiredReleaseId?: null | string }, job);

interface DesiringBoxRow {
    _id: string;
    allowDowngrade?: boolean | null;
    desiredReleaseId?: null | string;
    organizationId?: string;
    revokedAt?: null | number;
    status: string;
    versions?: null | BoxVersions;
}

const rolloutTargetOf = (row: DesiringBoxRow): RolloutTarget => {
    return {
        boxId: row._id,
        status: row.status,
        ...(row.organizationId === undefined ? {} : { organizationId: row.organizationId }),
        ...(row.versions == null ? {} : { versions: row.versions }),
    };
};

/**
 * The scheduled continuation: re-plan and run every release a box that is not
 * revoked still desires. Idempotent — boxes already on their release are
 * skipped, and a release with nothing online left to upgrade runs nothing.
 * Boxes rolled back onto a release run apart from boxes rolled forward onto
 * it, each with its own `allowDowngrade`; a rollback's result is keyed by
 * its release id followed by ` (rollback)`.
 */
export const resumeHostdRollouts = async (ports: {
    database: ControlPlaneStore;
    dispatch: (boxId: string, job: UpgradeJob) => Promise<JobOutcome>;
    manifestUrlFor: (releaseId: string) => string;
    operatorOrganizationIds: ReadonlySet<string>;
}): Promise<Record<string, RolloutResult>> => {
    const rows = await drainTable<DesiringBoxRow>(ports.database, "boxes");
    const byRelease = new Map<string, { allowDowngrade: boolean; boxes: RolloutTarget[]; releaseId: string }>();

    for (const row of rows) {
        if (!isRevoked(row) && row.desiredReleaseId != null) {
            const allowDowngrade = row.allowDowngrade === true;
            const key = allowDowngrade ? `${row.desiredReleaseId} (rollback)` : row.desiredReleaseId;
            const group = byRelease.get(key) ?? { allowDowngrade, boxes: [], releaseId: row.desiredReleaseId };

            group.boxes.push(rolloutTargetOf(row));
            byRelease.set(key, group);
        }
    }

    const results: Record<string, RolloutResult> = {};

    for (const [key, { allowDowngrade, boxes, releaseId }] of byRelease) {
        // eslint-disable-next-line no-await-in-loop -- one release at a time; rarely more than one is in flight
        const { page } = await ports.database.findMany("hostdReleases", { where: { releaseId } });
        const release = page[0] as undefined | { releaseId: string; versions: BoxVersions };

        if (release === undefined) {
            continue;
        }

        const planned = planHostdRollout({
            allowDowngrade,
            boxes,
            manifestUrl: ports.manifestUrlFor(releaseId),
            operatorOrganizationIds: ports.operatorOrganizationIds,
            release,
        });

        if (planned.batches.length > 0) {
            // eslint-disable-next-line no-await-in-loop -- see above
            results[key] = await runHostdRollout(planned, {
                desires: desiresRelease(ports.database, planned.job),
                dispatch: ports.dispatch,
                withdraw: withdrawDesiredRelease(ports.database, planned.job),
            });
        }
    }

    return results;
};
