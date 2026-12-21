/**
 * Which `.global()` database a table lives in, and the router that hands the engine one writer per database.
 *
 * Every `.global()` table belongs to exactly one database. A table that names none lives in the default
 * database, so an app that declares a single database routes every table to one writer.
 */
import { DEFAULT_GLOBAL_DATABASE } from "../../../shared/global-database";
import type { DatabaseWriterLike, SchemaLike, TableDefinitionLike } from "./schema-types";

/** The database a `.global()` table lives in. Meaningful only for a table whose `shardMode.kind` is `"global"`. */
const globalDatabaseOf = (definition: Pick<TableDefinitionLike, "shardMode"> | undefined): string => definition?.shardMode?.database ?? DEFAULT_GLOBAL_DATABASE;

/**
 * Does `database` hold this table's rows? The one question every scan over `schema.tables` asks, so a writer
 * never provisions, lists, exports or imports a table that lives in a sibling database.
 *
 * A schema authored before the `.global()` flag leaves `shardMode` unset; its tables count as default-database
 * rows when `lenient`, which is what the companion-table and by-id paths want. An explicit `root` or `shardBy`
 * table never counts: its rows live in the Durable Objects.
 */
const holdsGlobalRows = <T extends Pick<TableDefinitionLike, "shardMode">>(definition: T | undefined, database: string, lenient = false): definition is T => {
    if (definition === undefined) {
        return false;
    }

    if (definition.shardMode === undefined) {
        return lenient && database === DEFAULT_GLOBAL_DATABASE;
    }

    return definition.shardMode.kind === "global" && globalDatabaseOf(definition) === database;
};

/** Picks the writer for a `.global()` table. */
interface GlobalDatabaseRouter {
    /** The writer that owns `table`, or `undefined` when no writer is wired for that table's database. */
    writerFor: (table: string) => DatabaseWriterLike | undefined;
}

/**
 * Route each `.global()` table of `schema` to the writer of its database. `writers` is keyed by database name; the
 * default database is `"default"`.
 */
const createGlobalDatabaseRouter = (schema: Pick<SchemaLike, "tables">, writers: Readonly<Record<string, DatabaseWriterLike>>): GlobalDatabaseRouter => {
    return {
        // A database named like an `Object.prototype` member ("constructor") must not resolve to it.
        writerFor: (table) => {
            const database = globalDatabaseOf(schema.tables[table]);

            return Object.hasOwn(writers, database) ? writers[database] : undefined;
        },
    };
};

export type { GlobalDatabaseRouter };
export { createGlobalDatabaseRouter, globalDatabaseOf, holdsGlobalRows };

export { DEFAULT_GLOBAL_DATABASE } from "../../../shared/global-database";
