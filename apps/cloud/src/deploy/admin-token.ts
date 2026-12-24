/**
 * Deployment admin-token at-rest encryption. The
 * platform mints a per-deployment admin token — the bearer the hosted-studio
 * admin proxy and the cron/queue fan-out present to a tenant Worker's
 * `/_lunora/*`. It used to be stored in plaintext in the control-plane D1, so a
 * database leak handed over every tenant. It is now sealed with the same
 * AES-256-GCM master key (`SECRET_ENCRYPTION_KEY`) as tenant secrets before
 * storage; only ciphertext + a per-token IV reach the database.
 *
 * The ciphertext is bound to the deployment row it belongs to
 * ({@link adminTokenAad}). Every path that unseals it sends the plaintext to that
 * row's own tenant, so a ciphertext that opened on any other row would hand its
 * token to whoever controls that row.
 *
 * A plaintext fallback is kept for local dev where no master key is configured
 * (the same posture the tenant-secret path takes — encryption engages the moment
 * a key is present). Pure over the key, so both the edge (router) and the
 * scheduled Worker (fan-out) share one seal/resolve implementation.
 */
import { decryptSecret, encryptSecret } from "../secrets/crypto";

/**
 * The `adminTokenCipherVersion` of a token sealed with {@link adminTokenAad}. A
 * row without one was sealed before the binding; `resealLegacyAdminTokens`
 * rewrites those, and until it has, they still open without it.
 */
export const ADMIN_TOKEN_CIPHER_VERSION = 2 as const;

/** The admin-token fields stored on a deployment row — sealed when a key is configured, else plaintext. */
export interface StoredAdminToken {
    /** Plaintext fallback — only written when no `SECRET_ENCRYPTION_KEY` is set (dev). */
    adminToken?: string;
    /** Base64 AES-256-GCM ciphertext of the admin token. */
    adminTokenCiphertext?: string;
    /** {@link ADMIN_TOKEN_CIPHER_VERSION} once the ciphertext is bound to its row. `.global()` rows answer SQL NULL when unset. */
    adminTokenCipherVersion?: null | number;
    /** Base64 IV for {@link adminTokenCiphertext}. */
    adminTokenIv?: string;
}

/** The deployment row an admin token belongs to — read off that row, never off a request. */
export interface AdminTokenOwner {
    deploymentId: string;
    organizationId: string;
}

/** The additional data an admin-token ciphertext is bound to. */
export const adminTokenAad = (owner: AdminTokenOwner): string => ["deployment-admin-token", owner.organizationId, owner.deploymentId].join("\0");

/**
 * Seal a freshly-minted admin token for the deployment `owner`: encrypted fields
 * when a master key is present, the plaintext field otherwise.
 */
export const sealAdminToken = async (token: string, owner: AdminTokenOwner, keyHex?: string): Promise<StoredAdminToken> => {
    if (!keyHex) {
        return { adminToken: token };
    }

    const { ciphertext, iv } = await encryptSecret(keyHex, token, adminTokenAad(owner));

    return { adminTokenCiphertext: ciphertext, adminTokenCipherVersion: ADMIN_TOKEN_CIPHER_VERSION, adminTokenIv: iv };
};

/** WebCrypto's error for a ciphertext that does not authenticate (wrong key, wrong row, or tampered). */
const isAuthenticationFailure = (error: unknown): boolean => error instanceof Error && error.name === "OperationError";

/**
 * Recover the plaintext admin token of `owner`'s row. Answers `undefined` — the
 * callers' "no usable token" — when the row is sealed but no key is available,
 * or when its ciphertext does not open for this row: one such row must not stop
 * the cron or queue fan-out for every other tenant, and its ciphertext is never
 * passed off as the token.
 */
export const resolveAdminToken = async (row: StoredAdminToken, owner: AdminTokenOwner, keyHex?: string): Promise<string | undefined> => {
    if (row.adminTokenCiphertext && row.adminTokenIv) {
        if (!keyHex) {
            return undefined;
        }

        try {
            return await decryptSecret(
                keyHex,
                { ciphertext: row.adminTokenCiphertext, iv: row.adminTokenIv },
                row.adminTokenCipherVersion === ADMIN_TOKEN_CIPHER_VERSION ? adminTokenAad(owner) : undefined,
            );
        } catch (error) {
            if (isAuthenticationFailure(error)) {
                return undefined;
            }

            throw error;
        }
    }

    return row.adminToken;
};

/**
 * The admin-token fields of a stored deployment row, and nothing else of it. One
 * projection for every query that hands a sealed token to the edge: one that
 * dropped the version would make a bound token unreadable on that path.
 */
export const storedAdminTokenOf = (row: {
    adminToken?: null | string;
    adminTokenCiphertext?: null | string;
    adminTokenCipherVersion?: null | number;
    adminTokenIv?: null | string;
}): StoredAdminToken => {
    return {
        ...(row.adminToken ? { adminToken: row.adminToken } : {}),
        ...(row.adminTokenCiphertext && row.adminTokenIv
            ? {
                  adminTokenCiphertext: row.adminTokenCiphertext,
                  adminTokenIv: row.adminTokenIv,
                  ...(row.adminTokenCipherVersion == null ? {} : { adminTokenCipherVersion: row.adminTokenCipherVersion }),
              }
            : {}),
    };
};
