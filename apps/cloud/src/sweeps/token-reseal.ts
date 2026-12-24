/**
 * Re-seals deployment admin tokens and connected Cloudflare-account tokens that
 * were sealed before their ciphertext was bound to its row (`adminTokenAad`,
 * `accountTokenAad`). Until a row is rewritten its token still opens unbound,
 * so this sweep is what lets that fallback be deleted.
 *
 * Transitional: once it reports `remaining: 0`, `failed: 0` and no `truncated`
 * for both tables on every cell, remove it together with the unbound branch of
 * `resolveAdminToken` and `unsealAccount`. A `failed` row may only be waiting
 * for the right key, so it is resolved (re-keyed or replaced) before that.
 */
import type { CloudflareAccountRow } from "../cloudflare-accounts/store";
import { sealAccountToken, unsealAccount } from "../cloudflare-accounts/store";
import type { ControlPlaneStore } from "../d1-store";
import type { StoredAdminToken } from "../deploy/admin-token";
import { resolveAdminToken, sealAdminToken } from "../deploy/admin-token";
import type { EncryptedSecret } from "../secrets/crypto";
import { decryptSecret, isAuthenticationFailure } from "../secrets/crypto";
import { drainTable } from "../store";

/** Rows rewritten per table per tick, so one hourly run stays well inside a scheduled invocation's CPU budget. */
export const MAX_RESEALS_PER_TICK = 200;

/** What one table's pass did. */
export interface ResealCounts {
    /** Rows whose ciphertext did not open with the master key: left untouched for an operator. */
    failed: number;
    /** Unbound rows this pass did not reach, or lost to a concurrent write: the next pass takes them. */
    remaining: number;
    resealed: number;
    /** The read stopped at the drain's page cap, so the counts cover only part of the table. */
    truncated?: true;
}

export interface TokenResealResult {
    cloudflareAccounts: ResealCounts;
    deployments: ResealCounts;
}

type DeploymentTokenRow = StoredAdminToken & { _id: string; organizationId: string };

/** What re-sealing one row came to: written, left for the next pass (lost a race), or not openable with the master key. */
type Outcome = "left" | "resealed" | "unreadable";

/**
 * Open a token sealed before the binding, or answer `undefined` when the master
 * key does not open it. Every other error (a malformed key, say) throws, so it
 * is never counted as a row no key opens.
 */
const openUnbound = async (encryptionKey: string, sealed: EncryptedSecret): Promise<string | undefined> => {
    try {
        return await decryptSecret(encryptionKey, sealed);
    } catch (error) {
        if (isAuthenticationFailure(error)) {
            return undefined;
        }

        throw error;
    }
};

/**
 * Re-seal `rows` until `limit` writes. Only a row the master key cannot open
 * counts as `failed`, and neither that nor any other miss counts against
 * `limit`, or a run of such rows at the head of the table would stop every pass
 * before a readable one. A row that threw (a D1 error, a read-back mismatch) is
 * left in `remaining` for the next pass.
 */
const resealEach = async <Row>(rows: ReadonlyArray<Row>, limit: number, reseal: (row: Row) => Promise<Outcome>): Promise<ResealCounts> => {
    let failed = 0;
    let resealed = 0;

    for (const row of rows) {
        if (resealed >= limit) {
            break;
        }

        // eslint-disable-next-line no-await-in-loop -- sequential on purpose: bounded writes per tick, one D1 write at a time
        const outcome = await reseal(row).catch((): Outcome => "left");

        if (outcome === "resealed") {
            resealed += 1;
        } else if (outcome === "unreadable") {
            failed += 1;
        }
    }

    return { failed, remaining: rows.length - failed - resealed, resealed };
};

/** `counts`, marked when the read behind them stopped at the drain's page cap. */
const flagged = (counts: ResealCounts, truncated: boolean): ResealCounts => (truncated ? { ...counts, truncated } : counts);

const resealDeployments = async (store: ControlPlaneStore, encryptionKey: string, limit: number): Promise<ResealCounts> => {
    let truncated = false;
    const unversioned = await drainTable<DeploymentTokenRow>(store, "deployments", { where: { adminTokenCipherVersion: null } }, () => {
        truncated = true;
    });
    const rows = unversioned.filter((row): row is DeploymentTokenRow & { adminTokenCiphertext: string; adminTokenIv: string } =>
        Boolean(row.adminTokenCiphertext && row.adminTokenIv),
    );

    const counts = await resealEach(rows, limit, async (row) => {
        const owner = { deploymentId: row._id, organizationId: row.organizationId };
        const token = await openUnbound(encryptionKey, { ciphertext: row.adminTokenCiphertext, iv: row.adminTokenIv });

        if (token === undefined) {
            return "unreadable";
        }

        const sealed = await sealAdminToken(token, owner, encryptionKey);

        // Read back through the path every sink uses before anything is overwritten.
        if ((await resolveAdminToken({ ...sealed, ...owner }, encryptionKey)) !== token) {
            throw new Error("re-sealed admin token did not read back");
        }

        // Only while the row still holds the ciphertext this pass read.
        const { applied } = await store.patchIf("deployments", row._id, {
            patch: { ...sealed },
            where: { adminTokenCiphertext: row.adminTokenCiphertext, adminTokenCipherVersion: null },
        });

        return applied ? "resealed" : "left";
    });

    return flagged(counts, truncated);
};

const resealAccounts = async (store: ControlPlaneStore, encryptionKey: string, limit: number): Promise<ResealCounts> => {
    let truncated = false;
    const rows = await drainTable<CloudflareAccountRow>(store, "cloudflareAccounts", { where: { cipherVersion: null } }, () => {
        truncated = true;
    });

    const counts = await resealEach(rows, limit, async (row) => {
        const token = await openUnbound(encryptionKey, { ciphertext: row.ciphertext, iv: row.iv });

        if (token === undefined) {
            return "unreadable";
        }

        const sealed = await sealAccountToken(encryptionKey, row, token);
        const { apiToken } = await unsealAccount({ ...row, ...sealed }, encryptionKey);

        if (apiToken !== token) {
            throw new Error("re-sealed account token did not read back");
        }

        const { applied } = await store.patchIf("cloudflareAccounts", row._id, {
            patch: { ...sealed },
            where: { cipherVersion: null, ciphertext: row.ciphertext },
        });

        return applied ? "resealed" : "left";
    });

    return flagged(counts, truncated);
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
