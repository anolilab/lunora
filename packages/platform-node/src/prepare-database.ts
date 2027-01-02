import { claimRuntime, refuseOtherRuntime } from "./claim-runtime";
import type { SqliteDatabase } from "./drivers/sqlite-types";

/**
 * How many 4 KiB pages the WAL collects before a commit copies them into the database file and waits for the drive, against
 * SQLite's 1,000. The commit that does it stalls the shard, so a busy one gains about a quarter more writes. A shard that has
 * written that much keeps a WAL of up to 16 MiB beside its file until it closes.
 */
const CHECKPOINT_PAGES = 4000;

/**
 * Claim `database` for this runtime and put it in WAL mode.
 *
 * `synchronous` is stated because each SQLite build has its own default, and `bun:sqlite`'s differs between macOS and Linux.
 * `NORMAL` means a committed write survives this process crashing, and the last ones before a power cut or a kernel crash can be
 * lost, without corrupting the file. SQLite refuses to change it inside a transaction, so a connection handed over in one keeps
 * what it has.
 *
 * The claim is written once the file is in WAL mode. Written before, in the journal a new file starts with, it waits for the
 * drive twice more, and the whole process with it: every shard opened for the first time held up all the others. A file to be
 * refused is refused first, so it is not switched either.
 */
const prepareDatabase = (database: SqliteDatabase): void => {
    refuseOtherRuntime(database);
    database.pragma("journal_mode = WAL");
    database.pragma(`wal_autocheckpoint = ${String(CHECKPOINT_PAGES)}`);

    if (!database.inTransaction) {
        database.pragma("synchronous = NORMAL");
    }

    claimRuntime(database);
};

export default prepareDatabase;
