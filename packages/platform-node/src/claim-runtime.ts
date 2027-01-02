import { LunoraError } from "@lunora/errors";

import type { SqliteDatabase } from "./drivers/sqlite-types";

type Runtime = "Bun" | "Node";

/** A table rather than SQLite's `application_id`, which is taken already in a database a caller brings. */
const RECORD = "_lunora_runtime";

/** Which runtime wrote a database, by connection: nothing changes the record, and a shard's hosts each ask for it on one. */
const writers = new WeakMap<SqliteDatabase, Runtime>();

const thisRuntime = (): Runtime => (process.versions["bun"] === undefined ? "Node" : "Bun");

/** Which runtime wrote `database`, or `undefined` for one with nothing of Lunora's in it yet. */
const readWriter = (database: SqliteDatabase): Runtime | undefined => {
    const tables = database.prepare<[], { name: string }>(String.raw`SELECT name FROM sqlite_master WHERE name LIKE '\_lunora\_%' ESCAPE '\'`).all();

    if (tables.some(({ name }) => name === RECORD)) {
        const recorded = database.prepare<[], { runtime: Runtime }>(`SELECT runtime FROM ${RECORD}`).get();

        if (recorded !== undefined) {
            return recorded.runtime;
        }
    }

    // Files from before this was recorded are Node's: it was the only runtime then.
    return tables.some(({ name }) => name !== RECORD) ? "Node" : undefined;
};

const writtenBy = (database: SqliteDatabase): Runtime | undefined => {
    const writer = writers.get(database) ?? readWriter(database);

    // A record written in a caller's transaction may still be rolled back.
    if (writer !== undefined && !database.inTransaction) {
        writers.set(database, writer);
    }

    return writer;
};

/** Record `runtime` in a new file, unless a server on the other runtime was first. */
const record = (database: SqliteDatabase, runtime: Runtime): void => {
    database
        .transaction(() => {
            database.exec(`CREATE TABLE IF NOT EXISTS ${RECORD} (id INTEGER PRIMARY KEY CHECK (id = 1), runtime TEXT NOT NULL)`);
            database.prepare(`INSERT OR IGNORE INTO ${RECORD} (id, runtime) VALUES (1, ?)`).run(runtime);
        })
        .immediate();
};

/**
 * Refuse a `database` the other runtime wrote, without writing to it. One with no record passes.
 *
 * The host keeps structured values (KV entries, job arguments, socket attachments) as `node:v8` serializes them, and Node and Bun
 * each have a format the other cannot read. Without the refusal a server moved to the other runtime starts, serves every document,
 * and fails each of those values when it comes up: a scheduled job, long after the switch, is retried and then lost.
 */
const refuseOtherRuntime = (database: SqliteDatabase, runtime: Runtime = thisRuntime()): void => {
    const writer = writtenBy(database) ?? runtime;

    if (writer !== runtime) {
        throw new LunoraError(
            "INTERNAL",
            `${database.name} was written by a server running on ${writer}, and this one runs on ${runtime}. The two store structured values in formats the other cannot read.`,
            {
                hint: `Run it on ${writer}, or move the rows of its tables: \`lunora export\` from a server on ${writer}, then \`lunora import\` into one with an empty data directory.`,
            },
        );
    }
};

/**
 * Record that this runtime writes `database`, and refuse one the other runtime wrote ({@link refuseOtherRuntime}).
 *
 * Every host calls this before it creates a table, since a `_lunora_` table without a record reads as an old file. It writes only
 * to a file with neither, so a read-only connection to one of this runtime's files passes.
 */
const claimRuntime = (database: SqliteDatabase, runtime: Runtime = thisRuntime()): void => {
    if (writtenBy(database) === undefined) {
        record(database, runtime);
    }

    refuseOtherRuntime(database, runtime);
};

export { claimRuntime, refuseOtherRuntime };
