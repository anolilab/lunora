import { LunoraError } from "@lunora/server";

import type { BuildDecision, PushChanges } from "../src/builds/paths";
import { decideBuild, MAX_CHANGED_FILES } from "../src/builds/paths";
import type { BuildReleaseTarget } from "../src/builds/release";
import type { BuildAdvisory } from "../src/builds/runner";
import { isUnconfiguredInfrastructure, MAX_BUILD_ADVISORIES } from "../src/builds/runner";
import { githubRepoKey } from "../src/github/webhook";
import type { ProjectRuntime } from "../src/project-runtime";
import { runtimeColumn, storedRuntime } from "../src/project-runtime";
import type { DataModel, Doc as Document_, Id } from "./_generated/dataModel";
import type { MutationCtx as MutationContext } from "./_generated/server";
import { internalMutation, internalQuery, query, v } from "./_generated/server";
import { fireDeployAlerts } from "./alerts";
import { assertMember } from "./authz";
import { rateLimit } from "./guards";
import { collectAll } from "./paginate";
import { boundedString, LIMITS } from "./validators";

/**
 * Server-side builds. A verified GitHub push records a build
 * via {@link recordPush}; the runner claims work with {@link claimNext}
 * (leased, stale-recoverable), streams output through {@link appendLog}, and
 * finishes with {@link complete} / {@link fail}. A successful build for the
 * same (project, commitSha) is reused instead of rebuilt (Zeitwork's
 * commit-addressed dedup).
 */

type BuildRow = Document_<"builds">;

/**
 * Deployment states in which a release is serving or about to: a push of its
 * commit again (a redelivered webhook, say) has nothing left to do.
 */
const SERVING_STATUSES: ReadonlySet<string> = new Set(["building", "live", "provisioning", "queued", "verifying"]);

interface ProjectRow {
    _id: Id<"projects">;
    activeScriptName?: string;
    githubRepo?: string;
    organizationId: Id<"organizations">;
    productionAlias?: null | string;
    slug: string;
}

/** What recorded a build: a default-branch push (production) or a pull request (preview). */
type BuildTrigger = "pull_request" | "push";

/**
 * The push's changed files as the webhook parsed them. `files` is deliberately
 * unbounded per entry: a path over some cap failing validation would 500 the
 * webhook and drop the deploy, the one outcome the path filter must never have.
 * The list's length is bounded in the handler instead, by degrading to `unknown`.
 */
const pushChangesValidator = v.union(v.object({ files: v.array(v.string()) }), v.object({ unknown: v.string() }));

/**
 * One entry per candidate project (see {@link recordPush}); empty when no
 * project in the repository has claimed the installation.
 */
type RecordPushResult = ProjectPushResult[];

/**
 * One candidate project's outcome for a push: the build it queued or reused,
 * a skip, or — for a redelivery — the answer that nothing new was recorded.
 */
type ProjectPushResult =
    | { buildId: Id<"builds">; pathFiltered?: true; projectId: Id<"projects">; reused: boolean; skipped?: string }
    | { duplicate: true; pathFiltered?: true; projectId: Id<"projects">; skipped?: string };

/**
 * A redelivery's answer. The first delivery's skip status may never have reached
 * GitHub (its post is best-effort), so the recorded path-filter skip goes back
 * with it for the webhook to post again — the same success status twice is harmless.
 */
const redelivered = async (context: MutationContext, projectId: Id<"projects">, commitSha: string, trigger: BuildTrigger): Promise<ProjectPushResult> => {
    const builds = await collectAll<BuildRow>((cursor) => context.db.builds.findMany({ cursor, where: { commitSha, projectId } })); // secret-scanner:allow -- domain field name
    const skip = builds.find((row) => row.status === "skipped" && row.pathFiltered === true && (row.trigger ?? "push") === trigger);

    return skip?.skipReason == null ? { duplicate: true, projectId } : { duplicate: true, pathFiltered: true, projectId, skipped: skip.skipReason };
};

/**
 * How long a webhook delivery id is remembered. GitHub lets a delivery be
 * redelivered for three days; a day on top covers a redelivery that is itself
 * retried.
 */
export const DELIVERY_TTL_MS = 4 * 24 * 60 * 60 * 1000;

/** Expired delivery ids deleted per recorded push, so the table stays bounded without a sweep of its own. */
const DELIVERY_PRUNE_BATCH = 20;

type ClaimResult = null | { buildId: Id<"builds">; commitSha: string; projectId: Id<"projects">; rootDirectory?: string; runtime?: "worker" };

/**
 * Pushes followed forward from a commit before {@link newerPushReleased} stops
 * looking. Longer chains of path-filtered pushes only are counted as newer
 * work, the side that never rolls production back.
 */
const FORWARD_CHAIN_LIMIT = 10;

/**
 * Whether a push recorded after `commitSha` — one that moved `branch` on from
 * it, followed forward — set out to release something. A path-filtered skip
 * released nothing, so it is followed to the push after it; any other row
 * (queued, built, failed or stale-skipped) means production holds or is
 * getting newer work.
 */
const newerPushReleased = async (context: MutationContext, projectId: Id<"projects">, branch: string, commitSha: string): Promise<boolean> => {
    let from = commitSha;

    for (let step = 0; step < FORWARD_CHAIN_LIMIT; step += 1) {
        // eslint-disable-next-line no-await-in-loop -- each step follows the push the previous one found
        const { page } = await context.db.builds.findMany({ limit: 1, where: { before: from, branch, projectId, trigger: "push" } }); // secret-scanner:allow -- domain field name
        const next = page.at(0);

        if (next === undefined) {
            return false;
        }

        if (next.status !== "skipped" || next.pathFiltered !== true) {
            return true;
        }

        from = next.commitSha;
    }

    return true;
};

/**
 * Why a production push must NOT release its commit, or `undefined` when it
 * may. A push that moved `branch` from the newest commit pushed to it (`before`)
 * is the branch's next state — a new commit, or a deliberate reset to an older
 * one — and always may. Any other push arrived late: it is stale when its
 * commit was released before (`rereleased`), or when a push recorded after it
 * moved the branch on from its commit and released something. One whose
 * predecessor's webhook never arrived has no such later push, so it deploys.
 */
const staleRelease = async (
    context: MutationContext,
    push: { before: string | undefined; branch: string; commitSha: string; projectId: Id<"projects">; rereleased: boolean },
): Promise<string | undefined> => {
    const { before, branch, commitSha, projectId } = push;
    // The head alone, asked for directly: a page of the project's whole build history may not hold it.
    const { page } = await context.db.builds.findMany({ limit: 1, orderBy: [{ createdAt: "desc" }], where: { branch, projectId, trigger: "push" } }); // secret-scanner:allow -- domain field name
    const head = page.at(0);

    if (head === undefined || before === head.commitSha) {
        return undefined;
    }

    if (!push.rereleased && !(await newerPushReleased(context, projectId, branch, commitSha))) {
        return undefined;
    }

    return `not released: this push moved ${branch} from ${before ?? "an unknown commit"}, but the newest push recorded for it is ${head.commitSha}, so it is a stale or out-of-order delivery and would roll production back`;
};

/**
 * What a push builds: its path-filter decision, and the earlier build it
 * re-releases instead of rebuilding — unless re-releasing it would be a stale
 * push rolling production back ({@link staleRelease}), which is skipped.
 */
const planBuild = (push: {
    changes: PushChanges;
    rereleased: BuildRow | undefined;
    rootDirectory: string | undefined;
    staleReason: string | undefined;
    watchPaths: ReadonlyArray<string> | undefined;
    workspacePackages: undefined | { paths: ReadonlyArray<string>; rootDirectory: string };
}): { decision: BuildDecision; filtered: { pathFiltered?: true }; reusesBuildId?: Id<"builds"> } => {
    const { rereleased, staleReason } = push;
    // Recorded for another root directory, the set describes another app.
    const packages = push.workspacePackages?.rootDirectory === (push.rootDirectory ?? "") ? push.workspacePackages.paths : undefined;

    if (staleReason !== undefined) {
        return { decision: { build: false, reason: staleReason }, filtered: {} };
    }

    const bounded: PushChanges =
        "files" in push.changes && push.changes.files.length > MAX_CHANGED_FILES
            ? { unknown: `the push changed more than ${String(MAX_CHANGED_FILES)} files` }
            : push.changes;

    return {
        decision: decideBuild(bounded, push.rootDirectory, push.watchPaths, packages),
        filtered: { pathFiltered: true },
        ...(rereleased === undefined ? {} : { reusesBuildId: rereleased._id }),
    };
};

/**
 * The newest successful build of a push's dedup key — (commit, root
 * directory, runtime, trigger, fork-ness) — and the deployment it fed, if it recorded
 * one. Newest first: once a commit was re-released, its newest build names the
 * newest deployment.
 */
const priorBuild = async (
    context: MutationContext,
    projectId: Id<"projects">,
    key: { commitSha: string; fromFork: boolean | undefined; rootDirectory: string | undefined; runtime: ProjectRuntime; trigger: BuildTrigger },
): Promise<undefined | { build: BuildRow; deployment: null | { status: string } }> => {
    const builds = await collectAll<BuildRow>((cursor) => context.db.builds.findMany({ cursor, where: { commitSha: key.commitSha, projectId } })); // secret-scanner:allow -- domain field name
    const build = builds
        .toSorted((a, b) => b.createdAt - a.createdAt)
        .find(
            (candidate) =>
                candidate.status === "successful" &&
                candidate.bundleHash &&
                candidate.rootDirectory === key.rootDirectory &&
                // A Lunora bundle and a plain Worker's bundle of one commit are different releases.
                storedRuntime(candidate.runtime) === key.runtime &&
                candidate.trigger === key.trigger &&
                (candidate.fromFork === true) === (key.fromFork === true),
        );

    if (build === undefined) {
        return undefined;
    }

    const deployment =
        build.deploymentId == null ? null : ((await context.db.get("deployments", build.deploymentId as Id<"deployments">)) as null | { status: string });

    return { build, deployment };
};

/**
 * Whether webhook delivery `deliveryId` was recorded already; records it when
 * not, and forgets a bounded batch of ids past {@link DELIVERY_TTL_MS}.
 */
const isRedelivery = async (context: MutationContext, deliveryId: string): Promise<boolean> => {
    const { page: seen } = await context.db.githubDeliveries.findMany({ where: { deliveryId } });

    if (seen.length > 0) {
        return true;
    }

    await context.db.insert("githubDeliveries", { deliveryId, receivedAt: context.now });

    const { page: expired } = await context.db.githubDeliveries.findMany({
        limit: DELIVERY_PRUNE_BATCH,
        where: { receivedAt: { lt: context.now - DELIVERY_TTL_MS } },
    });

    for (const row of expired) {
        // eslint-disable-next-line no-await-in-loop -- a bounded batch
        await context.db.delete("githubDeliveries", row._id);
    }

    return false;
};

/** Unfinished (pending or building) builds one project may hold before a push is refused. */
const MAX_UNFINISHED_BUILDS = 5;

/** A lease older than this is stale — the runner died; the build is reclaimable. */
export const LEASE_STALE_MS = 30 * 60 * 1000;

/** Records one project's build for a push, or its skip. See {@link recordPush}. */
const recordProjectPush = async (
    context: MutationContext,
    project: DataModel["projects"],
    push: {
        before: string | undefined;
        branch: string;
        changes: PushChanges;
        commitSha: string;
        fromFork: boolean | undefined;
        installationId: number;
        pullRequest: number | undefined;
        trigger: BuildTrigger;
    },
): Promise<ProjectPushResult> => {
    const { now } = context;
    const { branch, changes, commitSha, fromFork, installationId, pullRequest, trigger } = push;
    const { rootDirectory, watchPaths, workspacePackages } = project;
    const runtime = storedRuntime(project.runtime);
    const prior = await priorBuild(context, project._id, { commitSha, fromFork, rootDirectory, runtime, trigger });

    if (prior && (prior.build.fromFork === true || (prior.deployment !== null && SERVING_STATUSES.has(prior.deployment.status)))) {
        return { buildId: prior.build._id, projectId: project._id, reused: true };
    }

    // Only a build that recorded a deployment has a stored release to re-release.
    const rereleased = prior?.deployment == null ? undefined : prior.build;
    const staleReason =
        trigger === "push"
            ? await staleRelease(context, { before: push.before, branch, commitSha, projectId: project._id, rereleased: rereleased !== undefined })
            : undefined;
    const { decision, filtered, reusesBuildId } = planBuild({ changes, rereleased, rootDirectory, staleReason, watchPaths, workspacePackages });
    const common = {
        // Links this push to the one before it, so a late delivery of that one can tell it was moved past.
        ...(push.before === undefined ? {} : { before: push.before }),
        branch,
        commitSha,
        createdAt: now,
        ...(fromFork === true ? { fromFork: true } : {}),
        installationId,
        organizationId: project.organizationId,
        projectId: project._id, // secret-scanner:allow -- domain field name
        ...(pullRequest === undefined ? {} : { pullRequest }),
        ...(reusesBuildId === undefined ? {} : { reusesBuildId }),
        ...(rootDirectory === undefined ? {} : { rootDirectory }),
        ...runtimeColumn(runtime),
        trigger,
        updatedAt: now,
    };

    if (!decision.build) {
        const buildId = await context.db.insert("builds", { ...common, ...filtered, skipReason: decision.reason, status: "skipped" });

        return { buildId, projectId: project._id, ...filtered, reused: false, skipped: decision.reason };
    }

    // Backpressure: cap unfinished builds per project so a webhook storm
    // (or spoofed spam) can't flood the queue.
    const unfinished = await Promise.all(
        (["pending", "building"] as const).map(async (status) => {
            const { page } = await context.db.builds.findMany({ limit: MAX_UNFINISHED_BUILDS, where: { projectId: project._id, status } }); // secret-scanner:allow -- domain field name

            return page.length;
        }),
    );

    if (unfinished.reduce((sum, count) => sum + count, 0) >= MAX_UNFINISHED_BUILDS) {
        throw new LunoraError("TOO_MANY_REQUESTS", "too many unfinished builds for this project");
    }

    const buildId = await context.db.insert("builds", { ...common, status: "pending" });

    // The first line of the build's log says why it ran, so a build that a
    // monorepo filter should have skipped is diagnosable from the log alone.
    await context.db.insert("buildLogs", {
        buildId,
        createdAt: now,
        level: "info",
        line: `path filter: ${decision.reason}`,
        organizationId: project.organizationId,
    });

    return { buildId, projectId: project._id, reused: false };
};

/**
 * The projects connected to a repository whose organization has *claimed* the
 * installation the event came through (staged-claim model,
 * github-installations.ts). Each project is checked on its own: a spoofed RPC
 * call must present a valid (org, installation) pair, and a squatted sibling
 * project in another org is never reached.
 */
export const installedProjects = async (context: MutationContext, repository: string, installationId: number): Promise<Document_<"projects">[]> => {
    const [projects, installations] = await Promise.all([
        collectAll<Document_<"projects">>((cursor) => context.db.projects.findMany({ cursor, where: { githubRepo: githubRepoKey(repository) } })),
        collectAll<Document_<"githubInstallations">>((cursor) => context.db.githubInstallations.findMany({ cursor, where: { installationId } })),
    ]);
    const claimedBy = new Set(installations.map((installation) => installation.organizationId));

    return projects.filter((project) => claimedBy.has(project.organizationId));
};

/**
 * Record a build for a push to a connected repository. Resolves
 * the projects from the repository name itself — callers cannot aim it at an
 * arbitrary project. Every project in the repository whose org has claimed the
 * installation is a candidate, and each candidate gets its own decision: a
 * push builds the projects whose folder it touches, and each one's dedup,
 * release and path filter apply on their own. Reached via the HMAC-verified
 * webhook edge route; the only spoofable input is build volume, which the
 * per-IP limiter caps.
 * Dedup: an existing successful build for (project, commitSha, rootDirectory,
 * trigger) whose release still serves — or a fork's, which never releases — is
 * returned as-is (`reused: true`) instead of queuing anything. The trigger is
 * part of the key because it decides the release: a pull request's preview
 * build must not swallow the production release of the same commit once it is
 * merged fast-forward. Fork-ness is part of it for the same reason: a fork's
 * build is never released, so it must not stand in for a release.
 *
 * A build of the same key whose release no longer serves (superseded by a
 * later push, failed, or torn down) does NOT swallow the push: pushing that
 * commit again means "deploy this". The new build names the old one
 * (`reusesBuildId`) and re-releases its stored release without rebuilding; the
 * runner rebuilds instead when that release was pruned with the rollback window,
 * and a build that never recorded a deployment is rebuilt outright.
 *
 * Never backwards: a production push re-releases an earlier build only when it
 * moved the branch from the newest commit pushed to it (`before` is that
 * commit) — a deliberate reset of the branch to an older commit. A stale or
 * out-of-order delivery of an older push carries the `before` of ITS time, so
 * it is recorded as a `skipped` build saying so, and never rolls production
 * back over the newer release. The same holds for a late push of a commit
 * never built: once a push recorded after it moved the branch on from its
 * commit and released something, it is skipped too. A redelivered webhook (its `X-GitHub-Delivery`
 * id seen before, `deliveryId`) records nothing at all (`duplicate`).
 *
 * Path filter: a push whose changed files match none of the project's watch
 * paths is recorded as a `skipped` build carrying the reason, so the Builds tab
 * says why nothing deployed instead of showing nothing. A push that cannot
 * prove its changed files builds (see `decideBuild`).
 */
export const recordPush = internalMutation
    .use(rateLimit("machine"))
    .input({
        // The commit the push moved the branch from (`push` payloads only).
        before: v.optional(boundedString(LIMITS.id)),
        branch: boundedString(LIMITS.gitRef),
        changes: pushChangesValidator,
        commitSha: boundedString(LIMITS.id),
        // The webhook's `X-GitHub-Delivery` id, which a redelivery repeats.
        deliveryId: v.optional(boundedString(LIMITS.id)),
        // A pull request whose head is a fork's: built, never released.
        fromFork: v.optional(v.boolean()),
        installationId: v.number(),
        pullRequest: v.optional(v.number()),
        repository: boundedString(LIMITS.token),
        trigger: v.union(v.literal("push"), v.literal("pull_request")),
    })
    .mutation(
        async ({
            ctx: context,
            args: { before, branch, changes, commitSha, deliveryId, fromFork, installationId, pullRequest, repository, trigger },
        }): Promise<RecordPushResult> => {
            const candidates = await installedProjects(context, repository, installationId);

            if (candidates.length === 0) {
                return [];
            }

            // One delivery, however many projects it reaches: its id is recorded once.
            const redelivery = deliveryId !== undefined && (await isRedelivery(context, deliveryId));
            const results: ProjectPushResult[] = [];

            for (const project of candidates) {
                // eslint-disable-next-line no-await-in-loop -- each project's decision reads the builds the previous one queued
                const result = await (redelivery
                    ? redelivered(context, project._id, commitSha, trigger)
                    : recordProjectPush(context, project, { before, branch, changes, commitSha, fromFork, installationId, pullRequest, trigger }));

                results.push(result);
            }

            return results;
        },
    );

/**
 * Rows scanned per status when looking for claimable work.
 *
 * Small because both reads are ordered oldest-first and only the head is taken —
 * the bound exists to cap the read, not to sample.
 */
const CLAIM_SCAN = 50;

/**
 * Claim the next runnable build under a lease. Picks the oldest
 * `pending` build — or a `building` one whose lease went stale (dead runner) —
 * and stamps the runner id + lease start. SYSTEM only (cron dispatch).
 */
export const claimNext = internalMutation.input({ runnerId: v.string() }).mutation(async ({ ctx: context, args: { runnerId } }): Promise<ClaimResult> => {
    const { now } = context;

    // Two bounded, status-scoped reads rather than one page of EVERY build.
    // `findMany({})` returned an arbitrary 1000-row slice across all statuses
    // and filtered afterwards, so on any real fleet the page filled with
    // finished builds and a queued one was simply never claimed — the queue
    // stalled while the sweep reported success, and `expireStale` failed the
    // build 24 hours later with no explanation.
    const [pendingPage, buildingPage] = await Promise.all([
        context.db.builds.findMany({ limit: CLAIM_SCAN, orderBy: [{ createdAt: "asc" }], where: { status: "pending" } }),
        context.db.builds.findMany({ limit: CLAIM_SCAN, orderBy: [{ createdAt: "asc" }], where: { status: "building" } }),
    ]);

    // A `building` row is claimable only once its lease has gone stale — that is
    // how a dead runner's work is recovered.
    const stale = buildingPage.page.filter((build) => build.processingStartedAt != null && now - build.processingStartedAt > LEASE_STALE_MS);
    const claimable = [...pendingPage.page, ...stale].toSorted((a, b) => a.createdAt - b.createdAt);
    const next = claimable[0];

    if (!next) {
        return null;
    }

    await context.db.patch("builds", next._id, {
        buildingAt: now,
        processingBy: runnerId,
        processingStartedAt: now,
        status: "building",
        updatedAt: now,
    });

    return {
        buildId: next._id,
        commitSha: next.commitSha,
        projectId: next.projectId, // secret-scanner:allow -- domain field name
        ...(next.rootDirectory == null ? {} : { rootDirectory: next.rootDirectory }),
        ...runtimeColumn(storedRuntime(next.runtime)),
    };
});

const assertLease = (build: BuildRow | null, runnerId: string): BuildRow => {
    if (!build) {
        throw new LunoraError("NOT_FOUND", "build not found");
    }

    if (build.processingBy !== runnerId) {
        throw new LunoraError("CONFLICT", "build lease is held by another runner");
    }

    return build;
};

/** Append one output line to a claimed build (runner-only, lease-checked). SYSTEM only. */
export const appendLog = internalMutation
    .input({ buildId: v.id("builds"), level: v.union(v.literal("info"), v.literal("error")), line: v.string(), runnerId: v.string() })
    .mutation(async ({ ctx: context, args: { buildId, level, line, runnerId } }): Promise<void> => {
        const build = assertLease(await context.db.get("builds", buildId), runnerId);

        await context.db.insert("buildLogs", { buildId, createdAt: context.now, level, line, organizationId: build.organizationId });
    });

/**
 * Store one bundle-scan finding on a claimed build (runner-only, lease-checked,
 * like {@link appendLog}). Idempotent by `cacheKey`, and capped at
 * {@link MAX_BUILD_ADVISORIES}: past it a finding is dropped, never an error —
 * it is a warning, and the build it warns about must go on. SYSTEM only.
 */
export const recordAdvisory = internalMutation
    .input({
        advisory: v.object({
            cacheKey: boundedString(600),
            detail: boundedString(2000),
            file: boundedString(512),
            level: v.union(v.literal("WARN"), v.literal("INFO")),
            line: v.number(),
            location: v.optional(v.union(v.literal("bundle"), v.literal("source"))),
            name: boundedString(LIMITS.id),
            remediation: boundedString(1000),
            title: boundedString(200),
        }),
        buildId: v.id("builds"),
        runnerId: v.string(),
    })
    .mutation(async ({ ctx: context, args: { advisory, buildId, runnerId } }): Promise<void> => {
        const build = assertLease(await context.db.get("builds", buildId), runnerId);
        const recorded = build.advisories ?? [];

        if (recorded.length >= MAX_BUILD_ADVISORIES || recorded.some((entry) => entry.cacheKey === advisory.cacheKey)) {
            return;
        }

        await context.db.patch("builds", buildId, { advisories: [...recorded, advisory] });
    });

/** Beyond this many workspace packages the set is not stored, and pushes build without the path check. */
const MAX_WORKSPACE_PACKAGES = 200;

/**
 * Mark a claimed build successful with its bundle hash. A production build's
 * `workspacePackages` (the build box's walk of the installed workspace) become
 * the project's, unless a newer build already recorded them. Only production:
 * a pull request's branch may have dropped a dependency the default branch
 * still has, and a set too small skips a deploy that should have happened.
 * SYSTEM only.
 */
export const complete = internalMutation
    .input({
        buildId: v.id("builds"),
        bundleHash: v.string(),
        deploymentId: v.optional(v.string()),
        runnerId: v.string(),
        workspacePackages: v.optional(v.array(boundedString(LIMITS.token))),
    })
    .mutation(async ({ ctx: context, args: { buildId, bundleHash, deploymentId, runnerId, workspacePackages } }): Promise<void> => {
        const build = assertLease(await context.db.get("builds", buildId), runnerId);

        const { now } = context;

        if (build.trigger === "push") {
            const project = (await context.db.get("projects", build.projectId)) as null | {
                runtime?: "worker" | null;
                workspacePackages?: { builtAt: number } | null;
            };

            // A build of the runtime the project has since left describes a
            // workspace the next push will not build, so it records nothing.
            if (project && storedRuntime(project.runtime) === storedRuntime(build.runtime) && (project.workspacePackages?.builtAt ?? -1) <= build.createdAt) {
                const recorded = workspacePackages !== undefined && workspacePackages.length <= MAX_WORKSPACE_PACKAGES;

                // A newer build that could not record its set (no walk, or past the cap) clears
                // the older one: a stale set reads as complete, and a change to a package it
                // misses would skip a deploy. With no set, every push builds.
                if (recorded || project.workspacePackages) {
                    await context.db.patch("projects", build.projectId, {
                        workspacePackages: recorded ? { builtAt: build.createdAt, paths: workspacePackages, rootDirectory: build.rootDirectory ?? "" } : null,
                    });
                }
            }
        }

        await context.db.patch("builds", buildId, {
            bundleHash,
            ...(deploymentId === undefined ? {} : { deploymentId }),
            processingBy: null,
            processingStartedAt: null,
            status: "successful",
            successfulAt: now,
            updatedAt: now,
        });
    });

/**
 * Mark a claimed build failed with its error, and notify the org's `deploy` rules.
 *
 * The notification is raised in the same mutation as the status write. A build
 * that fails is the one moment in the release path where nobody is watching by
 * construction — it happens minutes after a push, on a cron, with the person who
 * pushed already doing something else — so recording the failure and telling
 * somebody about it have to be one outcome. Delivery itself is the drain sweep's
 * job (a mutation has no `fetch`).
 *
 * SYSTEM only.
 */
export const fail = internalMutation
    .input({ buildId: v.id("builds"), error: v.string(), runnerId: v.string() })
    .mutation(async ({ ctx: context, args: { buildId, error, runnerId } }): Promise<void> => {
        const build = assertLease(await context.db.get("builds", buildId), runnerId);

        const { now } = context;

        await context.db.patch("builds", buildId, {
            error,
            failedAt: now,
            processingBy: null,
            processingStartedAt: null,
            status: "failed",
            updatedAt: now,
        });

        // Not raised for the platform's own missing infrastructure — see
        // `isUnconfiguredInfrastructure`. The build is recorded failed either way;
        // this only decides whether a human is woken for it.
        if (isUnconfiguredInfrastructure(error)) {
            return;
        }

        const project = (await context.db.get("projects", build.projectId)) as null | { name: string };

        await fireDeployAlerts(context, build.organizationId, `build:${buildId}`, {
            detail: error,
            kind: "build",
            project: project?.name ?? "project",
            reference: `${build.branch}@${build.commitSha.slice(0, 7)}`,
        });
    });

/**
 * Everything needed to fetch a build's source and write its commit status: the
 * repository, the commit, and the installation that grants access to it.
 *
 * The installation is the one the push arrived through, stored on the build: an
 * organization may claim installations on several GitHub accounts, and only the
 * one that delivered the push is known to reach the repository. It must still be
 * claimed by the build's organization — an unclaimed or re-claimed installation
 * no longer speaks for it. The repository is read from the project's connection
 * (`githubRepo`), whose owner it is.
 *
 * Returns `null` when the project has no connected repo or the push's
 * installation is no longer the organization's. SYSTEM only.
 */
export const reportTarget = internalQuery
    .input({ buildId: v.id("builds") })
    .query(async ({ ctx: context, args: { buildId } }): Promise<null | { commitSha: string; installationId: number; repository: string }> => {
        const build = await context.db.get("builds", buildId);

        if (!build) {
            return null;
        }

        const project = (await context.db.get("projects", build.projectId)) as null | ProjectRow;

        if (!project?.githubRepo) {
            return null;
        }

        if (build.installationId == null) {
            return null;
        }

        const { page } = await context.db.githubInstallations.findMany({ where: { installationId: build.installationId } });
        const installation = page.find((row) => row.organizationId === build.organizationId);

        if (!installation) {
            return null;
        }

        return { commitSha: build.commitSha, installationId: installation.installationId, repository: project.githubRepo };
    });

/**
 * What releasing a build needs beyond its claim: the project it belongs to, the
 * alias that project already deploys to, and what recorded the build — which is
 * what decides production versus preview (`src/builds/release.ts`).
 *
 * Read from the rows, never from the caller: the release is aimed by the build
 * the webhook recorded, not by anything the build box reported. SYSTEM only.
 */
export const releaseTarget = internalQuery
    .input({ buildId: v.id("builds") })
    .query(async ({ ctx: context, args: { buildId } }): Promise<BuildReleaseTarget | null> => {
        const build = await context.db.get("builds", buildId);

        if (!build) {
            return null;
        }

        const project = (await context.db.get("projects", build.projectId)) as null | ProjectRow;

        if (project?.organizationId !== build.organizationId) {
            return null;
        }

        return {
            ...(project.activeScriptName == null ? {} : { activeScriptName: project.activeScriptName }),
            ...(project.productionAlias == null ? {} : { productionAlias: project.productionAlias }),
            branch: build.branch,
            ...(build.fromFork === true ? { fromFork: true } : {}),
            organizationId: build.organizationId,
            projectId: build.projectId, // secret-scanner:allow -- domain field name
            projectSlug: project.slug,
            ...(build.pullRequest == null ? {} : { pullRequest: build.pullRequest }),
            ...runtimeColumn(storedRuntime(build.runtime)),
            ...(build.trigger == null ? {} : { trigger: build.trigger }),
        };
    });

/** The stored release a build re-releases: the earlier build's deployment, its bundle hash, its crons and its scan findings. */
export interface ReusableRelease {
    advisories?: BuildAdvisory[];
    bundleHash: string;
    cronSpecs?: string[];
    deploymentId: string;
}

/**
 * What a build that re-releases an earlier one (`reusesBuildId`, set by
 * {@link recordPush}) re-releases: that build's deployment — whose payload the
 * runner reads from `RELEASES` — its bundle hash, and the crons the deployment
 * ran with, and the earlier build's scan findings — the same bundle, the same
 * warnings. `null` for a build that reuses nothing, or whose earlier build is
 * gone or not this project's; the runner then builds from source. SYSTEM only.
 */
export const reusableRelease = internalQuery
    .input({ buildId: v.id("builds") })
    .query(async ({ ctx: context, args: { buildId } }): Promise<null | ReusableRelease> => {
        const build = await context.db.get("builds", buildId);

        if (build?.reusesBuildId == null) {
            return null;
        }

        const earlier = await context.db.get("builds", build.reusesBuildId);

        if (earlier?.projectId !== build.projectId || earlier.deploymentId == null || earlier.bundleHash == null) {
            return null;
        }

        const deployment = (await context.db.get("deployments", earlier.deploymentId as Id<"deployments">)) as null | {
            cronSpecs?: null | string[];
            projectId: string;
        };

        if (deployment?.projectId !== build.projectId) {
            return null;
        }

        return {
            ...(earlier.advisories == null || earlier.advisories.length === 0 ? {} : { advisories: earlier.advisories }),
            bundleHash: earlier.bundleHash,
            ...(deployment.cronSpecs == null ? {} : { cronSpecs: deployment.cronSpecs }),
            deploymentId: earlier.deploymentId,
        };
    });

/** A build as the list shows it: its scan findings counted, not carried — `advisories` loads them per build. */
export type BuildListRow = Omit<BuildRow, "advisories"> & { advisoryNotes: number; advisoryWarnings: number };

/** A project's builds, newest first (members). */
export const listByProject = query
    .input({ organizationId: v.id("organizations"), projectId: v.id("projects") })
    .query(async ({ ctx: context, args: { organizationId, projectId } }): Promise<BuildListRow[]> => {
        await assertMember(context, organizationId);

        const { page } = await context.db.builds.findMany({ where: { organizationId, projectId } }); // secret-scanner:allow -- domain field name

        return (page as BuildRow[])
            .toSorted((a, b) => b.createdAt - a.createdAt)
            .map(({ advisories, ...build }) => {
                return {
                    ...build,
                    advisoryNotes: (advisories ?? []).filter((advisory) => advisory.level === "INFO").length,
                    advisoryWarnings: (advisories ?? []).filter((advisory) => advisory.level !== "INFO").length,
                };
            });
    });

/** One build's bundle-scan findings, warnings first (members). */
export const advisories = query
    .input({ buildId: v.id("builds"), organizationId: v.id("organizations") })
    .query(async ({ ctx: context, args: { buildId, organizationId } }): Promise<BuildAdvisory[]> => {
        await assertMember(context, organizationId);

        const build = await context.db.get("builds", buildId);

        if (build?.organizationId !== organizationId) {
            throw new LunoraError("NOT_FOUND", "build not found in this organization");
        }

        return (build.advisories ?? []).toSorted((a, b) => Number(a.level === "INFO") - Number(b.level === "INFO"));
    });

/**
 * A build's output lines after `afterCreatedAt` (cursor pagination — the
 * dashboard tails by repeatedly passing the last timestamp it saw). Members.
 */
export const logs = query
    .input({ afterCreatedAt: v.optional(v.number()), buildId: v.id("builds"), organizationId: v.id("organizations") })
    .query(
        async ({
            ctx: context,
            args: { afterCreatedAt, buildId, organizationId },
        }): Promise<{ createdAt: number; level: "error" | "info"; line: string }[]> => {
            await assertMember(context, organizationId);

            const build = await context.db.get("builds", buildId);

            if (build?.organizationId !== organizationId) {
                throw new LunoraError("NOT_FOUND", "build not found in this organization");
            }

            const cursor = afterCreatedAt ?? 0;
            const { page } = await context.db.buildLogs.findMany({
                orderBy: [{ createdAt: "asc" }],
                where: { buildId, createdAt: { gt: cursor } },
            });

            return page;
        },
    );

/** A pending build older than this never got a runner — fail it visibly. */
export const PENDING_EXPIRY_MS = 24 * 60 * 60 * 1000;

/**
 * Self-heal the build queue: fail pending builds nothing
 * ever claimed within 24h, and fail building rows whose lease has been stale
 * for over 2h (a claim-crash loop shouldn't pin the dashboard on "building"
 * forever — a fresh push can always re-queue). SYSTEM only (cron dispatch).
 */
export const expireStale = internalMutation.mutation(async ({ ctx: context }): Promise<{ expired: number }> => {
    const { now } = context;
    // Filtered in the query: finished builds are kept, so they would fill an unfiltered page and
    // hide the stale ones. Every row read here is failed below, so a backlog past one page drains over later runs.
    const [pendingPage, buildingPage] = await Promise.all([
        context.db.builds.findMany({ where: { createdAt: { lt: now - PENDING_EXPIRY_MS }, status: "pending" } }),
        context.db.builds.findMany({ where: { processingStartedAt: { lt: now - 4 * LEASE_STALE_MS }, status: "building" } }),
    ]);
    const stale = [...pendingPage.page, ...buildingPage.page];

    for (const build of stale) {
        // eslint-disable-next-line no-await-in-loop -- small batch; sequential keeps the writer simple
        await context.db.patch("builds", build._id, {
            error: build.status === "pending" ? "no build runner picked this up within 24h" : "build lease expired without completion",
            failedAt: now,
            processingBy: null,
            processingStartedAt: null,
            status: "failed",
            updatedAt: now,
        });
    }

    return { expired: stale.length };
});
