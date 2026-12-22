import { LunoraError } from "@lunora/errors";

import { GLOBAL_DATABASE_NAME_RULE, isGlobalDatabaseName } from "../../../shared/global-database";
import { globalDatabaseOf, isD1GlobalTable } from "./global-backend";
import type { SchemaIR, TableIR } from "./ir";

const refuse = (diagnostic: string, message: string): never => {
    throw new LunoraError("BAD_REQUEST", `${diagnostic}: ${message}`, { status: 422 });
};

const assertDeclaredDatabase = (table: TableIR): void => {
    if (table.shardMode !== "global" || table.globalDatabase === undefined) {
        return;
    }

    if (!isGlobalDatabaseName(table.globalDatabase)) {
        refuse("global_database_name_invalid", `table "${table.name}" names the database "${table.globalDatabase}"; a name ${GLOBAL_DATABASE_NAME_RULE}.`);
    }

    if (!isD1GlobalTable(table)) {
        refuse(
            "global_database_on_hyperdrive",
            `table "${table.name}" names the database "${table.globalDatabase}" on the Hyperdrive backend; only the D1 backend has named databases.`,
        );
    }
};

const assertNoCrossDatabaseAction = (table: TableIR, byName: ReadonlyMap<string, TableIR>): void => {
    if (!isD1GlobalTable(table)) {
        return;
    }

    for (const relation of table.relations) {
        const target = relation.through === undefined ? byName.get(relation.table) : undefined;

        if (relation.through !== undefined || relation.onDelete === undefined || target === undefined || !isD1GlobalTable(target)) {
            continue;
        }

        if (globalDatabaseOf(table) !== globalDatabaseOf(target)) {
            refuse(
                "global_database_cross_cascade",
                `relation "${table.name}.${relation.name}" declares onDelete "${relation.onDelete}" from the database "${globalDatabaseOf(table)}" to "${target.name}" in "${globalDatabaseOf(target)}". A database applies the action only to its own rows, so the holders in the other one would be skipped; keep both tables in one database or drop the action.`,
            );
        }
    }
};

const assertNoActionFromShardHolder = (table: TableIR, byName: ReadonlyMap<string, TableIR>): void => {
    if (table.shardMode === "global") {
        return;
    }

    for (const relation of table.relations) {
        if (relation.through === undefined && relation.onDelete !== undefined && byName.get(relation.table)?.shardMode === "global") {
            refuse(
                "global_shard_holder_action",
                `relation "${table.name}.${relation.name}" declares onDelete "${relation.onDelete}" on the .global() table "${relation.table}", but "${table.name}" is not .global(): its rows live in Durable Objects, which a delete on the global database cannot reach, so every delete from "${relation.table}" would fail. Drop the action and delete the "${table.name}" rows yourself, or make "${table.name}" a .global() table.`,
            );
        }
    }
};

/**
 * Fail the build on a `.global()` declaration the runtime cannot honour.
 *
 * - `global_database_name_invalid`: the name breaks the naming rule, or spells the unnamed `default` database.
 * - `global_database_on_hyperdrive`: only the D1 backend has named databases.
 * - `global_database_cross_cascade`: an `onDelete` action (`cascade`, `set null` or `restrict`) between two
 * `.global()` tables of different databases. The D1 writer applies it inside its own database, so the holders in
 * the other one would be skipped without a word; a one-way refusal here is the only honest answer.
 * - `global_shard_holder_action`: an `onDelete` action on a table that is not `.global()`, pointing at one that is.
 * The runtime refuses every delete from the global table. The other direction works: a shard can reach a global holder.
 */
const assertGlobalDatabases = (schema: SchemaIR): void => {
    const byName = new Map(schema.tables.map((table) => [table.name, table]));

    for (const table of schema.tables) {
        assertDeclaredDatabase(table);
    }

    for (const table of schema.tables) {
        assertNoCrossDatabaseAction(table, byName);
        assertNoActionFromShardHolder(table, byName);
    }
};

export default assertGlobalDatabases;
