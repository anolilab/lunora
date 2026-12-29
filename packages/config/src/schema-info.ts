/**
 * Single source of truth for the schema facts both the wrangler validator and
 * binding inference need (`.global()` tables → `DB`, vector indexes → Vectorize
 * bindings). Inference and validation are designed to never disagree; the
 * surest way to guarantee that is to derive these facts from one helper rather
 * than two copies of the same `ts-morph` + `discoverSchema` construction.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";

import type { SchemaIR, ValidatorIR } from "@lunora/codegen";
import { discoverSchema, isD1GlobalTable, isHyperdriveGlobalTable, namedGlobalDatabases } from "@lunora/codegen";
import { Project } from "ts-morph";

import type { DiscoveryCache } from "./discovery-cache";

/** One filterable Vectorize metadata property a schema declares. */
interface VectorMetadataDeclaration {
    /** The vector index the property belongs to. */
    index: string;

    /**
     * The validator kind behind the column, with `v.optional(...)` and a
     * nullable union unwrapped (metadata columns are usually optional), or
     * `undefined` when the column isn't in the owning table's shape. Callers map it to the Vectorize
     * metadata type; a kind that can't be filtered on is reported, not indexed.
     */
    kind: string | undefined;
    /** Column mirrored into vector metadata. */
    property: string;
}

/**
 * The wrangler binding a named `.global({ database })` database is bound as: `DB_` plus the upper-cased name. A
 * convention rather than a setting so static tooling (this package, `lunora doctor`, deploy) can derive it from the
 * schema alone, without evaluating the app's builder.
 */
const globalDatabaseBinding = (database: string): string => `DB_${database.toUpperCase()}`;

interface SchemaInfo {
    /**
     * Whether the schema declares a **D1-backed** `.global()` table — the only
     * flavour that needs the `DB` binding and the app's `.global({ d1 })` chain.
     * A `.global({ backend: "hyperdrive" })` table needs neither, and counting it
     * here demanded a D1 database of a project that has none.
     */
    hasD1GlobalTable: boolean;

    /** Whether the schema declares a `.global({ backend: "hyperdrive" })` table — needs the app's `.hyperdriveGlobal(...)` chain instead. Required, not optional: the only producer always knows the answer, and `?` made every consumer read a two-valued fact as three-valued. */
    hasHyperdriveGlobalTable: boolean;

    /**
     * Data-residency jurisdiction declared via `defineSchema(...).jurisdiction("…")`.
     * It pins the app's Durable Objects only; KV namespaces and R2 buckets carry
     * their own jurisdiction, set when they are created.
     */
    jurisdiction?: SchemaIR["jurisdiction"];

    /**
     * The named D1 databases the schema's tables use (`.global({ database })`), sorted. Each needs its own D1 binding,
     * named by {@link globalDatabaseBinding}; the default database keeps the `DB` binding `hasD1GlobalTable` asks for.
     */
    namedD1Databases?: ReadonlyArray<string>;
    /** Names of vector indexes declared via `.vectorize()` / `defineVectorIndex()`. */
    vectorIndexNames?: ReadonlyArray<string>;

    /**
     * Metadata properties declared filterable on a vector index. Cloudflare
     * needs an explicit metadata index per property before a `filter` can match
     * anything, so deploy provisions these and doctor reports them.
     */
    vectorMetadata?: ReadonlyArray<VectorMetadataDeclaration>;
}

interface DiscoverSchemaInfoResult {
    /** Parse error message, when the schema exists but could not be analyzed. */
    error?: string;
    /** Schema facts, or `undefined` when no `schema.ts` exists or parsing failed. */
    info: SchemaInfo | undefined;
}

/**
 * The kind a metadata filter sees: an absent value is simply not filterable, so
 * `v.optional(x)` and a `v.union(x, v.null())` index as `x`. A union whose other
 * members all share one kind (a string enum) indexes as that kind.
 */
const filterableKind = (validator: ValidatorIR | undefined): string | undefined => {
    if (validator?.kind === "optional") {
        return filterableKind(validator.inner);
    }

    if (validator?.kind === "union") {
        const kinds = new Set((validator.members ?? []).filter((member) => member.kind !== "null").map((member) => filterableKind(member)));

        return kinds.size === 1 ? [...kinds][0] : validator.kind;
    }

    return validator?.kind;
};

/**
 * Discover {@link SchemaInfo} for a project. Returns `{ info: undefined }` when
 * the project declares no `schema.ts` (not an error), or `{ info: undefined,
 * error }` when a present schema could not be parsed — callers decide whether a
 * parse failure is a warning (validator) or simply ignorable (inference).
 */
const parseSchemaInfo = (projectRoot: string, schemaDirectory: string): DiscoverSchemaInfoResult => {
    const schemaPath = join(projectRoot, schemaDirectory, "schema.ts");

    if (!existsSync(schemaPath)) {
        return { info: undefined };
    }

    try {
        // `noLib`: discovery only follows symbols (an `.extend(...)` argument to its
        // declaration), never a type, so parsing the default `lib.*.d.ts` set — most of
        // this program — bought nothing.
        const project = new Project({ compilerOptions: { noLib: true }, skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: false });
        // Pass `projectRoot` so a package-defined `.extend(...)` (resolved by
        // importing the dep) is seen here too — keeping binding inference + the
        // wrangler validator consistent with what codegen emits.
        const schema = discoverSchema(project, schemaPath, projectRoot);

        const shapeOf = (tableName: string): Record<string, ValidatorIR> => schema.tables.find((table) => table.name === tableName)?.shape ?? {};

        return {
            info: {
                hasD1GlobalTable: schema.tables.some((table) => isD1GlobalTable(table)),
                hasHyperdriveGlobalTable: schema.tables.some((table) => isHyperdriveGlobalTable(table)),
                namedD1Databases: namedGlobalDatabases(schema.tables),
                ...(schema.jurisdiction === undefined ? {} : { jurisdiction: schema.jurisdiction }),
                vectorIndexNames: schema.vectorIndexes.map((index) => index.name),
                vectorMetadata: schema.vectorIndexes.flatMap((index) =>
                    (index.metadata ?? []).map((property) => {
                        return { index: index.name, kind: filterableKind(shapeOf(index.table)[property]), property };
                    }),
                ),
            },
        };
    } catch (error: unknown) {
        return { error: error instanceof Error ? error.message : String(error), info: undefined };
    }
};

/** Discover the schema facts, memoised on `cache` when one is given. */
const discoverSchemaInfo = (projectRoot: string, schemaDirectory: string, cache?: DiscoveryCache): DiscoverSchemaInfoResult =>
    cache === undefined
        ? parseSchemaInfo(projectRoot, schemaDirectory)
        : cache.memo(`schema:${projectRoot}:${schemaDirectory}`, () => parseSchemaInfo(projectRoot, schemaDirectory));

export type { DiscoverSchemaInfoResult, SchemaInfo, VectorMetadataDeclaration };
export { discoverSchemaInfo, globalDatabaseBinding };
