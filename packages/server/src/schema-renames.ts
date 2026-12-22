/**
 * Load-time rules for `.renamedFrom("old")` on a table or a column. A rename the migration planners and the runtime
 * cannot honour has to fail where the schema is defined, not as a rename that moves the base table and leaves a
 * companion behind. Run by `defineSchema` and again by `mergeSchemaExtension` over the merged set.
 */
import { LunoraError } from "@lunora/errors";
import type { Validator } from "@lunora/values";

import type { TableDefinition, VectorIndexDefinition } from "./types";

/** A Durable Object table or a D1 `.global()` one; a Hyperdrive table lives in Postgres or MySQL. */
const isSqliteBacked = (table: TableDefinition): boolean => table.shardMode.kind !== "global" || (table.shardMode.backend ?? "d1") === "d1";

/** The field a column-declared `.renamedFrom("old")` names, read off the validator or the `v.optional` it wraps. */
const columnRenameSource = (validator: Validator): string | undefined => {
    const meta = (validator as { _meta?: { column?: { renamedFrom?: string }; inner?: Validator } })._meta;
    const inner = meta?.inner === undefined ? undefined : columnRenameSource(meta.inner);

    return meta?.column?.renamedFrom ?? inner;
};

/**
 * Columns a table's companion structures are keyed on. Renaming one in place would leave the
 * companion (a full-text shadow table, an aggregate or rank companion, a geohash table) describing a field
 * that no longer exists, so a declaration that renames one is refused instead of half-applied.
 */
const companionColumns = (table: TableDefinition): ReadonlyMap<string, string> => {
    const claims: (readonly [field: string, owner: string])[] = [];
    const claim = (owner: string, fields: ReadonlyArray<string | undefined>): void => {
        for (const field of fields) {
            if (field !== undefined) {
                claims.push([field, owner]);
            }
        }
    };

    for (const index of table.searchIndexes) {
        claim(`search index "${index.name}"`, [index.field, ...(index.filterFields ?? [])]);
    }

    for (const index of table.geoIndexes) {
        claim(`geo index "${index.name}"`, [index.field]);
    }

    for (const index of table.aggregateIndexes) {
        claim(`aggregate index "${index.name}"`, [index.field, ...(index.by ?? []), ...Object.keys(index.where ?? {})]);
    }

    for (const index of table.rankIndexes) {
        claim(`rank index "${index.name}"`, [...index.sortBy.map((key) => key.field), ...(index.partitionBy ?? []), ...Object.keys(index.where ?? {})]);
    }

    for (const index of table.vectorIndexes) {
        claim(`vector index "${index.name}"`, [index.field, ...(index.metadata ?? [])]);
    }

    // The first owner to claim a field is the one the message names.
    const used = new Map<string, string>();

    for (const [field, owner] of claims) {
        if (!used.has(field)) {
            used.set(field, owner);
        }
    }

    return used;
};

/** What a Durable Object table holds that keys a companion on the table name, or `undefined` when a rename moves everything. */
const tableRenameBlocker = (tableName: string, table: TableDefinition, vectorIndexes: Record<string, VectorIndexDefinition>): string | undefined => {
    if (table.searchIndexes.length > 0) {
        return "a search index";
    }

    if (table.aggregateIndexes.length > 0) {
        return "an aggregate index";
    }

    if (table.rankIndexes.length > 0) {
        return "a rank index";
    }

    if (table.geoIndexes.length > 0) {
        return "a geo index";
    }

    if (table.externalSource !== undefined) {
        return "an external .source()";
    }

    return table.vectorIndexes.length > 0 || Object.values(vectorIndexes).some((index) => index.table === tableName) ? "a vector index" : undefined;
};

/** What is wrong with one column's `.renamedFrom(source)` before companions are considered, or `undefined` when it is sound. */
const columnRenameConflict = (
    tableName: string,
    column: string,
    source: string,
    table: TableDefinition,
    claimedBy: ReadonlyMap<string, string>,
): string | undefined => {
    const subject = `defineSchema: ${tableName}.${column} is declared .renamedFrom("${source}")`;

    if (source === column) {
        return `${subject}, the name it already has. Remove the call.`;
    }

    if (source in table.shape) {
        return `${subject}, but "${source}" is still a column of "${tableName}". A rename needs the old column gone from the schema; to keep both, drop the .renamedFrom().`;
    }

    // SQLite compares column names case-insensitively, so the probe for "is the new name taken" finds the old column itself.
    if (table.shardMode.kind === "global" && isSqliteBacked(table) && source.toLowerCase() === column.toLowerCase()) {
        return `${subject}, which differs from the new name only by letter case. A D1 table's column names compare case-insensitively, so there is nothing to move: remove the call.`;
    }

    const other = claimedBy.get(source);

    return other === undefined
        ? undefined
        : `defineSchema: ${tableName}.${other} and ${tableName}.${column} are both declared .renamedFrom("${source}"). One column can only be renamed to one name.`;
};

/**
 * What reads a table's columns through code or an outside query, so that no declaration says which ones it is built on.
 * Any column rename on such a table is refused: one it reads would leave it reading a name the rows no longer have.
 */
const opaqueColumnReader = (tableName: string, table: TableDefinition, vectorIndexes: Record<string, VectorIndexDefinition>): string | undefined => {
    if (table.externalSource !== undefined) {
        return "an external .source(), which writes the table's columns by name";
    }

    const index = Object.entries(vectorIndexes).find(([, candidate]) => candidate.table === tableName);

    return index === undefined ? undefined : `vector index "${index[0]}", whose select() may read any column`;
};

const validateColumnRenames = (tableName: string, table: TableDefinition, vectorIndexes: Record<string, VectorIndexDefinition>): void => {
    const sources = new Map<string, string>();
    // Built only once a column actually declares a rename, so a table that declares none is never read for it.
    let companions: ReadonlyMap<string, string> | undefined;

    for (const [column, validator] of Object.entries(table.shape)) {
        const source = columnRenameSource(validator);

        if (source === undefined) {
            continue;
        }

        const conflict = columnRenameConflict(tableName, column, source, table, sources);

        if (conflict !== undefined) {
            throw new LunoraError("VALIDATION_ERROR", conflict);
        }

        sources.set(source, column);

        const reader = opaqueColumnReader(tableName, table, vectorIndexes);

        if (reader !== undefined) {
            throw new LunoraError(
                "VALIDATION_ERROR",
                `defineSchema: ${tableName}.${column} is declared .renamedFrom("${source}"), but "${tableName}" has ${reader}, so the column cannot be renamed in place. Rename it in two releases: add the new column, copy the data with defineMigration, then drop the old one.`,
            );
        }

        companions ??= companionColumns(table);

        const owner = companions.get(column);

        if (owner !== undefined) {
            throw new LunoraError(
                "VALIDATION_ERROR",
                `defineSchema: ${tableName}.${column} is declared .renamedFrom("${source}"), but ${owner} is built on it and cannot be renamed in place. Rename the column in two releases: add the new column and index, copy the data with defineMigration, then drop the old ones.`,
            );
        }
    }
};

/**
 * Reject a `.renamedFrom()` the migration planners cannot honour: a name that is already taken, two
 * declarations claiming one source, or a table or column whose companion structures (search,
 * aggregate, rank and geo indexes, a vector index, an external source) are keyed on the name being
 * renamed. Failing here, at module load, is the point: the alternative is a rename that moves the base
 * table and leaves a companion behind, found on the first query after the deploy.
 */
const validateRenames = (tables: Record<string, TableDefinition>, vectorIndexes: Record<string, VectorIndexDefinition>): void => {
    const tableSources = new Map<string, string>();

    for (const [tableName, table] of Object.entries(tables)) {
        validateColumnRenames(tableName, table, vectorIndexes);

        const source = table.renamedFromTable;

        if (source === undefined) {
            continue;
        }

        if (source === tableName) {
            throw new LunoraError(
                "VALIDATION_ERROR",
                `defineSchema: table "${tableName}" is declared .renamedFrom("${source}"), the name it already has. Remove the call.`,
            );
        }

        // SQLite treats the two names as one table and cannot rename it to itself. A Postgres table is quoted, so there it is a real rename.
        if (isSqliteBacked(table) && source.toLowerCase() === tableName.toLowerCase()) {
            throw new LunoraError(
                "VALIDATION_ERROR",
                `defineSchema: table "${tableName}" is declared .renamedFrom("${source}"), which differs from the new name only by letter case. SQL table names compare case-insensitively, so there is nothing to move: remove the call.`,
            );
        }

        if (source in tables) {
            throw new LunoraError(
                "VALIDATION_ERROR",
                `defineSchema: table "${tableName}" is declared .renamedFrom("${source}"), but "${source}" is still a table of this schema. A rename needs the old table gone from the schema; to keep both, drop the .renamedFrom().`,
            );
        }

        const other = tableSources.get(source);

        if (other !== undefined) {
            throw new LunoraError(
                "VALIDATION_ERROR",
                `defineSchema: tables "${other}" and "${tableName}" are both declared .renamedFrom("${source}"). One table can only be renamed to one name.`,
            );
        }

        tableSources.set(source, tableName);

        const blocker = tableRenameBlocker(tableName, table, vectorIndexes);

        if (blocker !== undefined) {
            throw new LunoraError(
                "VALIDATION_ERROR",
                `defineSchema: table "${tableName}" is declared .renamedFrom("${source}"), but it has ${blocker}, whose companion tables are keyed on the table name and are not renamed in place. Rename the table in two releases: create the new table, copy the rows with defineMigration, then drop the old one.`,
            );
        }
    }
};

export default validateRenames;
