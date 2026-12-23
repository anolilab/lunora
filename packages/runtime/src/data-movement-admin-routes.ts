/**
 * The data-movement admin routes, extracted from `create-worker.ts` (mirroring
 * `./auth-admin-routes`). These admin-gated endpoints move bulk data in and out
 * of a deployment: NDJSON export (`/_lunora/admin/export`), the stateless CDC
 * sync feed (`/_lunora/admin/sync`), the turn-key warehouse-connector sync
 * (`/_lunora/admin/connector/sync`), CDC apply / restore (`/_lunora/admin/apply`),
 * NDJSON import (`/_lunora/admin/import`) and the staged replace import's commit
 * and abort (`/_lunora/admin/import/commit`, `/_lunora/admin/import/abort`, see
 * `./import-session`).
 *
 * Each handler reaches the admin gate, the coordinator, the shard namespace, and
 * the export/import primitives through the injected {@link DataMovementAdminRouteDeps}.
 * The export/import row producers (`prepareExportRows` / `streamingImport`) are
 * injected rather than imported because they close over the worker options and
 * are shared with the scheduled R2 backup — so this module imports no runtime
 * values from `create-worker`, only the shared `./body-readers` + `./connector-cdc`
 * and the coordinator / connector-format types.
 */
import { exportEndLine } from "../../../shared/export-end";
import type { AuthorizeImport, AuthTableGate } from "./auth-table-gate";
import { readJsonBodyWithLimit, readLooseJsonBody } from "./body-readers";
import { decodeConnectorCursor, encodeConnectorCursor, foldCdcPage, RESEED_CODES, shardCdcPageSize } from "./connector-cdc";
import type { ConnectorChange, ConnectorSyncPage } from "./connector-format";
import { LunoraError } from "./errors";
import type { ExportSection } from "./export-sections";
import { DEFAULT_EXPORT_SECTIONS, EXPORT_SECTIONS } from "./export-sections";
import type { ExportRow } from "./export-stream";
import type { ExportCursorStore, ExportSink } from "./export-tap";
import { runExportTap } from "./export-tap";
import type { CommitImportResult, StageImportResult } from "./import-session";
import { methodGuard } from "./method-guard";
import type { QueryCoordinator } from "./query-coordinator";
import type { ShardNamespaceLike } from "./resolve-shard";

const EXPORT_PATH = "/_lunora/admin/export";
const IMPORT_PATH = "/_lunora/admin/import";
const IMPORT_COMMIT_PATH = "/_lunora/admin/import/commit";
const IMPORT_ABORT_PATH = "/_lunora/admin/import/abort";
const SYNC_PATH = "/_lunora/admin/sync";
const CONNECTOR_SYNC_PATH = "/_lunora/admin/connector/sync";
const APPLY_PATH = "/_lunora/admin/apply";
/** Server-owned continuous CDC export tap drain (plan 170). Distinct from the STATELESS `/sync` + `/connector/sync` pulls. */
const EXPORT_TAP_RUN_PATH = "/_lunora/admin/export-tap/run";

/** Per-row import failure surfaced back to the caller. */
type ImportRowError = { code: string; line: number; message: string; table: string };

/** A shard the import fan-out never reached — no row of it is at fault, and an unknown slice of the batch is unwritten. */
type ImportShardFailure = { message: string; shardKey: string; timedOut: boolean };

/** What an import request answers (a replace adds `deleted`). */
interface ImportResponse {
    conflicts: number;
    /** Replace mode only: rows removed per table because the import did not carry them. */
    deleted?: Record<string, number>;
    errors: ReadonlyArray<ImportRowError>;
    /** Shards the fan-out could not write to at all — a non-empty array means the import was PARTIAL. */
    failed: ReadonlyArray<ImportShardFailure>;
    inserted: Record<string, number>;
    received: number;
    /** Replace mode only, with `status`: the session to send to `/import/commit` to finish the replace. */
    session?: string;
    /** Replace mode only: the commit stopped after it began, so some of the data may already be replaced. */
    status?: "partial";
    warnings?: ReadonlyArray<string>;
}

/** NDJSON line encoder for the streaming export response. */
const NDJSON_ENCODER = new TextEncoder();

interface ExportBody {
    /** Non-table sections to include; `undefined` → every section for a whole-deployment export, none when `tables` names some. */
    sections: ReadonlyArray<ExportSection> | undefined;
    tables: ReadonlyArray<string> | undefined;
}

const parseExportSections = (raw: unknown): ExportSection[] | undefined => {
    if (raw === undefined) {
        return undefined;
    }

    if (!Array.isArray(raw) || raw.some((entry) => !EXPORT_SECTIONS.includes(entry as ExportSection))) {
        throw new LunoraError(`Export \`sections\` must be an array of ${EXPORT_SECTIONS.map((section) => `"${section}"`).join(", ")}`, {
            code: "BAD_REQUEST",
            status: 400,
        });
    }

    return raw as ExportSection[];
};

const parseExportBody = async (request: Request): Promise<ExportBody> => {
    const body = await readLooseJsonBody(request, "Export");

    const candidate = (body ?? {}) as { sections?: unknown; tables?: unknown };
    const sections = parseExportSections(candidate.sections);

    if (candidate.tables === undefined) {
        return { sections, tables: undefined };
    }

    if (!Array.isArray(candidate.tables)) {
        throw new LunoraError("Export `tables` must be a string array", { code: "BAD_REQUEST", status: 400 });
    }

    const tables: string[] = [];

    for (const entry of candidate.tables) {
        if (typeof entry !== "string" || entry.length === 0) {
            throw new LunoraError("Export `tables` entries must be non-empty strings", { code: "BAD_REQUEST", status: 400 });
        }

        tables.push(entry);
    }

    return { sections, tables };
};

/** Narrow an untrusted `tables` value to its string entries, or `undefined` when it isn't an array. */
const stringTables = (raw: unknown): string[] | undefined =>
    Array.isArray(raw) ? raw.filter((table): table is string => typeof table === "string") : undefined;

/** The worker internals the data-movement routes reach through injection rather than closure. */
interface DataMovementAdminRouteDeps {
    /** Apply `.global()` (D1) CDC changes; absent when no global plane is configured. */
    applyGlobals?: (request: { changes: ReadonlyArray<Record<string, unknown>> }) => Promise<number>;
    /** Enforce the admin bearer for an endpoint that needs no optional dependency. */
    assertAdmin: (request: Request) => void;
    /** Enforce the root admin token: moving the auth tables outlives a named token's revocation. */
    assertRootAdmin: (request: Request) => void;
    /** Refuses a named token the auth tables the schema declares, which travel as ordinary rows rather than as the auth section. */
    authTableGate: AuthTableGate;
    /** The worker's default shard, so an empty discovery still reaches the root DO. */
    defaultShardKey: string;
    /** Durable per-shard cursor store backing the continuous export tap; absent → the tap route reports not-configured. */
    exportCursorStore?: ExportCursorStore;
    /** Whether an export can read the table's rows at all (a `.global()` table needs the worker's `exportGlobals`). */
    exportReadsTable: (table: string) => boolean;
    /** The format header and the non-table section records (auth, KV, storage); neither when no requested section is configured. */
    exportSectionRows: (sections: ReadonlyArray<ExportSection>) => { header: ExportRow | undefined; rows: AsyncIterable<ExportRow> };
    /** Named export sinks (webhook / R2 / custom) the tap can drain to; absent / empty → the tap route reports not-configured. */
    exportSinks?: Record<string, ExportSink>;
    /** The staged replace import (`./import-session`), bound to the worker options. */
    importSession: {
        abort: (headers: Record<string, string>, session: string) => Promise<{ aborted: boolean }>;
        commit: (headers: Record<string, string>, session: string, authorizeImport: AuthorizeImport) => Promise<CommitImportResult>;
        /** A replace in one request: stage, then commit (or abort on a refusal). */
        replace: (
            request: Request,
            headers: Record<string, string>,
            tables: ReadonlyArray<string>,
            authorizeImport: AuthorizeImport,
        ) => Promise<ImportResponse>;
        stage: (
            request: Request,
            headers: Record<string, string>,
            session: string,
            tables: ReadonlyArray<string>,
            authorizeImport: AuthorizeImport,
        ) => Promise<StageImportResult>;
    };

    /** Best-effort enumeration of known tables for the auto-discovery path (bound to the worker's table resolver). */
    knownTables: () => string[];

    /**
     * Settle the shard-local export fan-out and return every row (shard-local
     * then global). Injected because it closes over the worker options and is
     * shared with the scheduled R2 backup.
     */
    prepareExportRows: (headers: Record<string, string>, tables: ReadonlyArray<string> | undefined) => Promise<AsyncIterable<ExportRow>>;
    /** The cross-shard query coordinator (the worker's own, or its default). */
    queryCoordinator: QueryCoordinator;

    /** Resolve the headers forwarded to each shard (incl. the inbound admin bearer + identity). */
    resolveForwardContext: (request: Request, env: unknown) => Promise<{ headers: Record<string, string> }>;
    /** The shard DO namespace fanned across. */
    shardDO: ShardNamespaceLike;
    /** Stream-parse + fan-out an NDJSON import body (bound to the worker options). */
    streamingImport: (
        request: Request,
        resolveHeaders: () => Promise<Record<string, string>>,
        dryRun: boolean,
        onConflict: "replace" | "skip",
        authorizeImport: AuthorizeImport,
    ) => Promise<{
        conflicts: number;
        /** Stored rows removed by `op: "delete"` rows. */
        deleted: number;
        errors: ReadonlyArray<ImportRowError>;
        /** Shards the fan-out could not write to at all — a non-empty array means the import was PARTIAL. */
        failed: ReadonlyArray<ImportShardFailure>;
        inserted: Record<string, number>;
        received: number;
        replaced: number;
        warnings?: ReadonlyArray<string>;
    }>;
    /** Read a page of `.global()` (D1) CDC changes; absent when no global plane is configured. */
    syncGlobals?: (request: { limit?: number; sinceSeq: number }) => Promise<{ changes: ReadonlyArray<Record<string, unknown>>; cursor: number }>;
}

/** Build the data-movement route map merged into the worker's internal route table. */
const buildDataMovementAdminRoutes = (deps: DataMovementAdminRouteDeps): Record<string, (request: Request, env: unknown) => Promise<Response>> => {
    const {
        applyGlobals,
        defaultShardKey,
        exportCursorStore,
        exportReadsTable,
        exportSectionRows,
        exportSinks,
        importSession,
        knownTables,
        queryCoordinator: coordinator,
        assertAdmin,
        assertRootAdmin,
        authTableGate,
        resolveForwardContext,
        shardDO,
        prepareExportRows,
        streamingImport,
        syncGlobals,
    } = deps;

    // An import learns what it carries only from its body (or, at commit, from the staged manifest).
    const importGate =
        (request: Request): AuthorizeImport =>
        ({ carriesAuth, tables }) => {
            if (carriesAuth) {
                assertRootAdmin(request);
            }

            authTableGate.assertAllowed(request, tables);
        };

    const handleExport = async (request: Request, env: unknown): Promise<Response> => {
        const wrongMethod = methodGuard(request, ["POST"]);

        if (wrongMethod) {
            return wrongMethod;
        }

        assertAdmin(request);

        const body = await parseExportBody(request);
        // A whole-deployment export carries the default sections (never `auth`,
        // which must be asked for by name); one that names tables carries none
        // unless it asks.
        const requestedSections = body.sections ?? (body.tables === undefined ? DEFAULT_EXPORT_SECTIONS : []);

        // Password hashes and second factors: root-only, refused before any shard is read.
        if (requestedSections.includes("auth")) {
            assertRootAdmin(request);
        }

        authTableGate.assertAllowed(request, body.tables);

        const { headers: forwardedHeaders } = await resolveForwardContext(request, env);

        // The shard-local fan-out settles HERE, before any status is committed, so
        // a failed shard (502) or a `.shardBy()` table the registry cannot list
        // (400) answers with a real status. Past this point only the `.global()`
        // rows can still fail, and those end the body as an errored stream.
        // Caveat: each shard returns a single materialised envelope, so peak
        // worker memory scales with the total shard-local row count — the
        // streaming only keeps the *response* from being buffered.
        const tableRows = await prepareExportRows(forwardedHeaders, body.tables);
        // A named table outside the schema is skipped, not refused; the frame says which ones were covered. A table
        // the export cannot read is not covered either, so a reader never takes its missing rows for an empty table.
        const known = knownTables();
        const covered = known.length === 0 ? undefined : (body.tables ?? known).filter((table) => known.includes(table) && exportReadsTable(table));
        const sections = exportSectionRows(requestedSections);
        const rows = (async function* ordered(): AsyncGenerator<ExportRow> {
            // The header, when any section is present, is the file's first line.
            if (sections.header) {
                yield sections.header;
            }

            yield* tableRows;
            yield* sections.rows;
        })();

        // One row per pull, so the stream's backpressure reaches the producers: a
        // storage object is read off its body only as fast as the client takes the
        // lines, instead of the whole export queueing up in the isolate.
        const iterator = rows[Symbol.asyncIterator]();
        // Every line counts toward the end marker, the section header and section rows included: a reader counts lines.
        let written = 0;
        const stream = new ReadableStream<Uint8Array>({
            async cancel() {
                await iterator.return(undefined);
            },
            async pull(controller) {
                try {
                    const next = await iterator.next();

                    if (next.done) {
                        // Only a stream that read every row reaches here; an errored one never gets its end marker.
                        controller.enqueue(NDJSON_ENCODER.encode(exportEndLine(written, covered)));
                        controller.close();
                    } else {
                        written += 1;
                        controller.enqueue(NDJSON_ENCODER.encode(`${JSON.stringify(next.value)}\n`));
                    }
                } catch (error: unknown) {
                    controller.error(error);
                }
            },
        });

        return new Response(stream, { headers: { "content-type": "application/x-ndjson" }, status: 200 });
    };

    /**
     * Streaming-export feed (Fivetran/Airbyte-style). The caller posts a
     * per-shard cursor map (`{ cursors: { shardKey: seq }, globalCursor }`) and
     * gets back each shard's change page plus its new cursor, and the global
     * (D1) page when `syncGlobals` is configured. Stateless: the consumer owns
     * the cursors and re-posts them to resume, so the worker holds no offsets.
     *
     * Each shard's page also carries the CDC `epoch` its cursor belongs to, and
     * the caller may post those back in a parallel `epochs` map. Both halves are
     * optional and additive: a caller that ignores `epoch` and never sends
     * `epochs` gets byte-for-byte the behaviour it had. One that stores the pair
     * and echoes it is refused (that shard's `error`, its prior cursor echoed)
     * when the shard's timeline forked after the page it last read — which the
     * cursor alone stops being able to prove as soon as post-restore writes
     * carry the high-watermark back over it.
     *
     * The global (D1) half deliberately has no counterpart. An epoch is the
     * fan-out of a detection, and that plane has no detector to fan out — no
     * `.global()` changelog archive, so nothing seals a fork with no consumer
     * present. `globalCursor` stays a bare integer.
     */
    const handleCdcSync = async (request: Request, env: unknown): Promise<Response> => {
        const wrongMethod = methodGuard(request, ["POST"]);

        if (wrongMethod) {
            return wrongMethod;
        }

        assertAdmin(request);

        const raw = await readJsonBodyWithLimit(request);
        const cursors = typeof raw["cursors"] === "object" && raw["cursors"] !== null ? (raw["cursors"] as Record<string, number>) : {};
        const epochs = typeof raw["epochs"] === "object" && raw["epochs"] !== null ? (raw["epochs"] as Record<string, string>) : {};
        const limit = typeof raw["limit"] === "number" ? raw["limit"] : undefined;
        const globalCursor = typeof raw["globalCursor"] === "number" ? raw["globalCursor"] : 0;
        const requestedTables = stringTables(raw["tables"]);

        const { headers: forwardedHeaders } = await resolveForwardContext(request, env);

        // Shard discovery mirrors export: explicit tables, else every known table.
        const probeTables = requestedTables ?? knownTables();

        const shardResult = await coordinator.orchestrateCdcSync(shardDO, {
            cursors,
            defaultShardKey,
            epochs,
            headers: forwardedHeaders,
            limit,
            tables: probeTables,
        });

        const page = syncGlobals ? await syncGlobals({ limit, sinceSeq: globalCursor }) : undefined;
        const global = page && { ...page, changes: authTableGate.readableChanges(request, page.changes) };

        return Response.json({ global, shards: shardResult.shards }, { status: 200 });
    };

    /**
     * Turn-key incremental-sync source for warehouse connectors (Fivetran custom
     * functions, Airbyte incremental sources). Wraps the same CDC machinery as
     * {@link handleCdcSync} but exposes the standard connector contract:
     *
     * Request: `{ cursor?: string, limit?: number, tables?: string[] }` — `cursor`
     * is the opaque token from the previous page (omit / empty for a fresh sync).
     *
     * Response ({@link ConnectorSyncPage}): `{ changes, nextCursor, hasMore }`.
     * `changes` is a flat list of `{ table, op, doc }` rows across every shard and
     * the global plane, ordered shard-local first then global. `nextCursor` is the
     * opaque token to resume from; `hasMore` is `true` while any shard or the
     * global plane returned a full page (more changes likely remain) — page until
     * it is `false` (caught up). Stateless: the consumer owns the cursor.
     *
     * Incremental semantics are real CDC: the change feed records insert / update /
     * delete with a monotonic per-source `seq`, so deletes ARE captured (a delete
     * surfaces as `{ op: "delete", doc: { _id } }`). A consumer maps the response
     * onto Fivetran/Airbyte via `toFivetranResponse` / `toAirbyteMessages`.
     *
     * **A failed shard.** The page has no per-shard error channel, so a shard that
     * cannot serve `cursor` ever again ({@link RESEED_CODES}) fails the whole
     * request with that shard's code. Folded in as an empty page it would read as
     * "caught up" for good. Any other failure (a timeout, a transport error) leaves
     * the shard's position where it was, and the next sync reads it again.
     */
    const handleConnectorSync = async (request: Request, env: unknown): Promise<Response> => {
        const wrongMethod = methodGuard(request, ["POST"]);

        if (wrongMethod) {
            return wrongMethod;
        }

        assertAdmin(request);

        const raw = await readJsonBodyWithLimit(request);
        const state = decodeConnectorCursor(raw["cursor"]);
        const limit = typeof raw["limit"] === "number" && raw["limit"] > 0 ? raw["limit"] : undefined;
        const requestedTables = stringTables(raw["tables"]);

        const { headers: forwardedHeaders } = await resolveForwardContext(request, env);

        // Shard discovery mirrors export/sync: explicit tables, else every known table.
        const probeTables = requestedTables ?? knownTables();

        const shardResult = await coordinator.orchestrateCdcSync(shardDO, {
            cursors: state.s,
            defaultShardKey,
            epochs: state.e,
            headers: forwardedHeaders,
            limit,
            tables: probeTables,
        });

        const refused = shardResult.shards.flatMap(({ error, shardKey }) =>
            error !== undefined && RESEED_CODES.has(error.code) ? [{ code: error.code, message: `shard "${shardKey}": ${error.message}` }] : [],
        );

        if (refused[0] !== undefined) {
            throw new LunoraError(refused.map(({ message }) => message).join("; "), { code: refused[0].code, status: 409 });
        }

        const changes: ConnectorChange[] = [];
        const nextShardCursors: Record<string, number> = { ...state.s };
        const nextShardEpochs: Record<string, string> = { ...state.e };
        let hasMore = false;

        for (const shard of shardResult.shards) {
            // A full page signals more rows likely remain past this cursor.
            // Against the page size the SHARD applied, not the caller's `limit`:
            // `limit` is optional here and the shard defaults an absent one to
            // 1000, so comparing to `undefined` reported "caught up" on every
            // full page of an unlimited sync.
            hasMore = foldCdcPage(changes, shard.changes ?? [], shardCdcPageSize(limit)) || hasMore;
            nextShardCursors[shard.shardKey] = shard.cursor;

            if (shard.epoch !== undefined) {
                nextShardEpochs[shard.shardKey] = shard.epoch;
            }
        }

        // Global (D1) plane: same CDC contract, paged from the global cursor.
        let nextGlobalCursor = state.g;

        if (syncGlobals) {
            const global = await syncGlobals({ limit, sinceSeq: state.g });

            // The global plane's page cap belongs to the host's `syncGlobals`, so
            // an absent `limit` leaves it genuinely unknown — unlike a shard's,
            // it cannot be inferred here.
            hasMore = (limit !== undefined && global.changes.length >= limit) || hasMore;
            foldCdcPage(changes, authTableGate.readableChanges(request, global.changes), undefined);
            nextGlobalCursor = global.cursor;
        }

        const nextCursor = encodeConnectorCursor({ e: nextShardEpochs, g: nextGlobalCursor, s: nextShardCursors, v: 1 });
        const page: ConnectorSyncPage = { changes, hasMore, nextCursor };

        return Response.json(page, { status: 200 });
    };

    /**
     * Replay endpoint (`POST /_lunora/admin/apply`) for a connector replaying a
     * `/sync` page; no `lunora` subcommand drives it today. Accepts
     * per-shard pre-bucketed batches (the shape `/sync` emits, so the caller
     * just forwards each shard's changes back to the same shard — no
     * re-bucketing, which also sidesteps deletes carrying no shard-key field)
     * plus optional `globalChanges`. Applies them via `applyCdcChanges` and
     * returns the counts.
     */
    const handleApplyCdc = async (request: Request, env: unknown): Promise<Response> => {
        const wrongMethod = methodGuard(request, ["POST"]);

        if (wrongMethod) {
            return wrongMethod;
        }

        assertAdmin(request);

        const raw = await readJsonBodyWithLimit(request);
        const rawBatches = Array.isArray(raw["batches"]) ? raw["batches"] : [];
        const batches = rawBatches
            .map((batch) => batch as { changes?: unknown; shardKey?: unknown } | null)
            .filter(
                (batch): batch is { changes: ReadonlyArray<Record<string, unknown>>; shardKey: string } =>
                    // Guard object-ness before property access — a `null`/non-object
                    // entry (e.g. `{"batches":[null]}`) would otherwise throw a
                    // TypeError that surfaces as a confusing 500; here it's skipped.
                    batch !== null && typeof batch === "object" && typeof batch.shardKey === "string" && Array.isArray(batch.changes),
            );
        const globalChanges = Array.isArray(raw["globalChanges"]) ? (raw["globalChanges"] as ReadonlyArray<Record<string, unknown>>) : [];

        authTableGate.assertAllowed(
            request,
            [...globalChanges, ...batches.flatMap((batch) => batch.changes)].map((change) => String((change as Record<string, unknown> | null)?.["table"])),
        );

        const { headers: forwardedHeaders } = await resolveForwardContext(request, env);

        const shardResult = await coordinator.orchestrateApplyCdc(shardDO, { batches, headers: forwardedHeaders });

        const globalApplied = globalChanges.length > 0 && applyGlobals ? await applyGlobals({ changes: globalChanges }) : 0;

        return Response.json({ applied: shardResult.applied + globalApplied, failed: shardResult.failed, ok: shardResult.ok }, { status: 200 });
    };

    /**
     * Which tables a replace import replaces, or `undefined` for an append.
     *
     * `?mode=append` (the default) inserts and skips an `_id` that already exists.
     * `?mode=replace` makes the import the exact contents of its tables: `?tables=`
     * (comma-separated) names them, and without it every table in the schema is
     * in scope — so a table the snapshot holds no rows for is emptied too. With
     * `?stage=<session>` the batch is staged into that session instead, and the
     * swap waits for `/_lunora/admin/import/commit`.
     */
    const parseReplaceTables = (request: Request): ReadonlyArray<string> | undefined => {
        const { searchParams } = new URL(request.url);
        const mode = searchParams.get("mode") ?? "append";

        if (mode === "append") {
            return undefined;
        }

        if (mode !== "replace") {
            throw new LunoraError("Import `mode` must be `append` or `replace`", { code: "BAD_REQUEST", status: 400 });
        }

        const known = knownTables();
        const named = searchParams
            .get("tables")
            ?.split(",")
            .filter((table) => table.length > 0);
        const tables = named === undefined || named.length === 0 ? known : named;

        if (tables.length === 0) {
            throw new LunoraError("A replace import needs `tables`: this worker cannot list its schema's tables", { code: "BAD_REQUEST", status: 400 });
        }

        const unknown = known.length > 0 ? tables.filter((table) => !known.includes(table)) : [];

        if (unknown.length > 0) {
            throw new LunoraError(`Replace import names unknown table(s): ${unknown.join(", ")}`, { code: "BAD_REQUEST", status: 400 });
        }

        return tables;
    };

    /** A `mode=replace` import: staged into `session` when one is named, else staged and committed in this one request. */
    const handleReplaceImport = async (
        request: Request,
        env: unknown,
        replaceTables: ReadonlyArray<string>,
        session: string | undefined,
    ): Promise<Response> => {
        const { headers: forwardedHeaders } = await resolveForwardContext(request, env);

        if (session !== undefined) {
            const staged = await importSession.stage(request, forwardedHeaders, session, replaceTables, importGate(request));

            return Response.json(staged, { status: staged.failed.length > 0 ? 207 : 200 });
        }

        const replaced = await importSession.replace(request, forwardedHeaders, replaceTables, importGate(request));

        if (replaced.status === "partial") {
            return Response.json(replaced, { status: 502 });
        }

        return Response.json(replaced, { headers: { "content-type": "application/json" }, status: replaced.failed.length > 0 ? 207 : 200 });
    };

    const handleImport = async (request: Request, env: unknown): Promise<Response> => {
        const wrongMethod = methodGuard(request, ["POST"]);

        if (wrongMethod) {
            return wrongMethod;
        }

        assertAdmin(request);

        const { searchParams } = new URL(request.url);
        // `?dryRun=true` checks the body and reports what it would reject, writing nothing.
        const dryRun = searchParams.get("dryRun") === "true";
        // `?onConflict=replace` overwrites rows whose `_id` already exists; absent, they are conflicts left unchanged.
        // `?deletes=true` (read by the import stream) is what lets an `op: "delete"` row remove a stored row.
        const onConflictParameter = searchParams.get("onConflict") ?? "skip";

        if (onConflictParameter !== "replace" && onConflictParameter !== "skip") {
            throw new LunoraError(`onConflict must be "skip" or "replace", got ${JSON.stringify(onConflictParameter)}`, { code: "BAD_REQUEST", status: 400 });
        }

        const replaceTables = parseReplaceTables(request);
        const session = searchParams.get("stage") ?? undefined;

        if (session !== undefined && replaceTables === undefined) {
            throw new LunoraError("Import `stage` needs `mode=replace`: only a replace is staged", { code: "BAD_REQUEST", status: 400 });
        }

        if (replaceTables !== undefined) {
            // A snapshot replace overwrites by construction and has no check-only form, so neither knob means anything for it.
            if (dryRun || searchParams.has("onConflict")) {
                throw new LunoraError("`mode=replace` takes neither `dryRun` nor `onConflict`", { code: "BAD_REQUEST", status: 400 });
            }

            return handleReplaceImport(request, env, replaceTables, session);
        }

        const result = await streamingImport(
            request,
            async () => {
                const { headers } = await resolveForwardContext(request, env);

                return headers;
            },
            dryRun,
            onConflictParameter,
            importGate(request),
        );

        // A client sends a dry run only to a worker that honours the flag, and an
        // older worker answers with the same body and writes. The echo is how it
        // tells them apart before any row is sent. `onConflict` is echoed for the
        // same reason: an older worker ignores it and reports conflicts instead.
        const body = { ...result, ...(dryRun ? { dryRun: true } : {}), ...(onConflictParameter === "replace" ? { onConflict: "replace" } : {}) };

        // A shard the fan-out never reached leaves an unknown slice of the batch
        // unwritten, and its rows contribute to neither `inserted` nor `errors`.
        // Answering 200 there makes a partial write indistinguishable from a clean
        // one to every client that checks the status code and nothing else — 207
        // Multi-Status says "read the body", which is exactly the situation.
        return Response.json(body, {
            headers: { "content-type": "application/json" },
            status: result.failed.length > 0 ? 207 : 200,
        });
    };

    /** The `{ session }` body of a commit / abort. */
    const readSession = async (request: Request): Promise<string> => {
        const raw = await readJsonBodyWithLimit(request);

        if (typeof raw["session"] !== "string") {
            throw new LunoraError("Import commit / abort needs a string `session`", { code: "BAD_REQUEST", status: 400 });
        }

        return raw["session"];
    };

    /**
     * `POST /_lunora/admin/import/commit` `{ session }`: swap a staged replace in.
     * 200 once every step landed (a retry of a committed session answers the same
     * totals); 409 `refused` when the prepare found a row that would not land —
     * nothing was written, abort it; 502 `partial` when a step failed after
     * others landed — send the commit again.
     */
    const handleImportCommit = async (request: Request, env: unknown): Promise<Response> => {
        const wrongMethod = methodGuard(request, ["POST"]);

        if (wrongMethod) {
            return wrongMethod;
        }

        assertAdmin(request);

        const session = await readSession(request);
        const { headers: forwardedHeaders } = await resolveForwardContext(request, env);
        const result = await importSession.commit(forwardedHeaders, session, importGate(request));
        // An outcome outside the three is a bug, never a success: 500, not `Response.json`'s default 200.
        const status: number = ({ committed: 200, partial: 502, refused: 409 } as Record<string, number | undefined>)[result.status] ?? 500;

        return Response.json(result, { status });
    };

    /** `POST /_lunora/admin/import/abort` `{ session }`: drop a staged replace that has not begun committing (409 once it has). */
    const handleImportAbort = async (request: Request, env: unknown): Promise<Response> => {
        const wrongMethod = methodGuard(request, ["POST"]);

        if (wrongMethod) {
            return wrongMethod;
        }

        assertAdmin(request);

        const session = await readSession(request);
        const { headers: forwardedHeaders } = await resolveForwardContext(request, env);

        return Response.json(await importSession.abort(forwardedHeaders, session), { status: 200 });
    };

    /**
     * Drive one drain pass of the continuous CDC export tap (plan 170) for a named
     * sink. Server-owned + stateful (the OPPOSITE of `/sync` + `/connector/sync`,
     * where the consumer owns the cursor): the tap reads the durable per-shard
     * cursor, pulls the op-log change feed, delivers each shard's ordered batch to
     * the sink with retry/backoff, and persists the advanced cursor — at-least-once.
     *
     * Request: `{ sink: string, limit?: number }`. Response: the {@link runExportTap}
     * result (`delivered`, `cursors`, `failures`, `hasMore`, `shards`). Intended to
     * be poked by a cron or an external scheduler; safe to call repeatedly.
     */
    const handleExportTapRun = async (request: Request, env: unknown): Promise<Response> => {
        const wrongMethod = methodGuard(request, ["POST"]);

        if (wrongMethod) {
            return wrongMethod;
        }

        assertAdmin(request);

        if (exportSinks === undefined || Object.keys(exportSinks).length === 0 || exportCursorStore === undefined) {
            throw new LunoraError("Export-tap endpoint requires `exportSinks` + `exportCursorStore` on the worker", {
                code: "EXPORT_TAP_NOT_CONFIGURED",
                status: 400,
            });
        }

        const raw = await readJsonBodyWithLimit(request);
        const sinkName = typeof raw["sink"] === "string" ? raw["sink"] : undefined;
        const limit = typeof raw["limit"] === "number" && raw["limit"] > 0 ? raw["limit"] : undefined;
        const requestedTables = stringTables(raw["tables"]);

        if (sinkName === undefined) {
            throw new LunoraError("Export-tap `sink` must name a configured sink", { code: "BAD_REQUEST", status: 400 });
        }

        const sink = exportSinks[sinkName];

        if (sink === undefined) {
            throw new LunoraError(`Export-tap sink "${sinkName}" is not configured`, { code: "NOT_FOUND", status: 404 });
        }

        const { headers: forwardedHeaders } = await resolveForwardContext(request, env);
        const probeTables = requestedTables ?? knownTables();

        const result = await runExportTap({
            coordinator,
            cursorStore: exportCursorStore,
            defaultShardKey,
            headers: forwardedHeaders,
            limit,
            shardDO,
            sink,
            tables: probeTables,
        });

        return Response.json(result, { headers: { "content-type": "application/json" }, status: 200 });
    };

    return {
        [APPLY_PATH]: handleApplyCdc,
        [CONNECTOR_SYNC_PATH]: handleConnectorSync,
        [EXPORT_PATH]: handleExport,
        [EXPORT_TAP_RUN_PATH]: handleExportTapRun,
        [IMPORT_ABORT_PATH]: handleImportAbort,
        [IMPORT_COMMIT_PATH]: handleImportCommit,
        [IMPORT_PATH]: handleImport,
        [SYNC_PATH]: handleCdcSync,
    };
};

export type { DataMovementAdminRouteDeps };
export {
    APPLY_PATH,
    buildDataMovementAdminRoutes,
    CONNECTOR_SYNC_PATH,
    EXPORT_PATH,
    EXPORT_TAP_RUN_PATH,
    IMPORT_ABORT_PATH,
    IMPORT_COMMIT_PATH,
    IMPORT_PATH,
    SYNC_PATH,
};
