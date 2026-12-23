/**
 * The NDJSON import pipeline, extracted from `create-worker.ts`. Drains the
 * inbound import body line-by-line under the shared body-size cap, validates and
 * buckets each row into per-shard batches / the global-rows list / a per-row
 * error list, then fans the buckets out to the coordinator (shard-local) and the
 * `importGlobals` callback (global plane). `streamingImport` is the sole public
 * entry; everything else is its internal machinery. The pipeline is parameterised
 * by `WorkerOptions`, so it imports only that type (erased at build) from
 * `create-worker` — no runtime values cross the edge.
 */
import { exportEndRows } from "../../../shared/export-end";
import type { AuthorizeImport } from "./auth-table-gate";
import { MAX_BODY_BYTES } from "./body-readers";
import type { ShardingInfo, WorkerOptions } from "./create-worker";
import { LunoraError } from "./errors";
import type { SectionRow } from "./export-sections";
import { assertSupportedHeader, carriesAuthSection, HEADER_TABLE, importSectionRows, isSectionTable } from "./export-sections";
import type { QueryCoordinator } from "./query-coordinator";
import type { ShardNamespaceLike } from "./resolve-shard";

interface AdminBatch {
    /** Each row with its physical source line (a staged replace stores it for error attribution at commit). */
    rows: { doc: Record<string, unknown>; line: number; op?: "delete"; table: string }[];
    shardKey: string;
    startLine: number;
}

type ImportRowError = { code: string; line: number; message: string; table: string };

type ParsedImportRow =
    | { end: number; ok: "end" }
    | { error: ImportRowError; ok: false }
    | { doc: Record<string, unknown>; ok: true; op?: "delete"; table: string };

/** Whether the request opted into `op: "delete"` rows (`?deletes=true`). Read once for the parser and again for the shard plane. */
const importWantsDeletes = (request: Request): boolean => new URL(request.url).searchParams.get("deletes") === "true";

const IMPORT_RUN_PATTERN = /^[\w-]{1,64}$/u;

/**
 * The import run a request's chunked `$kv` / `$storage` records are staged
 * under: `?import=<id>`, which a client sends on every request of one import so
 * a value's chunks can span them, or else this request alone. Two imports
 * running at once must never assemble a value from each other's chunks.
 */
const importRunOf = (request: Request): string => {
    const named = new URL(request.url).searchParams.get("import");

    if (named === null) {
        return crypto.randomUUID();
    }

    if (!IMPORT_RUN_PATTERN.test(named)) {
        throw new LunoraError("Import `import` is 1-64 characters of [A-Za-z0-9_-]", { code: "BAD_REQUEST", status: 400 });
    }

    return named;
};

/**
 * Validate one NDJSON import line into a `{ table, doc }` row, or an
 * `ImportRowError` describing why the line was rejected. Pure — the caller
 * owns line numbering and accumulation.
 * @returns a discriminated-union result — `{ ok: true, doc, table }` or `{ ok: false, error }`.
 */
const parseImportRow = (trimmed: string, lineNumber: number, deletes: boolean): ParsedImportRow => {
    let parsed: unknown;

    try {
        parsed = JSON.parse(trimmed);
    } catch {
        return { error: { code: "BAD_ROW", line: lineNumber, message: "line is not valid JSON", table: "" }, ok: false };
    }

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return { error: { code: "BAD_ROW", line: lineNumber, message: "row must be a JSON object", table: "" }, ok: false };
    }

    // An export's terminal frame is not a row; the caller checks its count against the rows read.
    const end = exportEndRows(parsed);

    if (end !== undefined) {
        return { end, ok: "end" };
    }

    const candidate = parsed as { doc?: unknown; op?: unknown; table?: unknown };

    if (typeof candidate.table !== "string" || candidate.table.length === 0) {
        return { error: { code: "BAD_ROW", line: lineNumber, message: "row is missing `table`", table: "" }, ok: false };
    }

    if (!candidate.doc || typeof candidate.doc !== "object" || Array.isArray(candidate.doc)) {
        return { error: { code: "BAD_ROW", line: lineNumber, message: "row is missing or malformed `doc`", table: candidate.table }, ok: false };
    }

    // A delete row is honoured only on a request that asked for deletes, so a file line that happens to carry
    // `op: "delete"` (a change-feed dump, say) is refused by a plain import rather than deleting the stored row.
    if (candidate.op === "delete" && !deletes) {
        return {
            error: {
                code: "BAD_ROW",
                line: lineNumber,
                message: 'a row with `op: "delete"` needs `?deletes=true` on the import request',
                table: candidate.table,
            },
            ok: false,
        };
    }

    if (candidate.op !== undefined && candidate.op !== "delete") {
        return {
            error: {
                code: "BAD_ROW",
                line: lineNumber,
                message: `row \`op\` must be "delete" when set, got ${JSON.stringify(candidate.op)}`,
                table: candidate.table,
            },
            ok: false,
        };
    }

    // A delete still carries a doc: the stored row's fields route it to the same shard an insert of that row would reach.
    return { doc: candidate.doc as Record<string, unknown>, ok: true, ...(candidate.op === "delete" ? { op: "delete" as const } : {}), table: candidate.table };
};

type ResolvedImportShardKey = { error: ImportRowError; ok: false } | { ok: true; shardKey: string };

/**
 * Resolve the shard key a shard-local import row routes to. Returns the key, or
 * an `ImportRowError` when a `shardBy` table is missing its shard field.
 * @returns a discriminated-union result — `{ ok: true, shardKey }` or `{ ok: false, error }`.
 */
const resolveImportShardKey = (
    documentRow: Record<string, unknown>,
    table: string,
    info: ShardingInfo | undefined,
    defaultShard: string,
    lineNumber: number,
): ResolvedImportShardKey => {
    if (info?.mode.kind === "shardBy" && typeof info.mode.field === "string") {
        const raw = documentRow[info.mode.field];

        if (raw === undefined || raw === null) {
            return {
                error: { code: "BAD_ROW", line: lineNumber, message: `row missing shard field "${info.mode.field}" for table "${table}"`, table },
                ok: false,
            };
        }

        return { ok: true, shardKey: typeof raw === "string" ? raw : JSON.stringify(raw) };
    }

    return { ok: true, shardKey: defaultShard };
};

interface BucketedImport {
    errors: ImportRowError[];
    globalRows: { doc: Record<string, unknown>; line: number; op?: "delete"; table: string }[];
    perShard: Map<string, AdminBatch>;

    /**
     * Non-blank NDJSON lines read from the body — the denominator a caller
     * compares the inserted total against.
     *
     * Counted HERE, as each line is consumed, rather than reconstructed
     * afterwards from the three buckets: `errors` is handed to the caller by
     * reference and appended to during fan-out, so a post-hoc sum counts every
     * failed row twice — once in its bucket and again as an error.
     */
    received: number;

    /**
     * Section lines (`$lunora` / `$auth` / `$kv` / `$storage`, see
     * `./export-sections`), in file order.
     */
    sectionRows: SectionRow[];
}

/**
 * Refuse a body whose terminal frame disagrees with what was read. Called before the caller fans anything out, so a body cut short (or
 * padded) after its frame writes nothing. A body with no frame is a plain row stream and is taken as sent.
 */
const assertEndMarker = (declaredRows: number | undefined, trailingAfterEnd: boolean, received: number): void => {
    if (declaredRows === undefined || (!trailingAfterEnd && declaredRows === received)) {
        return;
    }

    throw new LunoraError(
        trailingAfterEnd
            ? "the import body continues after its end marker, so nothing was imported"
            : `the import body's end marker declares ${String(declaredRows)} row(s) but ${String(received)} were read, so nothing was imported`,
        { code: "BAD_REQUEST", status: 400 },
    );
};

/**
 * Drain the inbound NDJSON body line-by-line (enforcing the byte budget as
 * bytes arrive), validating + bucketing each row into the per-shard batches,
 * the global-rows list, or the per-row error list. Pure routing — the caller
 * fans the buckets out to their storage planes.
 */
const bucketImportStream = async (
    request: Request,
    options: WorkerOptions,
    defaultShard: string,
    replaceScope: ReadonlySet<string> | undefined,
): Promise<BucketedImport> => {
    // An empty replace is meaningful — it empties every table in scope.
    if (!request.body && replaceScope === undefined) {
        throw new LunoraError("Import endpoint requires a request body", { code: "BAD_REQUEST", status: 400 });
    }

    const deletes = importWantsDeletes(request);
    const errors: ImportRowError[] = [];
    // Each global row carries its true physical source line so error attribution
    // survives interspersed shard rows / blank lines — a single `startLine` can
    // only describe rows physically contiguous from the first one.
    const globalRows: { doc: Record<string, unknown>; line: number; op?: "delete"; table: string }[] = [];
    const perShard = new Map<string, AdminBatch>();
    const sectionRows: SectionRow[] = [];
    let received = 0;
    // The row count the body's terminal frame declares, when it carries one. A plain row stream has none and is taken as sent.
    const end: { declaredRows: number | undefined; trailingAfterEnd: boolean } = { declaredRows: undefined, trailingAfterEnd: false };
    // Physical 1-based source line index. Incremented for EVERY line handled,
    // including blank ones, so `error.line` / `startLine` always point at the
    // user's actual source line. Counting only non-blank lines (the old bug)
    // mis-attributed errors whenever the NDJSON had a leading/interior blank line.
    let physicalLine = 0;

    if (!request.body) {
        return { errors, globalRows, perShard, received, sectionRows };
    }

    const reader = request.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    // Enforce the body-size cap as bytes arrive — `Content-Length` is forgeable
    // and an NDJSON import is exactly the streaming/chunked shape that bypasses
    // the header fast-path. Abort with 413 once cumulative bytes exceed the cap.
    let totalBytes = 0;

    const handleLine = (line: string): void => {
        // Advance the physical line counter first so blank lines still consume a
        // line number — keeps `error.line` aligned with the source file.
        physicalLine += 1;

        const trimmed = line.trim();

        if (trimmed.length === 0) {
            return;
        }

        received += 1;

        // Nothing may follow a frame: a second export appended to the first would otherwise import as one.
        if (end.declaredRows !== undefined) {
            end.trailingAfterEnd = true;
        }

        const row = parseImportRow(trimmed, physicalLine, deletes);

        if (row.ok === "end") {
            received -= 1;
            end.declaredRows = row.end;

            return;
        }

        if (!row.ok) {
            errors.push(row.error);

            return;
        }

        const { doc: documentRow, table } = row;

        if (isSectionTable(table)) {
            // A header from a newer format is refused here, before anything is written.
            if (table === HEADER_TABLE) {
                assertSupportedHeader(documentRow);
            }

            sectionRows.push({ doc: documentRow, line: physicalLine, table });

            return;
        }

        if (replaceScope !== undefined && !replaceScope.has(table)) {
            errors.push({ code: "BAD_ROW", line: physicalLine, message: `table "${table}" is not in this replace import's tables`, table });

            return;
        }

        const op = row.op === undefined ? {} : { op: row.op };
        const info = options.resolveTableSharding?.(table);

        if (info?.mode.kind === "global") {
            globalRows.push({ doc: documentRow, line: physicalLine, ...op, table });

            return;
        }

        // Shard-local routing: shardBy(field) picks the value of `doc[field]`;
        // root/undefined modes route to the default shard.
        const resolved = resolveImportShardKey(documentRow, table, info, defaultShard, physicalLine);

        if (!resolved.ok) {
            errors.push(resolved.error);

            return;
        }

        const existing = perShard.get(resolved.shardKey);

        if (existing) {
            existing.rows.push({ doc: documentRow, line: physicalLine, ...op, table });
        } else {
            perShard.set(resolved.shardKey, {
                rows: [{ doc: documentRow, line: physicalLine, ...op, table }],
                shardKey: resolved.shardKey,
                startLine: physicalLine,
            });
        }
    };

    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- drain the NDJSON body stream until the reader signals `done`
    while (true) {
        // eslint-disable-next-line no-await-in-loop -- stream reads are inherently sequential; each chunk depends on the prior read
        const { done, value } = await reader.read();

        if (done) {
            break;
        }

        // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- a stream read can yield `done: false` with an undefined `value`; guard before reading byteLength
        if (value) {
            totalBytes += value.byteLength;

            if (totalBytes > MAX_BODY_BYTES) {
                // eslint-disable-next-line no-await-in-loop -- one-shot cleanup on the over-budget abort path before throwing
                await reader.cancel().catch(() => {});

                throw new LunoraError("Body too large", { code: "PAYLOAD_TOO_LARGE", status: 413 });
            }
        }

        buffer += decoder.decode(value, { stream: true });

        let newlineIndex = buffer.indexOf("\n");

        while (newlineIndex !== -1) {
            const line = buffer.slice(0, newlineIndex);

            buffer = buffer.slice(newlineIndex + 1);
            handleLine(line);
            newlineIndex = buffer.indexOf("\n");
        }
    }

    if (buffer.length > 0) {
        handleLine(buffer);
    }

    assertEndMarker(end.declaredRows, end.trailingAfterEnd, received);

    return { errors, globalRows, perShard, received, sectionRows };
};

/**
 * A shard the import fan-out could not write to at all (timed out, or the shard
 * RPC errored). Distinct from an {@link ImportRowError}: no line of the source
 * NDJSON is at fault, and an unknown number of that shard's rows are simply not
 * in the database.
 */
interface ImportShardFailure {
    message: string;
    shardKey: string;
    timedOut: boolean;
}

interface ImportTotals {
    conflicts: number;
    deleted: number;
    errors: ImportRowError[];
    failed: ImportShardFailure[];
    inserted: Record<string, number>;
    replaced: number;
}

/**
 * The shards that did not complete, as reported by `rollUpImport`.
 *
 * A dead shard is recorded ONLY in `failed` / `shards[].error` — it contributes
 * nothing to `errors`, `inserted` or `conflicts`, which is exactly why folding
 * only those three made a 3-shard import that lost one shard to
 * `perShardTimeoutMs` answer `200 { errors: [], conflicts: 0 }` with a third of
 * the dataset missing: structurally indistinguishable from a clean run.
 */
const shardFailures = (shards: ReadonlyArray<{ error?: { message: string; timedOut: boolean }; shardKey: string }>): ImportShardFailure[] =>
    shards.flatMap((shard) => (shard.error ? [{ message: shard.error.message, shardKey: shard.shardKey, timedOut: shard.error.timedOut }] : []));

/**
 * Fold a per-plane insert result (`{ inserted, errors, conflicts }`) into the
 * running totals, mutating them in place. `totals` is an accumulator the caller
 * owns — by design it threads one mutable record through both storage planes.
 */
const mergeImportResult = (
    totals: ImportTotals,
    result: { conflicts: number; deleted?: number; errors: ReadonlyArray<ImportRowError>; inserted: Record<string, number>; replaced?: number },
): void => {
    for (const [table, count] of Object.entries(result.inserted)) {
        // eslint-disable-next-line no-param-reassign -- `totals` is the caller-owned accumulator threaded through both import planes
        totals.inserted[table] = (totals.inserted[table] ?? 0) + count;
    }

    for (const rowError of result.errors) {
        totals.errors.push({ ...rowError });
    }

    // eslint-disable-next-line no-param-reassign -- `totals` is the caller-owned accumulator threaded through both import planes
    totals.conflicts += result.conflicts;
    // eslint-disable-next-line no-param-reassign -- `totals` is the caller-owned accumulator threaded through both import planes
    totals.deleted += result.deleted ?? 0;
    // eslint-disable-next-line no-param-reassign -- `totals` is the caller-owned accumulator threaded through both import planes
    totals.replaced += result.replaced ?? 0;
};

/** Report every global row as an error, because the importer for them is missing or cannot take this request. */
const refuseGlobalRows = (totals: ImportTotals, rows: ReadonlyArray<{ line: number; table: string }>, code: string, reason: string): void => {
    for (const row of rows) {
        totals.errors.push({ code, line: row.line, message: `row targets global table "${row.table}" but ${reason}`, table: row.table });
    }
};

/**
 * Append one audit entry for an import half no shard records itself (see
 * `recordImportAudit` on the shard). Gets counts and table names only — never a
 * row. Throws when the entry could not be written.
 */
type RecordImportAudit = (args: Record<string, unknown>) => Promise<void>;

/**
 * Record a plane's outcome in the audit log. An audit write that fails comes
 * back as a warning rather than failing the import: the data is already
 * written, and an error would invite a retry into duplicate rows.
 */
const auditPlane = async (
    recordAudit: RecordImportAudit,
    warnings: string[],
    op: "importGlobal" | "importSections",
    result: {
        conflicts: number;
        deleted?: number | Record<string, number>;
        errors: ReadonlyArray<ImportRowError>;
        inserted: Record<string, number>;
        replaced?: number;
    },
    scope: { replaceTables?: ReadonlyArray<string>; session?: string; tables?: ReadonlyArray<string> },
): Promise<void> => {
    try {
        await recordAudit({
            conflicts: result.conflicts,
            errors: result.errors.length,
            inserted: result.inserted,
            op,
            ...(result.deleted === undefined ? {} : { deleted: result.deleted }),
            ...(result.replaced === undefined ? {} : { replaced: result.replaced }),
            ...scope,
        });
    } catch (error) {
        warnings.push(`the ${op} audit entry was not recorded: ${error instanceof Error ? error.message : String(error)}`);
    }
};

/**
 * Hand the `.global()` rows to the user-supplied `importGlobals`, folding its result into `totals` and auditing it as
 * `importGlobal`. A dry run writes nothing, so it is not audited.
 */
const importGlobalPlane = async (
    options: WorkerOptions,
    totals: ImportTotals,
    warnings: string[],
    globalRows: BucketedImport["globalRows"],
    recordAudit: RecordImportAudit,
    mode: { dryRun: boolean; onConflict: "replace" | "skip" },
): Promise<void> => {
    if (globalRows.length === 0) {
        return;
    }

    if (!options.importGlobals) {
        refuseGlobalRows(totals, globalRows, "GLOBAL_NOT_CONFIGURED", "no `importGlobals` is configured");

        return;
    }

    // A dry run must not reach an importer that has not said it can check without writing: one written before the flag existed would
    // ignore it and insert the rows.
    if (mode.dryRun && options.importGlobalsSupportsDryRun !== true) {
        refuseGlobalRows(totals, globalRows, "GLOBAL_DRY_RUN_UNSUPPORTED", "the configured `importGlobals` cannot check rows without writing them");

        return;
    }

    // Pass each row's true physical `line` (carried on the row) so error
    // attribution is correct even when global rows are interspersed with shard
    // rows or blank lines. `startLine` is the first global row's line, retained
    // only as a backward-compat fallback.
    const result = await options.importGlobals({ dryRun: mode.dryRun, onConflict: mode.onConflict, rows: globalRows, startLine: globalRows[0]?.line ?? 1 });

    mergeImportResult(totals, result);

    if (!mode.dryRun) {
        const tables = [...new Set(globalRows.map((row) => row.table))].toSorted((a, b) => a.localeCompare(b));

        await auditPlane(recordAudit, warnings, "importGlobal", result, { tables });
    }
};

/** Why a worker with no `resolveTableSharding` routed every row to the default shard. */
const UNSHARDED_WARNING: string =
    "no `resolveTableSharding` is configured, so every row was routed to the default shard and no row could be recognised as `.global()` — " +
    "correct for a single-shard app, silent misplacement for a sharded one";

/**
 * Stream the inbound NDJSON body, bucket rows per shard, and forward them to
 * the coordinator's import fan-out. Globals are siphoned off and handed to the
 * `importGlobals` callback (if present) so the two storage planes can run in
 * parallel.
 *
 * Under `onConflict` an existing `_id` is skipped or overwritten row by row. A
 * snapshot replace (`mode=replace`) is a staged session instead
 * (`./import-session`), which reuses {@link bucketImportStream}.
 */
const streamingImport = async (
    request: Request,
    options: WorkerOptions,
    coordinator: QueryCoordinator,
    resolveForwardedHeaders: () => Promise<Record<string, string>>,
    namespace: ShardNamespaceLike,
    dryRun: boolean,
    onConflict: "replace" | "skip",
    recordAudit: RecordImportAudit,
    authorizeImport: AuthorizeImport,
): Promise<{
    conflicts: number;
    deleted: number;
    errors: ImportRowError[];
    failed: ImportShardFailure[];
    inserted: Record<string, number>;
    received: number;
    replaced: number;
    warnings?: string[];
}> => {
    const defaultShard = options.defaultShardKey ?? "__root__";
    const run = importRunOf(request);

    const { errors, globalRows, perShard, received, sectionRows } = await bucketImportStream(request, options, defaultShard, undefined);

    // The whole body is read before any plane is written, so a refused caller leaves nothing behind.
    authorizeImport({
        carriesAuth: carriesAuthSection(sectionRows),
        tables: [...globalRows, ...[...perShard.values()].flatMap((batch) => batch.rows)].map((row) => row.table),
    });

    // Refused before the shard fan-out, not per row after it: shard rows would already have been
    // overwritten by the time the global plane said it cannot replace, and that is not undoable.
    // A missing importer is the same case: it can never replace, and would only say so after the shards were written.
    if (onConflict === "replace" && globalRows.length > 0 && (options.importGlobals === undefined || options.importGlobalsSupportsReplace !== true)) {
        throw new LunoraError(
            "onConflict=replace: global rows are present but no `importGlobals` that can overwrite existing rows is configured, so nothing was imported",
            {
                code: "BAD_REQUEST",
                status: 400,
            },
        );
    }

    // Same reason as the replace refusal above: an importer that ignores `op` reads a delete as an insert of a row it already
    // holds, reports a conflict and keeps the row, and the shard plane would already have pruned its half.
    if (globalRows.some((row) => row.op === "delete") && options.importGlobalsSupportsDelete !== true) {
        throw new LunoraError("delete rows target global tables but no `importGlobals` that can delete rows is configured, so nothing was imported", {
            code: "BAD_REQUEST",
            status: 400,
        });
    }

    const totals: ImportTotals = { conflicts: 0, deleted: 0, errors, failed: [], inserted: {}, replaced: 0 };
    const warnings: string[] = [];

    // A worker with no `resolveTableSharding` cannot tell a `.global()` table
    // from a shard-local one, so every row routes to the default shard. That is
    // the right default for a single-shard app and silent misplacement for a
    // sharded one — and it also suppresses the `GLOBAL_NOT_CONFIGURED` error
    // below, because no row is ever classified global. Two missing options
    // cancelling out each other's diagnostics is why this read as a 200 with
    // nothing written and nothing wrong.
    if (options.resolveTableSharding === undefined && perShard.size > 0) {
        warnings.push(UNSHARDED_WARNING);
    }

    // Fan shard-local batches out via the coordinator. The order of batches
    // is insertion order so error line numbers reflect the source NDJSON.
    if (perShard.size > 0) {
        // `namespace` is the worker's jurisdiction-pinned shard binding (create-worker
        // pins it once). Fanning out through it keeps import writing to the SAME DOs
        // the app reads — using the raw `options.shardDO` would land rows in the
        // un-pinned global DOs, outside the residency boundary and unreachable by
        // the live worker (a fail-open leak).
        const result = await coordinator.orchestrateImport(namespace, {
            batches: [...perShard.values()],
            deletes: importWantsDeletes(request),
            dryRun,
            // Resolved only now, after the whole body is read: a named admin token's
            // shard signal is short-lived, and a slow upload must not use it up.
            headers: await resolveForwardedHeaders(),
            onConflict,
        });

        mergeImportResult(totals, result);
        totals.failed.push(...shardFailures(result.shards));
    }

    await importGlobalPlane(options, totals, warnings, globalRows, recordAudit, { dryRun, onConflict });

    // A section writes auth tables, KV values or storage objects as it goes, with no check-only mode, so a dry run
    // leaves them out and says so rather than reporting them clean.
    if (sectionRows.length > 0 && dryRun) {
        warnings.push(`a dry run does not check the export's sections ($auth, $kv, $storage): ${String(sectionRows.length)} section line(s) were not checked`);
    } else if (sectionRows.length > 0) {
        const sections = await importSectionRows(options, sectionRows, run);

        mergeImportResult(totals, sections);
        await auditPlane(recordAudit, warnings, "importSections", sections, {});
    }

    // `received` is the honest denominator, counted as each line was read (see
    // `BucketedImport.received`). Without it the response asserted success by
    // omission: `errors: []` and `conflicts: 0` together read as "nothing went
    // wrong", and an empty `inserted` map is also exactly what a legitimately
    // empty batch returns — so a bulk import that was structurally unable to
    // write was indistinguishable from one that had nothing to do, and a
    // migration script could report "imported 4.2M rows" against an empty
    // database. A caller compares `received` against the inserted total.
    //
    // `failed` is the other half of that honesty: a non-empty array means an
    // unknown slice of the batch never reached storage, so `inserted` is a floor
    // rather than a result. The endpoint answers 207 in that case.
    return {
        conflicts: totals.conflicts,
        deleted: totals.deleted,
        errors: totals.errors,
        failed: totals.failed,
        inserted: totals.inserted,
        received,
        replaced: totals.replaced,
        ...(warnings.length > 0 ? { warnings } : {}),
    };
};

export type { BucketedImport, ImportRowError, ImportShardFailure, RecordImportAudit };
export { auditPlane, bucketImportStream, streamingImport, UNSHARDED_WARNING };
