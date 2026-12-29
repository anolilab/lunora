import { LunoraError } from "@lunora/errors";

import type { SqliteDatabase } from "./drivers/sqlite-types";

/** SQLite's `application_id`, a number the file format keeps for whoever owns the file: "LNOD" and "LBUN" in ASCII. */
const RUNTIME_IDS = { Bun: 0x4c_42_55_4e, Node: 0x4c_4e_4f_44 } as const;

type Runtime = keyof typeof RUNTIME_IDS;

const thisRuntime = (): Runtime => (process.versions["bun"] === undefined ? "Node" : "Bun");

/** Which runtime wrote `database`, or `undefined` for one with nothing of Lunora's in it yet. */
const writtenBy = (database: SqliteDatabase): Runtime | undefined => {
    const id = database.pragma("application_id", { simple: true });
    const recorded = (Object.keys(RUNTIME_IDS) as Runtime[]).find((runtime) => RUNTIME_IDS[runtime] === id);

    if (recorded !== undefined) {
        return recorded;
    }

    // Files from before this was recorded are Node's: it was the only runtime then.
    return database.prepare(String.raw`SELECT 1 FROM sqlite_master WHERE name LIKE '\_lunora\_%' ESCAPE '\' LIMIT 1`).get() === undefined ? undefined : "Node";
};

/**
 * Record that this runtime writes `database`, and refuse one the other runtime wrote.
 *
 * The host keeps structured values (KV entries, job arguments, socket attachments) as `node:v8` serializes them, and Node and Bun
 * each have a format the other cannot read. Without the refusal a server moved to the other runtime starts, serves every document,
 * and fails each of those values when it comes up: a scheduled job, long after the switch, is retried and then lost.
 *
 * Every host calls this before it creates a table, since a `_lunora_` table without a record reads as an old file.
 */
const claimRuntime = (database: SqliteDatabase, runtime: Runtime = thisRuntime()): void => {
    const writer = writtenBy(database);

    if (writer !== undefined && writer !== runtime) {
        throw new LunoraError(
            "INTERNAL",
            `${database.name} was written by a server running on ${writer}, and this one runs on ${runtime}. The two store structured values in formats the other cannot read.`,
            {
                hint: `Run it on ${writer}, or move the rows of its tables: \`lunora export\` from a server on ${writer}, then \`lunora import\` into one with an empty data directory.`,
            },
        );
    }

    // Left alone when it carries an application's own id: a caller may hand the host a database of theirs.
    if (database.pragma("application_id", { simple: true }) === 0) {
        database.pragma(`application_id = ${String(RUNTIME_IDS[runtime])}`);
    }
};

export default claimRuntime;
