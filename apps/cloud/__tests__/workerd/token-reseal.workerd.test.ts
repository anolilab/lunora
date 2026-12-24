/**
 * The cipher-version columns and the token re-seal against the real
 * control-plane D1 in workerd. The node suite runs the sweep over a store double
 * that models SQL NULL as plain equality; this is where `where: { col: null }`
 * has to compile to `IS NULL`, the compare-and-set has to apply with a NULL
 * guard, and a table that predates the columns has to gain them.
 */
import type { D1CtxDbOptions } from "@lunora/d1";
import { runD1GlobalTableMigrations } from "@lunora/d1";
import { bindTableFacade } from "@lunora/server";
import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";

import type { MutationCtx } from "../../lunora/_generated/server";
import { attachAdminToken } from "../../lunora/deployments";
import schema from "../../lunora/schema";
import { unsealAccount } from "../../src/cloudflare-accounts/store";
import { buildExec, controlPlaneDatabase } from "../../src/d1-store";
import type { StoredAdminToken } from "../../src/deploy/admin-token";
import { resolveAdminToken, sealAdminToken } from "../../src/deploy/admin-token";
import { hashDeployKey } from "../../src/deploy/keys";
import { encryptSecret } from "../../src/secrets/crypto";
import { resealLegacyTokens } from "../../src/sweeps/token-reseal";

const KEY = "0f".repeat(32);
const database = controlPlaneDatabase(env.DB);

type Fn = { handler: (ctx: unknown, args: Record<string, unknown>) => Promise<unknown> };

/** A function context over the real store, as the deploy edge calls it: no session, a deploy key in the arguments. */
const context = (): MutationCtx => {
    const facades = database as unknown as Record<string, ReturnType<typeof bindTableFacade>>;

    for (const table of Object.keys((schema as unknown as { tables: Record<string, unknown> }).tables)) {
        facades[table] = bindTableFacade(database as never, table);
    }

    return {
        auth: { getIdentity: async () => null, userId: null },
        db: database,
        now: Date.now(),
        rateLimiter: {
            limit: async () => {
                return { ok: true };
            },
        },
    } as unknown as MutationCtx;
};

const organization = async (): Promise<string> => {
    const now = Date.now();
    const cellId = (await database.insert("cells", {
        cloudflareAccountId: "acc",
        createdAt: now,
        dispatchNamespacePrefix: "ns",
        name: `cell-${crypto.randomUUID()}`,
        status: "active",
    })) as string;

    return (await database.insert("organizations", { cellId, createdAt: now, name: "Org", plan: "free", slug: `org-${crypto.randomUUID()}` })) as string;
};

const deploymentRow = async (organizationId: string, fields: Record<string, unknown>): Promise<string> => {
    const now = Date.now();
    const projectId = (await database.insert("projects", { createdAt: now, name: "p", organizationId, slug: `p-${crypto.randomUUID()}` })) as string;

    return (await database.insert("deployments", {
        createdAt: now,
        createdBy: "usr_1",
        kind: "production",
        organizationId,
        projectId,
        scriptName: `s-${crypto.randomUUID()}`,
        updatedAt: now,
        ...fields,
    })) as string;
};

/** The column names `table` has on disk. */
const columnsOf = async (table: string): Promise<string[]> => {
    const { results } = await env.DB.prepare(`SELECT name FROM pragma_table_info('${table}')`).bind().all<{ name: string }>();

    return results.map((row) => row.name);
};

describe("token cipher versions on the control-plane D1", () => {
    beforeAll(async () => {
        await runD1GlobalTableMigrations(buildExec(env.DB), schema as unknown as D1CtxDbOptions["schema"]);
        // The tables as they stand on a control plane provisioned before the columns existed. Nothing
        // re-provisions them here: the store's own first touch has to, as the deployed Worker's does.
        await env.DB.prepare(`ALTER TABLE "deployments" DROP COLUMN "adminTokenCipherVersion"`).bind().run();
        await env.DB.prepare(`ALTER TABLE "cloudflareAccounts" DROP COLUMN "cipherVersion"`).bind().run();
    });

    it("starts from tables without the columns, which the store adds on first use", async () => {
        await expect(columnsOf("deployments")).resolves.not.toContain("adminTokenCipherVersion");
        await expect(columnsOf("cloudflareAccounts")).resolves.not.toContain("cipherVersion");

        await database.findMany("deployments", { limit: 1, where: {} });

        await expect(columnsOf("deployments")).resolves.toContain("adminTokenCipherVersion");
        await expect(columnsOf("cloudflareAccounts")).resolves.toContain("cipherVersion");
    });

    it("re-seals a legacy admin token bound to its row, and leaves a bound one alone", async () => {
        const organizationId = await organization();
        const legacy = await encryptSecret(KEY, "tok-legacy");
        const legacyId = await deploymentRow(organizationId, { adminTokenCiphertext: legacy.ciphertext, adminTokenIv: legacy.iv, status: "live" });
        const boundId = await deploymentRow(organizationId, { status: "superseded" });
        const bound = await sealAdminToken("tok-bound", { deploymentId: boundId, organizationId }, KEY);

        await database.patch("deployments", boundId, { ...bound });

        const result = await resealLegacyTokens(database, KEY);

        expect(result?.deployments).toMatchObject({ failed: 0, remaining: 0 });
        expect(result?.deployments.resealed).toBeGreaterThanOrEqual(1);

        const resealed = (await database.get("deployments", legacyId)) as StoredAdminToken;

        expect(resealed.adminTokenCipherVersion).toBe(2);
        await expect(resolveAdminToken({ ...resealed, deploymentId: legacyId, organizationId }, KEY)).resolves.toBe("tok-legacy");
        await expect(resolveAdminToken({ ...resealed, deploymentId: boundId, organizationId }, KEY)).resolves.toBeUndefined();
        await expect(database.get("deployments", boundId)).resolves.toMatchObject(bound);
    });

    it("re-seals a legacy account token bound to its organization and account", async () => {
        const organizationId = await organization();
        const legacy = await encryptSecret(KEY, "cf-token");
        const now = Date.now();
        const row = {
            accountId: "a".repeat(32),
            cellId: "cell",
            ciphertext: legacy.ciphertext,
            createdAt: now,
            createdBy: "usr_1",
            iv: legacy.iv,
            label: "prod",
            organizationId,
            permissions: [],
            updatedAt: now,
            verifiedAt: now,
            workersSubdomain: "acme",
        };
        const id = (await database.insert("cloudflareAccounts", row)) as string;

        await resealLegacyTokens(database, KEY);

        const resealed = (await database.get("cloudflareAccounts", id)) as Parameters<typeof unsealAccount>[0];

        expect(resealed.cipherVersion).toBe(2);
        await expect(unsealAccount(resealed, KEY)).resolves.toMatchObject({ apiToken: "cf-token" });
    });

    it("stores an attached token with its cipher version", async () => {
        const organizationId = await organization();

        const deployKey = `production:${organizationId}|${"0".repeat(48)}`;

        await database.insert("deployKeys", {
            createdAt: Date.now(),
            hashedKey: await hashDeployKey(deployKey),
            name: "ci",
            organizationId,
            type: "production",
        });

        const id = await deploymentRow(organizationId, { status: "queued" });
        const sealed = await sealAdminToken("tok-new", { deploymentId: id, organizationId }, KEY);

        await (attachAdminToken as unknown as Fn).handler(context(), { ...sealed, deployKey, id, organizationId });

        const row = (await database.get("deployments", id)) as StoredAdminToken;

        expect(row.adminTokenCipherVersion).toBe(2);
        await expect(resolveAdminToken({ ...row, deploymentId: id, organizationId }, KEY)).resolves.toBe("tok-new");
    });
});
