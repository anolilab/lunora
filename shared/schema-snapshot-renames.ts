/**
 * The declared-rename pre-pass of the schema diff: re-expresses a baseline snapshot under the table and column names the
 * current schema says it was renamed to (`.renamedFrom()`), so the ordinary diff in `schema-snapshot.ts` sees no change for
 * a rename and every real change stays visible.
 *
 * Split out of `schema-snapshot.ts` to keep that file's size in check; like it, genuinely zero-dependency (relative
 * imports, types only from the snapshot module, so there is no runtime cycle).
 */

import type { DriftChange, FieldSnapshot, RelationSnapshot, SchemaSnapshot, TableSnapshot } from "./schema-snapshot";

/** How a partitioned table spells its shard mode in a snapshot: `shardBy:<field>`. */
const SHARD_BY_PREFIX = "shardBy:";

/** `field` with every `v.id("…")` reference to a renamed table pointed at its new name. */
const renameFieldRefs = (field: FieldSnapshot, tables: ReadonlyMap<string, string>): FieldSnapshot => {
    const next: FieldSnapshot = { ...field };

    if (field.ref !== undefined) {
        next.ref = tables.get(field.ref) ?? field.ref;
    }

    if (field.of !== undefined) {
        next.of = renameFieldRefs(field.of, tables);
    }

    if (field.key !== undefined) {
        next.key = renameFieldRefs(field.key, tables);
    }

    if (field.members !== undefined) {
        next.members = field.members.map((member) => renameFieldRefs(member, tables));
    }

    if (field.fields !== undefined) {
        next.fields = Object.fromEntries(Object.entries(field.fields).map(([name, inner]) => [name, renameFieldRefs(inner, tables)]));
    }

    return next;
};

const renameRelationTables = (relation: RelationSnapshot, tables: ReadonlyMap<string, string>): RelationSnapshot => {
    if (relation.through === undefined) {
        return { ...relation, table: tables.get(relation.table) ?? relation.table };
    }

    return {
        ...relation,
        table: tables.get(relation.table) ?? relation.table,
        through: { ...relation.through, table: tables.get(relation.through.table) ?? relation.through.table },
    };
};

/** `table` with its columns renamed by `columns` (old → new), in its fields, index fields, relation keys and TTL field. */
const renameBaselineColumns = (table: TableSnapshot, columns: ReadonlyMap<string, string>): TableSnapshot => {
    if (columns.size === 0) {
        return table;
    }

    const rename = (name: string): string => columns.get(name) ?? name;
    const next: TableSnapshot = {
        ...table,
        fields: Object.fromEntries(Object.entries(table.fields).map(([name, field]) => [rename(name), field])),
        indexes: Object.fromEntries(
            Object.entries(table.indexes).map(([name, index]) => [name, { ...index, fields: index.fields.map((field) => rename(field)) }]),
        ),
        relations: Object.fromEntries(
            Object.entries(table.relations).map(([name, relation]) => [
                name,
                relation.field === undefined ? relation : { ...relation, field: rename(relation.field) },
            ]),
        ),
    };

    if (table.ttl !== undefined) {
        next.ttl = { ...table.ttl, field: rename(table.ttl.field) };
    }

    // The shard key is a column too, but renaming it moves no row: the shard is named by the key's value, which the rename keeps.
    if (table.shardMode.startsWith(SHARD_BY_PREFIX)) {
        next.shardMode = `${SHARD_BY_PREFIX}${rename(table.shardMode.slice(SHARD_BY_PREFIX.length))}`;
    }

    return next;
};

/**
 * Re-express the baseline under the names the current schema DECLARES it was renamed to, so the ordinary diff
 * sees no change for a rename and every real change stays visible. Only an explicit `.renamedFrom()` whose
 * old name the baseline holds and the current schema no longer declares is honoured — a hint left in the
 * schema after the rename ran, or one pointing at a name that never existed, matches nothing and is inert.
 * Nothing is inferred: a removed name next to an added one stays a removal plus an addition.
 */
const applyDeclaredRenames = (baseline: SchemaSnapshot, current: SchemaSnapshot): { baseline: SchemaSnapshot; changes: DriftChange[] } => {
    const changes: DriftChange[] = [];
    const tableRenames = new Map<string, string>();

    for (const [name, table] of Object.entries(current.tables)) {
        const source = table.renamedFrom;

        if (source !== undefined && baseline.tables[source] !== undefined && baseline.tables[name] === undefined && current.tables[source] === undefined) {
            tableRenames.set(source, name);
            changes.push({
                remediation: "none",
                scope: "table",
                severity: "safe",
                summary: `renamed table ${source} to ${name} — its rows and indexes move in place`,
                table: name,
                type: "renamedTable",
            });
        }
    }

    const tables: Record<string, TableSnapshot> = {};

    for (const [name, table] of Object.entries(baseline.tables)) {
        const target = tableRenames.get(name) ?? name;
        const currentTable = current.tables[target];
        const columns = new Map<string, string>();

        for (const [column, field] of Object.entries(currentTable?.fields ?? {})) {
            const from = field.renamedFrom;

            if (from !== undefined && table.fields[from] !== undefined && table.fields[column] === undefined && currentTable?.fields[from] === undefined) {
                columns.set(from, column);
                changes.push({
                    field: column,
                    remediation: "none",
                    scope: "table",
                    severity: "safe",
                    summary: `renamed field ${target}.${from} to ${target}.${column} — stored values move in place`,
                    table: target,
                    type: "renamedField",
                });
            }
        }

        const renamed = renameBaselineColumns(table, columns);

        tables[target] = {
            ...renamed,
            fields: Object.fromEntries(Object.entries(renamed.fields).map(([field, shape]) => [field, renameFieldRefs(shape, tableRenames)])),
            relations: Object.fromEntries(Object.entries(renamed.relations).map(([relation, shape]) => [relation, renameRelationTables(shape, tableRenames)])),
        };
    }

    return { baseline: { ...baseline, tables }, changes };
};

export { applyDeclaredRenames, SHARD_BY_PREFIX };
