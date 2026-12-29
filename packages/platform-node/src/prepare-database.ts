import claimRuntime from "./claim-runtime";
import type { SqliteDatabase } from "./drivers/sqlite-types";

/**
 * Claim `database` for this runtime and put it in WAL mode.
 *
 * `synchronous` is stated because each SQLite build has its own default, and `bun:sqlite`'s differs between macOS and Linux.
 * `NORMAL` means a committed write survives this process crashing, and the last ones before a power cut or a kernel crash can be
 * lost, without corrupting the file. SQLite refuses to change it inside a transaction, so a connection handed over in one keeps
 * what it has.
 */
const prepareDatabase = (database: SqliteDatabase): void => {
    claimRuntime(database);
    database.pragma("journal_mode = WAL");

    if (!database.inTransaction) {
        database.pragma("synchronous = NORMAL");
    }
};

export default prepareDatabase;
