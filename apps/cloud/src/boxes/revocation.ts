/** The `boxes` columns that say whether a box is revoked. `.global()` rows answer SQL NULL for an unset column. */
export interface RevocableBox {
    revokedAt?: null | number;
    status: string;
}

/**
 * `revokedAt` is the authority, not `status`: a session's status write can land after a revoke
 * it read before, and the store has no conditional patch to stop it. The write never touches
 * `revokedAt`, so it still says the box is revoked.
 */
export const isRevoked = (box: RevocableBox): boolean => box.status === "revoked" || box.revokedAt != null;
