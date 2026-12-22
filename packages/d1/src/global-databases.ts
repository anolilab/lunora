/**
 * The admin planes and the sibling-database reader of an app whose `.global()` tables live in more than one D1 database.
 *
 * Every plane is table-addressed, so it follows the database its table lives in: listing and export walk every
 * database, an import groups its rows by the database each row's table lives in, and a staged replace runs against the
 * one database its tables share. The planes that keep one changelog cursor (sync, point-in-time apply) cover the default
 * database only and answer with `GLOBAL_DATABASE_PLANE_UNSUPPORTED`.
 *
 * The generated worker builds one `D1Exec` per database (it owns the metering and retry wrappers) and hands the map here.
 */
import { LunoraError } from "@lunora/errors";
import type { CrossShardReadArgs, DatabaseWriterLike, QueryPage, SchemaLike } from "@lunora/shard-engine";
import { DEFAULT_GLOBAL_DATABASE, globalDatabaseOf } from "@lunora/shard-engine";

import type { ExportRow as GlobalExportRow, ImportResult as GlobalImportResult } from "./admin-export-import";
import { exportGlobalRows, importGlobalRows } from "./admin-export-import";
import type { D1Exec } from "./d1-ctx-db";
import { createD1CtxDb as createD1ContextDatabase } from "./d1-ctx-db";
import type { StagedCommitResult } from "./import-staging";
import { abortStagedGlobalRows, commitStagedGlobalRows, stageGlobalRows } from "./import-staging";
import type { FacetGlobalColumnOptions, GlobalFacetResult, GlobalTableInfo, GlobalTablePage, ReadGlobalTablePageOptions } from "./introspect";
import { facetGlobalColumn, listGlobalTables, readGlobalTablePage } from "./introspect";

/** One `D1Exec` per database, keyed by database name. The default database is `"default"`. */
type GlobalDatabaseExecs = Readonly<Record<string, D1Exec>>;

/** The database a table lives in; a table the schema does not own (an external one) is in the default database. */
const databaseOfTable = (schema: SchemaLike, table: string): string => globalDatabaseOf(schema.tables[table]);

const isGlobalTable = (schema: SchemaLike, table: string): boolean => schema.tables[table]?.shardMode?.kind === "global";

const execFor = (execs: GlobalDatabaseExecs, database: string): D1Exec => {
    const exec = execs[database];

    if (exec === undefined) {
        throw new LunoraError("MISCONFIGURED", `.global(): no D1 binding resolves for the database "${database}"`);
    }

    return exec;
};

/** The databases in a stable order, the default one first: it is the one every app has. */
const orderedDatabases = (execs: GlobalDatabaseExecs): [string, D1Exec][] => {
    const rank = (name: string): number => (name === DEFAULT_GLOBAL_DATABASE ? 0 : 1);

    return Object.entries(execs).toSorted(([left], [right]) => rank(left) - rank(right) || left.localeCompare(right));
};

/**
 * Refuse two databases that resolve to one D1 binding. They would share a provisioning scope and a bookmark domain, so
 * each would create the other's tables in it and find its own missing. Compared by identity over every pair, the way
 * the provisioning sweep and the ctx-db's own caches key a binding.
 */
const assertDistinctGlobalBindings = (bindings: Readonly<Record<string, unknown>>): void => {
    const entries = Object.entries(bindings);

    for (const [index, [first, firstBinding]] of entries.entries()) {
        for (const [second, secondBinding] of entries.slice(index + 1)) {
            if (firstBinding === secondBinding) {
                throw new LunoraError(
                    "MISCONFIGURED",
                    `.global({ databases }): "${first}" and "${second}" resolve to the same D1 binding; give every database its own binding`,
                );
            }
        }
    }
};

/** An admin plane with one changelog cursor, which a named database does not have yet: answer with the reason rather than leave it unset. */
const refuseGlobalPlane =
    (plane: string): (() => never) =>
    (): never => {
        throw new LunoraError(
            "GLOBAL_DATABASE_PLANE_UNSUPPORTED",
            `${plane} covers the default global database only, and this schema names another with .global({ database })`,
            { status: 400 },
        );
    };

/** The studio's global browser over every database: listing tags each table with its database; a table-addressed read follows the table's own. */
const createRoutedGlobalIntrospector = (schema: SchemaLike, execs: GlobalDatabaseExecs): RoutedGlobalIntrospector => {
    const route = (table: string, database: string | undefined): { database: string; exec: D1Exec } => {
        const name = database ?? databaseOfTable(schema, table);

        return { database: name, exec: execFor(execs, name) };
    };

    return {
        facetColumn: (options: FacetGlobalColumnOptions): Promise<GlobalFacetResult> => {
            const { database, exec } = route(options.table, options.database);

            return facetGlobalColumn(exec, schema, { ...options, database });
        },
        listTables: async (): Promise<(GlobalTableInfo & { database: string })[]> => {
            const perDatabase = await Promise.all(
                orderedDatabases(execs).map(async ([database, exec]) => {
                    const tables = await listGlobalTables(exec, schema, database);

                    return tables.map((entry) => {
                        return { ...entry, database };
                    });
                }),
            );

            return perDatabase.flat();
        },
        readTablePage: (options: ReadGlobalTablePageOptions): Promise<GlobalTablePage> => {
            const { database, exec } = route(options.table, options.database);

            return readGlobalTablePage(exec, schema, { ...options, database });
        },
    };
};

/** The introspector the worker's `globalIntrospector` option takes, over every database. */
interface RoutedGlobalIntrospector {
    facetColumn: (options: FacetGlobalColumnOptions) => Promise<GlobalFacetResult>;
    listTables: () => Promise<(GlobalTableInfo & { database: string })[]>;
    readTablePage: (options: ReadGlobalTablePageOptions) => Promise<GlobalTablePage>;
}

/** The staged-replace hooks the worker's `importGlobalsStaging` option takes, plus the scope check the runtime calls first. */
interface RoutedImportStaging {
    abort: (request: { generation: string; session: string }) => Promise<void>;
    assertScope: (tables: ReadonlyArray<string>) => void;
    commit: (request: { generation: string; session: string; staged: boolean; tables: ReadonlyArray<string> }) => Promise<StagedCommitResult>;
    stage: (request: {
        generation: string;
        rows: ReadonlyArray<{ doc: Record<string, unknown>; line: number; table: string }>;
        session: string;
        tables: ReadonlyArray<string>;
    }) => ReturnType<typeof stageGlobalRows>;
}

/** The request `importGlobals` receives: rows of any `.global()` table, each carrying its own physical line. */
interface RoutedImportRequest {
    dryRun?: boolean;
    onConflict?: "replace" | "skip";
    rows: ReadonlyArray<{ doc: Record<string, unknown>; line: number; op?: "delete"; table: string }>;
    startLine?: number;
}

/** An import over every database: each row goes to the writer of the database its table lives in, and the results add up. */
const createRoutedGlobalImporter =
    (schema: SchemaLike, execs: GlobalDatabaseExecs, cdc: boolean): ((request: RoutedImportRequest) => Promise<GlobalImportResult>) =>
    async (request: RoutedImportRequest): Promise<GlobalImportResult> => {
        const rowsByDatabase = new Map<string, RoutedImportRequest["rows"][number][]>();

        for (const row of request.rows) {
            const database = databaseOfTable(schema, row.table);
            const rows = rowsByDatabase.get(database) ?? [];

            rows.push(row);
            rowsByDatabase.set(database, rows);
        }

        const total: GlobalImportResult = { conflicts: 0, deleted: 0, errors: [], inserted: {}, replaced: 0 };

        // Sequential on purpose: each database commits on its own, and a failure leaves the earlier ones written.
        for (const [database, rows] of rowsByDatabase) {
            const exec = execFor(execs, database);
            // eslint-disable-next-line no-await-in-loop -- see above: one database at a time.
            const result = await importGlobalRows(
                createD1ContextDatabase({ cdc: cdc && database === DEFAULT_GLOBAL_DATABASE, database, exec, schema }),
                schema,
                {
                    dryRun: request.dryRun === true,
                    exec,
                    onConflict: request.onConflict ?? "skip",
                    rows: rows.map((row) => {
                        return { doc: row.doc, line: row.line, ...(row.op === undefined ? {} : { op: row.op }), table: row.table };
                    }),
                    ...(request.startLine === undefined ? {} : { startLine: request.startLine }),
                },
            );

            total.conflicts += result.conflicts;
            total.deleted += result.deleted;
            total.errors.push(...result.errors);
            total.replaced += result.replaced;

            for (const [table, count] of Object.entries(result.inserted)) {
                total.inserted[table] = (total.inserted[table] ?? 0) + count;
            }
        }

        return total;
    };

/**
 * A staged replace import over every database. It runs against the one database its `.global()` tables share: a replace
 * that spans several cannot commit atomically, so `assertScope` refuses it, and the runtime asks before it writes
 * anything.
 */
const createRoutedGlobalImportStaging = (schema: SchemaLike, execs: GlobalDatabaseExecs, cdc: boolean): RoutedImportStaging => {
    const scopeDatabases = (tables: ReadonlyArray<string>): string[] => [
        ...new Set(tables.filter((table) => isGlobalTable(schema, table)).map((table) => databaseOfTable(schema, table))),
    ];

    const assertScope = (tables: ReadonlyArray<string>): void => {
        const names = scopeDatabases(tables);

        if (names.length > 1) {
            throw new LunoraError(
                "GLOBAL_DATABASE_PLANE_UNSUPPORTED",
                `a replace import cannot cover tables of more than one global database (${names.join(", ")}); import each database's tables in its own replace`,
                { status: 400 },
            );
        }
    };

    const forTables = (tables: ReadonlyArray<string>): { database: string; exec: D1Exec } => {
        assertScope(tables);

        const database = scopeDatabases(tables)[0] ?? DEFAULT_GLOBAL_DATABASE;

        return { database, exec: execFor(execs, database) };
    };

    return {
        // A session names no table when it is abandoned, so every database drops what it staged under it.
        abort: async (request: { generation: string; session: string }): Promise<void> => {
            await Promise.all(Object.values(execs).map((exec) => abortStagedGlobalRows(exec, request.session, request.generation)));
        },
        assertScope,
        commit: (request: { generation: string; session: string; staged: boolean; tables: ReadonlyArray<string> }) => {
            const { database, exec } = forTables(request.tables);

            return commitStagedGlobalRows(
                createD1ContextDatabase({ cdc: cdc && database === DEFAULT_GLOBAL_DATABASE, database, exec, schema }),
                exec,
                schema,
                request,
            );
        },
        stage: (request: {
            generation: string;
            rows: ReadonlyArray<{ doc: Record<string, unknown>; line: number; table: string }>;
            session: string;
            tables: ReadonlyArray<string>;
        }) => {
            const { database, exec } = forTables(request.tables);

            return stageGlobalRows(exec, schema, { ...request, database });
        },
    };
};

/** Export every database's tables, the default database first. `tables` is the allowlist, empty for every table. */
const createRoutedGlobalExporter = (
    schema: SchemaLike,
    execs: GlobalDatabaseExecs,
): ((request: { tables: ReadonlyArray<string> }) => AsyncGenerator<GlobalExportRow, void, undefined>) =>
    async function* exportRoutedGlobals(request: { tables: ReadonlyArray<string> }): AsyncGenerator<GlobalExportRow, void, undefined> {
        for (const [database, exec] of orderedDatabases(execs)) {
            yield* exportGlobalRows(exec, schema, { database, tables: request.tables });
        }
    };

/**
 * The reader a writer uses for a relation whose target lives in a sibling database. The hop is one read through that
 * database's own writer, with the child's read policy applied: the policy filter arrives folded into `where`, and the
 * policies of the tables a nested `with` reaches arrive as data and are rebuilt into the `relationBaseWhere` the engine
 * threads down, exactly as the cross-shard serving side does. Dropping them would return rows the caller cannot read.
 */
const createCrossDatabaseReader =
    (schema: SchemaLike, writerFor: (database: string) => DatabaseWriterLike | undefined): ((table: string, args: CrossShardReadArgs) => Promise<QueryPage>) =>
    async (table: string, args: CrossShardReadArgs): Promise<QueryPage> => {
        const database = databaseOfTable(schema, table);
        const sibling = writerFor(database);

        if (sibling === undefined) {
            throw new LunoraError("MISCONFIGURED", `.global(): no D1 binding resolves for the database "${database}", which holds "${table}"`);
        }

        const { relationPolicies = {}, ...rest } = args;

        return sibling.findMany(table, { ...rest, relationBaseWhere: (relationTable: string) => relationPolicies[relationTable] });
    };

export type { GlobalDatabaseExecs, RoutedGlobalIntrospector, RoutedImportRequest, RoutedImportStaging };
export {
    assertDistinctGlobalBindings,
    createCrossDatabaseReader,
    createRoutedGlobalExporter,
    createRoutedGlobalImporter,
    createRoutedGlobalImportStaging,
    createRoutedGlobalIntrospector,
    refuseGlobalPlane,
};
