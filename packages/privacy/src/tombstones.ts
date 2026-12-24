/**
 * Tombstones for restores (plan 468, WS J). A backup taken before an erasure still
 * holds the erased subject's rows. When that backup is restored, the subject has to
 * be erased again. A tombstone records that an erasure happened, keyed by an HMAC of
 * the subject id, so the tombstone table holds no raw identifier and a leaked table
 * cannot be matched against a list of guessed ids without the secret.
 */
import { createHmac } from "node:crypto";

import { LunoraError } from "@lunora/errors";

/**
 * The tombstone key for a subject: HMAC-SHA256 of the id under the app's secret, as
 * lowercase hex. `node:crypto` is available to every Lunora app, because the scaffold
 * sets `nodejs_compat`.
 */
const tombstoneKeyOf = (subjectId: string, secret: string): string => {
    // An empty id would key one tombstone that matches every empty id.
    if (subjectId.trim() === "") {
        throw new LunoraError("BAD_REQUEST", "A tombstone needs a non-empty subject id.");
    }

    return createHmac("sha256", secret).update(subjectId).digest("hex");
};

/**
 * The storage the tombstones need. Keep it outside the database a restore rolls back: a tombstone
 * restored away with the data it guards would let the restore bring the erased subject back.
 */
interface TombstonePort {
    /**
     * Record that the subject was erased at this time. Must be an upsert keyed by `key` that keeps the later of the stored and
     * the given time: an erasure writes its tombstone before it deletes and again when it completes, a retried step writes it
     * once more, and a second erasure of a returning subject moves it forward. A second row for one key must not appear.
     */
    readonly add: (key: string, erasedAt: Date) => Promise<void>;
    /** When one key's subject was last erased, or `undefined` when the key is not on record. Answers without listing every tombstone. */
    readonly erasedAt: (key: string) => Promise<Date | undefined>;
    /** Every tombstone on record, keyed by tombstone key, with the time its subject was last erased. */
    readonly list: () => Promise<ReadonlyMap<string, Date>>;
}

/** Whether a tombstone's time is at or after `at`. A tie counts as erased: the safe side for both an export and a restore. */
const erasedSince = (erasedAt: Date | undefined, at: Date): boolean => erasedAt !== undefined && erasedAt.getTime() >= at.getTime();

/**
 * The subject ids in a restored backup that were erased after it was taken, so they must be erased again. A subject erased at
 * the backup's time or later counts: the backup may hold rows that erasure removed. A subject erased only before the backup was
 * taken is left alone: the rows the backup holds for them were created after the erasure, by a subject who came back under the
 * same id.
 */
const subjectsToReerase = async (
    restoredSubjectIds: ReadonlyArray<string>,
    tombstones: TombstonePort,
    secret: string,
    backupTakenAt: Date,
): Promise<ReadonlyArray<string>> => {
    const erased = await tombstones.list();

    return [...new Set(restoredSubjectIds)].filter((subjectId) => erasedSince(erased.get(tombstoneKeyOf(subjectId, secret)), backupTakenAt));
};

export { erasedSince, subjectsToReerase, tombstoneKeyOf };
export type { TombstonePort };
