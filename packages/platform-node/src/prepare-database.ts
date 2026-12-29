import claimRuntime from "./claim-runtime";
import type { SqliteDatabase } from "./drivers/sqlite-types";

/**
 * Ready `database` for the host to write: claimed for this runtime, and in WAL mode with the durability that goes with it stated rather than inherited: each SQLite build has its own
 * default for `synchronous`, and `bun:sqlite`'s differs between macOS and Linux. `NORMAL` means a committed write survives this
 * process crashing, and the last ones before a power cut or a kernel crash can be lost, without corrupting the file.
 */
const prepareDatabase = (database: SqliteDatabase): void => {
    claimRuntime(database);
    database.pragma("journal_mode = WAL");
    database.pragma("synchronous = NORMAL");
};

export default prepareDatabase;
