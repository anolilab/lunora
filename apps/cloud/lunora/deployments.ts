import { LunoraError } from "@lunora/server";

import { adminRequestRoles } from "../src/admin/proxy";
import { highestPlan } from "../src/billing/plans";
import type { AdmissionRow } from "../src/billing/spend";
import { organizationServing } from "../src/billing/spend";
import { endInstallBadge, restoreInstallBadge } from "../src/catalog/install-badge";
import type { StoredAdminToken } from "../src/deploy/admin-token";
import { storedAdminTokenOf } from "../src/deploy/admin-token";
import { sha256Hex } from "../src/deploy/keys";
import { previewExpiry } from "../src/deploy/preview";
import { assertStatusMove } from "../src/deploy/status-transitions";
import { PLAIN_WORKER_NO_ADMIN, RUNTIME_LABELS, storedRuntime } from "../src/project-runtime";
import type { TargetId } from "../src/provision-contract";
import { classesMissingFrom, DEFAULT_TARGET, storedTarget, TARGETS } from "../src/provision-contract";
import { isCellPlaced, resourceRefOf } from "../src/targets/placement";
import type { Doc as Document_, Id } from "./_generated/dataModel";
import type { MutationCtx as MutationContext, QueryCtx as QueryContext } from "./_generated/server";
import { internalMutation, internalQuery, mutation, query, v } from "./_generated/server";
import { assertMember, authorizeDeployKeyForKind } from "./authz";
import { installedProjects } from "./builds";
import { claimDeploymentAlias, refuseWhileTearingDown } from "./deployment-aliases";
import { installBadgeOf, isWebUrl, onEnter, PHASE_TIMESTAMP, projectNameOf, releaseDetail } from "./deployment-lifecycle";
import { orgEntitlements } from "./entitlements";
import { rateLimit } from "./guards";
import { assertProjectNotHalted } from "./halts";
import { enqueueNotification } from "./notification-outbox";
import { collectAll } from "./paginate";
import { storedProjectRuntime } from "./tables/shared";
import { boundedString, LIMITS } from "./validators";

type DeploymentRow = Document_<"deployments">;

/**
 * The releases that tell what the alias's one Worker is running: the newest
 * release of the alias that reached the Worker (`live`, `superseded`, or
 * `failed` after it was verified, i.e. after it was put on the Worker), and
 * every `live` one. Keyed by the alias alone — never the kind: a preview and a
 * production release of one alias converge the same Worker — and by
 * `createdAt` rather than trusting `status` alone, which a member can rewrite
 * (`updateStatus`).
 */
const aliasWorkerReleases = (rows: ReadonlyArray<DeploymentRow>, alias: string): DeploymentRow[] => {
    const reached = rows.filter(
        (row) =>
            (row.alias ?? row.scriptName) === alias &&
            (row.status === "live" || row.status === "superseded" || (row.status === "failed" && row.verifyingAt != null)),
    );
    const newest = reached.toSorted((a, b) => b.createdAt - a.createdAt).at(0);

    return [...new Set([...(newest === undefined ? [] : [newest]), ...reached.filter((row) => row.status === "live")])];
};

/**
 * The stateful classes (Durable Object or Workflow) a release recorded, by name. A row from before
 * classes were recorded binds `ShardDO` if it is a Lunora app. This is the stored-row side; the
 * request side is the deploy path's `statefulClassesOf` (`src/provision-contract.ts`).
 */
const recordedClassesOf = (row: Pick<DeploymentRow, "durableObjectClasses" | "runtime">): ReadonlyArray<string> =>
    row.durableObjectClasses ?? (storedRuntime(row.runtime) === "lunora" ? ["ShardDO"] : []);

/**
 * Refuse a release that would delete stateful class data (Durable Object storage
 * or Workflow instances) on the alias's Worker: every release converges that Worker
 * in place, and on a target that drops unbound classes
 * (`TARGETS[target].dropsUnboundClasses`) a release that stops binding a class
 * deletes the class's data.
 *
 * Two checks, against {@link aliasWorkerReleases}. The runtime must not change:
 * a Lunora app always binds `ShardDO` — its whole database — and a plain Worker
 * never does, so a switch is exactly that deletion (refused on every target,
 * simpler to state than the targets where it would be safe). And no class the
 * Worker binds may disappear unless the request names it in `allowDeleteClasses`
 * — a CLI/API opt-in, audited by the caller. A project with no release on the
 * Worker yet may do either. The rollback path has its own check (`keepClasses`).
 *
 * `recorded` is the alias's converge record (`src/deploy/worker-classes.ts`):
 * the classes the last successful converge put on the Worker and those of every
 * converge that may have uploaded before it failed. A release that failed before
 * `verifyingAt` is not in `current`, yet its classes can be on the Worker.
 * @returns The classes the release deletes with the caller's consent, for the audit log.
 * @throws {LunoraError} `CONFLICT` naming what would be lost and the way forward.
 */
const assertKeepsWorkerData = (
    current: ReadonlyArray<DeploymentRow>,
    recorded: ReadonlyArray<string>,
    release: { allowDeleteClasses?: ReadonlyArray<string>; runtime?: "worker"; scriptName: string; statefulClasses?: ReadonlyArray<string> },
    dropsUnbound: boolean,
): string[] => {
    const runtime = storedRuntime(release.runtime);
    const other = current.find((row) => storedRuntime(row.runtime) !== runtime);

    if (other !== undefined) {
        const live = RUNTIME_LABELS[storedRuntime(other.runtime)];

        throw new LunoraError(
            "CONFLICT",
            `${release.scriptName} is running a ${live}; releasing a ${RUNTIME_LABELS[runtime]} onto the same Worker would drop its Durable Object classes and their data. Deploy it as a new project, or switch this project's runtime back to ${live}.`,
        );
    }

    // A target that does not delete a class its Worker stops binding keeps the data either way,
    // so dropping the binding is not a data loss there and must not refuse the deploy.
    if (!dropsUnbound || release.statefulClasses === undefined) {
        return [];
    }

    const dropped = classesMissingFrom([...new Set([...current.flatMap((row) => recordedClassesOf(row)), ...recorded])], release.statefulClasses).toSorted(
        (a, b) => a.localeCompare(b),
    );
    const allowed = new Set(release.allowDeleteClasses);
    const refused = dropped.filter((className) => !allowed.has(className));

    if (refused.length > 0) {
        throw new LunoraError(
            "CONFLICT",
            `this release no longer binds the stateful class(es) ${refused.join(", ")} (Durable Object storage or Workflow instances) that ${release.scriptName} runs, and deploying it would delete their data. Bind them again — or, to delete that data on purpose, deploy with "allowDeleteClasses": [${refused.map((name) => JSON.stringify(name)).join(", ")}] (POST /v1/deploy).`,
        );
    }

    return dropped;
};

/**
 * Refuse a release onto an alias that releases of another kind stand on. One
 * alias is one Worker, converged in place whatever the kind, while the key's
 * scope ceiling, `liveRelease` and `activate` all go by kind: a preview key
 * naming the production alias would replace production code, and a production
 * release onto a preview's alias would replace the preview's Worker with no
 * rollback target and leave the preview row marked live beside it. The
 * project's reserved and active aliases are production's before any row says so.
 * @throws {LunoraError} `FORBIDDEN` when the alias belongs to another kind.
 */
const assertAliasKind = (
    project: Pick<Document_<"projects">, "activeScriptName" | "productionAlias">,
    existing: ReadonlyArray<DeploymentRow>,
    alias: string,
    kind: DeploymentRow["kind"],
): void => {
    const standing = existing.filter((row) => (row.alias ?? row.scriptName) === alias && row.status !== "destroyed");
    const reserved = alias === project.productionAlias || alias === project.activeScriptName || standing.some((row) => row.kind === "production");
    // An alias with releases of two kinds predates this guard; production's claim wins, and otherwise a kind already there keeps its own.
    const owner = reserved ? "production" : (standing.find((row) => row.kind === kind)?.kind ?? standing.at(0)?.kind);

    if (owner !== undefined && owner !== kind) {
        throw new LunoraError(
            "FORBIDDEN",
            `${alias} is this project's ${owner} Worker and cannot take a ${kind} release; deploy ${kind} under its own script name`,
        );
    }
};

/** Every class the alias's converge record says may be on its Worker, by name: `workerClasses` and every pending converge's. */
const convergedClasses = async (context: QueryContext, alias: string): Promise<string[]> => {
    const { page } = await context.db.aliasOwnership.findMany({ where: { alias } });
    const row = page[0];

    return [...(row?.workerClasses ?? []), ...(row?.pendingClasses ?? []).flatMap((entry) => entry.classes)].map((bound) => bound.className);
};

/** The live deployment of one alias + kind — the release currently on that alias's Worker. */
const liveRelease = async (context: QueryContext, row: Pick<DeploymentRow, "kind" | "projectId" | "scriptName">): Promise<DeploymentRow | undefined> => {
    // Filtered in the query: a busy project's history outgrows one page, and the live release must not fall off it.
    // The script name is the alias, and unlike `alias` it is set on every row.
    const { page } = await context.db.deployments.findMany({ where: { kind: row.kind, projectId: row.projectId, scriptName: row.scriptName, status: "live" } }); // secret-scanner:allow -- domain field name

    return page.toSorted((a, b) => b.createdAt - a.createdAt)[0];
};

/**
 * Move a project's pointer to a deployment. Production only: the pointer answers
 * "which release serves this project's own domain", and a preview carries an
 * alias of its own — letting it move the pointer pointed custom domains at a
 * preview.
 */
const pointProjectAt = async (context: MutationContext, deployment: DeploymentRow): Promise<void> => {
    if (deployment.kind === "production") {
        await context.db.patch("projects", deployment.projectId, { activeDeploymentId: deployment._id, activeScriptName: deployment.scriptName });
    }
};

/**
 * Resolve a deployment's tenant URL + *sealed* admin token for the hosted-studio
 * admin proxy (§3). Asserts the caller is a member of the deployment's org.
 * Returns the stored admin-token fields (ciphertext + IV, or the plaintext dev
 * fallback) — the caller decrypts at the edge with `SECRET_ENCRYPTION_KEY`, so
 * the plaintext bearer never crosses the RPC boundary when sealed. Returns
 * `null` when the deployment is missing, in another org, has no admin token, or
 * is not yet live.
 */
export const adminTarget = internalQuery
    .input({ adminMethod: v.string(), adminPath: v.string(), deploymentId: v.id("deployments"), organizationId: v.id("organizations") })
    .query(
        async ({
            ctx: context,
            args: { adminMethod, adminPath, deploymentId, organizationId },
        }): Promise<null | (StoredAdminToken & { deploymentId: Id<"deployments">; organizationId: Id<"organizations">; url: string })> => {
            // Not bare `assertMember`. This resolves the tenant's ADMIN bearer for
            // the studio proxy, which forwards writes to the tenant's own admin
            // API — so a `viewer`, whose whole role is read-only, was able to
            // mutate tenant data through it. Roles are named explicitly here
            // rather than at the route, because the token is handed out here.
            // Internal, and handed the verb and path the proxy will forward: the role
            // is decided here from the action itself, never from a flag a caller sets,
            // and no browser can call this to collect a target for some other request.
            // A member gets the named reads only; anything else — impersonating or
            // removing an end user, a CDC apply, an export — is owner/admin. The
            // caller's identity still applies: the HTTP route's internal call runs
            // under the session it was made with.
            await assertMember(context, organizationId, adminRequestRoles(adminMethod, adminPath));

            const deployment = await context.db.get("deployments", deploymentId);
            const hasToken = deployment?.adminToken ?? (deployment?.adminTokenCiphertext && deployment.adminTokenIv);

            // Live only: every release of an alias shares one Worker, and only the
            // release on it holds the admin token that Worker accepts.
            if (deployment?.organizationId !== organizationId || deployment.status !== "live" || !hasToken || !deployment.url) {
                return null;
            }

            // Said, not forwarded: a plain Worker would answer `/_lunora/admin/*`
            // with whatever its own routes do, which the studio would misread.
            if (deployment.runtime === "worker") {
                throw new LunoraError("CONFLICT", PLAIN_WORKER_NO_ADMIN);
            }

            return { ...storedAdminTokenOf(deployment), url: deployment.url };
        },
    );

/**
 * A project's preview protection scope, or `undefined` when it has no preview password.
 * Read as part of {@link planForScript}.
 *
 * The dispatcher signs it into every preview cookie and accepts only an exact match, so
 * it has to change whenever an issued cookie must stop working: a new password (each
 * gets a fresh salt) or another project serving the script. It crosses to the data
 * plane and this query is public, so it is a hash and never the salt itself.
 */
const previewProtectionScope = async (context: QueryContext, projectId: Id<"projects">): Promise<string | undefined> => {
    const project = (await context.db.get("projects", projectId)) as null | { previewPasswordHash?: null | string; previewPasswordSalt?: null | string };

    if (!project?.previewPasswordHash) {
        return undefined;
    }

    return sha256Hex(`lunora-preview-scope\0${projectId}\0${project.previewPasswordSalt ?? ""}`);
};

/**
 * The one deployment a dispatch script serves for, resolved from verified rows
 * only — or `null` when that cannot be stated. A script is an alias, and every
 * release of it shares the name, including those of an organization that held
 * the alias before it was released and re-claimed. So the owner is the alias's
 * `aliasOwnership` row where there is one, and the deployment is the owner's
 * live release (else its newest one that is not destroyed). Every release still
 * standing must belong to one organization. Anything else — no standing
 * release, a ledger owner with none, releases of two organizations — is not
 * guessed at.
 */
export const servingDeployment = async (context: QueryContext, scriptName: string): Promise<DeploymentRow | null> => {
    const rows = await collectAll<DeploymentRow>((cursor) => context.db.deployments.findMany({ cursor, where: { scriptName } }));
    const standing = rows.filter((row) => row.status !== "destroyed");
    const { page: ledger } = await context.db.aliasOwnership.findMany({ where: { alias: scriptName } });
    const owner = ledger.at(0)?.organizationId;
    const candidates = owner === undefined ? standing : standing.filter((row) => row.organizationId === owner);

    if (candidates.length === 0 || new Set(standing.map((row) => row.organizationId)).size > 1) {
        return null;
    }

    return candidates.find((row) => row.status === "live") ?? candidates.toSorted((a, b) => b.createdAt - a.createdAt)[0] ?? null;
};

/**
 * Resolve a dispatch-namespace script id to its org's plan name, for the
 * dispatcher's per-plan runtime limits (§4) and its admission check. Public +
 * unauthenticated by design (returns only a non-sensitive plan tier); the
 * dispatcher reaches it through a bearer-gated control-plane endpoint.
 *
 * Fails closed: a script whose serving deployment cannot be stated from
 * verified rows answers `"unknown"` (the dispatcher 404s it rather than serving
 * it on a default tier), and a suspended, over-cap or missing organization
 * answers `"suspended"`.
 */
export const planForScript = query
    .input({ scriptName: boundedString(LIMITS.name) })
    .query(async ({ ctx: context, args: { scriptName } }): Promise<{ plan: string; protected?: boolean; protectionScope?: string; recursion?: "allow" }> => {
        const deployment = await servingDeployment(context, scriptName);

        if (!deployment) {
            return { plan: "unknown" };
        }

        // A suspended org (spend cap breached / abuse) resolves to the
        // sentinel plan "suspended" — the dispatcher serves 503 for it. Encoded in
        // the plan string so the dispatcher's existing TTL cache carries it.
        //
        // The breach bit (plan 365 W3) rides the same read: an org whose running
        // accrual already breaches its cap is refused here as soon as the ledger
        // write lands, not an hour later when the sweep suspends it. An org row
        // this lookup cannot find is refused too — unknown state fails closed.
        const organization = (await context.db.get("organizations", deployment.organizationId)) as (AdmissionRow & { recursionPolicy?: null | string }) | null;

        // Priced against the subscription plan, not the `plan` column (always "free").
        const entitlements = await orgEntitlements(context, deployment.organizationId);

        if (!organizationServing(organization, context.now, highestPlan(entitlements.plans))) {
            return { plan: "suspended" };
        }

        // Deployment protection rides along on the plan lookup rather than getting
        // its own endpoint: this is the dispatcher's ONE cached control-plane call
        // on the request path, and a second resolver would double that traffic to
        // answer a question the same row already knows. Only the flag and a hashed scope cross —
        // the password hash stays in the control plane (`verifyPreviewPassword`).
        //
        // Protection applies to PREVIEW deployments only. Production is public by
        // definition, and gating it here would be a foot-gun with no undo.
        const protectionScope = deployment.kind === "preview" ? await previewProtectionScope(context, deployment.projectId) : undefined;

        // The org's recursion policy rides the same cached lookup (plan 365 W5). Only an
        // explicit `allow` crosses; the dispatcher treats anything else as `terminate`.
        return {
            plan: highestPlan(entitlements.plans),
            ...(protectionScope === undefined ? {} : { protected: true, protectionScope }),
            ...(organization?.recursionPolicy === "allow" ? { recursion: "allow" as const } : {}),
        };
    });

/** A project's deployments, newest first. Caller must be a member of the org. */

/**
 * A deployment as the dashboard sees it — the stored row minus its admin token.
 *
 * The projection is the whole point. `deployments` stores the tenant admin bearer
 * (sealed as `adminTokenCiphertext`/`adminTokenIv`, and in plaintext on a
 * deployment with no master key configured), and this query is authorized for any
 * org MEMBER. Returning the row verbatim — which it did — handed every member a
 * credential that proxies into that tenant's `/_lunora/admin/*` API. Nothing
 * failed and nothing logged it: the `Promise&lt;DeploymentRow[]>` annotation is
 * compile-time only and strips nothing at the wire.
 */

/** The columns `toDeploymentView` writes, typed as the stored row types them. */
type DeploymentView = Pick<
    DeploymentRow,
    | "_id"
    | "alias"
    | "bindings"
    | "branch"
    | "bundleHash"
    | "createdAt"
    | "createdBy"
    | "cronSpecs"
    | "durableObjectClasses"
    | "expiresAt"
    | "kind"
    | "organizationId"
    | "projectId"
    | "runtime"
    | "scriptName"
    | "status"
    | "updatedAt"
    | "url"
    | "verifyingAt"
    | "version"
> & {
    target?: string;
};

/** Drop the admin-token fields from a stored row. */
export const toDeploymentView = (row: DeploymentRow): DeploymentView => {
    // Built by naming what is KEPT rather than destructuring away what is dropped:
    // a rest-spread would silently carry any future column, which is precisely how
    // the admin token reached the wire in the first place.
    return {
        _id: row._id,
        createdAt: row.createdAt,
        createdBy: row.createdBy,
        kind: row.kind,
        organizationId: row.organizationId,
        projectId: row.projectId,
        scriptName: row.scriptName,
        status: row.status,
        updatedAt: row.updatedAt,
        ...(row.alias === undefined ? {} : { alias: row.alias }),
        ...(row.bindings === undefined ? {} : { bindings: row.bindings }),
        ...(row.branch === undefined ? {} : { branch: row.branch }),
        ...(row.bundleHash === undefined ? {} : { bundleHash: row.bundleHash }),
        ...(row.expiresAt === undefined ? {} : { expiresAt: row.expiresAt }),
        ...(row.url === undefined ? {} : { url: row.url }),
        ...(row.version === undefined ? {} : { version: row.version }),
    };
};

export const listByProject = query
    .input({ organizationId: v.id("organizations"), projectId: v.id("projects") })
    .query(async ({ ctx: context, args: { organizationId, projectId } }): Promise<DeploymentView[]> => {
        await assertMember(context, organizationId);

        const { page } = await context.db.deployments.findMany({ where: { organizationId, projectId } });

        return page.map((row) => toDeploymentView(row)).toSorted((a, b) => b.createdAt - a.createdAt);
    });

/**
 * Where a release's tenant lives, copied from its project when the row is
 * created — so its teardown and usage readback still reach it once the project
 * (and with it the placement) is gone — and the tenant's handle there
 * (`resourceRefOf`).
 */
const placementColumns = (
    target: TargetId,
    project: { placementRef?: Id<"boxes"> | Id<"cloudflareAccounts"> | null },
    alias: string,
): { placementRef?: Id<"boxes"> | Id<"cloudflareAccounts">; resourceRef: string } => {
    // A cell-placed target names no host; a stale reference left on its project is not copied.
    const placementRef = isCellPlaced(target) ? undefined : (project.placementRef ?? undefined);

    return { ...(placementRef === undefined ? {} : { placementRef }), resourceRef: resourceRefOf({ placementRef, target }, alias) };
};

/**
 * Refuse a release whose driver was chosen for a placement the project has since left. The deploy
 * route reads the placement, then provisions there; the row this mutation writes must name the same
 * target and host, or activation and teardown would act on one the release never ran on.
 * @throws {LunoraError} `CONFLICT` when the project's target or host changed.
 */
const assertExpectedPlacement = (
    expected: { expectedPlacementRef?: string; expectedTarget?: string },
    target: TargetId,
    placementRef: string | undefined,
): void => {
    if (expected.expectedTarget === undefined) {
        return;
    }

    if (expected.expectedTarget !== target || expected.expectedPlacementRef !== placementRef) {
        throw new LunoraError("CONFLICT", "the project's deploy target changed while this release was being prepared; deploy again");
    }
};

/** What {@link create} answers: the new row, its release number, and the release live on the alias before it (the revert target). */
interface CreatedDeployment {
    deploymentId: Id<"deployments">;
    previousDeploymentId?: Id<"deployments">;
    version: number;
}

/**
 * Record a new deployment in the `queued` state. Authorized either by a member
 * session (dashboard) or a valid `deployKey` (CI; §2.2). The actual provisioning
 * — bundle upload + per-tenant binding creation through the project's target
 * driver (`src/targets/`), paced by the per-cell scheduler (§2.5) — is driven
 * separately and reports progress back through `updateStatus`.
 */
export const create = mutation
    .use(rateLimit("provision"))
    .input({
        // What the tenant's wrangler config binds, captured at deploy time — the
        // studio renders this as the deployment's binding graph.
        bindings: v.optional(
            v.array(v.object({ name: boundedString(LIMITS.name), target: v.optional(boundedString(LIMITS.name)), type: boundedString(LIMITS.tag) })),
        ),
        branch: v.optional(boundedString(LIMITS.gitRef)),
        // The tenant's compiled cron expressions (for the WfP cron fan-out, §2.4).
        cronSpecs: v.optional(v.array(boundedString(LIMITS.name))),
        // Stateful classes (Durable Object or Workflow) the release may delete, by name: a CLI/API opt-in, audited.
        allowDeleteClasses: v.optional(v.array(boundedString(LIMITS.name))),
        // CI deploy path: a valid deploy key authorizes in lieu of a member session.
        deployKey: v.optional(boundedString(LIMITS.token)),
        // The placement the deploy route chose its driver from: refused when the project has
        // moved since, so the row cannot name a target or host the release was not converged on.
        expectedPlacementRef: v.optional(boundedString(LIMITS.id)),
        expectedTarget: v.optional(boundedString(LIMITS.tag)),
        // The stateful classes the release binds — what a later release must keep. Stored as `durableObjectClasses`.
        statefulClasses: v.optional(v.array(boundedString(LIMITS.name))),
        kind: v.union(v.literal("production"), v.literal("preview"), v.literal("dev")),
        organizationId: v.id("organizations"),
        projectId: v.id("projects"),
        // What the release is (`src/project-runtime.ts`); absent is a Lunora app.
        runtime: v.optional(storedProjectRuntime),
        // @lunora/runtime version bundled into this release (fleet-upgrade planner input).
        runtimeVersion: v.optional(boundedString(LIMITS.id)),
        scriptName: boundedString(LIMITS.name),
    })
    .mutation(async ({ ctx: context, args: arguments_ }): Promise<CreatedDeployment> => {
        let createdBy: string;

        if (arguments_.deployKey) {
            const deployKeyId = await authorizeDeployKeyForKind(
                context,
                arguments_.organizationId,
                arguments_.deployKey,
                arguments_.projectId,
                arguments_.kind,
            );

            createdBy = `deploy-key:${deployKeyId}`;
        } else {
            const member = await assertMember(context, arguments_.organizationId, ["owner", "admin", "member"]);

            createdBy = member.userId;
        }

        // Integrity: the project must belong to the same org (no cross-org linkage).
        const project = await context.db.get("projects", arguments_.projectId);

        if (project?.organizationId !== arguments_.organizationId) {
            throw new LunoraError("NOT_FOUND", "project not found in this organization");
        }

        // An emergency stop holds until a resume: a release now would replace the stub.
        await assertProjectNotHalted(context, project._id);

        // Isolation: the `alias`/`scriptName` label is the seed for this tenant's
        // per-deployment D1/R2 resource names (`${alias}-db`/`${alias}-files`) in the
        // provisioner, and for alias→script routing. It MUST be owned by exactly one
        // project — otherwise a caller holding a valid key for their own project could
        // pass a victim's alias here and bind the victim's database/bucket into their
        // own worker (or hijack the victim's route / overwrite their script). Claim
        // the alias through the `aliasOwnership` ledger, whose `by_alias` unique index
        // makes the claim atomic (closing the check-then-insert race): a concurrent
        // first claim by a different project loses on the unique constraint.
        await claimDeploymentAlias(context, arguments_.scriptName, arguments_.organizationId, project);

        // One Worker per alias: the script name IS the alias, and every release
        // updates it in place so its Durable Object data persists. `version`
        // numbers releases per (project, kind) for history and rollback; the
        // release itself is the payload the deploy handler stores under this id.
        // Every page: the data-loss guard and the version number need the alias's whole history, not its first 1000 rows.
        const existing = await collectAll<DeploymentRow>((cursor) => context.db.deployments.findMany({ cursor, where: { projectId: arguments_.projectId } })); // secret-scanner:allow -- domain field name

        assertAliasKind(project, existing, arguments_.scriptName, arguments_.kind);

        const version = 1 + Math.max(0, ...existing.filter((d) => d.kind === arguments_.kind).map((d) => d.version ?? 0));
        const previous = await liveRelease(context, { kind: arguments_.kind, projectId: arguments_.projectId, scriptName: arguments_.scriptName }); // secret-scanner:allow -- domain field name

        const { now } = context;
        // A row predating targets answers NULL, which is the default target.
        const target = storedTarget(project.target) ?? DEFAULT_TARGET;
        const placement = placementColumns(target, project, arguments_.scriptName);

        assertExpectedPlacement(arguments_, target, placement.placementRef);

        const deletedClasses = assertKeepsWorkerData(
            aliasWorkerReleases(existing, arguments_.scriptName),
            await convergedClasses(context, arguments_.scriptName),
            arguments_,
            TARGETS[target].dropsUnboundClasses,
        );

        const deploymentId = await context.db.insert("deployments", {
            alias: arguments_.scriptName,
            ...placement,
            branch: arguments_.branch,
            ...(arguments_.cronSpecs && arguments_.cronSpecs.length > 0 ? { cronSpecs: arguments_.cronSpecs } : {}),
            createdAt: now,
            createdBy,
            // Previews are TTL'd; the cleanup cron tears down expired ones (§2.3).
            ...(arguments_.kind === "preview" ? { expiresAt: previewExpiry(now) } : {}),
            kind: arguments_.kind,
            organizationId: project.organizationId,
            projectId: arguments_.projectId, // secret-scanner:allow -- domain field name, not a Cypress projectId
            queuedAt: now,
            ...(arguments_.bindings === undefined ? {} : { bindings: arguments_.bindings }),
            ...(arguments_.statefulClasses === undefined ? {} : { durableObjectClasses: arguments_.statefulClasses }),
            ...(arguments_.runtime === undefined ? {} : { runtime: arguments_.runtime }),
            ...(arguments_.runtimeVersion === undefined ? {} : { runtimeVersion: arguments_.runtimeVersion }),
            scriptName: arguments_.scriptName,
            status: "queued",
            // Copied from the project, which owns it: the release is converged
            // there, and its teardown and rollback must follow it there even if
            // the project's target later changes.
            target,
            updatedAt: now,
            version,
        });

        await refuseWhileTearingDown(context, arguments_.scriptName, deploymentId);

        // A deliberate deletion of Durable Object data is on the record, with who asked.
        if (deletedClasses.length > 0) {
            await context.db.insert("auditLog", {
                action: "deployment.delete_classes",
                actorUserId: createdBy,
                createdAt: now,
                organizationId: project.organizationId,
                target: `${arguments_.scriptName}: ${deletedClasses.join(", ")}`,
            });
        }

        return { deploymentId, ...(previous ? { previousDeploymentId: previous._id } : {}), version };
    });

/**
 * Store the admin token of a deployment {@link create} just recorded, sealed by
 * the edge for this row (`sealAdminToken`). Not part of `create`: the seal is
 * bound to the row's id, which does not exist until the insert, and a mutation
 * has no master key to seal with.
 *
 * Internal, so no caller outside the control plane chooses a row's ciphertext.
 * Write-once and only while `queued`: a release's token is the one the Worker
 * was provisioned with, and replacing it would leave the row naming a token the
 * Worker rejects. A sealed token is always stored with its cipher version.
 */
export const attachAdminToken = internalMutation
    .input({
        adminToken: v.optional(boundedString(LIMITS.sealedToken)),
        adminTokenCiphertext: v.optional(boundedString(LIMITS.cipher)),
        // What `sealAdminToken` stamped (`ADMIN_TOKEN_CIPHER_VERSION`; codegen reads the literal, not a constant):
        // a sealed token is stored only as the bound kind.
        adminTokenCipherVersion: v.optional(v.literal(2)),
        adminTokenIv: v.optional(boundedString(LIMITS.id)),
        // The key the release was created with: `create` is its one caller, always over a deploy key.
        deployKey: boundedString(LIMITS.token),
        id: v.id("deployments"),
        organizationId: v.id("organizations"),
    })
    .mutation(
        async ({
            ctx: context,
            args: { adminToken, adminTokenCiphertext, adminTokenCipherVersion, adminTokenIv, deployKey, id, organizationId },
        }): Promise<void> => {
            const deployment = await context.db.get("deployments", id);

            if (deployment?.organizationId !== organizationId) {
                throw new LunoraError("NOT_FOUND", "deployment not found in this organization");
            }

            await authorizeDeployKeyForKind(context, organizationId, deployKey, deployment.projectId, deployment.kind);

            if (deployment.status !== "queued" || deployment.adminToken || deployment.adminTokenCiphertext) {
                throw new LunoraError("CONFLICT", "this deployment's admin token is already set");
            }

            if (adminTokenCiphertext && adminTokenIv) {
                if (adminTokenCipherVersion === undefined) {
                    throw new LunoraError("BAD_REQUEST", "a sealed admin token must be bound to its deployment");
                }

                await context.db.patch("deployments", id, { adminTokenCiphertext, adminTokenCipherVersion, adminTokenIv });

                return;
            }

            if (!adminToken) {
                throw new LunoraError("BAD_REQUEST", "an admin token is required");
            }

            await context.db.patch("deployments", id, { adminToken });
        },
    );

/**
 * Record a health-checked deployment as its alias's live release.
 * The Worker already runs it — this is bookkeeping, not a cutover. Marks every
 * other live deployment of the same alias + kind `superseded`: their stored
 * bundles are the rollback targets. Authorized by the deploy key (CI) or an
 * owner/admin member session.
 */
export const activate = mutation
    .use(rateLimit("machine"))
    .input({
        deployKey: v.optional(boundedString(LIMITS.token)),
        id: v.id("deployments"),
    })
    .mutation(async ({ ctx: context, args: { deployKey, id } }): Promise<void> => {
        const deployment = await context.db.get("deployments", id);

        if (!deployment) {
            throw new LunoraError("NOT_FOUND", "deployment not found");
        }

        await (deployKey
            ? authorizeDeployKeyForKind(context, deployment.organizationId, deployKey, deployment.projectId, deployment.kind)
            : assertMember(context, deployment.organizationId, ["owner", "admin"]));

        if (deployment.status !== "live" && deployment.status !== "verifying") {
            throw new LunoraError("CONFLICT", `cannot activate a ${deployment.status} deployment`);
        }

        const { now } = context;
        const { page } = await context.db.deployments.findMany({
            where: { kind: deployment.kind, projectId: deployment.projectId, scriptName: deployment.scriptName, status: "live" }, // secret-scanner:allow -- domain field name
        });
        const others = page.filter((d) => d._id !== id);

        // Releases of one alias are not serialized, so an older one can finish
        // converging after a newer one already went live. Recording it would hand
        // the alias back to older code; the deploy edge instead puts the live
        // release back on the Worker when this refuses.
        if (others.some((other) => other.createdAt > deployment.createdAt)) {
            throw new LunoraError("CONFLICT", "a newer release of this alias is already live");
        }

        // Every superseded row is checked before the first write, so a refused move leaves the alias as it was.
        for (const other of others) {
            assertStatusMove(other.status, "superseded");
        }

        for (const other of others) {
            // eslint-disable-next-line no-await-in-loop -- small batch; sequential keeps the writer simple
            await context.db.patch("deployments", other._id, { status: "superseded", supersededAt: now, updatedAt: now });
            // eslint-disable-next-line no-await-in-loop -- the same small batch
            await endInstallBadge(installBadgeOf(context), other);
        }

        await restoreInstallBadge(installBadgeOf(context), deployment, now);

        const project = (await context.db.get("projects", deployment.projectId)) as null | { activeDeploymentId?: string; name?: string };
        const movesPointer = deployment.kind === "production" && project?.activeDeploymentId !== id;

        await pointProjectAt(context, deployment);
        // `activate` is the CI path — the most frequent pointer swap on the
        // platform — and it was the only one of the five that wrote no audit row.
        // "Who moved this project's stable URL, and when" was answerable for a
        // manual rollback or a promoted canary and unanswerable for an ordinary
        // release, which is the case incident forensics actually asks about.
        await context.db.insert("auditLog", {
            action: "deployment.activate",
            actorUserId: deployKey ? "deploy-key" : (context.auth.userId ?? "unknown"),
            createdAt: now,
            organizationId: deployment.organizationId,
            target: deployment.scriptName,
        });

        // Announce when the stable URL moves to this release, so a retried activation stays quiet.
        if (movesPointer) {
            await enqueueNotification(
                context,
                deployment.organizationId,
                "deployment.live",
                {
                    detail: releaseDetail(deployment, undefined),
                    project: project?.name ?? "project",
                },
                `deployment.live:${id}:${project?.activeDeploymentId ?? ""}`,
            );
        }
    });

/**
 * Record a completed rollback. The deploy edge calls this only
 * AFTER it has re-provisioned the target's stored bundle onto the alias's
 * Worker (`src/deploy/release.ts`) — calling it alone would claim a release the
 * Worker is not running, so it is an `internalMutation`: only the deploy edge's
 * rollback routes (`POST /v1/deployments/rollback`, `POST /v1/rollback`) reach it,
 * after the re-provision. The caller is still authorized here (deploy key or
 * owner/admin session) — an internal function is only as scoped as its caller.
 * The target must be a `superseded` (or still-`live`) release; it becomes `live`
 * and the release it replaced is `superseded`.
 *
 * `expectedLiveId` is the release the edge saw live when it resolved the
 * rollback (absent: none was). The re-provision and this record are two steps, so
 * a deploy can activate in between and own the Worker; recording the rollback
 * then would claim a release the Worker no longer runs, so it is refused.
 */
export const rollback = internalMutation
    .input({
        deployKey: v.optional(boundedString(LIMITS.token)),
        expectedLiveId: v.optional(v.id("deployments")),
        id: v.id("deployments"),
        organizationId: v.id("organizations"),
    })
    .mutation(async ({ ctx: context, args: { deployKey, expectedLiveId, id, organizationId } }): Promise<{ scriptName: string; version?: number }> => {
        const target = await context.db.get("deployments", id);

        if (target?.organizationId !== organizationId) {
            throw new LunoraError("NOT_FOUND", "deployment not found in this organization");
        }

        // Authorize AFTER resolving the target, so a project-scoped deploy key is
        // checked against the target deployment's OWN project — a key scoped to
        // project A must not be able to roll back project B's deployment in the same
        // org (every sibling — create/activate/updateStatus — passes projectId).
        await (deployKey
            ? authorizeDeployKeyForKind(context, organizationId, deployKey, target.projectId, target.kind)
            : assertMember(context, organizationId, ["owner", "admin"]));

        if (target.status !== "superseded" && target.status !== "live") {
            throw new LunoraError("CONFLICT", `cannot roll back to a ${target.status} deployment`);
        }

        await assertProjectNotHalted(context, target.projectId);

        const { now } = context;
        const replaced = await liveRelease(context, target);

        if (replaced?._id !== expectedLiveId) {
            throw new LunoraError("CONFLICT", "another release went live while this rollback ran; roll back again from the current release");
        }

        assertStatusMove(target.status, "live");

        if (replaced && replaced._id !== id) {
            assertStatusMove(replaced.status, "superseded");
            await context.db.patch("deployments", replaced._id, { status: "superseded", supersededAt: now, updatedAt: now });
            await endInstallBadge(installBadgeOf(context), replaced);
        }

        await context.db.patch("deployments", id, { liveAt: now, status: "live", updatedAt: now });
        await restoreInstallBadge(installBadgeOf(context), target, now);
        await pointProjectAt(context, target);
        const rollbackAuditId = await context.db.insert("auditLog", {
            action: "deployment.rollback",
            actorUserId: deployKey ? "deploy-key" : (context.auth.userId ?? "unknown"),
            createdAt: now,
            organizationId,
            target: target.scriptName,
        });

        await enqueueNotification(
            context,
            organizationId,
            "deployment.rolled_back",
            {
                ...(target.version === undefined ? {} : { detail: `Version ${String(target.version)} is live again.` }),
                project: await projectNameOf(context, target.projectId),
            },
            // The audit row is one persisted transition: a later rollback between the
            // same two releases gets another row, while a retry of this transition keeps
            // this one and stays deduplicated.
            `deployment.rolled_back:${id}:${replaced?._id ?? ""}:${rollbackAuditId}`,
        );

        return { scriptName: target.scriptName, version: target.version ?? undefined };
    });

/**
 * What the deploy edge needs to re-provision a stored release onto its alias's
 * Worker (rollback, or the automatic revert after a failed health check): the
 * deployment's *sealed* admin token — unsealed at the edge, never here — its
 * identity, and the release currently live on that Worker. Authorized like
 * {@link rollback}: the deploy key against the deployment's own project, or an
 * owner/admin session. Only `live`/`superseded` deployments are releases a
 * Worker can be put back on. An `internalQuery` because it hands out admin-token
 * material: only the deploy edge may read it, never RPC.
 */
export const releaseTarget = internalQuery
    .input({ deployKey: v.optional(boundedString(LIMITS.token)), id: v.id("deployments"), organizationId: v.id("organizations") })
    .query(
        async ({
            ctx: context,
            args: { deployKey, id, organizationId },
        }): Promise<
            StoredAdminToken & {
                alias: string;
                cronSpecs?: string[];
                kind: DeploymentRow["kind"];
                liveDeploymentId?: Id<"deployments">;
                projectId: Id<"projects">;
                runtime?: "worker";
                target?: string;
            }
        > => {
            const target = await context.db.get("deployments", id);

            if (target?.organizationId !== organizationId) {
                throw new LunoraError("NOT_FOUND", "deployment not found in this organization");
            }

            await (deployKey
                ? authorizeDeployKeyForKind(context, organizationId, deployKey, target.projectId, target.kind)
                : assertMember(context, organizationId, ["owner", "admin"]));

            if (target.status !== "superseded" && target.status !== "live") {
                throw new LunoraError("CONFLICT", `cannot re-provision a ${target.status} deployment`);
            }

            // A rollback, and a failed deploy's automatic revert, would replace an emergency stop's stub.
            await assertProjectNotHalted(context, target.projectId);

            const live = await liveRelease(context, target);

            return {
                ...storedAdminTokenOf(target),
                alias: target.alias ?? target.scriptName,
                ...(target.cronSpecs != null && target.cronSpecs.length > 0 ? { cronSpecs: target.cronSpecs } : {}),
                kind: target.kind,
                ...(live ? { liveDeploymentId: live._id } : {}),
                projectId: target.projectId, // secret-scanner:allow -- domain field name
                ...(target.runtime === "worker" ? { runtime: "worker" as const } : {}),
                ...(target.target == null ? {} : { target: target.target }),
            };
        },
    );

/** Superseded releases retained per alias for rollback. */
export const SUPERSEDED_RETENTION = 3;

/**
 * Prune old superseded releases beyond the rollback retention window: per
 * alias + kind, keep the newest {@link SUPERSEDED_RETENTION} superseded
 * deployments and mark the rest `destroyed`. A release owns no script — the
 * alias's one Worker is shared — so the teardown sweep only deletes a pruned
 * row's stored bundle. The live release is never superseded, so never pruned.
 * SYSTEM only (cron dispatch).
 */
export const pruneSuperseded = internalMutation.mutation(async ({ ctx: context }): Promise<{ pruned: number }> => {
    const { now } = context;
    // Filtered in the query, so live and destroyed rows are not read, and drained: the releases
    // kept per alias stay `superseded`, so with enough aliases they alone fill a page.
    const superseded = await collectAll<DeploymentRow>((cursor) => context.db.deployments.findMany({ cursor, where: { status: "superseded" } }));

    const byProjectKind = new Map<string, DeploymentRow[]>();

    for (const deployment of superseded) {
        const groupKey = `${deployment.alias ?? deployment.scriptName}|${deployment.kind}`;
        const group = byProjectKind.get(groupKey) ?? [];

        group.push(deployment);
        byProjectKind.set(groupKey, group);
    }

    const excess = [...byProjectKind.values()].flatMap((group) => group.toSorted((a, b) => b.createdAt - a.createdAt).slice(SUPERSEDED_RETENTION));

    for (const deployment of excess) {
        assertStatusMove(deployment.status, "destroyed");
    }

    for (const deployment of excess) {
        // eslint-disable-next-line no-await-in-loop -- small batch; sequential keeps the writer simple
        await context.db.patch("deployments", deployment._id, { destroyedAt: now, status: "destroyed", updatedAt: now });
    }

    return { pruned: excess.length };
});

/**
 * Mark expired preview deployments as `destroyed`. Driven
 * by the cleanup cron (`lunora/crons.ts`); `internalMutation` so it is reachable
 * only via the cron's system dispatch, never from a client. The actual
 * Cloudflare teardown is the provisioner's `destroy` (orchestrator) — wired once
 * Alchemy lands; this records the lifecycle transition.
 */
export const cleanupExpiredPreviews = internalMutation.mutation(async ({ ctx: context }): Promise<{ destroyed: number }> => {
    const { now } = context;
    // Filtered in the query: destroyed previews are kept, so they would fill the page and hide the
    // expired ones. Every row read here is destroyed below, so a backlog past one page drains over later runs.
    const { page: expired } = await context.db.deployments.findMany({ where: { expiresAt: { lt: now }, kind: "preview", status: { ne: "destroyed" } } });

    // One name lookup per project, all at once, rather than one per expired preview.
    const projectIds = [...new Set(expired.map((deployment) => deployment.projectId))];
    const names = new Map(await Promise.all(projectIds.map(async (projectId) => [projectId, await projectNameOf(context, projectId)] as const)));

    for (const deployment of expired) {
        assertStatusMove(deployment.status, "destroyed");
    }

    for (const deployment of expired) {
        // eslint-disable-next-line no-await-in-loop -- small batch; sequential keeps the writer simple
        await context.db.patch("deployments", deployment._id, { destroyedAt: now, status: "destroyed", updatedAt: now });
        // eslint-disable-next-line no-await-in-loop -- see above
        await enqueueNotification(
            context,
            deployment.organizationId,
            "preview.expired",
            {
                detail: `Preview ${deployment.alias ?? deployment.scriptName} was removed after its expiry time.`,
                project: names.get(deployment.projectId) ?? "",
            },
            `preview.expired:${deployment._id}`,
        );
    }

    return { destroyed: expired.length };
});

/**
 * Retire a closed pull request's preview: every preview release of `branch` in
 * each project the repository builds previews for (the candidates
 * `builds.recordPush` records them for) is marked `destroyed`, and the teardown
 * sweep reclaims its Worker once its alias has nothing else alive — the same
 * path an expired preview takes, only without waiting out the TTL. SYSTEM only
 * (the GitHub webhook route).
 */
export const closePreview = internalMutation
    .input({ branch: boundedString(LIMITS.gitRef), installationId: v.number(), repository: boundedString(LIMITS.token) })
    .mutation(async ({ ctx: context, args: { branch, installationId, repository } }): Promise<{ destroyed: number }> => {
        const { now } = context;
        const open: DeploymentRow[] = [];

        for (const project of await installedProjects(context, repository, installationId)) {
            // eslint-disable-next-line no-await-in-loop -- a repository connects to a handful of projects
            const rows = await collectAll<DeploymentRow>((cursor) =>
                context.db.deployments.findMany({ cursor, where: { branch, kind: "preview", projectId: project._id } }),
            );

            open.push(...rows.filter((deployment) => deployment.status !== "destroyed"));
        }

        for (const deployment of open) {
            assertStatusMove(deployment.status, "destroyed");
        }

        for (const deployment of open) {
            // eslint-disable-next-line no-await-in-loop -- one branch's releases; sequential keeps the writer simple
            await context.db.patch("deployments", deployment._id, { destroyedAt: now, status: "destroyed", updatedAt: now });
        }

        return { destroyed: open.length };
    });

/**
 * Advance a deployment's lifecycle (provisioning → verifying → live, or → failed). A move
 * the transition table (`src/deploy/status-transitions.ts`) does not list is refused with a
 * CONFLICT. Driven by the deploy orchestrator as it works through the
 * provisioner's progress events, authorized by the same `deployKey` (CI) or a
 * member session (dashboard).
 *
 * Kept a public `mutation` deliberately: the deploy endpoint reaches it through
 * the HTTP action context's `ctx.runMutation`, whose dispatch carries no
 * system-dispatch flag — so an `internalMutation` would be unreachable from that
 * seam (it would 404 at the RPC visibility gate). Authorization is enforced
 * here instead: a deploy key, or an org owner or admin. A plain member may not
 * retarget a deployment's status or URL.
 */
export const updateStatus = mutation
    .use(rateLimit("machine"))
    .input({
        bundleHash: v.optional(boundedString(LIMITS.name)),
        deployKey: v.optional(boundedString(LIMITS.token)),
        id: v.id("deployments"),
        // Only the phases the orchestrator reports (`reportProgress` in release-core.ts). A deploy key
        // reaches this mutation, and `destroyed` would elect the alias's tenant for teardown while
        // `superseded` would take a live release down; those moves belong to activate, rollback,
        // the prune and the project/organization deletes, which authorize them on their own terms.
        status: v.union(v.literal("provisioning"), v.literal("verifying"), v.literal("live"), v.literal("failed")),
        url: v.optional(boundedString(LIMITS.url)),
    })
    .mutation(async ({ ctx: context, args: { bundleHash, deployKey, id, status, url } }): Promise<void> => {
        const existing = await context.db.get("deployments", id);

        if (!existing) {
            throw new LunoraError("NOT_FOUND", "deployment not found");
        }

        await (deployKey
            ? authorizeDeployKeyForKind(context, existing.organizationId, deployKey, existing.projectId, existing.kind)
            : assertMember(context, existing.organizationId, ["owner", "admin"]));

        // The URL is what the admin proxy sends the tenant's bearer to, so only web schemes are stored.
        if (url !== undefined && !isWebUrl(url)) {
            throw new LunoraError("BAD_REQUEST", "deployment url must be an http:// or https:// URL");
        }

        assertStatusMove(existing.status, status);

        const { now } = context;
        const phaseColumn = PHASE_TIMESTAMP[status];

        await context.db.patch("deployments", id, {
            ...(bundleHash === undefined ? {} : { bundleHash }),
            ...(url === undefined ? {} : { url }),
            ...(phaseColumn ? { [phaseColumn]: now } : {}),
            status,
            updatedAt: now,
        });

        await onEnter(context, id, existing, status);
    });

/**
 * Resolve everything `lunora cloud eject` needs to package a deployment: the
 * tenant URL, its *sealed* admin token, and the identity the scaffolded config
 * is named after.
 *
 * An `internalQuery` rather than a widening of {@link adminTarget}: that one is
 * session-authorized for the hosted studio's browser proxy, while eject arrives
 * over a deploy key from a terminal.
 *
 * **The key is authorized HERE, not at the edge.** The org is not resolved from the key
 * with `orgForDeployKey`, the helper the OTLP endpoints use: that one accepts ANY
 * non-revoked key and checks neither capability nor project scope, so a full tenant data
 * export would be reachable from a telemetry `ingest` token, the lowest-privilege
 * credential on the platform, which the platform injects into every tenant Worker as an
 * env secret. The deploy-key guard runs inside this query instead, against the
 * deployment's own org, project and kind, exactly as {@link rollback} does — a route cannot
 * forget to do what it does not perform.
 *
 * The admin token is returned sealed. The edge decrypts it with
 * `SECRET_ENCRYPTION_KEY` exactly as the studio proxy does, so the plaintext
 * bearer never crosses the RPC boundary. SYSTEM only.
 */
export const ejectTarget = internalQuery.input({ deployKey: boundedString(LIMITS.token), deploymentId: v.id("deployments") }).query(
    async ({
        ctx: context,
        args: { deployKey, deploymentId },
    }): Promise<
        | null
        | (StoredAdminToken & {
              deployKeyId: string;
              deploymentId: Id<"deployments">;
              organizationId: Id<"organizations">;
              projectSlug: string;
              scriptName: string;
              url: string;
          })
    > => {
        const deployment = await context.db.get("deployments", deploymentId);

        if (!deployment) {
            return null;
        }

        // Throws for a revoked key, a telemetry-only ingest key, or a key scoped to
        // another project — the tenant boundary, enforced before anything about the
        // deployment is read out.
        const deployKeyId = await authorizeDeployKeyForKind(context, deployment.organizationId, deployKey, deployment.projectId, deployment.kind);

        const hasToken = deployment.adminToken ?? (deployment.adminTokenCiphertext && deployment.adminTokenIv);

        // Live only, as in `adminTarget`: the alias's one Worker accepts only the
        // admin token of the release it is running.
        if (deployment.status !== "live" || !hasToken || !deployment.url) {
            return null;
        }

        // Eject packages the data a Lunora app exports; a plain Worker has neither.
        if (deployment.runtime === "worker") {
            throw new LunoraError("CONFLICT", PLAIN_WORKER_NO_ADMIN);
        }

        const project = (await context.db.get("projects", deployment.projectId)) as { slug?: string } | null;

        return {
            ...storedAdminTokenOf(deployment),
            deployKeyId,
            projectSlug: project?.slug ?? deployment.scriptName,
            scriptName: deployment.scriptName,
            url: deployment.url,
        };
    },
);
