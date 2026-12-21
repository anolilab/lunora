import type { RankIndexDefinitionLike, TableDefinitionLike } from "./schema-types";

/** The slice of a schema this reads: only the index declarations, so a full `Schema` and a `SchemaLike` both fit. */
interface IndexDeclaringSchema {
    readonly tables: Readonly<Record<string, Pick<TableDefinitionLike, "geoIndexes" | "indexes" | "rankIndexes">>>;
}

/**
 * Per-table, per-KIND index→declared-fields map: for each table, each index kind (`index` | `rank` | `geo`) that
 * has at least one declared index maps to a name→fields record for that kind only. A table with no index of any
 * kind is absent rather than mapped to `{}`, and so is a kind a table does not declare.
 *
 * Kept per kind because `withIndex`, `withGeoIndex` and the rank reads resolve in three separate namespaces
 * (`indexes` / `geoIndexes` / `rankIndexes`), so one name can legally denote a different index per kind; a flat map
 * would let one kind's fields shadow another's for a colliding name.
 */
type IndexFieldsByTable = Readonly<
    Record<
        string,
        {
            readonly geo?: Readonly<Record<string, ReadonlyArray<string>>>;
            readonly index?: Readonly<Record<string, ReadonlyArray<string>>>;
            readonly rank?: Readonly<Record<string, ReadonlyArray<string>>>;
        }
    >
>;

/** Table name → the column names it declares (see {@link describeSchemaColumns}). */
type SchemaColumns = Readonly<Record<string, ReadonlyArray<string>>>;

/** Fold one kind's entries into a name→fields record, or `undefined` when the table declares none of it. */
const kindFieldMap = <Entry extends { name: string }>(
    entries: ReadonlyArray<Entry> | undefined,
    fieldsOf: (entry: Entry) => ReadonlyArray<string>,
): Readonly<Record<string, ReadonlyArray<string>>> | undefined => {
    if (entries === undefined || entries.length === 0) {
        return undefined;
    }

    const byName: Record<string, ReadonlyArray<string>> = {};

    for (const entry of entries) {
        byName[entry.name] = Object.freeze([...fieldsOf(entry)]);
    }

    return Object.freeze(byName);
};

/**
 * `sortBy[].field` ∪ `partitionBy` ∪ the static `where` keys, deduplicated: the columns a rank key (and so its
 * cursor) is built from, plus the ones that decide which rows the index holds at all. A row's presence in a
 * filtered rank index answers the `where` predicate, so a masked column there is a value oracle just as it is in
 * a caller-supplied `where`.
 */
const rankIndexFields = (rankIndex: RankIndexDefinitionLike): ReadonlyArray<string> => {
    const fields = new Set<string>(rankIndex.sortBy.map((key) => key.field));

    for (const field of [...(rankIndex.partitionBy ?? []), ...Object.keys(rankIndex.where ?? {})]) {
        fields.add(field);
    }

    return [...fields];
};

/**
 * The columns each declared index orders by, distilled from a schema. This is the one derivation behind both the
 * writer's published `indexFields` and `@lunora/server`'s `indexFieldsFromSchema`, so the two cannot disagree.
 *
 * Search, vector and aggregate indexes are left out on purpose: the masked reader cannot reach the first two, and an
 * aggregate reduction is guarded column by column.
 *
 * Deep-frozen: the writer shares one derivation across every request on the isolate, so a handler that edited an
 * entry would change what a masking guard sees for every later caller.
 */
const describeIndexFields = (schema: IndexDeclaringSchema): IndexFieldsByTable => {
    const result: Record<
        string,
        {
            geo?: Readonly<Record<string, ReadonlyArray<string>>>;
            index?: Readonly<Record<string, ReadonlyArray<string>>>;
            rank?: Readonly<Record<string, ReadonlyArray<string>>>;
        }
    > = {};

    for (const [tableName, table] of Object.entries(schema.tables)) {
        const geo = kindFieldMap(table.geoIndexes, (geoIndex) => [geoIndex.field]);
        const index = kindFieldMap(table.indexes, (regularIndex) => regularIndex.fields);
        const rank = kindFieldMap(table.rankIndexes, rankIndexFields);

        if (geo || index || rank) {
            result[tableName] = Object.freeze({
                ...(geo ? { geo } : {}),
                ...(index ? { index } : {}),
                ...(rank ? { rank } : {}),
            });
        }
    }

    return Object.freeze(result);
};

/**
 * The columns each table currently declares, by name: the keys of its `shape`, so a column that was renamed
 * with `.renamedFrom()` appears under its new name only. Published on the writer so `mask()` can refuse a policy that
 * names a table or column the schema no longer holds. Deep-frozen for the same reason as {@link describeIndexFields}.
 */
const describeSchemaColumns = (schema: { readonly tables: Readonly<Record<string, { readonly shape: Readonly<Record<string, unknown>> }>> }): SchemaColumns => {
    const result: Record<string, ReadonlyArray<string>> = {};

    for (const [tableName, table] of Object.entries(schema.tables)) {
        result[tableName] = Object.freeze(Object.keys(table.shape));
    }

    return Object.freeze(result);
};

export { describeIndexFields, describeSchemaColumns };
export type { IndexFieldsByTable, SchemaColumns };
