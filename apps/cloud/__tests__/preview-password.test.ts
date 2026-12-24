import { describe, expect, it } from "vitest";

import type { Id } from "../lunora/_generated/dataModel";
import type { MutationCtx } from "../lunora/_generated/server";
import { setPreviewProtection, verifyPreviewPassword } from "../lunora/projects";
import { sha256Hex } from "../src/deploy/keys";
import { makeCtx } from "./_helpers/fake-ctx";
import withRateLimitStore from "./support/rate-limit-db";

type Row = Record<string, unknown>;

/**
 * A ctx over seeded deployments, alias ledger and projects, whose `rateLimits` table keeps what
 * the limiter writes, so a budget spent by one call is seen by the next.
 */
const mutationCtx = (world: { deployments: Row[]; ledger: Row[]; projects: Row[] }): MutationCtx => {
    const { ctx } = makeCtx({
        aliasOwnership: world.ledger,
        auditLog: [],
        deployments: world.deployments,
        members: [{ _id: "mem_1", organizationId: "org_1", role: "owner", userId: "usr_1" }],
        projects: world.projects,
    });

    // `makeCtx` records a patch without applying it; a password change has to land for the next check to see it.
    const applyPatch = (_table: string, id: string, patch: Row): Promise<void> => {
        Object.assign(world.projects.find((row) => row["_id"] === id) ?? {}, patch);

        return Promise.resolve();
    };

    return { ...ctx, db: withRateLimitStore({ ...(ctx.db as unknown as Row), patch: applyPatch }) } as unknown as MutationCtx;
};

const project = async (id: string, password: string): Promise<Row> => {
    return { _id: id, organizationId: "org_1", previewPasswordHash: await sha256Hex(`salt-${id}:${password}`), previewPasswordSalt: `salt-${id}` };
};

describe("projects.verifyPreviewPassword", () => {
    /**
     * A released alias keeps its former owner's release rows, and they come first
     * in the alias's history; the password checked must be the current owner's.
     */
    it("checks the alias's current owner, not the organization that held it before", async () => {
        const formerRelease = {
            _id: "d0",
            createdAt: 1,
            kind: "preview",
            organizationId: "org_old",
            projectId: "p_old",
            scriptName: "app-pr-7",
            status: "destroyed",
        };
        const currentRelease = {
            _id: "d1",
            createdAt: 2,
            kind: "preview",
            organizationId: "org_new",
            projectId: "p_new",
            scriptName: "app-pr-7",
            status: "live",
        };
        const context = mutationCtx({
            deployments: [formerRelease, currentRelease],
            ledger: [{ alias: "app-pr-7", organizationId: "org_new", projectId: "p_new" }],
            projects: [await project("p_old", "old-password"), await project("p_new", "new-password")],
        });

        await expect(verifyPreviewPassword.handler(context, { password: "old-password", scriptName: "app-pr-7" })).resolves.toStrictEqual({ ok: false });
        await expect(verifyPreviewPassword.handler(context, { password: "new-password", scriptName: "app-pr-7" })).resolves.toStrictEqual({ ok: true });
    });
});

describe("projects.verifyPreviewPassword wrong-password budget", () => {
    const RIGHT = "right-password"; // secret-scanner:allow -- fabricated fixture, not a credential
    const OTHER = "other-password"; // secret-scanner:allow -- fabricated fixture, not a credential
    const NEXT = "next-password"; // secret-scanner:allow -- fabricated fixture, not a credential

    const release = (id: string, projectId: string, scriptName: string): Row => {
        return { _id: id, createdAt: 1, kind: "preview", organizationId: "org_1", projectId, scriptName, status: "live" };
    };

    const world = async () => {
        return {
            deployments: [release("d1", "p_1", "app-pr-1"), release("d2", "p_1", "app-pr-2"), release("d3", "p_2", "other-pr-1")],
            ledger: [],
            projects: [await project("p_1", RIGHT), await project("p_2", OTHER)],
        };
    };

    const wrongGuesses = async (context: MutationCtx, scriptName: string, count: number): Promise<void> => {
        for (let index = 0; index < count; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- one guess after another, each spending the budget the last one left
            await expect(verifyPreviewPassword.handler(context, { password: `wrong-${String(index)}`, scriptName })).resolves.toStrictEqual({ ok: false });
        }
    };

    it("still accepts the right password with one wrong guess left in the budget", async () => {
        const context = mutationCtx(await world());

        await wrongGuesses(context, "app-pr-1", 29);

        await expect(verifyPreviewPassword.handler(context, { password: RIGHT, scriptName: "app-pr-1" })).resolves.toStrictEqual({ ok: true });
    });

    /** The budget is the project's, so no number of client addresses or isolates adds to it. */
    it("refuses to check even the right password once the project's budget is spent", async () => {
        const context = mutationCtx(await world());

        await wrongGuesses(context, "app-pr-1", 30);

        const refused = await verifyPreviewPassword.handler(context, { password: RIGHT, scriptName: "app-pr-1" });

        expect(refused.ok).toBe(false);
        expect(refused.retryAfter).toBeGreaterThan(0);
    });

    /** Every preview of a project shares one password, so spreading guesses across them buys nothing. */
    it("shares the budget across every preview of one project", async () => {
        const context = mutationCtx(await world());

        await wrongGuesses(context, "app-pr-1", 30);

        await expect(verifyPreviewPassword.handler(context, { password: RIGHT, scriptName: "app-pr-2" })).resolves.toMatchObject({ ok: false });
    });

    it("leaves another project's budget untouched", async () => {
        const context = mutationCtx(await world());

        await wrongGuesses(context, "app-pr-1", 30);

        await expect(verifyPreviewPassword.handler(context, { password: OTHER, scriptName: "other-pr-1" })).resolves.toStrictEqual({ ok: true });
    });

    /** The owner's way out: the guesses that spent the budget were against the old password. */
    it("restores the budget when the owner sets a new password", async () => {
        const context = mutationCtx(await world());

        await wrongGuesses(context, "app-pr-1", 30);
        await setPreviewProtection.handler(context, { id: "p_1" as Id<"projects">, organizationId: "org_1" as Id<"organizations">, password: NEXT });

        await expect(verifyPreviewPassword.handler(context, { password: NEXT, scriptName: "app-pr-1" })).resolves.toStrictEqual({ ok: true });
    });

    /** Colleagues opening a shared link must not lock each other out. */
    it("does not spend the budget on right passwords", async () => {
        const context = mutationCtx(await world());

        for (let index = 0; index < 40; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- sequential logins against one shared budget
            await expect(verifyPreviewPassword.handler(context, { password: RIGHT, scriptName: "app-pr-1" })).resolves.toStrictEqual({ ok: true });
        }
    });
});
