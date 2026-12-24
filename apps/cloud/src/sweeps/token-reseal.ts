/**
 * Re-seals deployment admin tokens and connected Cloudflare-account tokens that
 * were sealed before their ciphertext was bound to its row (`adminTokenAad`,
 * `accountTokenAad`). Until a row is rewritten its token still opens unbound,
 * so this sweep is what lets that fallback be deleted.
 *
 * Transitional: once it reports `remaining: 0` for both tables on every cell,
 * remove it together with the unbound branch of `resolveAdminToken` and
 * `unsealAccount`.
 */
import type { CloudflareAccountRow } from "../cloudflare-accounts/store";
import { ACCOUNT_TOKEN_CIPHER_VERSION, sealAccountToken, unsealAccount } from "../cloudflare-accounts/store";
import type { ControlPlaneStore } from "../d1-store";
import type { StoredAdminToken } from "../deploy/admin-token";
import { resolveAdminToken, sealAdminToken } from "../deploy/admin-token";
import { decryptSecret } from "../secrets/crypto";
import { drainTable } from "../store";

/** Rows rewritten per table per tick, so one hourly run stays well inside a scheduled invocation's CPU budget. */
export const MAX_RESEALS_PER_TICK = 200;

/** What one table's pass did. `remaining` counts unbound rows still left after it. */
export interface ResealCounts {
    /** Rows whose ciphertext did not open with the master key: left untouched for an operator. */
    failed: number;
    remaining: number;
    resealed: number;
}

export interface TokenResealResult {
    cloudflareAccounts: ResealCounts;
    deployments: ResealCounts;
}

type DeploymentTokenRow = StoredAdminToken & { _id: string; organizationId: string };

/**
 * Rewrite up to `limit` of `rows` through `reseal`, which answers whether the
 * row was written. A row it throws on is counted as failed and never written.
 */
const resealEach = async <Row>(rows: ReadonlyArray<Row>, limit: number, reseal: (row: Row) => Promise<boolean>): Promise<ResealCounts> => {
    let failed = 0;
    let resealed = 0;

    for (const row of rows.slice(0, limit)) {
        try {
            // eslint-disable-next-line no-await-in-loop -- sequential on purpose: bounded work per tick, one D1 write at a time
            if (await reseal(row)) {
                resealed += 1;
            }
        } catch {
            failed += 1;
        }
    }

    return { failed, remaining: rows.length - resealed, resealed };
};

const resealDeployments = async (store: ControlPlaneStore, encryptionKey: string, limit: number): Promise<ResealCounts> => {
    const unversioned = await drainTable<DeploymentTokenRow>(store, "deployments", { where: { adminTokenCipherVersion: null } });
    const rows = unversioned.filter((row) => row.adminTokenCiphertext && row.adminTokenIv);

    return resealEach(rows, limit, async (row) => {
        const owner = { deploymentId: row._id, organizationId: row.organizationId };
        const token = await decryptSecret(encryptionKey, { ciphertext: row.adminTokenCiphertext as string, iv: row.adminTokenIv as string });
        const sealed = await sealAdminToken(token, owner, encryptionKey);

        // Read back through the path every sink uses before anything is overwritten.
        if ((await resolveAdminToken(sealed, owner, encryptionKey)) !== token) {
            throw new Error("re-sealed admin token did not read back");
        }

        // Only while the row still holds the ciphertext this pass read.
        const { applied } = await store.patchIf("deployments", row._id, {
            patch: { ...sealed },
            where: { adminTokenCiphertext: row.adminTokenCiphertext, adminTokenCipherVersion: null },
        });

        return applied;
    });
};

const resealAccounts = async (store: ControlPlaneStore, encryptionKey: string, limit: number): Promise<ResealCounts> => {
    const rows = await drainTable<CloudflareAccountRow>(store, "cloudflareAccounts", { where: { cipherVersion: null } });

    return resealEach(rows, limit, async (row) => {
        const token = await decryptSecret(encryptionKey, { ciphertext: row.ciphertext, iv: row.iv });
        const sealed = await sealAccountToken(encryptionKey, row, token);
        const bound = { ...row, ...sealed, cipherVersion: ACCOUNT_TOKEN_CIPHER_VERSION };

        const { apiToken } = await unsealAccount(bound, encryptionKey);

        if (apiToken !== token) {
            throw new Error("re-sealed account token did not read back");
        }

        const { applied } = await store.patchIf("cloudflareAccounts", row._id, {
            patch: { cipherVersion: ACCOUNT_TOKEN_CIPHER_VERSION, ciphertext: sealed.ciphertext, iv: sealed.iv },
            where: { cipherVersion: null, ciphertext: row.ciphertext },
        });

        return applied;
    });
};

/** One pass over both tables; `undefined` without a master key, which could open nothing. */
export const resealLegacyTokens = async (
    store: ControlPlaneStore,
    encryptionKey: string | undefined,
    limit: number = MAX_RESEALS_PER_TICK,
): Promise<TokenResealResult | undefined> => {
    if (!encryptionKey) {
        return undefined;
    }

    return {
        cloudflareAccounts: await resealAccounts(store, encryptionKey, limit),
        deployments: await resealDeployments(store, encryptionKey, limit),
    };
};
