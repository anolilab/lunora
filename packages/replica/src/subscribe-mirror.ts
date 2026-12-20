import { stableWireKey } from "@lunora/wire";

import { localTableName } from "../../../shared/local-source";
import { escapeIdentifier } from "./diff-applier";
import type { LocalMirror } from "./local-mirror";
import type { RowChange } from "./table-diff";

// ── Helpers ──────────────────────────────────────────────────────────────

/**
 * Derive a table name from a Lunora function ref (e.g. `"todos/list"` → `"fn_todos_list"`). One definition with the
 * framework hooks' `source` option, which read that table by name, so the two cannot drift.
 */
const deriveTableName: (functionRef: string) => string = localTableName;

/** Normalise the server response into an array of row-like objects. */
const asRowArray = (data: unknown): unknown[] => {
    if (Array.isArray(data)) {
        // A result array can hold `null` (a `get` that found nothing) or a scalar; neither is a row.
        return data.filter((row) => row !== null && typeof row === "object");
    }
    if (data !== null && typeof data === "object") {
        return [data];
    }
    return [];
};

/**
 * A dependency-light subscription sink interface that mirrors what
 * `LunoraClient.subscribe` expects, so the mirror helper doesn't
 * need to import `@lunora/client`.
 * @experimental
 */
// eslint-disable-next-line import/exports-last -- used as param type before end of file
export interface SubscriptionClient {
    subscribe: (
        functionRef: { __lunoraRef: string },
        args: Record<string, unknown>,
        callback: (data: unknown) => void,
        options?: { shardKey?: string },
    ) => () => void;
}

/** How many undisposed sinks write each table of a mirror. */
interface TableSinks {
    live: number;
    /** The persisted keys no frame has reconciled yet, taken by the first sink of the table that applies one. */
    seed: Map<string, string> | undefined;
}

const sinksByMirror = new WeakMap<LocalMirror, Map<string, TableSinks>>();

/**
 * The primary keys a persisted table already holds, mapped to an encoding no real
 * row ever produces, so the first frame treats each as "present, content unknown":
 * every row it carries is upserted and every key it lacks is deleted. A table that
 * does not exist yet seeds nothing, and neither does one without the primary-key
 * column (a build that renamed it without bumping the app's `version`), or whose
 * keys cannot be read: its rows cannot be told apart by key, so it is dropped and
 * the first frame creates it again.
 */
const seedKnown = (mirror: LocalMirror, table: string, pk: string): Map<string, string> => {
    const known = new Map<string, string>();

    if (mirror.query(`SELECT name FROM sqlite_master WHERE type='table' AND name=?`, [table]).length === 0) {
        return known;
    }

    // SQLite folds the case of a column name, as it does a table's.
    const wanted = pk.toLowerCase();

    if (!mirror.query<{ name: string }>(`SELECT name FROM pragma_table_info(?)`, [table]).some((column) => column.name.toLowerCase() === wanted)) {
        mirror.dropTable(table);

        return known;
    }

    let rows: Record<string, unknown>[];

    try {
        rows = mirror.query(`SELECT ${escapeIdentifier(pk)} AS pk FROM ${escapeIdentifier(table)}`);
    } catch {
        // The keys cannot be read (damaged pages, a column a build declares differently): fail closed to an empty table
        // rebuilt from the next frame, rather than a replica that cannot open on every reload.
        mirror.dropTable(table);

        return known;
    }

    for (const row of rows) {
        known.set(String(row.pk), "");
    }

    return known;
};

/**
 * The write side of {@link subscribeToMirror}: applies one full result frame of
 * `functionRef` to `mirror`. A caller that owns the subscription itself (the client
 * delivers the frames of an opted-in query through this) feeds each frame to
 * `apply` and calls `dispose` when it stops.
 *
 * A mirror reopened from a persisted file already holds rows the frame memory
 * knows nothing about. They are seeded as "known, content unknown", so the first
 * frame upserts every row it carries and deletes every persisted row the server
 * dropped while this client was away — without the seed a row deleted offline
 * would sit in the file for good. The seed belongs to the table: it is read when no
 * sink of the table is live, taken by the first sink that applies a frame, and
 * dropped with the last sink, because rows a live sink wrote are not a file's.
 * @experimental
 */
const createMirrorFrameSink = (
    mirror: LocalMirror,
    functionRef: { __lunoraRef: string },
): { apply: (data: unknown) => void; clear: () => void; dispose: () => void } => {
    // Derive a table name from the function path (e.g. "todos/list" → "fn_todos_list")
    const tableName = deriveTableName(functionRef.__lunoraRef);

    // Register the table so the mirror creates it on first diff (merges into a
    // pre-registered definition, so a user-supplied `primaryKey` survives).
    mirror.registerTable(tableName, {});

    const pk = mirror.primaryKeyOf(tableName);

    // The rows of a table nobody writes are a reopened file's, and the first frame of the table reconciles them. Rows a
    // live sink wrote are not: another argument set of the same function shares the table, so seeding a second sink from
    // them would have its first frame delete the first one's. The seed is therefore the table's, not a sink's: the first
    // sink to apply a frame takes it, even when the sink that read it has stopped, and it is dropped with the last sink.
    const tables = sinksByMirror.get(mirror) ?? new Map<string, TableSinks>();
    const shared = tables.get(tableName) ?? { live: 0, seed: undefined };

    sinksByMirror.set(mirror, tables);
    tables.set(tableName, shared);

    // Before the sink is counted: a read that throws leaves nothing registered.
    if (shared.live === 0) {
        shared.seed = seedKnown(mirror, tableName, pk);
    }

    shared.live += 1;

    let adopted = false;
    // The last APPLIED frame: primary key → stable encoding of the row. Holding
    // the encoding (not the row) keeps this O(rows) and makes "changed?" one
    // string compare. `stableWireKey` covers every value a decoded wire row can
    // carry (bigint, Date, bytes, …), which plain JSON would throw on or alias.
    let known = new Map<string, string>();
    // Bumped by every `clear`. A frame that started before a clear must not
    // publish its `known` afterwards: `clearData()` can fire from another
    // `onChange` listener while this one is mid-frame, and the assignment at the
    // end of the callback would otherwise restore the map the clear just reset,
    // so the next identical frame reports no changes over an emptied table.
    let clearGeneration = 0;

    // A `clearData()` sweep deletes the rows this frame memory claims are in the
    // mirror. Forget them so the next frame is diffed against an empty table and
    // re-inserts everything, instead of matching `known` and applying nothing.
    const unsubscribeMirror = mirror.onChange((reason) => {
        if (reason === "clear") {
            clearGeneration += 1;
            known = new Map();
            // The sweep emptied the table: no persisted key is left to reconcile.
            shared.seed = undefined;
        }
    });

    const apply = (data: unknown): void => {
        // A throw below leaves `known` on what was adopted, so the next frame still reconciles it.
        if (!adopted) {
            adopted = true;

            if (shared.seed !== undefined) {
                known = shared.seed;
                shared.seed = undefined;
            }
        }

        // Snapshot the clear counter before any work: `applyDiff` below fans
        // out to every `onChange` listener, and one of them may call
        // `clearData()`, which resets `known`. Publishing this frame's map
        // afterwards would undo that.
        const generation = clearGeneration;
        const next = new Map<string, string>();
        // The row behind each surviving encoding. Filled in the same pass as
        // `next`, so a repeated primary key leaves the LAST row for that key
        // in both — which is what makes the diff below agree with the frame
        // this hands to `known`.
        const records = new Map<string, Record<string, unknown>>();
        const changes: RowChange[] = [];
        // Un-keyed inserts land AFTER the deletes below: a derived `row-<hash>` id can be among the seeded keys
        // (the previous frame, or a persisted file, held the same row), and a delete queued after its re-insert
        // would remove the row this frame just wrote.
        const unkeyed: RowChange[] = [];

        for (const row of asRowArray(data)) {
            const record = row as Record<string, unknown>;
            const rawId = record[pk];

            // `bigint` belongs here with the other two: it is what the wire
            // decoder hands back for an int64 column, so an id-typed primary
            // key arrives as one. Rejecting it as un-keyed made every frame
            // re-insert every row (never recorded in `known`, so never
            // "unchanged") and made removal undetectable (never in `known`,
            // so never deleted). `String()` keys them consistently — 1n and 1
            // are the same row id, which is what the mirror stores.
            if (typeof rawId !== "string" && typeof rawId !== "number" && typeof rawId !== "bigint") {
                // Un-keyed row: cannot be diffed, so it is not recorded in
                // `next` and is re-emitted every frame. The apply path
                // derives a key from its content, so it lands rather than
                // failing the mirror's `PRIMARY KEY NOT NULL` — which rolled
                // back the whole frame, every well-keyed row in it included,
                // and (since `known` only advances after a successful apply)
                // permanently emptied the mirror table. Content-derived means
                // the re-emission upserts onto the same row; see the docblock
                // for what it still cannot reconcile.
                unkeyed.push({ type: "insert", data: record });

                continue;
            }

            const id = String(rawId);
            const encoded = stableWireKey(record);

            next.set(id, encoded);
            records.set(id, record);
        }

        // Diffed only AFTER the frame is deduplicated, never row by row.
        // A frame may repeat a primary key, and `known` is replaced with
        // `next` — the LAST row per key. Comparing each row as it arrived
        // let `[id=1: A, id=1: B]` over a prior frame of `id=1: B` queue A
        // (differs from `known`) and then skip B (matches `known`), leaving
        // the mirror on A while `known` claimed B: a divergence no later
        // frame could correct, because every subsequent frame of B looks
        // unchanged.
        for (const [id, encoded] of next) {
            // A changed row is upserted (`insert` → INSERT OR REPLACE), not
            // `update`d: a snapshot row is the WHOLE row, and UPDATE would
            // leave a column the server dropped at its stale value.
            if (known.get(id) !== encoded) {
                changes.push({ data: records.get(id) as Record<string, unknown>, type: "insert" });
            }
        }

        // Delete rows present last frame but gone now.
        const deletes: RowChange[] = [];

        for (const id of known.keys()) {
            if (!next.has(id)) {
                deletes.push({ type: "delete", id });
            }
        }

        // Deletes first: SQLite can store a key under another spelling than the frame uses (`"01"` in an INTEGER column
        // is row `1`), so a key this frame drops and one it carries can be the same row. Upserting first would let the
        // delete remove the row that was just written.
        const ordered = [...deletes, ...changes, ...unkeyed];

        if (ordered.length > 0) {
            mirror.applyDiff({ table: tableName, changes: ordered, timestamp: Date.now() });
        }

        // Reached only after a successful apply (or a no-op frame). A throw
        // above — an un-keyed row failing the NOT NULL insert — leaves `known`
        // on the last applied frame, so the deletes this frame owed are
        // re-derived by the next one instead of being orphaned forever.
        //
        // A clear that landed while this frame was applying wins: it emptied
        // the table, so the next frame has to re-insert everything, which
        // only happens if `known` stays empty.
        if (generation === clearGeneration) {
            known = next;
        }
    };

    // Every row of the table, whatever wrote it: `known` cannot name an un-keyed row (its key is derived from its
    // content), so a withdrawal that only replayed an empty frame would leave it behind.
    const clear = (): void => {
        const present = [...seedKnown(mirror, tableName, pk).keys()];
        const previous = known;

        clearGeneration += 1;

        const generation = clearGeneration;

        known = new Map();

        if (present.length > 0) {
            const changes = present.map((id): RowChange => {
                return { id, type: "delete" };
            });

            try {
                mirror.applyDiff({ table: tableName, changes, timestamp: Date.now() });
            } catch (error) {
                // The transaction left the rows where they were: a memory that forgot them would never delete them again,
                // not even for the confirmed empty frame that recovers. Unless a sweep landed meanwhile, which emptied the table.
                if (generation === clearGeneration) {
                    known = previous;
                }

                throw error;
            }
        }
    };

    let disposed = false;

    return {
        apply,
        clear,
        dispose: () => {
            unsubscribeMirror();

            if (!disposed) {
                disposed = true;
                shared.live -= 1;

                // The last sink is gone: a new one is a reopen again and reads the file itself.
                if (shared.live === 0) {
                    shared.seed = undefined;
                }
            }
        },
    };
};

/**
 * Subscribe a Lunora-query to the local mirror so every server push
 * is applied to the local SQLite store.
 *
 * Each frame from a Lunora live query is the FULL current result set, so the
 * callback diffs it against the previous frame: a row that is new or whose
 * content changed is upserted, a row that dropped out is deleted, and an
 * unchanged row produces nothing. A frame identical to the last one therefore
 * applies no diff — no event-log entry, no `version` bump, no re-query for the
 * hooks subscribed to the mirror.
 *
 * Rows are keyed by the table's primary key (`id` unless the table was
 * registered with another `primaryKey`). A row without one still lands — the
 * apply path derives a key from the ROW's own content — but it cannot be
 * diffed: it is re-emitted on every frame, and it is never reconciled on
 * removal because only keyed rows are recorded for the delete pass. Repeating an
 * identical frame is therefore a no-op upsert, but each distinct content the
 * un-keyed row ever holds leaves a row behind for the life of the mirror.
 * **Mirror a query that selects the primary key.** An un-keyed shape (an
 * aggregate, or a projection that drops `id`) is supported only so that one such
 * row cannot take the rest of the frame down with it.
 *
 * The mirror table name is derived from the function ref alone (not `args`), so
 * do NOT mirror two subscriptions to the same function with different `args`
 * into the same mirror: they'd share one table and the snapshot-delete pass of
 * one could remove rows still live in the other.
 *
 * `mirror.clearData()` resets the remembered frame. Without that reset the next
 * identical frame diffed clean against a mirror that no longer held the rows —
 * no changes, no `applyDiff` — and the table stayed empty until some row's
 * content happened to change or the page reloaded.
 *
 * Call the returned unsubscribe function to tear down both the client
 * subscription and future mirror writes.
 * @example
 * ```ts
 * const unsub = subscribeToMirror(client, mirror, api.todos.list, { userId });
 * // Later:
 * unsub();
 * ```
 * @experimental
 */
const subscribeToMirror = (
    client: SubscriptionClient,
    mirror: LocalMirror,
    functionRef: { __lunoraRef: string },
    args: Record<string, unknown>,
    shardKey?: string,
): (() => void) => {
    const sink = createMirrorFrameSink(mirror, functionRef);
    let unsubscribeClient: () => void;

    try {
        unsubscribeClient = client.subscribe(functionRef, args, sink.apply, { shardKey });
    } catch (error) {
        // The caller gets no handle to release it with, and a sink left counted would make a retry skip the file's keys.
        sink.dispose();

        throw error;
    }

    return () => {
        sink.dispose();
        unsubscribeClient();
    };
};

export { createMirrorFrameSink, deriveTableName, subscribeToMirror };
