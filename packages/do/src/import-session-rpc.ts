/**
 * The shard half of a staged replace import (the runtime's `import-session.ts`
 * drives it): the `__lunora_admin__:import*` admin RPCs.
 *
 * `importStage` appends rows to the session's staging on this shard.
 * `importCommit` swaps the staged rows in for the session's tables in ONE
 * storage transaction — overwrite by `_id`, then prune every row the snapshot
 * does not hold — and any per-row error rolls the whole swap back. `dryRun`
 * runs the same swap and always rolls it back: the runtime's prepare phase, so
 * a row that cannot land fails the commit before any shard is written. A
 * committed shard keeps its result, so a retried commit answers it again.
 * `importAbort` forgets the session here. `importManifest` and
 * `importStagedRows` serve the session record and the section records, which
 * the root shard keeps.
 */
import { LunoraError } from "@lunora/errors";
import type { ImportError, ImportManifest, ImportShardResult, ImportStepResult, ManifestChange, SqlExec, StagedImportRow } from "@lunora/shard-engine";
import {
    ADMIN_FUNCTIONS,
    advanceImportManifest,
    assertImportSessionId,
    dropImportManifest,
    dropImportSession,
    markShardImportCommitted,
    readImportManifest,
    readShardImportSession,
    replaceRefusal,
    ROOT_IMPORT_OPENER,
    stagedImportIds,
    stagedImportPage,
    stageImportRows,
    sweepImportStaging,
    touchImportManifest,
    touchShardImportSession,
} from "@lunora/shard-engine";

import type { RunShardImportArgs } from "./admin-rpc-args";

/** Who called an import-session RPC: the root admin token (no `token`), or a named admin token. */
interface ImportCaller {
    token?: string;
}

const openerOf = (caller: ImportCaller): string => (caller.token === undefined ? ROOT_IMPORT_OPENER : `token:${caller.token}`);

const forbidden = (message: string, code = "FORBIDDEN"): LunoraError => new LunoraError(code, message, { status: 403 });

/**
 * A session belongs to the caller that opened it. The manifest lives on the root shard, so a shard without one
 * (any other shard) is guarded by the session's generation, which only the opener can read off the manifest.
 * The root token may also abort, so an operator can clear a session a named token left behind.
 */
const assertSessionOpener = (shard: ImportSessionShard, session: string, caller: ImportCaller, now: number, rootMayAct = false): ImportManifest | undefined => {
    const existing = readImportManifest(shard.sql, session, now);

    if (existing !== undefined && existing.opener !== openerOf(caller) && !(rootMayAct && caller.token === undefined)) {
        // A named token meeting the root's session gets the root-only answer the worker's own routes give.
        throw existing.opener === ROOT_IMPORT_OPENER
            ? forbidden(`import session "${session}" was opened by the root admin token`, "ADMIN_ROOT_REQUIRED")
            : forbidden(`import session "${session}" was opened by another caller`);
    }

    return existing;
};

/** The `$auth` section holds every auth-table row, password hashes and second factors included: root only. */
const assertAuthSectionAllowed = (caller: ImportCaller): void => {
    if (caller.token !== undefined) {
        throw forbidden("the `$auth` import section requires the root admin token", "ADMIN_ROOT_REQUIRED");
    }
};

/** What the import-session RPCs need of the shard they run on. */
interface ImportSessionShard {
    recordAudit: (op: string, fields: { detail?: Record<string, unknown> }) => void;
    runInTransaction: <T>(handler: () => Promise<T>) => Promise<T>;
    runShardImport: (args: RunShardImportArgs) => Promise<ImportShardResult>;
    sql: SqlExec;
}

/**
 * What a staged commit reports. Its own shape, not `ImportShardResult`: a replace
 * session counts rows written per table (overwrites included) and rows pruned per
 * table, which the runtime session totals across shards.
 */
interface StagedCommitResult {
    conflicts: number;
    /** Rows pruned per table because the snapshot did not hold them. */
    deleted: Record<string, number>;
    errors: ImportError[];
    inserted: Record<string, number>;
}

/** Staged rows per write page at commit — bounds what one `runShardImport` call holds. */
const COMMIT_PAGE_ROWS = 200;

const stringList = (raw: unknown): string[] => (Array.isArray(raw) ? raw.filter((entry): entry is string => typeof entry === "string") : []);

/** The staged rows of one `importStage` call; a malformed entry keeps its line so it is reported, not dropped. */
const parseStagedRows = (raw: unknown): StagedImportRow[] =>
    (Array.isArray(raw) ? raw : []).map((entry, index) => {
        const candidate = (entry ?? {}) as { doc?: unknown; line?: unknown; table?: unknown };

        return {
            doc: candidate.doc !== null && typeof candidate.doc === "object" && !Array.isArray(candidate.doc) ? (candidate.doc as Record<string, unknown>) : {},
            line: typeof candidate.line === "number" ? candidate.line : index + 1,
            table: typeof candidate.table === "string" ? candidate.table : "",
        };
    });

const isSectionRow = (row: StagedImportRow): boolean => row.table.startsWith("$");

/** The `importStage` audit and the `importCommit` one mirror `importShard`'s: the mode, the tables it owns, and the counts. */
const sessionAuditDetail = (session: string, tables: ReadonlyArray<string>, counts: Record<string, unknown>): Record<string, unknown> => {
    return { ...counts, mode: "replace", replaceTables: tables, session };
};

/** The session's generation, which every session RPC but the manifest's carries. */
const generationOf = (args: Record<string, unknown>): string => {
    const { generation } = args;

    if (typeof generation !== "string" || generation.length === 0) {
        throw new LunoraError("BAD_REQUEST", "an import session RPC needs the session's `generation`", { status: 400 });
    }

    return generation;
};

const stage = (
    shard: ImportSessionShard,
    args: Record<string, unknown>,
    caller: ImportCaller,
    now: number,
): { errors: ImportError[]; staged: Record<string, number> } => {
    const session = assertImportSessionId(args["session"]);
    const generation = generationOf(args);
    const tables = stringList(args["tables"]);
    const scope = new Set(tables);
    const rows = parseStagedRows(args["rows"]);
    const errors: ImportError[] = [];

    sweepImportStaging(shard.sql, now);

    if (rows.some((row) => row.table === "$auth")) {
        assertAuthSectionAllowed(caller);
    }

    const manifestHere = assertSessionOpener(shard, session, caller, now);

    // On the shard holding the manifest, rows land only inside a batch the manifest counted (`touch` with `begin`): the
    // commit refuses a session whose batch count moved since its prepare, so a stage outside one would slip past it.
    if (manifestHere !== undefined && (manifestHere.state !== "open" || manifestHere.pending === 0)) {
        throw new LunoraError("IMPORT_SESSION_CLOSED", `import session "${session}" takes rows only inside a staging request that began on its manifest`, {
            status: 409,
        });
    }

    for (const row of rows) {
        const refusal = isSectionRow(row) ? undefined : replaceRefusal(scope, row);

        if (refusal !== undefined) {
            errors.push({ code: "BAD_ROW", line: row.line, message: refusal, table: row.table });
        }
    }

    // A session with a refused row is never committed, so nothing of the batch is kept.
    const staged = errors.length > 0 ? {} : stageImportRows(shard.sql, session, generation, rows, now);

    shard.recordAudit("importStage", { detail: sessionAuditDetail(session, tables, { errors: errors.length, staged }) });

    return { errors, staged };
};

/** Write every staged page through the writer, then prune — the body of the commit's one transaction. */
const swapStaged = async (shard: ImportSessionShard, session: string, tables: ReadonlyArray<string>): Promise<StagedCommitResult> => {
    const inserted: Record<string, number> = {};
    let afterSeq = 0;

    for (;;) {
        const page = stagedImportPage(shard.sql, session, { afterSeq, limit: COMMIT_PAGE_ROWS });

        if (page.rows.length === 0) {
            break;
        }

        // eslint-disable-next-line no-await-in-loop -- pages go through the one writer in staging order
        const result = await shard.runShardImport({
            replaceTables: tables,
            rows: page.rows.map(({ doc, table }) => {
                return { doc, table };
            }),
            startLine: 1,
        });

        if (result.errors.length > 0) {
            // `runShardImport` numbers a page's rows from 1; report the source line each was staged with.
            return {
                conflicts: 0,
                deleted: {},
                errors: result.errors.map((error) => {
                    return { ...error, line: page.rows[error.line - 1]?.line ?? error.line };
                }),
                inserted: {},
            };
        }

        for (const [table, count] of Object.entries(result.inserted)) {
            inserted[table] = (inserted[table] ?? 0) + count;
        }

        afterSeq = page.seq;
    }

    const pruned = await shard.runShardImport({ keepIds: stagedImportIds(shard.sql, session), replaceTables: tables, rows: [] });

    return { conflicts: 0, deleted: pruned.pruned ?? {}, errors: pruned.errors, inserted };
};

/** Thrown inside the commit transaction to roll it back while keeping the outcome. */
const ROLLBACK = new LunoraError("IMPORT_REFUSED", "staged import rolled back", { status: 400 });

const commit = async (
    shard: ImportSessionShard,
    args: Record<string, unknown>,
    caller: ImportCaller,
    now: number,
): Promise<StagedCommitResult & { committed?: boolean }> => {
    const session = assertImportSessionId(args["session"]);
    const tables = stringList(args["tables"]);
    const dryRun = args["dryRun"] === true;
    const generation = generationOf(args);

    sweepImportStaging(shard.sql, now);
    assertSessionOpener(shard, session, caller, now);

    const record = readShardImportSession(shard.sql, session);

    // Rows of an earlier session under the same id are not this commit's to swap in.
    if (record !== undefined && record.generation !== generation) {
        throw new LunoraError("IMPORT_SESSION_STALE", `import session "${session}" on this shard belongs to an earlier session of the same id`, {
            status: 409,
        });
    }

    if (record?.state === "committed") {
        return { ...(record.result as unknown as StagedCommitResult), committed: true };
    }

    // A shard the session staged rows on must still hold them: committing it
    // without them would prune every row of its tables.
    if (args["staged"] === true && record === undefined) {
        throw new LunoraError("IMPORT_SESSION_EXPIRED", `import session "${session}" has no staged rows on this shard (expired, or aborted)`, { status: 410 });
    }

    if (record !== undefined) {
        touchShardImportSession(shard.sql, session, now);
    }

    let outcome: StagedCommitResult | undefined;

    try {
        const result = await shard.runInTransaction(async () => {
            const swapped = await swapStaged(shard, session, tables);

            if (dryRun || swapped.errors.length > 0) {
                outcome = swapped;

                throw ROLLBACK;
            }

            markShardImportCommitted(shard.sql, session, generation, swapped as unknown as Record<string, unknown>, now);

            return swapped;
        });

        shard.recordAudit("importCommit", {
            detail: sessionAuditDetail(session, tables, {
                conflicts: result.conflicts,
                deleted: result.deleted,
                errors: result.errors.length,
                inserted: result.inserted,
            }),
        });

        return { ...result, committed: true };
    } catch (error: unknown) {
        if (outcome === undefined) {
            throw error;
        }

        return { conflicts: 0, deleted: {}, errors: outcome.errors, inserted: {} };
    }
};

/** A manifest transition off the wire; anything else is refused rather than guessed. */
const parseChange = (args: Record<string, unknown>): ManifestChange => {
    if (typeof args["step"] === "string") {
        const { step } = args;

        if (typeof args["claim"] === "string") {
            return { claim: args["claim"], step };
        }

        if (typeof args["release"] === "string") {
            return { release: args["release"], step };
        }

        if (typeof args["claimant"] === "string") {
            return { claimant: args["claimant"], step, stepResult: args["stepResult"] as ImportStepResult };
        }

        throw new LunoraError("BAD_REQUEST", "a commit step's transition needs the `claim`, `release` or `claimant` of the commit running it", { status: 400 });
    }

    switch (args["state"]) {
        case "aborting": {
            return { state: "aborting" };
        }
        case "committed": {
            return { state: "committed" };
        }
        case "committing": {
            if (typeof args["batches"] !== "number") {
                throw new LunoraError("BAD_REQUEST", "a commit's `committing` transition needs the `batches` its prepare saw", { status: 400 });
            }

            return { batches: args["batches"], state: "committing" };
        }
        default: {
            throw new LunoraError("BAD_REQUEST", "importManifest `advance` needs a `step` or a known `state`", { status: 400 });
        }
    }
};

const manifest = (shard: ImportSessionShard, args: Record<string, unknown>, caller: ImportCaller, now: number): Record<string, unknown> => {
    const session = assertImportSessionId(args["session"]);

    if (args["op"] === "touch" && stringList(args["sections"]).includes("auth")) {
        assertAuthSectionAllowed(caller);
    }

    if (args["op"] !== "touch") {
        // The abort reads the manifest, moves it to `aborting` and drops it: the root token may clear a session another opener left behind.
        const abortStep = args["op"] === "get" || args["op"] === "drop" || (args["op"] === "advance" && args["state"] === "aborting");

        assertSessionOpener(shard, session, caller, now, abortStep);
    }

    switch (args["op"]) {
        case "advance": {
            return { manifest: advanceImportManifest(shard.sql, session, parseChange(args), now) };
        }
        case "drop": {
            dropImportManifest(shard.sql, session, now);

            return { dropped: true };
        }
        case "get": {
            // eslint-disable-next-line unicorn/no-null -- JSON has no `undefined`
            return { manifest: readImportManifest(shard.sql, session, now) ?? null };
        }
        case "touch": {
            const expired = sweepImportStaging(shard.sql, now);

            assertSessionOpener(shard, session, caller, now);

            const touched = touchImportManifest(
                shard.sql,
                session,
                {
                    begin: args["begin"] === true,
                    globals: args["globals"] === true,
                    opener: openerOf(caller),
                    received: typeof args["received"] === "number" ? args["received"] : 0,
                    rejected: typeof args["rejected"] === "number" ? args["rejected"] : 0,
                    sections: stringList(args["sections"]),
                    shards: stringList(args["shards"]),
                    storage: args["storage"] === true,
                    tables: stringList(args["tables"]),
                },
                now,
            );

            return { ...touched, expired };
        }
        default: {
            throw new LunoraError("BAD_REQUEST", "importManifest `op` must be `touch`, `get`, `advance` or `drop`", { status: 400 });
        }
    }
};

/**
 * Serve one `__lunora_admin__:import*` session RPC, or `undefined` when
 * `functionPath` is not one of them. Every write here lands in the shard's own
 * SQLite, so the caller flushes changed tables after a commit.
 */
const handleImportSessionRpc = async (
    shard: ImportSessionShard,
    functionPath: string,
    args: Record<string, unknown>,
    caller: ImportCaller,
): Promise<unknown> => {
    const now = Date.now();

    switch (functionPath) {
        case ADMIN_FUNCTIONS.importAbort: {
            const session = assertImportSessionId(args["session"]);

            assertSessionOpener(shard, session, caller, now, true);

            // Only this session's own rows: another generation's are left to their expiry.
            const aborted = dropImportSession(shard.sql, session, generationOf(args));

            shard.recordAudit("importAbort", { detail: { aborted, mode: "replace", session } });

            return { aborted };
        }
        case ADMIN_FUNCTIONS.importCommit: {
            return commit(shard, args, caller, now);
        }
        case ADMIN_FUNCTIONS.importManifest: {
            return manifest(shard, args, caller, now);
        }
        case ADMIN_FUNCTIONS.importStage: {
            return stage(shard, args, caller, now);
        }
        case ADMIN_FUNCTIONS.importStagedRows: {
            const session = assertImportSessionId(args["session"]);

            if (stringList(args["sections"]).includes("$auth")) {
                assertAuthSectionAllowed(caller);
            }

            const state = assertSessionOpener(shard, session, caller, now)?.state;

            // `committed` drops these records: a lagging commit paging them then would read none and prune what it never wrote.
            // `open` is the commit's prepare, which checks the auth records before any shard is written; it writes nothing,
            // and the compare-and-set into `committing` refuses if a batch was staged since.
            if (state !== "committing" && state !== "open") {
                throw new LunoraError("IMPORT_SESSION_NOT_COMMITTING", `import session "${session}" is ${state ?? "gone"}, not committing`, { status: 409 });
            }

            return stagedImportPage(shard.sql, session, {
                afterSeq: typeof args["afterSeq"] === "number" ? args["afterSeq"] : 0,
                limit: Math.min(Math.max(typeof args["limit"] === "number" ? args["limit"] : 100, 1), 1000),
                sections: stringList(args["sections"]),
            });
        }
        default: {
            return undefined;
        }
    }
};

export type { ImportCaller, ImportSessionShard };
export { handleImportSessionRpc };
