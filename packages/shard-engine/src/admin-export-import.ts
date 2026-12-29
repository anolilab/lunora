/**
 * Per-shard admin bulk export/import helpers.
 *
 * The `convex import`/`convex export` analog. The runtime fans calls out per
 * shard via `orchestrateExport`/`orchestrateImport`; each shard runs
 * the helpers below against its own SQLite handle. NDJSON is emitted as a
 * `{table,doc}` row per line — no enveloping array — so the worker can stream
 * the response without buffering the whole snapshot in memory.
 *
 * Globally-scoped (`.global()`) tables live in D1, not the DO, so this module
 * deliberately skips them — the worker reads them through `@lunora/d1`'s
 * sibling helpers and concatenates the two streams.
 */
import { toErrorBody } from "@lunora/errors";

import { COMMIT_SEQ_FIELD } from "./ctx-db-commit-seq";
import type { DatabaseWriterLike, SchemaLike } from "./schema-types";

/** One NDJSON line: a row from `table` shaped per its schema. */
interface ExportRow {
    doc: Record<string, unknown>;
    table: string;
}

/**
 * One row that could not be inserted during an import. The line number is
 * 1-based and refers to the row's position in the inbound stream the shard
 * received — handy when correlating bulk-import failures with the source file.
 */
interface ImportError {
    code: string;
    line: number;
    message: string;
    table: string;
}

interface ExportShardArgs {
    /**
     * Per-table batch size when scanning. Defaults to 200 — keeps individual
     * SQLite `SELECT`s small enough that a stream cancellation surfaces
     * promptly instead of waiting on a huge page to finish materializing.
     */
    batchSize?: number;

    /**
     * Tables to export. When omitted, every shard-local user table in the
     * schema is exported. Globals are always skipped — the worker handles those.
     */
    tables?: ReadonlyArray<string>;
}

/**
 * What an import row whose `_id` already exists in its table does: `"skip"`
 * counts it as a conflict and leaves the stored row unchanged; `"replace"`
 * overwrites the stored row with the row's fields, keeping its `_id` and taking
 * its `_creationTime`.
 */
type ImportConflictMode = "replace" | "skip";

/**
 * One inbound import row. `op: "delete"` removes the stored row whose `_id` the
 * doc carries instead of writing the doc: a replace-mode restore prunes the rows
 * its source no longer has this way, routed to the shard by the same doc fields
 * an insert would be.
 */
interface ImportRow extends ExportRow {
    /** `"delete"` removes the row the doc's `_id` names; any other value is refused as a BAD_ROW, never read as an insert. */
    op?: string;
}

interface ImportShardArgs {
    /**
     * Honour rows tagged `op: "delete"`. Off unless set: a row that asks for a delete without it is a BAD_ROW and the stored row
     * stays, so a caller that has not opted in (a change-feed dump fed to an import, say) never removes data by accident.
     */
    deletes?: boolean;

    /**
     * Check every row and report what the import would reject, writing nothing.
     *
     * Only the shape is checked here: the envelope, undeclared fields and each
     * declared validator. A row that passes can still fail the real import when
     * it writes. Its `_id` may already be in use (a conflict, or an `ID_COLLISION`
     * when another table holds it), and the writer enforces foreign keys and
     * unique indexes. Those are only knowable by writing, so a dry run is a
     * partial answer: a clean dry run does not promise a clean import.
     */
    dryRun?: boolean;

    /**
     * Replace prune: with {@link ImportShardArgs.replaceTables}, once every row
     * landed, every row of those tables whose `_id` is neither here nor in `rows`
     * is deleted. A staged commit writes its rows page by page and prunes once,
     * passing every staged `_id`; absent ⇒ no prune.
     */
    keepIds?: ReadonlySet<string>;
    /** See {@link ImportConflictMode}. Defaults to `"skip"`. A dry run probes nothing, so the mode does not change its answer. */
    onConflict?: ImportConflictMode;

    /**
     * Replace mode: rows of these tables overwrite an existing row with the same
     * `_id` whatever `onConflict` says, and a row outside them (or without an
     * `_id`) is refused. Absent ⇒ an ordinary import under `onConflict`. With
     * {@link ImportShardArgs.keepIds} the tables end up holding exactly the kept
     * rows.
     *
     * The helper does not open a transaction; the caller runs a replace inside
     * one and rolls it back when the result carries any error, so a refused
     * replace leaves the shard as it was.
     */
    replaceTables?: ReadonlyArray<string>;
    /** Inbound NDJSON rows. Order is preserved on disk. */
    rows: ReadonlyArray<ImportRow>;
    /** Starting line number (1-based) for error attribution. Defaults to 1. */
    startLine?: number;
}

interface ImportShardResult {
    /** Skipped rows whose `_id` conflicted with an existing document in the same table. */
    conflicts: number;
    /** Stored rows removed by `op: "delete"` rows. A delete whose `_id` is already gone removes nothing and is not counted. */
    deleted: number;
    errors: ImportError[];
    /** Number of rows successfully inserted, per table (in a replace import, overwritten rows included). */
    inserted: Record<string, number>;
    /** Replace mode only: rows removed per table because the import did not carry them. */
    pruned?: Record<string, number>;
    /** Existing rows overwritten under `onConflict: "replace"`. A replace import counts its overwrites in `inserted` instead. */
    replaced: number;
}

const DEFAULT_BATCH_SIZE = 200;

/** The table `name` declares, or `undefined`: a name off the wire may be `constructor` or `__proto__`, which a bare index resolves to a prototype member. */
const declaredTable = (schema: SchemaLike, name: string): SchemaLike["tables"][string] | undefined =>
    Object.hasOwn(schema.tables, name) ? schema.tables[name] : undefined;

/**
 * Filter the schema's table list down to the shard-local user tables that
 * should be exported. `.global()` tables are excluded; an explicit allowlist
 * narrows further. Order: schema-declaration order, then allowlist order.
 */
const selectExportTables = (schema: SchemaLike, requested?: ReadonlyArray<string>): string[] => {
    const isShardLocal = (table: string): boolean => {
        const definition = declaredTable(schema, table);

        return definition !== undefined && definition.shardMode?.kind !== "global";
    };

    return (requested && requested.length > 0 ? [...requested] : Object.keys(schema.tables)).filter((name) => isShardLocal(name));
};

/**
 * Read every row in `table` and yield it as an {@link ExportRow}. Walks in
 * keyset batches of `batchSize` (default 200) so a 1M-row table doesn't
 * inflate the JS heap with a single materialized array.
 *
 * `includeDeleted` because a snapshot is not a user-facing list read: a
 * `.softDelete()` tombstone is a row the deployment still holds, `restore()`
 * still reaches and the changefeed still reports. Without it the default
 * soft-delete scope filtered every tombstone out, so a backup — and the replica
 * bootstrap that rides the same path — came back with nothing left to restore.
 * The D1 half of the snapshot has always exported them.
 */
const exportShardTable = async function* (
    writer: DatabaseWriterLike,
    table: string,
    batchSize: number = DEFAULT_BATCH_SIZE,
): AsyncGenerator<ExportRow, void, undefined> {
    // eslint-disable-next-line unicorn/no-null -- keyset cursor sentinel: null means "start of table", matching QueryArgs.cursor's wire type
    let cursor: null | string = null;
    let done = false;

    while (!done) {
        // eslint-disable-next-line no-await-in-loop -- keyset pagination: each page's cursor depends on the previous page
        const page = await writer.findMany(table, { cursor, includeDeleted: true, limit: batchSize });

        for (const record of page.page) {
            yield { doc: record, table };
        }

        cursor = page.continueCursor;
        // Stop when the reader says it's done or hands back no further cursor.
        done = page.isDone || cursor === null;
    }
};

/**
 * Yield every {@link ExportRow} this shard owns across `tables`. Tables are
 * walked in the order returned by {@link selectExportTables}.
 */
const exportShardRows = async function* (writer: DatabaseWriterLike, schema: SchemaLike, args: ExportShardArgs): AsyncGenerator<ExportRow, void, undefined> {
    const tables = selectExportTables(schema, args.tables);
    const batchSize = args.batchSize ?? DEFAULT_BATCH_SIZE;

    for (const table of tables) {
        yield* exportShardTable(writer, table, batchSize);
    }
};

/** Framework-managed fields stripped before shape validation and re-applied verbatim on insert. */
const FRAMEWORK_FIELDS = new Set(["_creationTime", "_id"]);

/**
 * Run each declared column's parser against `payload`. Returns an error string
 * on the first failure, or `undefined` when every field validates.
 * @returns an error string on the first validation failure, or `undefined` when every field is valid
 */
const validateAgainstShape = (definition: SchemaLike["tables"][string], payload: Record<string, unknown>): string | undefined => {
    for (const [field, validator] of Object.entries(definition.shape)) {
        const candidate = payload[field];

        if (candidate === undefined && validator.kind === "optional") {
            continue;
        }

        const parser = (validator as { parse?: (value: unknown) => unknown }).parse;

        if (typeof parser !== "function") {
            // Validator surface in this package is structural; if a validator
            // omits `parse` we conservatively skip the per-field check rather
            // than reject every row.
            continue;
        }

        try {
            parser(candidate);
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);

            return `field "${field}": ${message}`;
        }
    }

    return undefined;
};

/**
 * Validate `record` against the table's declared `defineTable({...})` shape, the
 * same parser path `validateArgs` uses for function args. Returns `undefined` on
 * success or an error string. `_id` and `_creationTime` are tolerated as raw
 * fields and re-applied on the writer side — the shape parser otherwise
 * rejects unknown keys.
 * @returns `undefined` on success, or an error string describing the first validation failure
 */
const validateImportRow = (schema: SchemaLike, table: string, record: Record<string, unknown>): string | undefined => {
    const definition = declaredTable(schema, table);

    if (!definition) {
        return `unknown table: ${table}`;
    }

    // Globals live in D1, not the shard — refuse them here so a crafted row
    // can't smuggle a `.global()` table through the shard import path. Mirror
    // `selectExportTables`' shard-local check exactly.
    if (definition.shardMode?.kind === "global") {
        return `table "${table}" is a global (.global()) table and is not importable through the shard import path`;
    }

    // A present system field the writer cannot use is dropped and regenerated, silently giving the row a new identity.
    const id = record["_id"];
    const creationTime = record["_creationTime"];

    if (id !== undefined && (typeof id !== "string" || id === "")) {
        return 'field "_id": must be a non-empty string';
    }

    if (creationTime !== undefined && (typeof creationTime !== "number" || !Number.isFinite(creationTime))) {
        return 'field "_creationTime": must be a finite number';
    }

    // Strip framework-managed fields before validating against the user shape.
    // Both are reapplied verbatim on insert so the round-trip is byte-identical.
    const payload = Object.fromEntries(Object.entries(record).filter(([key]) => !FRAMEWORK_FIELDS.has(key)));

    // Reject keys that aren't declared in the table's shape (nor the
    // framework-managed `_id`/`_creationTime` already stripped above).
    // Otherwise an undeclared field passes validation untouched and gets
    // persisted verbatim by the writer.
    //
    // `Object.hasOwn`, never `key in shape`: `in` walks the prototype chain, so
    // `constructor`, `toString` and `__proto__` passed as declared fields and
    // reached the writer unvalidated.
    for (const key of Object.keys(payload)) {
        if (!Object.hasOwn(definition.shape, key)) {
            return `unexpected field "${key}": not declared in table "${table}"`;
        }
    }

    return validateAgainstShape(definition, payload);
};

/** Outcome of importing one row: a recorded error, a skipped conflict, or a successful insert into `table`. */
type RowOutcome =
    | { error: ImportError; kind: "error" }
    | { kind: "absent" }
    | { kind: "conflict" }
    | { kind: "deleted" }
    | { kind: "inserted"; table: string }
    | { kind: "replaced" };

/** The table that holds `explicitId`, `undefined` when none does. A failed probe throws. */
const findIdOwner = async (writer: DatabaseWriterLike, table: string, explicitId: string): Promise<string | undefined> => {
    if (writer.lookupById) {
        const located = await writer.lookupById(explicitId);

        return located === null ? undefined : located.tableName;
    }

    return (await writer.get(table, explicitId)) === null ? undefined : table;
};

/**
 * The name of the table that already holds `explicitId`, or `undefined` when the
 * id is free. `table` itself means an append-mode conflict; any other name is a
 * cross-table collision.
 *
 * Scoping matters. The probe used to be a bare `writer.get(explicitId)`, which
 * resolves an id across every table — so a row whose id merely coincided with
 * one in an unrelated table was counted as a conflict and dropped, and the
 * caller saw a `conflicts` tally it could not tell apart from a real collision.
 * A genuine cross-table collision is not a conflict either: ids are unique
 * per-shard, not per-table, so inserting one would leave two tables claiming the
 * same id and every by-id read resolving to whichever the probe hit first. It is
 * reported per row instead.
 */
const locateExistingId = async (writer: DatabaseWriterLike, table: string, explicitId: string): Promise<string | undefined> => {
    try {
        return await findIdOwner(writer, table, explicitId);
    } catch {
        // An unknown-table failure here is surfaced when the insert runs against
        // the real schema.
        return undefined;
    }
};

/**
 * Drop the system fields the writer re-derives on insert.
 *
 * `_commitSeq` is injected into the stored document of every `.commitOrdered()`
 * table (see `ctx-db-commit-seq.ts`) and so rides out on export — but it is
 * neither a framework field nor declared in `definition.shape`, so validation
 * rejected it as an "unexpected field" and EVERY row of such a table failed to
 * restore (with the request still returning 200 and an `errors` array).
 *
 * Stripped rather than tolerated: the value is a PER-SHARD counter, so replaying
 * one shard's numbering into another would break the `_commitSeq > cursor`
 * monotonicity the changefeed depends on. `insert` allocates a fresh one.
 */
const stripDerivedFields = (document: Record<string, unknown>): Record<string, unknown> =>
    COMMIT_SEQ_FIELD in document ? Object.fromEntries(Object.entries(document).filter(([key]) => key !== COMMIT_SEQ_FIELD)) : document;

/**
 * The first shape error in an inbound row, or `undefined` when the row fits its
 * table. This is the whole of a dry run, and the first half of a real import.
 * Sharing it is what keeps a dry run from approving a row the import would refuse.
 */
const rowShapeError = (schema: SchemaLike, row: ExportRow, line: number): ImportError | undefined => {
    const { table } = row;

    if (typeof table !== "string" || table.length === 0) {
        return { code: "BAD_ROW", line, message: "row is missing `table`", table };
    }

    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- `doc` is parsed wire data; the declared type can't be trusted at runtime
    if (!row.doc || typeof row.doc !== "object" || Array.isArray(row.doc)) {
        return { code: "BAD_ROW", line, message: "row is missing or malformed `doc`", table };
    }

    const failure = validateImportRow(schema, table, stripDerivedFields(row.doc));

    return failure === undefined ? undefined : { code: "VALIDATION_ERROR", line, message: failure, table };
};

/**
 * Why a delete row is unusable, or `undefined`. A delete carries no new data, so
 * only the envelope and the `_id` it names are checked, never the table shape.
 */
const deleteRowError = (schema: SchemaLike, row: ImportRow, line: number): ImportError | undefined => {
    const definition = declaredTable(schema, row.table);

    if (definition === undefined) {
        return { code: "BAD_ROW", line, message: `unknown table: ${row.table}`, table: row.table };
    }

    if (definition.shardMode?.kind === "global") {
        return {
            code: "BAD_ROW",
            line,
            message: `table "${row.table}" is a global (.global()) table and is not importable through the shard import path`,
            table: row.table,
        };
    }

    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- `doc` is parsed wire data; the declared type can't be trusted at runtime
    return typeof row.doc?.["_id"] === "string" ? undefined : { code: "BAD_ROW", line, message: "a delete row needs the `_id` to delete", table: row.table };
};

/**
 * Remove the stored row a delete row names. Hard, like the admin bulk delete: a
 * restore that left `.softDelete()` tombstones would still hold the rows it was
 * asked to remove. Without the schema's `onDelete` actions: the file says what
 * each of its tables holds, and a cascade would change tables it never names. An
 * `_id` already gone is `absent`, so a re-run converges.
 */
const deleteOneRow = async (writer: DatabaseWriterLike, schema: SchemaLike, row: ImportRow, line: number): Promise<RowOutcome> => {
    const envelopeError = deleteRowError(schema, row, line);

    if (envelopeError !== undefined) {
        return { error: envelopeError, kind: "error" };
    }

    const id = row.doc["_id"] as string;

    // One `try` over the probe and the delete: a probe that fails is an error row, never `absent`, or a prune
    // would report a clean run over a row it never removed.
    try {
        const owner = await findIdOwner(writer, row.table, id);

        if (owner === undefined) {
            return { kind: "absent" };
        }

        if (owner !== row.table) {
            return {
                error: { code: "ID_COLLISION", line, message: `_id "${id}" belongs to table "${owner}", not "${row.table}"`, table: row.table },
                kind: "error",
            };
        }

        await writer.delete(row.table, id, { hard: true, skipOnDelete: true });

        return { kind: "deleted" };
    } catch (error: unknown) {
        const { body } = toErrorBody(error, { fallbackCode: "DELETE_FAILED" });

        return { error: { code: body.code, line, message: body.message, table: row.table }, kind: "error" };
    }
};

/** Validate, conflict-check and insert one inbound row, returning its outcome. */
const importOneRow = async (
    writer: DatabaseWriterLike,
    schema: SchemaLike,
    row: ExportRow,
    line: number,
    onConflict: ImportConflictMode,
): Promise<RowOutcome> => {
    const shapeError = rowShapeError(schema, row, line);

    if (shapeError !== undefined) {
        return { error: shapeError, kind: "error" };
    }

    const { table } = row;
    const stripped = stripDerivedFields(row.doc);

    // v1 mode is `append`: when `_id` collides in its own table, skip the row and
    // count it. The same id under a DIFFERENT table is not a conflict to skip —
    // it is unrepresentable (ids resolve per shard, not per table), so say so.
    const explicitId = typeof stripped["_id"] === "string" ? stripped["_id"] : undefined;

    const owner = explicitId === undefined ? undefined : await locateExistingId(writer, table, explicitId);

    if (owner !== undefined && owner !== table) {
        return { error: { code: "ID_COLLISION", line, message: `_id "${String(explicitId)}" already belongs to table "${owner}"`, table }, kind: "error" };
    }

    if (owner === table && explicitId !== undefined) {
        if (onConflict !== "replace") {
            return { kind: "conflict" };
        }

        try {
            // `replace` takes the id as its own argument; the trusted-replay
            // `allowExplicitId` is what lets the row's `_creationTime` stand.
            const fields = { ...stripped };

            delete fields["_id"];

            await writer.replace(table, explicitId, fields, { allowExplicitId: true });

            return { kind: "replaced" };
        } catch (error: unknown) {
            const { body } = toErrorBody(error, { fallbackCode: "REPLACE_FAILED" });

            return { error: { code: body.code, line, message: body.message, table }, kind: "error" };
        }
    }

    try {
        // Trusted import path: this is a snapshot round-trip, so a `_id`
        // carried on the row is intentional and must be preserved (the default
        // mutation path drops client-chosen ids).
        await writer.insert(table, stripped, { allowExplicitId: true });

        return { kind: "inserted", table };
    } catch (error: unknown) {
        // Routed through `toErrorBody` rather than the naked `error.message`/`.code`
        // this used to embed directly: a recognized `LunoraError` (e.g. the
        // `NOT_UNIQUE` conflict `ctx-db.ts` throws on an `_id` collision) still
        // surfaces its real code/message, but an internal-coded or unrecognized
        // throw is redacted instead of leaking raw error text into the admin
        // import response.
        const { body } = toErrorBody(error, { fallbackCode: "INSERT_FAILED" });

        return { error: { code: body.code, line, message: body.message, table }, kind: "error" };
    }
};

/** A row whose `op` is set to anything but `"delete"` is refused, never read as an insert. */
const opError = (row: ImportRow, line: number, deletes: boolean): ImportError | undefined => {
    if (row.op === "delete") {
        return deletes ? undefined : { code: "BAD_ROW", line, message: 'a row with `op: "delete"` needs `deletes: true` on the import', table: row.table };
    }

    return row.op === undefined
        ? undefined
        : { code: "BAD_ROW", line, message: `row \`op\` must be "delete" when set, got ${JSON.stringify(row.op)}`, table: row.table };
};

/**
 * Replace mode's second half: hard-delete every row of `tables` whose `_id` the
 * import did not carry. Runs after the writes, so a delete that cascades can
 * only reach rows the snapshot does not hold either. Ids are collected before
 * any delete, so the keyset walk never pages over rows it is removing.
 */
const pruneTables = async (writer: DatabaseWriterLike, tables: ReadonlyArray<string>, keep: ReadonlySet<string>): Promise<Record<string, number>> => {
    const pruned: Record<string, number> = {};

    for (const table of tables) {
        const doomed: string[] = [];

        // eslint-disable-next-line no-await-in-loop -- tables are pruned one at a time through the one writer
        for await (const { doc } of exportShardTable(writer, table)) {
            const id = doc["_id"];

            if (typeof id === "string" && !keep.has(id)) {
                doomed.push(id);
            }
        }

        for (const id of doomed) {
            // eslint-disable-next-line no-await-in-loop -- deletes run in order through the one writer (cascades included)
            await writer.delete(table, id, { hard: true });
        }

        pruned[table] = doomed.length;
    }

    return pruned;
};

/**
 * Why a replace import cannot take `row`, or `undefined`. A replace keeps rows by
 * `_id`, so a row without one would be written and then pruned as "not in the
 * import".
 */
const replaceRefusal = (scope: ReadonlySet<string>, row: ExportRow): string | undefined => {
    if (!scope.has(row.table)) {
        return `table "${row.table}" is not in this replace import's tables`;
    }

    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- `doc` is parsed wire data; the declared type can't be trusted at runtime
    return typeof row.doc?.["_id"] === "string" ? undefined : "a replace import row must carry its `_id`";
};

const applyRow = async (
    writer: DatabaseWriterLike,
    schema: SchemaLike,
    row: ImportRow,
    line: number,
    onConflict: ImportConflictMode,
    deletes: boolean,
): Promise<RowOutcome> => {
    const refused = opError(row, line, deletes);

    if (refused !== undefined) {
        return { error: refused, kind: "error" };
    }

    return row.op === "delete" ? deleteOneRow(writer, schema, row, line) : importOneRow(writer, schema, row, line, onConflict);
};

/** The running counts of one import, the result minus `pruned`. */
type ImportTally = Omit<ImportShardResult, "pruned">;

/**
 * Fold one row's outcome into `tally`. A replace import reports rows written per table, overwrites included: its tables
 * end up holding exactly these rows, so "how many landed in each" is the count that matters there.
 */
const tallyOutcome = (tally: ImportTally, outcome: RowOutcome, table: string, replaceMode: boolean): void => {
    const insertedInto = (name: string): void => {
        // eslint-disable-next-line no-param-reassign -- `tally` is the caller-owned accumulator of one import
        tally.inserted[name] = (tally.inserted[name] ?? 0) + 1;
    };

    switch (outcome.kind) {
        case "absent": {
            break;
        }
        case "conflict": {
            // eslint-disable-next-line no-param-reassign -- as above
            tally.conflicts += 1;

            break;
        }
        case "deleted": {
            // eslint-disable-next-line no-param-reassign -- as above
            tally.deleted += 1;

            break;
        }
        case "error": {
            tally.errors.push(outcome.error);

            break;
        }
        case "replaced": {
            if (replaceMode) {
                insertedInto(table);
            } else {
                // eslint-disable-next-line no-param-reassign -- as above
                tally.replaced += 1;
            }

            break;
        }
        default: {
            insertedInto(outcome.table);
        }
    }
};

/** The shard-local tables a replace import may write. Not `selectExportTables`: it reads an empty list as "every table". */
const replaceScopeOf = (schema: SchemaLike, requested: ReadonlyArray<string> | undefined): string[] | undefined =>
    requested?.filter((table) => {
        const definition = declaredTable(schema, table);

        return definition !== undefined && definition.shardMode?.kind !== "global";
    });

/** A dry run's verdict on one row: the shape error it would be refused with, without reaching the writer. */
const dryRunError = (schema: SchemaLike, row: ImportRow, line: number, deletes: boolean): ImportError | undefined =>
    opError(row, line, deletes) ?? (row.op === "delete" ? deleteRowError(schema, row, line) : rowShapeError(schema, row, line));

/**
 * Re-insert every row in `args.rows` through the writer, validating each one
 * against the table's declared shape. Rows that fail validation are recorded
 * in the result's `errors` array; rows whose `_id` already exists in the SAME
 * table are skipped and counted in `conflicts` (`onConflict: "skip"`) or
 * overwritten and counted in `replaced` (`onConflict: "replace"`), or overwritten
 * and counted in `inserted` in a replace import's tables (see
 * `ImportShardArgs.replaceTables`), and one already
 * held by a different table is an `ID_COLLISION` error.
 * All `inserted` counts are bucketed per table.
 *
 * The writer is responsible for invoking this from within the appropriate
 * transaction; this helper takes no SQL handle of its own. With `dryRun` set it
 * writes nothing and reports only the shape errors (see `ImportShardArgs.dryRun`).
 */
const importShardRows = async (writer: DatabaseWriterLike, schema: SchemaLike, args: ImportShardArgs): Promise<ImportShardResult> => {
    const tally: ImportTally = { conflicts: 0, deleted: 0, errors: [], inserted: {}, replaced: 0 };
    let line = (args.startLine ?? 1) - 1;
    const replaceTables = replaceScopeOf(schema, args.replaceTables);
    const scope = new Set(replaceTables);
    const onConflict = replaceTables === undefined ? (args.onConflict ?? "skip") : "replace";

    for (const row of args.rows) {
        line += 1;

        const refusal = replaceTables === undefined ? undefined : replaceRefusal(scope, row);

        if (refusal !== undefined) {
            tally.errors.push({ code: "BAD_ROW", line, message: refusal, table: row.table });
            continue;
        }

        // A dry run never reaches the writer: it reports the shape errors and
        // nothing else, so the caller can refuse a file before the first real
        // chunk lands.
        if (args.dryRun === true) {
            const shapeError = dryRunError(schema, row, line, args.deletes === true);

            if (shapeError !== undefined) {
                tally.errors.push(shapeError);
            }

            continue;
        }

        // eslint-disable-next-line no-await-in-loop -- rows apply in stream order through one SQLite handle; line-number attribution depends on the sequence
        const outcome = await applyRow(writer, schema, row, line, onConflict, args.deletes === true);

        tallyOutcome(tally, outcome, row.table, replaceTables !== undefined);
    }

    // A failed replace is rolled back by the caller, so there is no point pruning; a dry run writes nothing to prune against.
    if (replaceTables === undefined || args.keepIds === undefined || tally.errors.length > 0 || args.dryRun === true) {
        return tally;
    }

    const keep = new Set([...args.keepIds, ...args.rows.flatMap((row) => (row.op !== "delete" && typeof row.doc["_id"] === "string" ? [row.doc["_id"]] : []))]);

    return { ...tally, pruned: await pruneTables(writer, replaceTables, keep) };
};

/** Arguments accepted by the `__lunora_admin__:exportShard` admin RPC. */
interface ExportShardAdminArgs {
    batchSize?: number;
    tables?: ReadonlyArray<string>;
}

/** Arguments accepted by the `__lunora_admin__:importShard` admin RPC (no replace mode; a replace is staged, see `./import-staging`). */
interface ImportShardAdminArgs {
    deletes: boolean;
    dryRun: boolean;
    onConflict: ImportConflictMode;
    rows: ReadonlyArray<ImportRow>;
    startLine?: number;
}

/**
 * Coerce loosely-typed admin args into the export shape. Unknown fields fall
 * through to defaults — the wire surface is forgiving so a stale CLI can still
 * talk to a newer worker.
 */
const parseExportShardArgs = (args: Record<string, unknown>): ExportShardAdminArgs => {
    const tables = Array.isArray(args["tables"]) ? (args["tables"] as unknown[]).filter((entry): entry is string => typeof entry === "string") : undefined;
    const batchSize = typeof args["batchSize"] === "number" ? args["batchSize"] : undefined;

    return { batchSize, tables };
};

/** Any `op` is kept, so a misspelt one is refused by `importShardRows` rather than dropped into an insert. */
const keptOp = (op: unknown): { op?: string } => {
    if (op === undefined) {
        return {};
    }

    return { op: typeof op === "string" ? op : JSON.stringify(op) };
};

/** Coerce loosely-typed admin args into the import shape. */
const parseImportShardArgs = (args: Record<string, unknown>): ImportShardAdminArgs => {
    const rawRows = Array.isArray(args["rows"]) ? (args["rows"] as unknown[]) : [];
    const rows: ImportRow[] = [];

    for (const entry of rawRows) {
        if (!entry || typeof entry !== "object") {
            // Kept as an empty envelope so it fails validation at its own line and later rows keep theirs.
            rows.push({ doc: {}, table: "" });
            continue;
        }

        const candidate = entry as { doc?: unknown; op?: unknown; table?: unknown };

        if (typeof candidate.table !== "string" || !candidate.doc || typeof candidate.doc !== "object" || Array.isArray(candidate.doc)) {
            // Malformed envelope rows are rejected during validation downstream
            // — but we keep the envelope so the line numbers stay aligned.
            rows.push({ doc: (candidate.doc as Record<string, unknown> | undefined) ?? {}, table: typeof candidate.table === "string" ? candidate.table : "" });
            continue;
        }

        rows.push({ doc: candidate.doc as Record<string, unknown>, ...keptOp(candidate.op), table: candidate.table });
    }

    const startLine = typeof args["startLine"] === "number" ? args["startLine"] : undefined;

    // Off unless asked for: a caller that never heard of a dry run keeps writing, as it always has.
    return {
        deletes: args["deletes"] === true,
        dryRun: args["dryRun"] === true,
        onConflict: args["onConflict"] === "replace" ? "replace" : "skip",
        rows,
        startLine,
    };
};

export { exportShardRows, importShardRows, parseExportShardArgs, parseImportShardArgs, replaceRefusal, selectExportTables, validateImportRow };
export type {
    ExportRow,
    ExportShardAdminArgs,
    ExportShardArgs,
    ImportConflictMode,
    ImportError,
    ImportRow,
    ImportShardAdminArgs,
    ImportShardArgs,
    ImportShardResult,
};
