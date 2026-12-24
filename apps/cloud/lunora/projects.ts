import type { RateLimitConfigMap } from "@lunora/ratelimit";
import { createDbStore, RateLimiter } from "@lunora/ratelimit";
import { LunoraError } from "@lunora/server";

import { normalizeRootDirectory, normalizeWatchPaths } from "../src/builds/paths";
import { randomSecret, sha256Hex } from "../src/deploy/keys";
import { productionAliasCandidates } from "../src/deploy/production-alias";
import { assertStatusMove } from "../src/deploy/status-transitions";
import { githubRepoKey } from "../src/github/webhook";
import type { ProjectRuntime } from "../src/project-runtime";
import { runtimeColumn, storedRuntime } from "../src/project-runtime";
import type { TargetId } from "../src/provision-contract";
import { DEFAULT_TARGET, storedTarget } from "../src/provision-contract";
import { constantTimeEqual } from "../src/security/constant-time-equal";
import { assertPlacementRef, hostsOf, isCellPlaced, rowReaderOf } from "../src/targets/placement";
import type { Doc as Document_, Id } from "./_generated/dataModel";
import type { MutationCtx as MutationContext } from "./_generated/server";
import { internalMutation, internalQuery, mutation, query, v } from "./_generated/server";
import { assertMember, assertRowInOrg } from "./authz";
import { claimFirstFreeAlias, pendingTeardown, releaseIdleAliases } from "./deployment-aliases";
import { servingDeployment } from "./deployments";
import { queueCertificateReleases } from "./domains";
import { assertWithinQuota } from "./entitlements";
import { rateLimit } from "./guards";
import { collectAll } from "./paginate";
import { purgeScopedRows } from "./purge";
import { deployTarget, placementHost } from "./tables/shared";
import { boundedString, LIMITS } from "./validators";

/** A project runtime as an argument: `PROJECT_RUNTIMES` in `src/project-runtime.ts`. */
const projectRuntime = v.union(v.literal("lunora"), v.literal("worker"));

/** Shortest preview password accepted — a gate this weak is theatre below it. */
const MIN_PREVIEW_PASSWORD_LENGTH = 8;

type ProjectRow = Document_<"projects">;

/**
 * A project as the dashboard sees it.
 *
 * Explicitly projected rather than returning the stored row. `projects` now
 * carries the preview-password hash and its salt, and a table whose rows are
 * handed back wholesale exfiltrates every column added to it later — the row
 * shape and the wire shape have to be two different types for that to stay
 * impossible. Protection is reported as a boolean; the hash never leaves the
 * control plane.
 */
export interface ProjectView {
    _id: Id<"projects">;
    /** The production release currently on the project's Worker, when one has been activated. */
    activeDeploymentId?: string;
    createdAt: number;
    framework?: string;
    githubRepo?: string;
    name: string;
    organizationId: Id<"organizations">;

    /**
     * The host the project's target places it on — a box (`celld-vps`, plan 458
     * G12) or a connected Cloudflare account (`cloudflare-workers`); which one
     * is `TARGETS[target].placedOn`. Absent on a cell-placed target.
     */
    placementRef?: Id<"boxes"> | Id<"cloudflareAccounts">;
    /** Whether preview deployments for this project require a password. */
    previewProtected: boolean;

    /**
     * The alias production deploys as: the one it serves on once it has, else the
     * one reserved for it when it was created. Absent on a project that predates
     * reservations and has never gone live (its first release picks one).
     */
    productionAlias?: string;
    /** Repo-relative directory builds run in; absent means the repository root. */
    rootDirectory?: string;

    /**
     * What the project's code is (`src/project-runtime.ts`): a Lunora app, or a
     * plain Cloudflare Worker. The studio hides what only a Lunora app has.
     */
    runtime: ProjectRuntime;
    slug: string;

    /**
     * Where the project deploys (`projects.target`). The studio gates what it
     * shows by it: a `celld-vps` project cannot have every binding, plan limit or
     * recovery tier a `cloudflare-wfp` one can (plan 458 W9).
     */
    target: TargetId;
    /** Globs a push must touch to rebuild; absent means everything under `rootDirectory`. */
    watchPaths?: string[];
    /** The workspace packages the last production build recorded the app importing, for `rootDirectory` at the time. */
    workspacePackages?: { builtAt: number; paths: string[]; rootDirectory: string };
}

/** Project one stored row onto the public view, dropping the protection secrets. */
export const toProjectView = (row: ProjectRow): ProjectView => {
    const productionAlias = row.activeScriptName ?? row.productionAlias;

    return {
        _id: row._id,
        createdAt: row.createdAt,
        name: row.name,
        organizationId: row.organizationId,
        previewProtected: Boolean(row.previewPasswordHash),
        runtime: storedRuntime(row.runtime),
        slug: row.slug,
        // A row from before targets, or a value this build does not know, reads as the default.
        target: storedTarget(row.target) ?? DEFAULT_TARGET,
        ...(row.placementRef == null ? {} : { placementRef: row.placementRef }),
        ...(row.framework === undefined ? {} : { framework: row.framework }),
        ...(row.githubRepo === undefined ? {} : { githubRepo: row.githubRepo }),
        ...(row.activeDeploymentId === undefined ? {} : { activeDeploymentId: row.activeDeploymentId }),
        ...(productionAlias == null ? {} : { productionAlias }),
        ...(row.rootDirectory === undefined ? {} : { rootDirectory: row.rootDirectory }),
        ...(row.watchPaths === undefined ? {} : { watchPaths: row.watchPaths }),
        ...(row.workspacePackages == null ? {} : { workspacePackages: row.workspacePackages }),
    };
};

/** List an organization's projects. */
export const listByOrg = query
    .input({ organizationId: v.id("organizations") })
    .query(async ({ ctx: context, args: { organizationId } }): Promise<ProjectView[]> => {
        await assertMember(context, organizationId);

        const { page } = await context.db.projects.findMany({ where: { organizationId } });

        return page.map((row) => toProjectView(row));
    });

/**
 * Resolve a project by its connected GitHub repository (`owner/name`).
 *
 * SYSTEM only. Its one caller is the HMAC-verified GitHub webhook route, but as a
 * PUBLIC query it was also an unauthenticated oracle on the tenant RPC surface:
 * post a repository name, learn whether it is deployed here and get back the
 * internal `organizationId`/`projectId` that own it. Every function that acts on
 * those ids checks membership, so this was disclosure rather than escalation —
 * but it is the read an attacker uses to choose a target. Unlike `planForScript`
 * and the two route resolvers, it carried no "public by design" justification and
 * sat behind no admin-token gate.
 */
export const byGithubRepo = internalQuery
    .input({ repository: boundedString(LIMITS.token) })
    .query(async ({ ctx: context, args: { repository } }): Promise<null | { organizationId: Id<"organizations">; projectId: Id<"projects">; slug: string }> => {
        const { page } = await context.db.projects.findMany({ where: { githubRepo: githubRepoKey(repository) } });
        const project = page[0];

        return project ? { organizationId: project.organizationId, projectId: project._id, slug: project.slug } : null; // secret-scanner:allow -- domain field name
    });

/** Where a project deploys, as stored — the edge turns this into a placement (`src/targets/placement.ts` `resolvePlacement`). */
interface StoredPlacement {
    /** The name of the cell the project's organization is placed on; absent when that cell row is gone. */
    cellName?: string;
    /** The host `placementRef` names, when it is its organization's. A connected account's carries no token. */
    host?: { accountId: string; id: string; workersSubdomain: string } | { id: string; slug: string };
    /** Whether that host is revoked. */
    hostRevoked?: boolean;
    /** `projects.target`; absent on projects that predate it. */
    target?: string;
}

/**
 * Read a project's placement: its target, its organization's cell and the host
 * it names. The deploy path asks this BEFORE validating a release, because the
 * target's binding table is what the release is validated against, and the
 * cell decides whether this control plane may converge it at all.
 *
 * `internal`, reached only from the deploy edge, which holds the verified
 * organization (from the deploy key or the member session) and passes it here.
 * The project must belong to that organization; nothing more is disclosed than
 * a target id, a cell name and the host's address.
 */
export const placement = internalQuery
    .input({ organizationId: v.id("organizations"), projectId: v.id("projects") })
    .query(async ({ ctx: context, args: { organizationId, projectId } }): Promise<StoredPlacement> => {
        const project = await context.db.get("projects", projectId);

        if (project?.organizationId !== organizationId) {
            throw new LunoraError("NOT_FOUND", "project not found in this organization");
        }

        const organization = (await context.db.get("organizations", organizationId)) as { cellId: Id<"cells"> } | null;
        const cell = organization ? ((await context.db.get("cells", organization.cellId)) as { name: string } | null) : null;
        const target = storedTarget(project.target);
        // A host of another organization is none at all: `setTarget` never writes one, so this only guards drift.
        const host =
            target === undefined || project.placementRef == null || isCellPlaced(target)
                ? null
                : await hostsOf(target).lookup(rowReaderOf(context.db), project.placementRef);

        return {
            ...(host?.organizationId === organizationId ? { host: host.host, hostRevoked: host.revoked } : {}),
            ...(cell ? { cellName: cell.name } : {}),
            // `!= null`: a `.global()` row answers SQL NULL, not undefined, for an unset column.
            ...(project.target == null ? {} : { target: project.target }),
        };
    });

/**
 * Create a project in an organization. Per-org slug uniqueness is enforced by
 * the composite `by_org_slug` unique index; the org's live entitlements cap
 * project count (resolved from its synced subscription state, not the static
 * `plan` column — see `lunora/entitlements.ts`).
 */
export const create = mutation
    .use(rateLimit("provision"))
    .input({
        framework: v.optional(boundedString(LIMITS.id)),
        githubRepo: v.optional(boundedString(LIMITS.token)),
        name: boundedString(LIMITS.name),
        organizationId: v.id("organizations"),
        // What the project's code is; absent is a Lunora app. Changeable later in its build settings.
        runtime: v.optional(projectRuntime),
        slug: boundedString(LIMITS.id),
    })
    .mutation(async ({ ctx: context, args: arguments_ }): Promise<Id<"projects">> => {
        const member = await assertMember(context, arguments_.organizationId, ["owner", "admin", "member"]);

        const { page } = await context.db.projects.findMany({ where: { organizationId: arguments_.organizationId } });

        await assertWithinQuota(context, arguments_.organizationId, "projects", page.length);

        const projectId = await context.db.insert("projects", {
            createdAt: context.now,
            framework: arguments_.framework,
            githubRepo: arguments_.githubRepo === undefined ? undefined : githubRepoKey(arguments_.githubRepo),
            name: arguments_.name,
            organizationId: member.organizationId,
            ...runtimeColumn(arguments_.runtime),
            slug: arguments_.slug,
        });

        // Reserved now, so the first production release cannot collide with another organization's alias.
        const productionAlias = await claimFirstFreeAlias(
            context,
            productionAliasCandidates(arguments_.slug, arguments_.organizationId),
            arguments_.organizationId,
            projectId,
        );

        await context.db.patch("projects", projectId, { productionAlias });

        return projectId;
    });

/**
 * Point a project at a deploy target (owner/admin) — the one writer of
 * `projects.target` and the host it implies (`placementRef`): a row of the
 * table the target's `placedOn` names, of the organization's own, and usable
 * (a revoked box is refused); none for a cell-placed target.
 *
 * Refused while the project still has a deployment the teardown sweep has not
 * reclaimed: its tenant (and its data) lives on the CURRENT placement, and the
 * sweep would send that teardown — keyed by alias — to the new one.
 */
export const setTarget = mutation
    .use(rateLimit("sensitive"))
    .input({
        organizationId: v.id("organizations"),
        placementRef: v.optional(placementHost),
        projectId: v.id("projects"),
        target: deployTarget,
    })
    .mutation(async ({ ctx: context, args: { organizationId, placementRef, projectId, target } }): Promise<void> => {
        const member = await assertMember(context, organizationId, ["owner", "admin"]);

        await assertRowInOrg(context, "projects", projectId, organizationId, "project");
        await assertPlacementRef(rowReaderOf(context.db), organizationId, target, placementRef);

        const project = (await context.db.get("projects", projectId)) as ProjectRow;
        const currentTarget = storedTarget(project.target) ?? DEFAULT_TARGET;

        if (currentTarget === target && (project.placementRef ?? undefined) === placementRef) {
            return;
        }

        const deployments = await collectAll<Document_<"deployments">>((cursor) => context.db.deployments.findMany({ cursor, where: { projectId } }));
        const pending = pendingTeardown(deployments);

        if (pending.length > 0) {
            throw new LunoraError(
                "CONFLICT",
                `this project still has ${String(pending.length)} deployment(s) on ${currentTarget}; delete the project's deployments and wait for teardown before moving it`,
            );
        }

        await context.db.patch("projects", projectId, { placementRef: placementRef ?? null, target });
        await context.db.insert("auditLog", {
            action: "project.target.set",
            actorUserId: member.userId,
            createdAt: context.now,
            organizationId: member.organizationId,
            target: placementRef === undefined ? target : `${target}:${placementRef}`,
        });
    });

/** Rename a project (owner/admin). The slug (and its URL alias) is immutable. */
export const rename = mutation
    .use(rateLimit("api"))
    .input({
        id: v.id("projects"),
        name: boundedString(LIMITS.name),
        organizationId: v.id("organizations"),
    })
    .mutation(async ({ ctx: context, args: { id, name, organizationId } }): Promise<void> => {
        const member = await assertMember(context, organizationId, ["owner", "admin"]);

        await assertRowInOrg(context, "projects", id, organizationId, "project");
        await context.db.patch("projects", id, { name });
        await context.db.insert("auditLog", {
            action: "project.rename",
            actorUserId: member.userId,
            createdAt: context.now,
            organizationId: member.organizationId,
            target: name,
        });
    });

/**
 * Set a project's monorepo build settings (owner/admin): the directory builds
 * run in, and the globs a push must touch to rebuild. Both are validated here
 * with the same rules the Studio form shows (`src/builds/paths.ts`); the build
 * box re-checks the root directory against the extracted source, where it can
 * also refuse one that does not exist or escapes through a symlink.
 *
 * An empty root directory or an empty watch-path list clears the setting. The
 * runtime, when given, decides how the next push builds and deploys — a Lunora
 * app, or a plain Cloudflare Worker (`src/project-runtime.ts`); absent leaves it.
 * Audited, because it changes what gets deployed on the next push.
 */
export const updateBuildSettings = mutation
    .use(rateLimit("api"))
    .input({
        id: v.id("projects"),
        organizationId: v.id("organizations"),
        rootDirectory: boundedString(LIMITS.token),
        // Absent leaves the project's runtime as it is.
        runtime: v.optional(projectRuntime),
        watchPaths: v.array(boundedString(LIMITS.token)),
    })
    .mutation(
        async ({
            ctx: context,
            args: { id, organizationId, rootDirectory, runtime, watchPaths },
        }): Promise<{ rootDirectory: string; runtime: ProjectRuntime; watchPaths: string[] }> => {
            const member = await assertMember(context, organizationId, ["owner", "admin"]);

            await assertRowInOrg(context, "projects", id, organizationId, "project");

            let root: string;
            let patterns: string[];

            try {
                root = normalizeRootDirectory(rootDirectory);
                patterns = normalizeWatchPaths(watchPaths);
            } catch (error) {
                throw new LunoraError("BAD_REQUEST", error instanceof Error ? error.message : "invalid build settings");
            }

            const project = await context.db.get("projects", id);
            const next = runtime ?? storedRuntime(project?.runtime);

            await context.db.patch("projects", id, {
                rootDirectory: root === "" ? null : root,
                // Lunora is stored as absence, like every row that predates the setting.
                runtime: next === "worker" ? "worker" : null,
                watchPaths: patterns.length === 0 ? null : patterns,
                // The packages a build depends on were walked for the previous runtime:
                // forget them, so every push builds until a build of this runtime records its own.
                ...(next === storedRuntime(project?.runtime) ? {} : { workspacePackages: null }),
            });
            await context.db.insert("auditLog", {
                action: "project.build_settings.update",
                actorUserId: member.userId,
                createdAt: context.now,
                organizationId: member.organizationId,
                target: `${root === "" ? "/" : root} (${next})`,
            });

            return { rootDirectory: root, runtime: next, watchPaths: patterns };
        },
    );

/**
 * Project-scoped tables erased when a project is removed.
 *
 * Deliberately the project's OWN rows only. Org-scoped tables (`members`,
 * `deployKeys`, `auditLog`, billing) survive — deleting a project is not
 * deleting the org, and `organizations.purgeDeleted` is the operation that does
 * that.
 *
 * `deployments` is absent for the same reason it is absent there: they are
 * transitioned to `destroyed` below so the teardown sweep can still reach the
 * live dispatch script, tenant D1 and R2. Deleting the row first orphans all
 * three, which is a resource leak with a monthly bill attached. `aliasOwnership`
 * is absent too: an alias stays claimed until its tenant is gone
 * (`releaseIdleAliases`). `halts` goes: a halt left behind would hold whichever
 * project claims the alias next. `buildLogs` carry no `projectId`, only their
 * `buildId`, so they are erased per build before the builds go.
 */
const PROJECT_SCOPED_TABLES = ["builds", "catalogInstalls", "domains", "halts", "secrets"] as const;

/**
 * Delete a project and everything scoped to it (owners/admins).
 *
 * Projects could be created and renamed but never removed — the only way out was
 * deleting the whole organization, which is a far larger and slower action than
 * "I made this by mistake" warrants.
 *
 * Immediate rather than a retention window, unlike org deletion: an org holds
 * billing history and member identities that a regulator or an accountant may
 * need, while a project holds the tenant's own build artefacts. What it shares
 * with org deletion is the teardown contract — deployments go to `destroyed` and
 * the existing sweep reclaims the real Cloudflare resources — so this reuses that
 * path rather than inventing a second one.
 *
 * Audited, because it is destructive and irreversible.
 */
export const remove = mutation
    .use(rateLimit("sensitive"))
    .input({ id: v.id("projects"), organizationId: v.id("organizations") })
    .mutation(async ({ ctx: context, args: { id, organizationId } }): Promise<{ destroyed: number }> => {
        const member = await assertMember(context, organizationId, ["owner", "admin"]);

        await assertRowInOrg(context, "projects", id, organizationId, "project");

        const { now } = context;

        // Before the domain rows go: they are what names each certificate to release.
        await queueCertificateReleases(context, { projectId: id });

        // Before the build rows go: they are the only link from a log line to this project.
        const builds = await collectAll<Document_<"builds">>((cursor) => context.db.builds.findMany({ cursor, where: { projectId: id } }));

        for (const build of builds) {
            // eslint-disable-next-line no-await-in-loop -- one build's logs at a time keeps the writer simple
            await purgeScopedRows(context, ["buildLogs"], { buildId: build._id });
        }

        await purgeScopedRows(context, PROJECT_SCOPED_TABLES, { projectId: id });
        await releaseIdleAliases(context, { projectId: id });

        // Deployments transition rather than vanish, so the teardown sweep still
        // has something to tear down.
        const deployments = await collectAll<Document_<"deployments">>((cursor) => context.db.deployments.findMany({ cursor, where: { projectId: id } }));
        const live = deployments.filter((row) => row.status !== "destroyed");

        for (const deployment of live) {
            assertStatusMove(deployment.status, "destroyed");
        }

        for (const deployment of live) {
            // eslint-disable-next-line no-await-in-loop -- sequential patches; a project's volumes are small
            await context.db.patch("deployments", deployment._id, { destroyedAt: now, status: "destroyed", updatedAt: now });
        }

        await context.db.delete("projects", id);
        await context.db.insert("auditLog", {
            action: "project.delete",
            actorUserId: member.userId,
            createdAt: now,
            organizationId: member.organizationId,
            target: id,
        });

        return { destroyed: live.length };
    });

/**
 * Wrong preview passwords a project may receive before further attempts are refused: a burst of
 * 30, refilled at 30 an hour.
 *
 * Keyed on the project, not on the caller: callers are end-user addresses, and anyone holding a
 * range of them gets a fresh per-address budget for each one. Keyed on the project rather than the
 * script because every preview of a project shares the one password, so a per-script budget would
 * grow with the number of open previews. Only wrong passwords spend it, so colleagues opening a
 * shared link are never counted against each other.
 */
const PREVIEW_PASSWORD_LIMITS = {
    previewPasswordFailures: { capacity: 30, kind: "token bucket", period: 3_600_000, rate: 30 },
} as const satisfies RateLimitConfigMap;

const previewPasswordLimiter = (context: MutationContext): RateLimiter<keyof typeof PREVIEW_PASSWORD_LIMITS> =>
    new RateLimiter({ config: PREVIEW_PASSWORD_LIMITS, store: createDbStore({ db: context.db }) });

/**
 * Turn deployment protection on or off for a project's PREVIEW deployments.
 *
 * A preview URL is publicly addressable the moment it exists — that is what
 * makes it useful, and also what serves unreleased work to anyone forwarded the
 * link. Passing a password turns the gate on; passing `null` turns it off.
 *
 * Only the salted SHA-256 is stored. The plaintext is never persisted and never
 * returned, so a lost password is reset rather than recovered — the same posture
 * as a deploy key, and for the same reason.
 *
 * Owners/admins only, and audited: enabling or removing a gate on a
 * publicly-reachable URL is exactly the kind of change someone needs to be able
 * to account for later.
 */
export const setPreviewProtection = mutation
    .use(rateLimit("sensitive"))
    .input({
        id: v.id("projects"),
        organizationId: v.id("organizations"),
        /** The new password, or `null` to remove protection. */
        password: v.union(v.null(), boundedString(LIMITS.token)),
    })
    .mutation(async ({ ctx: context, args: { id, organizationId, password } }): Promise<{ protected: boolean }> => {
        const member = await assertMember(context, organizationId, ["owner", "admin"]);

        await assertRowInOrg(context, "projects", id, organizationId, "project");

        if (password === null) {
            await context.db.patch("projects", id, { previewPasswordHash: null, previewPasswordSalt: null });
            await context.db.insert("auditLog", {
                action: "project.preview_protection.disable",
                actorUserId: member.userId,
                createdAt: context.now,
                organizationId: member.organizationId,
            });

            return { protected: false };
        }

        if (password.trim().length < MIN_PREVIEW_PASSWORD_LENGTH) {
            throw new LunoraError("BAD_REQUEST", `preview password must be at least ${String(MIN_PREVIEW_PASSWORD_LENGTH)} characters`);
        }

        // A per-project salt, so two projects that pick the same password do not
        // share a hash — and a leaked table cannot be attacked once for all of them.
        const salt = randomSecret();

        await context.db.patch("projects", id, { previewPasswordHash: await sha256Hex(`${salt}:${password}`), previewPasswordSalt: salt });
        // A new password is the owner's way out of a spent wrong-password budget: the guesses
        // that spent it were against the old one.
        await previewPasswordLimiter(context).reset("previewPasswordFailures", { key: id });
        await context.db.insert("auditLog", {
            action: "project.preview_protection.enable",
            actorUserId: member.userId,
            createdAt: context.now,
            organizationId: member.organizationId,
        });

        return { protected: true };
    });

/**
 * Verify a submitted preview password for one script. SYSTEM only — the
 * dispatcher reaches it through the bearer-gated `POST /v1/tenants/preview-auth`.
 *
 * The hash never leaves the control plane: the dispatcher forwards the submitted
 * password, gets back a yes or no, and mints its own signed cookie from that. So
 * a compromised dispatcher isolate cannot walk away with anything it could
 * attack offline.
 *
 * Two throttles apply. The edge route keeps a per-address bucket (`previewAuth`),
 * and this mutation keeps {@link PREVIEW_PASSWORD_LIMITS} in the `rateLimits` table,
 * which bounds the total across every address and isolate. It is a mutation for
 * that write; the read-then-write is atomic under the control-plane DO's input gate.
 * Once the budget is spent the password is not checked at all, so a correct guess
 * made over the budget is indistinguishable from a wrong one.
 *
 * Returns `false` for an unknown script or an unprotected project rather than
 * distinguishing them — a caller learning "this preview exists but is not
 * protected" from a failed password attempt is a small leak with no upside.
 */
export const verifyPreviewPassword = internalMutation
    .input({ password: boundedString(LIMITS.token), scriptName: boundedString(LIMITS.name) })
    .mutation(async ({ ctx: context, args: { password, scriptName } }): Promise<{ ok: boolean; retryAfter?: number }> => {
        // The same resolution `planForScript` protects with: an alias's history holds every
        // organization that ever held it, and only the current owner's password may open it.
        const deployment = await servingDeployment(context, scriptName);

        if (!deployment?.projectId) {
            return { ok: false };
        }

        const project = await context.db.get("projects", deployment.projectId);

        if (!project?.previewPasswordHash || !project.previewPasswordSalt) {
            return { ok: false };
        }

        const limiter = previewPasswordLimiter(context);
        const budget = { key: project._id };
        const remaining = await limiter.check("previewPasswordFailures", budget);

        if (!remaining.ok) {
            return { ok: false, retryAfter: remaining.retryAfter };
        }

        const presented = await sha256Hex(`${project.previewPasswordSalt}:${password}`);

        if (constantTimeEqual(presented, project.previewPasswordHash)) {
            return { ok: true };
        }

        await limiter.limit("previewPasswordFailures", budget);

        return { ok: false };
    });
