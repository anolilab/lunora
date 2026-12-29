import type { BadgeInstall, InstallBadgeStore } from "../src/catalog/install-badge";
import { endInstallBadge } from "../src/catalog/install-badge";
import type { DeploymentStatus } from "../src/deploy/status-transitions";
import { assertStatusMove } from "../src/deploy/status-transitions";
import type { Doc as Document_, Id } from "./_generated/dataModel";
import type { MutationCtx as MutationContext } from "./_generated/server";
import { fireDeployAlerts } from "./alerts";
import { enqueueNotification } from "./notification-outbox";
import { collectAll } from "./paginate";

type DeploymentRow = Document_<"deployments">;

/** The `${status}At` timestamp column stamped on each phase transition. */
export const PHASE_TIMESTAMP: Record<
    DeploymentStatus,
    "destroyedAt" | "failedAt" | "liveAt" | "provisioningAt" | "queuedAt" | "supersededAt" | "verifyingAt" | null
> = {
    building: null,
    destroyed: "destroyedAt",
    failed: "failedAt",
    live: "liveAt",
    provisioning: "provisioningAt",
    queued: "queuedAt",
    superseded: "supersededAt",
    verifying: "verifyingAt",
};

/** The release line a live notification carries: the version and its public URL, nothing else. */
export const releaseDetail = (deployment: DeploymentRow): string => {
    const version = deployment.version === undefined ? undefined : `Version ${String(deployment.version)}`;

    return [version, deployment.url ? `is live at ${deployment.url}.` : "is live."].filter(Boolean).join(" ");
};

/** The project's display name for a notification, falling back when the row is gone. */
export const projectNameOf = async (context: MutationContext, projectId: Id<"projects">): Promise<string> => {
    const project = (await context.db.get("projects", projectId)) as null | { name?: string };

    return project?.name ?? "project";
};

/**
 * Mark releases `destroyed`. Every move is validated before the first write, so
 * a refused one leaves all of them untouched. `rows` must not hold destroyed ones.
 */
export const destroyDeployments = async (
    context: MutationContext,
    rows: ReadonlyArray<DeploymentRow>,
    afterEach?: (deployment: DeploymentRow) => Promise<unknown>,
): Promise<void> => {
    const { now } = context;

    for (const deployment of rows) {
        assertStatusMove(deployment.status, "destroyed");
    }

    for (const deployment of rows) {
        // eslint-disable-next-line no-await-in-loop -- small batch; sequential keeps the writer simple
        await context.db.patch("deployments", deployment._id, { destroyedAt: now, status: "destroyed", updatedAt: now });
        // eslint-disable-next-line no-await-in-loop -- see above
        await afterEach?.(deployment);
    }
};

/** The catalog install badge over this mutation's database (`src/catalog/install-badge.ts` holds the rule). */
export const installBadgeOf = (context: MutationContext): InstallBadgeStore => {
    return {
        delete: (id) => context.db.delete("catalogInstalls", id as Id<"catalogInstalls">),
        insert: async (row) => await context.db.insert("catalogInstalls", row),
        installsOf: (projectId) =>
            collectAll<BadgeInstall>((cursor) => context.db.catalogInstalls.findMany({ cursor, where: { projectId: projectId as Id<"projects"> } })),
        patch: (id, values) => context.db.patch("catalogInstalls", id as Id<"catalogInstalls">, values),
    };
};

/**
 * The side effects of a deployment entering `status`, run after `updateStatus`
 * has written it. The phase timestamp is stamped in that same write, from
 * `PHASE_TIMESTAMP`. The catalog badge ends, and a failure is announced, only on the
 * crossing into `failed`, never on a same-status re-write.
 */
export const onEnter = async (context: MutationContext, id: Id<"deployments">, existing: DeploymentRow, status: DeploymentStatus): Promise<void> => {
    // Notify the org's `deploy` rules, but only on the transition INTO failed.
    // The orchestrator re-drives this mutation as it works through the
    // provisioner's events, and a deployment that is already failed can be
    // written again by a retry — firing on the state rather than the crossing
    // would page somebody once per attempt for one broken release.
    if (status === "failed" && existing.status !== "failed") {
        await endInstallBadge(installBadgeOf(context), existing);

        const project = await projectNameOf(context, existing.projectId);

        await fireDeployAlerts(context, existing.organizationId, `deployment:${id}`, {
            detail: `The deployment did not reach a live state. Its last recorded phase was "${existing.status}".`,
            kind: "deployment",
            project,
            reference: existing.scriptName,
        });

        await enqueueNotification(
            context,
            existing.organizationId,
            "deployment.failed",
            {
                detail: "Open the deployment in the dashboard for its log.",
                project,
            },
            `deployment.failed:${id}:${existing.status}`,
        );
    }
};

/** Whether a value parses as an absolute http or https URL. */
export const isWebUrl = (value: string): boolean => {
    try {
        const { protocol } = new URL(value);

        return protocol === "https:" || protocol === "http:";
    } catch {
        return false;
    }
};
