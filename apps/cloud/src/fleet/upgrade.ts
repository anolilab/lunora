/**
 * Fleet runtime re-release (GAPS.md E4, the operational answer to fat tenant
 * workers). A runtime security patch becomes a paced batch job over the
 * existing machinery: rebuild each stale project (A3 server-side builds),
 * release it onto the project's Worker through the health-checked release path
 * (A1) — a failed health check re-provisions the tenant's previous release. Pure over an injected `release` port; the runner
 * canaries the first batch and halts the fleet when the failure rate breaks
 * the threshold, so a bad runtime never ships past its canary.
 *
 * A deployment may carry a `group` (its tenant). A grouped deployment's outcome
 * is something its tenant controls, so its failures count, and halt, only
 * within its group: one tenant failing every upgrade stops that tenant's run,
 * not everyone's. Ungrouped deployments are counted fleet-wide; they go first,
 * so they are the canary, and their failures halt the whole run.
 */

export interface FleetDeployment {
    deploymentId: string;
    /** The tenant whose failures this deployment counts towards; absent → counted fleet-wide. */
    group?: string;
    projectId: string; // secret-scanner:allow -- domain field name
    /** Runtime version currently live for this project (absent = unknown/oldest). */
    runtimeVersion?: string;
}

export interface FleetUpgradePlan {
    batches: FleetDeployment[][];
    skipped: number;
    targetVersion: string;
}

export interface PlanOptions {
    /** Per-batch size after the canary. Default 25 (stays inside the API budget with headroom). */
    batchSize?: number;
    /** Canary size for batch one. Default 1. */
    canarySize?: number;
    deployments: ReadonlyArray<FleetDeployment>;
    targetVersion: string;
}

/**
 * Plan a fleet upgrade: dedupe to one deployment per project (the live one is
 * passed in), skip projects already on the target, canary first, then even
 * batches. Ungrouped deployments lead, so the canary is one of them when
 * there is one. Deterministic order (by projectId) so a halted run resumes
 * stably.
 */
export const planFleetUpgrade = (options: PlanOptions): FleetUpgradePlan => {
    const batchSize = options.batchSize ?? 25;
    const canarySize = options.canarySize ?? 1;
    const seen = new Set<string>();
    const stale: FleetDeployment[] = [];
    let skipped = 0;

    for (const deployment of options.deployments.toSorted(
        (a, b) => Number(a.group !== undefined) - Number(b.group !== undefined) || a.projectId.localeCompare(b.projectId),
    )) {
        if (seen.has(deployment.projectId)) {
            continue;
        }

        seen.add(deployment.projectId);

        if (deployment.runtimeVersion === options.targetVersion) {
            skipped += 1;
        } else {
            stale.push(deployment);
        }
    }

    const batches: FleetDeployment[][] = [];

    if (stale.length > 0) {
        batches.push(stale.slice(0, canarySize));

        for (let index = canarySize; index < stale.length; index += batchSize) {
            batches.push(stale.slice(index, index + batchSize));
        }
    }

    return { batches, skipped, targetVersion: options.targetVersion };
};

export interface RunOptions {
    /** Halt the run, or a group, when its cumulative failure rate exceeds this (0..1). Default 0.1. */
    maxFailureRate?: number;
    /** Called once when a group halts, before the run goes on without it. */
    onGroupHalt?: (group: string) => Promise<void>;
    onProgress?: (progress: { batch: number; failed: number; released: number }) => void;

    /**
     * Rebuild + release one project on the target runtime (build → deploy →
     * health check). Resolve `true` on a successful release; `false`/throw
     * counts as a failure (the tenant is reverted to its previous release).
     */
    release: (deployment: FleetDeployment, targetVersion: string) => Promise<boolean>;
}

export interface FleetUpgradeResult {
    failed: number;
    halted: boolean;
    released: number;
    remaining: number;
}

interface Tally {
    attempted: number;
    failed: number;
}

/** Release one batch concurrently; a throw counts as a failed release. */
const releaseBatch = (batch: FleetDeployment[], options: RunOptions, targetVersion: string): Promise<boolean[]> =>
    Promise.all(
        batch.map(async (deployment) => {
            try {
                return await options.release(deployment, targetVersion);
            } catch {
                return false;
            }
        }),
    );

/**
 * Drive a planned upgrade batch by batch. A dirty canary halts what it
 * belongs to; afterwards the threshold applies to the cumulative failure rate,
 * fleet-wide over ungrouped deployments and per group over grouped ones. A
 * halted group's later deployments are not attempted; a fleet-wide halt ends
 * the run. Everything not attempted stays on its current (still-serving)
 * version.
 */
export const runFleetUpgrade = async (plan: FleetUpgradePlan, options: RunOptions): Promise<FleetUpgradeResult> => {
    const maxFailureRate = options.maxFailureRate ?? 0.1;
    const total = plan.batches.reduce((sum, batch) => sum + batch.length, 0);
    const fleet: Tally = { attempted: 0, failed: 0 };
    const groups = new Map<string, Tally>();
    const haltedGroups = new Set<string>();
    let released = 0;
    let failed = 0;
    let attempted = 0;

    const tallyOf = (group: string | undefined): Tally => {
        if (group === undefined) {
            return fleet;
        }

        const tally = groups.get(group) ?? { attempted: 0, failed: 0 };

        groups.set(group, tally);

        return tally;
    };
    const breaks = (tally: Tally, canary: boolean): boolean => tally.failed > 0 && (canary || tally.failed / tally.attempted > maxFailureRate);

    for (const [batchIndex, planned] of plan.batches.entries()) {
        const batch = planned.filter((deployment) => deployment.group === undefined || !haltedGroups.has(deployment.group));

        if (batch.length === 0) {
            continue;
        }

        // eslint-disable-next-line no-await-in-loop -- batches are sequential by design: each gates the next on failure rate
        const outcomes = await releaseBatch(batch, options, plan.targetVersion);

        for (const [index, deployment] of batch.entries()) {
            const tally = tallyOf(deployment.group);

            tally.attempted += 1;
            tally.failed += outcomes[index] ? 0 : 1;
        }

        released += outcomes.filter(Boolean).length;
        failed += outcomes.filter((outcome) => !outcome).length;
        attempted += batch.length;
        options.onProgress?.({ batch: batchIndex + 1, failed, released });

        const canary = batchIndex === 0;
        const touched = new Set(batch.flatMap((deployment) => (deployment.group === undefined ? [] : [deployment.group])));

        for (const group of touched) {
            if (breaks(tallyOf(group), canary)) {
                haltedGroups.add(group);
                // eslint-disable-next-line no-await-in-loop -- a halted group is acted on before its next batch could run
                await options.onGroupHalt?.(group);
            }
        }

        if (breaks(fleet, canary)) {
            return { failed, halted: true, released, remaining: total - attempted };
        }
    }

    return { failed, halted: false, released, remaining: total - attempted };
};
