import { isReservedReleaseAlias } from "@lunora/config/celld-names";
import { LunoraError } from "@lunora/server";

import { ALIAS_RECLAIM_COOLDOWN_MS } from "../src/plans/plan-resolver";
import type { Doc as Document_, Id } from "./_generated/dataModel";
import type { MutationCtx as MutationContext } from "./_generated/server";
import { collectAll } from "./paginate";

type AliasOwnershipRow = Document_<"aliasOwnership">;

const reservedMessage = (alias: string): string => `deployment alias "${alias}" is reserved for the platform's own hostnames`;

/**
 * When `organizationId` claimed each of `aliases` that it holds now, from the
 * ledger; an alias it does not hold is absent. The claim opens the org's
 * current tenure of the alias (`src/deploy/tenure.ts`), and stays put while
 * the release rows that would show it are pruned and purged.
 */
export const heldClaims = async (
    context: { db: Pick<MutationContext["db"], "aliasOwnership"> },
    aliases: ReadonlyArray<string>,
    organizationId: Id<"organizations">,
): Promise<Map<string, number>> => {
    const owners = await Promise.all(
        aliases.map(async (alias) => {
            const { page } = await context.db.aliasOwnership.findMany({ limit: 1, where: { alias } });

            return page[0];
        }),
    );

    return new Map(owners.flatMap((owner) => (owner?.organizationId === organizationId ? [[owner.alias, owner.createdAt] as const] : [])));
};

/**
 * Claim a deployment alias for a project through the `aliasOwnership` ledger.
 * The ledger's `by_alias` unique index makes the claim atomic, so this closes
 * the check-then-insert TOCTOU in `deployments.create`: a concurrent first claim of
 * the same new alias by a *different* project loses on the unique constraint and
 * is rejected. Idempotent for the owning project (re-deploys reuse their alias).
 * A reserved label (`isReservedReleaseAlias`) is refused to every project
 * without a ledger row for it, so a claim made before the label was reserved
 * keeps deploying while no one can take it anew.
 * @throws {LunoraError} `BAD_REQUEST` for a reserved label.
 */
export const claimAlias = async (context: MutationContext, alias: string, organizationId: Id<"organizations">, projectId: Id<"projects">): Promise<void> => {
    const currentOwner = async (): Promise<AliasOwnershipRow | undefined> => {
        const { page } = await context.db.aliasOwnership.findMany({ where: { alias } });

        return page[0];
    };

    const existing = await currentOwner();

    if (existing) {
        if (existing.projectId !== projectId) {
            throw new LunoraError("FORBIDDEN", "deployment alias is already in use by another project");
        }

        return;
    }

    if (isReservedReleaseAlias(alias)) {
        throw new LunoraError("BAD_REQUEST", `${reservedMessage(alias)}; deploy under another name`);
    }

    // A dispatcher may still hold the previous owner's plan answer, protection included, for the
    // cooldown after that owner's last release changed. A Worker this claim deploys sooner would be
    // served under it: a password-protected preview without its password gate.
    const previous = await collectAll<Document_<"deployments">>((cursor) => context.db.deployments.findMany({ cursor, where: { scriptName: alias } }));
    const lastChange = Math.max(0, ...previous.filter((row) => row.projectId !== projectId).map((row) => row.updatedAt));
    const waitMs = lastChange + ALIAS_RECLAIM_COOLDOWN_MS - context.now;

    if (waitMs > 0) {
        throw new LunoraError("CONFLICT", `deployment alias "${alias}" was released moments ago; claim it again in ${String(Math.ceil(waitMs / 1000))} s`);
    }

    try {
        await context.db.insert("aliasOwnership", { alias, createdAt: context.now, organizationId, projectId });
    } catch (error) {
        // Lost a concurrent first-claim race — the `by_alias` unique index rejected
        // the insert. Re-read the winner: if it is us, the claim stands; if it is
        // another project, reject cleanly; otherwise the failure was not an
        // ownership collision, so surface it.
        const winner = await currentOwner();

        if (winner?.projectId === projectId) {
            return;
        }

        if (winner) {
            throw new LunoraError("FORBIDDEN", "deployment alias is already in use by another project");
        }

        throw error;
    }
};

/**
 * How long the teardown sweep's hold on an alias refuses releases. Past it the
 * sweep is taken to have died mid-run; its next run holds the alias again.
 */
const ALIAS_TEARDOWN_HOLD_MS = 30 * 60 * 1000;

/**
 * Refuse a release whose alias the teardown sweep is destroying, removing the
 * row the release already inserted. Called after that insert: the sweep writes
 * its hold before it asks whether the alias has a release, so either it sees
 * this row and keeps the tenant, or this sees the hold (`src/deploy/teardown.ts`).
 * @throws {LunoraError} `CONFLICT` while the hold is fresh.
 */
export const refuseWhileTearingDown = async (context: MutationContext, alias: string, deploymentId: Id<"deployments">): Promise<void> => {
    const { page } = await context.db.aliasOwnership.findMany({ where: { alias } });
    const heldAt = page[0]?.teardownAt;

    // `!= null`: `.global()` rows answer SQL NULL for an unset column.
    if (heldAt != null && context.now - heldAt < ALIAS_TEARDOWN_HOLD_MS) {
        await context.db.delete("deployments", deploymentId);

        throw new LunoraError("CONFLICT", `deployment alias "${alias}" is being torn down; deploy again once its teardown finishes, within a few minutes`);
    }
};

/** Whether `error` is {@link claimAlias}'s refusal of an alias another project owns. */
const isAliasTaken = (error: unknown): boolean => error instanceof LunoraError && error.code === "FORBIDDEN";

/** Whether `error` is {@link claimAlias}'s refusal of `alias` as a reserved label. */
const isAliasReserved = (error: unknown, alias: string): boolean =>
    isReservedReleaseAlias(alias) && error instanceof LunoraError && error.code === "BAD_REQUEST";

/** Whether `error` is {@link claimAlias}'s refusal of an alias another project released too recently. */
const isAliasCoolingDown = (error: unknown): boolean => error instanceof LunoraError && error.code === "CONFLICT";

/**
 * Claim the first of `candidates` no other project owns and the platform does
 * not reserve, for `projectId`, and answer it — a new project's production
 * alias (`src/deploy/production-alias.ts`). A reserved slug falls through to
 * its organization-scoped candidate rather than failing the create.
 * @throws {LunoraError} `CONFLICT` when every candidate is taken.
 */
export const claimFirstFreeAlias = async (
    context: MutationContext,
    candidates: ReadonlyArray<string>,
    organizationId: Id<"organizations">,
    projectId: Id<"projects">,
): Promise<string> => {
    for (const alias of candidates.filter((candidate) => !isReservedReleaseAlias(candidate))) {
        try {
            // eslint-disable-next-line no-await-in-loop -- candidates are tried in order; the first free one wins
            await claimAlias(context, alias, organizationId, projectId);

            return alias;
        } catch (error) {
            if (!isAliasTaken(error) && !isAliasCoolingDown(error)) {
                throw error;
            }
        }
    }

    throw new LunoraError("CONFLICT", "every production alias tried for this project is taken; create it with another slug");
};

/**
 * Claim a deployment's alias for `project` ({@link claimAlias}). A refusal names the alias the
 * project reserved when it was created, so a CLI deploy whose wrangler `name`
 * someone else owns, or the platform reserves, says what to deploy as instead.
 */
export const claimDeploymentAlias = async (
    context: MutationContext,
    alias: string,
    organizationId: Id<"organizations">,
    project: { _id: Id<"projects">; productionAlias?: null | string },
): Promise<void> => {
    try {
        await claimAlias(context, alias, organizationId, project._id);
    } catch (error) {
        const reserved = project.productionAlias;

        if (reserved != null && reserved !== alias) {
            const hint = `this project's production alias is "${reserved}" — deploy as it: lunora cloud deploy --name ${reserved}`;

            if (isAliasTaken(error)) {
                throw new LunoraError("FORBIDDEN", `deployment alias "${alias}" is already in use by another project; ${hint}`);
            }

            if (isAliasReserved(error, alias)) {
                throw new LunoraError("BAD_REQUEST", `${reservedMessage(alias)}; ${hint}`);
            }
        }

        throw error;
    }
};

/**
 * The deployments of a set the teardown sweep (`src/deploy/teardown.ts`) has
 * not finished with — what keeps a project on its target and a connected
 * account connected, because the tenant they name may still live there.
 *
 * The sweep acts on `destroyed` and `failed` rows whose `teardownAt` is unset,
 * and stamps `teardownAt` once it reclaimed them; it never revisits a stamped
 * row. So a row is pending while it is anything else (`live`, `queued`,
 * `superseded`, …: its tenant is running or about to), or while it is
 * `destroyed`/`failed` and not stamped yet. A stamped `failed` row is done —
 * the sweep reclaims only its stored release — and counting it would block a
 * target change or a disconnect forever, with nothing left that could unblock it.
 * `!= null`: `.global()` rows answer SQL NULL for an unset column.
 */
export const pendingTeardown = <Row extends { status: string; teardownAt?: null | number }>(rows: ReadonlyArray<Row>): Row[] =>
    rows.filter((row) => (row.status !== "destroyed" && row.status !== "failed") || row.teardownAt == null);

/**
 * Drop the alias claims of a project or organization being deleted whose
 * tenant is already gone, and keep the rest.
 *
 * An alias names its tenant — its script and the resources derived from it —
 * so it must stay claimed until the teardown sweep has destroyed that tenant:
 * released earlier, another project could claim the same alias and its first
 * deploy would converge onto the deleted project's tenant, data included,
 * while the sweep (seeing the alias alive again) never destroyed it. An alias
 * with a deployment the sweep has not finished with ({@link pendingTeardown})
 * is therefore left claimed, and the sweep releases it once the tenant is gone;
 * one with none (reserved and never deployed, or already torn down) is released
 * here, since no sweep will ever reach it.
 */
export const releaseIdleAliases = async (
    context: MutationContext,
    where: { organizationId: Id<"organizations"> } | { projectId: Id<"projects"> },
): Promise<void> => {
    // Every page: a standing release past the first one still holds its alias.
    const deployments = await collectAll<Document_<"deployments">>((cursor) => context.db.deployments.findMany({ cursor, where }));
    const claimed = new Set(pendingTeardown(deployments).map((row) => row.alias ?? row.scriptName));
    const { page: owned } = await context.db.aliasOwnership.findMany({ where });

    for (const row of owned) {
        if (!claimed.has(row.alias)) {
            // eslint-disable-next-line no-await-in-loop -- one scope's aliases are few
            await context.db.delete("aliasOwnership", row._id);
        }
    }
};
