import { describe, expect, it } from "vitest";

import { ACCOUNT_TOKEN_CIPHER_VERSION, unsealAccount } from "../src/cloudflare-accounts/store";
import type { StoredAdminToken } from "../src/deploy/admin-token";
import { ADMIN_TOKEN_CIPHER_VERSION, resolveAdminToken, sealAdminToken } from "../src/deploy/admin-token";
import { encryptSecret } from "../src/secrets/crypto";
import { resealLegacyTokens } from "../src/sweeps/token-reseal";
import { memoryStore } from "./support/memory-store";

const KEY = "44".repeat(32);
const OTHER_KEY = "55".repeat(32);
const ACCOUNT = "a".repeat(32);

/** A token sealed the way rows were before the binding: no additional data, no version. */
const legacy = async (token: string, key = KEY): Promise<StoredAdminToken> => {
    const sealed = await encryptSecret(key, token);

    return { adminTokenCiphertext: sealed.ciphertext, adminTokenIv: sealed.iv };
};

const deployment = (id: string, token: StoredAdminToken) => {
    return { _id: id, ...token, organizationId: "org_1", status: "superseded" };
};

const account = async (token: string) => {
    const sealed = await encryptSecret(KEY, token);

    return { _id: "cfa_1", accountId: ACCOUNT, ciphertext: sealed.ciphertext, iv: sealed.iv, organizationId: "org_1" };
};

describe(resealLegacyTokens, () => {
    it("rewrites a deployment's unbound admin token bound to its own row", async () => {
        const store = memoryStore({ deployments: [deployment("dep_1", await legacy("tok-1"))] });

        await expect(resealLegacyTokens(store, KEY)).resolves.toMatchObject({ deployments: { failed: 0, remaining: 0, resealed: 1 } });

        const row = store.tables["deployments"]?.[0] as StoredAdminToken;

        expect(row.adminTokenCipherVersion).toBe(ADMIN_TOKEN_CIPHER_VERSION);
        await expect(resolveAdminToken({ ...row, deploymentId: "dep_1", organizationId: "org_1" }, KEY)).resolves.toBe("tok-1");
        await expect(resolveAdminToken({ ...row, deploymentId: "dep_2", organizationId: "org_1" }, KEY)).resolves.toBeUndefined();
    });

    it("rewrites a connected account's unbound token bound to its organization and account", async () => {
        const store = memoryStore({ cloudflareAccounts: [await account("cf-token")] });

        await expect(resealLegacyTokens(store, KEY)).resolves.toMatchObject({ cloudflareAccounts: { failed: 0, remaining: 0, resealed: 1 } });

        const row = store.tables["cloudflareAccounts"]?.[0] as Parameters<typeof unsealAccount>[0];

        expect(row.cipherVersion).toBe(ACCOUNT_TOKEN_CIPHER_VERSION);
        await expect(unsealAccount(row, KEY)).resolves.toMatchObject({ apiToken: "cf-token" });
        await expect(unsealAccount({ ...row, organizationId: "org_2" }, KEY)).rejects.toThrow(Error);
    });

    it("leaves bound rows, plaintext dev rows and rows without a token alone", async () => {
        const bound = await sealAdminToken("tok-bound", { deploymentId: "dep_1", organizationId: "org_1" }, KEY);
        const rows = [deployment("dep_1", bound), deployment("dep_2", { adminToken: "dev-token" }), deployment("dep_3", {})];
        const store = memoryStore({ deployments: rows });

        await expect(resealLegacyTokens(store, KEY)).resolves.toMatchObject({ deployments: { failed: 0, remaining: 0, resealed: 0 } });
        expect(store.tables["deployments"]).toStrictEqual(rows);
    });

    it("never writes a row whose ciphertext does not open, and counts it", async () => {
        const unreadable = deployment("dep_1", await legacy("tok-1", OTHER_KEY));
        const store = memoryStore({ deployments: [unreadable, deployment("dep_2", await legacy("tok-2"))] });

        await expect(resealLegacyTokens(store, KEY)).resolves.toMatchObject({ deployments: { failed: 1, remaining: 0, resealed: 1 } });
        expect(store.tables["deployments"]?.[0]).toStrictEqual(unreadable);
    });

    it("counts a row whose write failed as remaining, not as one no key opens", async () => {
        const store = memoryStore({ deployments: [deployment("dep_1", await legacy("tok-1"))] });

        store.patchIf = async () => {
            throw new Error("D1_ERROR: network connection lost");
        };

        await expect(resealLegacyTokens(store, KEY)).resolves.toMatchObject({ deployments: { failed: 0, remaining: 1, resealed: 0 } });
    });

    it("counts every row as remaining under a malformed master key", async () => {
        const store = memoryStore({ deployments: [deployment("dep_1", await legacy("tok-1"))] });

        await expect(resealLegacyTokens(store, "zz")).resolves.toMatchObject({ deployments: { failed: 0, remaining: 1, resealed: 0 } });
    });

    it("does not let unreadable rows use up the limit", async () => {
        const store = memoryStore({ deployments: [deployment("dep_1", await legacy("tok-1", OTHER_KEY)), deployment("dep_2", await legacy("tok-2"))] });

        await expect(resealLegacyTokens(store, KEY, 1)).resolves.toMatchObject({ deployments: { failed: 1, remaining: 0, resealed: 1 } });
    });

    it("says when its read stopped at the page cap", async () => {
        const store = memoryStore();

        // A table that never reports its last page.
        store.findMany = async () => {
            return { continueCursor: "next", isDone: false, page: [] };
        };

        await expect(resealLegacyTokens(store, KEY)).resolves.toMatchObject({ deployments: { truncated: true } });
    });

    it("loses to a token written between its read and its write", async () => {
        const store = memoryStore({ deployments: [deployment("dep_1", await legacy("tok-old"))] });
        const rotated = await sealAdminToken("tok-new", { deploymentId: "dep_1", organizationId: "org_1" }, KEY);
        const { findMany } = store;

        // Answers what was read, then rotates the stored row, as a deploy landing mid-pass would.
        store.findMany = async (table, args) => {
            const result = await findMany(table, args);
            const page = result.page.map((row) => {
                return { ...(row as object) };
            });

            if (table === "deployments") {
                Object.assign(store.tables["deployments"]?.[0] ?? {}, rotated);
            }

            return { ...result, page };
        };

        await expect(resealLegacyTokens(store, KEY)).resolves.toMatchObject({ deployments: { resealed: 0 } });
        await expect(
            resolveAdminToken({ ...(store.tables["deployments"]?.[0] as StoredAdminToken), deploymentId: "dep_1", organizationId: "org_1" }, KEY),
        ).resolves.toBe("tok-new");
    });

    it("rewrites at most `limit` rows a pass and reports the rest", async () => {
        const store = memoryStore({ deployments: [deployment("dep_1", await legacy("tok-1")), deployment("dep_2", await legacy("tok-2"))] });

        await expect(resealLegacyTokens(store, KEY, 1)).resolves.toMatchObject({ deployments: { remaining: 1, resealed: 1 } });
        await expect(resealLegacyTokens(store, KEY, 1)).resolves.toMatchObject({ deployments: { remaining: 0, resealed: 1 } });
    });

    it("does nothing without a master key", async () => {
        const rows = [deployment("dep_1", await legacy("tok-1"))];
        const store = memoryStore({ deployments: rows });

        await expect(resealLegacyTokens(store, undefined)).resolves.toBeUndefined();
        expect(store.tables["deployments"]).toStrictEqual(rows);
    });
});
