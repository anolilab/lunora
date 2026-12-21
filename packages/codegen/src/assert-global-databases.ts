import { LunoraError } from "@lunora/errors";

import { DEFAULT_GLOBAL_DATABASE, globalDatabaseOf, isD1GlobalTable } from "./global-backend";
import type { SchemaIR, TableIR } from "./ir";

/** The tables every better-auth setup owns. They stay in the default database, where `.auth()` reads and writes them. */
const AUTH_TABLES: ReadonlySet<string> = new Set(["account", "session", "user", "verification"]);

/** Mirrors `@lunora/server`'s rule, so a name the schema builder would refuse is refused here too: codegen reads the schema statically and never runs it. */
const GLOBAL_DATABASE_NAME = /^[a-z][a-z0-9_]{0,31}$/u;

const refuse = (diagnostic: string, message: string): never => {
    throw new LunoraError("BAD_REQUEST", `${diagnostic}: ${message}`, { status: 422 });
};

const assertDeclaredDatabase = (table: TableIR, hasAuth: boolean): void => {
    if (table.shardMode !== "global" || table.globalDatabase === undefined) {
        return;
    }

    if (!GLOBAL_DATABASE_NAME.test(table.globalDatabase) || table.globalDatabase === DEFAULT_GLOBAL_DATABASE) {
        refuse(
            "global_database_name_invalid",
            `table "${table.name}" names the database "${table.globalDatabase}". A name starts with a lowercase letter, then lowercase letters, digits or "_", at most 32 characters; "default" is the unnamed database and cannot be spelled.`,
        );
    }

    if (hasAuth && AUTH_TABLES.has(table.name)) {
        refuse(
            "global_database_auth_table",
            `table "${table.name}" is one of the tables \`.auth()\` owns, and it names the database "${table.globalDatabase}". The auth tables stay in the default database; drop the \`database\` option or rename the table.`,
        );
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

/**
 * Fail the build on a `.global({ database })` declaration the runtime cannot honour.
 *
 * - `global_database_name_invalid`: the name breaks the naming rule, or spells the unnamed `default` database.
 * - `global_database_on_hyperdrive`: only the D1 backend has named databases.
 * - `global_database_auth_table`: a table `.auth()` owns (`user`, `session`, `account`, `verification`) in a named database.
 * - `global_database_cross_cascade`: an `onDelete` action (`cascade`, `set null` or `restrict`) between two
 * `.global()` tables of different databases. The D1 writer applies it inside its own database, so the holders in
 * the other one would be skipped without a word; a one-way refusal here is the only honest answer.
 */
const assertGlobalDatabases = (schema: SchemaIR, hasAuth = false): void => {
    const byName = new Map(schema.tables.map((table) => [table.name, table]));

    for (const table of schema.tables) {
        assertDeclaredDatabase(table, hasAuth);
    }

    for (const table of schema.tables) {
        assertNoCrossDatabaseAction(table, byName);
    }
};

export default assertGlobalDatabases;
