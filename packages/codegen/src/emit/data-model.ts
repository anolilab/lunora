import type { SchemaIR } from "../ir";
import { rebaseRelativeQualifiers, relocateUserRelativeImports } from "./qualifiers";
import { assertIdentifier, GENERATED_HEADER, optionalValueToType, renderInsertInterface, renderPropertyKey, validatorToType } from "./shared";

/**
 * Lunora-relative path of the module column validators are read from. Schema
 * discovery always parses `lunora/schema.ts`, so a relative `import("…")`
 * qualifier in a column's rendered type is relative to that file — which is what
 * {@link relocateUserRelativeImports} rebases against.
 */
const SCHEMA_MODULE_PATH = "schema";

/** Emit `_generated/dataModel.ts` — `Doc<"name">` + `Id<"name">` for every table. */
const emitDataModel = (schema: SchemaIR): string => {
    for (const table of schema.tables) {
        assertIdentifier(table.name, "table name");
    }

    const tableNames = schema.tables.map((table) => `"${table.name}"`).join(" | ") || "never";
    // Tables the app declared itself — an add-on's `.extend(...)` contributions are
    // excluded. See the `AppTableName` doc in the emitted output.
    const appTableNames =
        schema.tables
            .filter((table) => table.extensionKey === undefined)
            .map((table) => `"${table.name}"`)
            .join(" | ") || "never";

    const documents = schema.tables
        .map((table) => {
            const fields = Object.entries(table.shape)
                .map(([fieldName, validator]) => {
                    const propertyKey = renderPropertyKey(fieldName);

                    if (validator.kind === "optional") {
                        // Shard and `.global()` tables alike: the global row decode (`decodeGlobalRow`
                        // in @lunora/sql-store) drops a NULL column unless the validator admits null.
                        return `    ${propertyKey}?: ${optionalValueToType(validator, "output")};`;
                    }

                    return `    ${propertyKey}: ${validatorToType(validator, "output")};`;
                })
                .join("\n");
            const body = fields ? `\n${fields}\n` : "";

            // `_commitSeq` is minted by the write path on a `.commitOrdered()`
            // table only, so it is rendered per-table rather than alongside the
            // two unconditional system fields.
            const commitSeq = table.commitOrdered === true ? "\n    _commitSeq: number;" : "";

            return `export interface Doc_${table.name} {\n    _id: Id<"${table.name}">;\n    _creationTime: number;${commitSeq}${body}}`;
        })
        .join("\n\n");

    const documentMap = schema.tables.map((table) => `    ${table.name}: Doc_${table.name};`).join("\n");

    // Index names are string-literal union members and may be non-identifiers ("by-author"):
    // JSON.stringify quotes and escapes them, which closes the injection vector without rejecting hyphens.
    const namesByTable = (pick: (table: SchemaIR["tables"][number]) => ReadonlyArray<{ name: string }>): string =>
        schema.tables
            .map((table) => {
                const names = pick(table)
                    .map((index) => JSON.stringify(index.name))
                    .join(" | ");

                return `    ${table.name}: ${names || "never"};`;
            })
            .join("\n");

    // Surfaced as `IndexName<"messages">`, which types `TableReader.withIndex(name)` per table.
    const indexNamesByTable = namesByTable((table) => table.indexes);
    const searchIndexNamesByTable = namesByTable((table) => table.searchIndexes);
    const rankIndexNamesByTable = namesByTable((table) => table.rankIndexes);
    // Geo queries read the local DO's geohash companion, which a `.global()` (D1) table has none of.
    const geoIndexNamesByTable = namesByTable((table) => (table.shardMode === "global" ? [] : (table.geoIndexes ?? [])));

    const vectorIndexNames = schema.vectorIndexes.map((index) => JSON.stringify(index.name)).join(" | ") || "never";

    const insertInterfaces = schema.tables.map((table) => renderInsertInterface(table)).join("\n\n");
    const insertMap = schema.tables.map((table) => `    ${table.name}: Insert_${table.name};`).join("\n");

    // Per-table relation descriptor map. Every table gets an entry (`{}` when it
    // declares none) so `Relations[T]` is always defined for the `with` machinery.
    const relationsMap = schema.tables
        .map((table) => {
            const entries = table.relations
                .map((relation) => {
                    // The target table name is interpolated into a `<"...">` type
                    // argument, so it must be a valid identifier like every other
                    // table name. The accessor name becomes a property key — route
                    // it through `renderPropertyKey` so a non-identifier accessor is
                    // quoted rather than emitted as bare (and thus invalid) source.
                    assertIdentifier(relation.table, "relation target table");

                    // A to-one also carries the column holding its foreign key, so a nested `connect` can make that
                    // column optional on insert. A column name need not be an identifier, so it is emitted as a string literal.
                    if (relation.kind === "one") {
                        return `        ${renderPropertyKey(relation.name)}: OneRelation<"${relation.table}", ${JSON.stringify(relation.field)}>;`;
                    }

                    return `        ${renderPropertyKey(relation.name)}: ManyRelation<"${relation.table}">;`;
                })
                .join("\n");

            return entries ? `    ${table.name}: {\n${entries}\n    };` : `    ${table.name}: {};`;
        })
        .join("\n");

    // This file imports nothing, so a consumer of `api.ts` gets `Doc`/`Id` without compiling `@lunora/server`;
    // the server bindings live in `server.ts`. The whole rendered file is rebased against `schema.ts`, so no
    // column-rendering path can leave a `import("./lib/…")` qualifier resolving under `_generated/`.

    return rebaseRelativeQualifiers(
        `${GENERATED_HEADER}export type TableName = ${tableNames};

/**
 * The tables **this app declared** — every {@link TableName} except those an add-on
 * contributed through \`defineSchema(...).extend(...)\`.
 *
 * An add-on's tables are real tables and stay in \`TableName\` (they are queryable,
 * they appear in \`DataModel\`), but an app enumerating "my tables" should not have to
 * know they exist: an account-deletion sweep, an export, a migration allowlist, or a
 * helper generic over a table union is about the app's own data, and every add-on
 * added or removed would otherwise silently change the correct answer.
 *
 * \`\`\`ts
 * // Doesn't need to mention \`ratelimit_buckets\`, and won't drift when an add-on lands.
 * const EXPORTED: readonly AppTableName[] = ["nodes", "tagColors"];
 * \`\`\`
 */
export type AppTableName = ${appTableNames};

export type Id<TName extends string> = string & { readonly __table: TName };

${documents}

export interface DataModel {
${documentMap}
}

export type Doc<T extends keyof DataModel> = DataModel[T];

/**
 * Per-table index name union. \`never\` for tables without secondary indexes.
 * Used by \`TableReader.withIndex()\` to constrain callers to declared names.
 */
export interface IndexNamesByTable {
${indexNamesByTable}
}

export type IndexName<T extends keyof DataModel> = IndexNamesByTable[T];

/** Per-table search-index name union. \`never\` for tables without searchIndex. */
export interface SearchIndexNamesByTable {
${searchIndexNamesByTable}
}

export type SearchIndexName<T extends keyof DataModel> = SearchIndexNamesByTable[T];

/** Per-table rank-index name union. \`never\` for tables without a rankIndex. */
export interface RankIndexNamesByTable {
${rankIndexNamesByTable}
}

export type RankIndexName<T extends keyof DataModel> = RankIndexNamesByTable[T];

/** Per-table geo-index name union. \`never\` for tables without a geoIndex. */
export interface GeoIndexNamesByTable {
${geoIndexNamesByTable}
}

export type GeoIndexName<T extends keyof DataModel> = GeoIndexNamesByTable[T];

/** Union of declared vector index names. \`never\` when none are declared. */
export type VectorIndexName = ${vectorIndexNames};

${insertInterfaces}

/** Per-table insert shape, accepted by \`ctx.db.<table>.insert(...)\`. */
export interface InsertModel {
${insertMap}
}

export type Insert<T extends keyof DataModel> = InsertModel[T];

/**
 * Phantom relation descriptors. They carry the relation kind and target table
 * as type parameters only — there is no runtime value — so the \`with\` argument
 * and its return type can be inferred from {@link Relations}.
 */
export interface OneRelation<Target extends keyof DataModel, Field extends string> {
    readonly __field: Field;
    readonly __relationKind: "one";
    readonly __target: Target;
}

export interface ManyRelation<Target extends keyof DataModel> {
    readonly __relationKind: "many";
    readonly __target: Target;
}

/** Per-table relation map keyed by accessor name. \`{}\` for tables with none. */
export interface Relations {
${relationsMap}
}

`,
        SCHEMA_MODULE_PATH,
    );
};

export { emitDataModel, SCHEMA_MODULE_PATH };
