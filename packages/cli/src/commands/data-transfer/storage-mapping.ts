/**
 * `lunora/import-convex.json`: the operator-confirmed statement of which columns
 * hold Convex storage ids, the rewrite that applies it, and the `--scan` pass
 * that proposes one.
 */
import { LunoraError } from "@lunora/errors";

import type { Logger } from "../../util/logger";
import type { ConvexSnapshot, ConvexSnapshotTable } from "../convex-snapshot";
import { CONVEX_STORAGE_TABLE, isConvexSystemTable, readSnapshotLines } from "../convex-snapshot";
import { readMappingJson, writeCandidateMapping } from "./mapping-file";
import { assertMappingObject, assertOptionalString, assertOptionalStringArray, isPlainObject } from "./mapping-shapes";
import { readStorageMetadata } from "./storage-blobs";
import { remapStorageReferences } from "./storage-remap";

/** Shape of the `lunora/import-convex.json` mapping file. */
interface ImportConvexMapping {
    keyPrefix?: string;
    storageColumns?: Record<string, string[]>;
}

/** The mapping file's name, inside the project's schema directory. */
const IMPORT_CONVEX_MAPPING_FILE = "import-convex.json";

/**
 * Narrow a parsed mapping file, or throw naming the offending key.
 *
 * A mapping that fails to parse must NOT degrade to "no mapping": the mapping is
 * what tells the importer which plain-string columns hold storage ids, so
 * silently dropping it turns a configured rewrite into a silent no-rewrite and
 * leaves every one of those columns pointing at a Convex id that no longer
 * resolves. Only a *missing* file is optional.
 */
const parseImportConvexMapping = (raw: unknown, mappingPath: string): ImportConvexMapping => {
    const candidate = assertMappingObject(raw, mappingPath);
    const keyPrefix = assertOptionalString(candidate, "keyPrefix", mappingPath);
    const columns = candidate["storageColumns"];

    if (columns !== undefined) {
        if (!isPlainObject(columns)) {
            throw new LunoraError("INTERNAL", `${mappingPath}: \`storageColumns\` must be an object of table → column names`);
        }

        for (const table of Object.keys(columns)) {
            assertOptionalStringArray(columns, table, `${mappingPath}: storageColumns`);
        }
    }

    return { keyPrefix, storageColumns: columns as Record<string, string[]> | undefined };
};

/**
 * Read `lunora/import-convex.json` from the project directory. Returns
 * `undefined` only when the file does not exist; an unreadable or invalid
 * mapping throws.
 */
const readImportConvexMapping = async (cwd: string, logger: Logger): Promise<ImportConvexMapping | undefined> => {
    const mapping = await readMappingJson(
        cwd,
        IMPORT_CONVEX_MAPPING_FILE,
        logger,
        (relative) => `no ${relative} found — rewriting only self-describing { $storage } refs (run with --scan to generate one)`,
    );

    return mapping === undefined ? undefined : parseImportConvexMapping(mapping.parsed, mapping.path);
};

/** Parse one scanned line, naming the table and line when it is not JSON. */
const parseScanLine = (line: string, table: string, lineNumber: number): Record<string, unknown> => {
    try {
        return JSON.parse(line) as Record<string, unknown>;
    } catch (error: unknown) {
        throw new LunoraError(
            "INTERNAL",
            `${table}/documents.jsonl line ${String(lineNumber)}: invalid JSON — ${error instanceof Error ? error.message : String(error)}`,
            {
                cause: error,
            },
        );
    }
};

/** Columns of one table whose values match a storage id, in first-seen order. */
const scanTableColumns = async (snapshot: ConvexSnapshot, tableEntry: ConvexSnapshotTable, storageIds: ReadonlySet<string>): Promise<string[]> => {
    // `--scan` is the rewrite run dry: an identity map and no `storageColumns` put every plain string matching a storage
    // id in `ambiguous`, tagged with its top-level column. `{ $storage }` objects rewrite silently and are not listed.
    const identity = new Map([...storageIds].map((id) => [id, id]));
    const columns: string[] = [];
    let lineNumber = 0;

    for await (const raw of readSnapshotLines(snapshot, tableEntry)) {
        const line = raw.trim();

        lineNumber += 1;

        if (line.length === 0) {
            continue;
        }

        const { ambiguous } = remapStorageReferences(parseScanLine(line, tableEntry.table, lineNumber), identity, tableEntry.table);

        for (const { column } of ambiguous) {
            if (!columns.includes(column)) {
                columns.push(column);
            }
        }
    }

    return columns;
};

/** Walk every application table, collecting the columns that hold storage ids. */
const collectStorageColumns = async (
    snapshot: ConvexSnapshot,
    convexTables: ReadonlyArray<ConvexSnapshotTable>,
    storageIds: ReadonlySet<string>,
): Promise<Record<string, string[]>> => {
    const storageColumns: Record<string, string[]> = {};

    for (const tableEntry of convexTables) {
        if (isConvexSystemTable(tableEntry.table)) {
            continue;
        }

        // eslint-disable-next-line no-await-in-loop -- sequential scan: each table stream is drained before the next
        const columns = await scanTableColumns(snapshot, tableEntry, storageIds);

        if (columns.length > 0) {
            storageColumns[tableEntry.table] = columns;
        }
    }

    return storageColumns;
};

/**
 * Scan a Convex export for plain-string columns whose values exactly match a
 * `_storage` id, and write the candidate `lunora/import-convex.json` the import
 * consumes.
 *
 * Exact-matching is a *candidate* detector, not an authority: a column of user
 * text could in principle contain a storage id, so the operator confirms the
 * file before the import rewrites anything.
 */
const scanStorageColumns = async (
    snapshot: ConvexSnapshot,
    convexTables: ReadonlyArray<ConvexSnapshotTable>,
    cwd: string,
    logger: Logger,
): Promise<ImportConvexMapping | undefined> => {
    const storageTable = convexTables.find((entry) => entry.table === CONVEX_STORAGE_TABLE);

    if (storageTable === undefined) {
        logger.error("no `_storage` table in this export — re-export with `npx convex export --include-file-storage`");

        return undefined;
    }

    const metadataRows = await readStorageMetadata(snapshot, storageTable, logger);
    const storageIds = new Set(metadataRows.map((row) => row.id));

    logger.info(`found ${String(storageIds.size)} storage ids`);

    const mapping: ImportConvexMapping = { keyPrefix: "", storageColumns: await collectStorageColumns(snapshot, convexTables, storageIds) };

    await writeCandidateMapping(mapping, cwd, IMPORT_CONVEX_MAPPING_FILE, logger, "review it");

    return mapping;
};

export type { ImportConvexMapping };
export { IMPORT_CONVEX_MAPPING_FILE, readImportConvexMapping, scanStorageColumns };
