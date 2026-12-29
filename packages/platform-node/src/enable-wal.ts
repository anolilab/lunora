import type { SqliteDatabase } from "./drivers/sqlite-types";

/**
 * Put `database` in WAL mode, with the durability that goes with it stated rather than inherited: each SQLite build has its own
 * default for `synchronous`, and `bun:sqlite`'s differs between macOS and Linux. `NORMAL` means a committed write survives this
 * process crashing, and the last ones before a power cut or a kernel crash can be lost, without corrupting the file.
 */
const enableWal = (database: SqliteDatabase): void => {
    database.pragma("journal_mode = WAL");
    database.pragma("synchronous = NORMAL");
};

export default enableWal;
