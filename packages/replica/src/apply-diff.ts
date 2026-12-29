import { stableWireKey } from "@lunora/wire";

import { fnv1a64Hex } from "../../../shared/fnv1a";
import type { TableDiff } from "./table-diff";

/**
 * Derive a deterministic id for an id-less insert, from the row's content, so that replaying a diff upserts the same key.
 *
 * Content is the identity, not the diff that carried it: `subscribeToMirror` re-emits un-keyed rows on every frame, each
 * with a new timestamp. So identical `data` collapses onto one row, and changed content lands beside its predecessor.
 *
 * `table` is interpolated because it is declared `string` but arrives as untyped JSON over the poke protocol.
 *
 * `data` is encoded with `stableWireKey`: decoded rows can hold `bigint`, `Date`, `Map`, `ArrayBuffer` and other values
 * that plain JSON collapses or rejects, and two clients must derive the same id whatever their locale.
 */
const deriveInsertId = (diff: Pick<TableDiff, "table">, data: Record<string, unknown>): string => `row-${fnv1a64Hex(`${diff.table}::${stableWireKey(data)}`)}`;

/**
 * Apply a diff's changes onto `target` **in place**.
 *
 * The copy-on-apply contract lives in the exported {@link applyDiff}; keeping
 * the mutation itself separate lets {@link applyDiffs} fold a whole backlog
 * into one map with a single copy up front instead of one copy per diff.
 */
const applyDiffInto = (target: Map<string, Record<string, unknown>>, diff: TableDiff): void => {
    for (const change of diff.changes) {
        switch (change.type) {
            case "delete": {
                target.delete(change.id);
                break;
            }
            case "insert": {
                // `bigint` is a valid wire key: the decoder returns one for an int64 column. This map is keyed by `id` by
                // contract; a table with another primary key is mirrored through `applyDiffToDb` and its `pkColumn`.
                const rawId = (change.data as { id?: unknown }).id;
                const id =
                    typeof rawId === "bigint" || typeof rawId === "number" || typeof rawId === "string" ? String(rawId) : deriveInsertId(diff, change.data);

                target.set(id, { ...change.data, id });
                break;
            }
            case "update": {
                const existing = target.get(change.id);

                if (existing) {
                    target.set(change.id, { ...existing, ...change.data });
                }
                // Silently skip updates to unknown rows (race: row was
                // deleted locally before the update arrived).
                break;
            }
            default: {
                break;
            }
        }
    }
};

/**
 * Apply a single {@link TableDiff} to an in-memory row map and return
 * the updated map.
 *
 * The function creates a **shallow copy** of the input map so the caller's
 * reference stays untouched unless they choose to replace it.
 * @example
 * ```ts
 * const rows = new Map<string, Record<string, unknown>>();
 * rows.set("id-1", { name: "alice" });
 *
 * const diff = createTableDiff("users", [
 *   { type: "insert", data: { id: "id-2", name: "bob" } },
 *   { type: "update", id: "id-1", data: { name: "alice-updated" } },
 * ]);
 *
 * const updated = applyDiff(rows, diff);
 * updated.get("id-1")?.name // "alice-updated"
 * updated.get("id-2")?.name // "bob"
 * ```
 * @experimental
 */
const applyDiff = (current: ReadonlyMap<string, Record<string, unknown>>, diff: TableDiff): Map<string, Record<string, unknown>> => {
    const next = new Map(current);

    applyDiffInto(next, diff);

    return next;
};

/**
 * Apply an array of diffs **in order**, returning the final row map.
 *
 * This is equivalent to calling {@link applyDiff} repeatedly but copies the
 * input map exactly once rather than once per diff — catch-up replay of an
 * N-diff backlog is a single copy, not N+1.
 * @experimental
 */
const applyDiffs = (current: ReadonlyMap<string, Record<string, unknown>>, diffs: ReadonlyArray<TableDiff>): Map<string, Record<string, unknown>> => {
    const result = new Map(current);

    for (const diff of diffs) {
        applyDiffInto(result, diff);
    }

    return result;
};

/**
 * Merge the row-level effect of a {@link TableDiff} into plain JSON
 * state keyed by table name, returning a new snapshot.
 * @param snapshot Current snapshot, e.g. `{ users: Map<id, row>, posts: Map<id, row> }`.
 * @param diff Contains the target table name and the row-level changes to merge.
 * @returns A shallow copy of `snapshot` with `diff.table`'s map updated.
 * @experimental
 */
const applyDiffToSnapshot = (
    snapshot: ReadonlyMap<string, ReadonlyMap<string, Record<string, unknown>>>,
    diff: TableDiff,
): Map<string, Map<string, Record<string, unknown>>> => {
    // Shallow copy — untouched tables keep the caller's row maps (shared by
    // reference, matching the documented shallow-copy contract). The cast widens
    // the readonly inner-map type to the mutable return type; the values are real
    // `Map`s at runtime, and the one table we replace gets a fresh map anyway.
    const next = new Map(snapshot) as Map<string, Map<string, Record<string, unknown>>>;

    const tableMap = next.get(diff.table) ?? new Map<string, Record<string, unknown>>();

    next.set(diff.table, applyDiff(tableMap, diff));

    return next;
};

// `deriveInsertId` is internal: `src/index.ts` does not re-export it.
export { applyDiff, applyDiffs, applyDiffToSnapshot, deriveInsertId };
