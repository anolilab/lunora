/**
 * Client-side incremental merging of structured mutation deltas.
 *
 * Lunora's live-query fan-out has two server paths:
 *
 * 1. Server re-execution (subscriptions carrying a `functionPath`) pushes a
 * full `data` snapshot whenever a write touches a table the query reads. These
 * already carry the authoritative result and replace the value, though every
 * subtree equal to the held one keeps its reference (see `structural-share.ts`).
 * 2. Legacy delta fan-out (`broadcastDelta`) pushes a structured `MutationDelta`
 * as a `delta` frame to subscribers matched by table + args. The delta describes
 * a single row change (`insert` / `update` / `delete`) keyed by row id, so the
 * client can splice it into the cached list result without a full re-send.
 *
 * This module merges a structured delta into the cached list (preserving order,
 * no dup/loss), falling back to full replacement when the payload isn't a
 * recognisable row delta or can't be applied cleanly against the cached shape.
 *
 * The list shape and the insert-position rule come from `shared/page-result.ts`
 * rather than being defined here: the server runs the SAME functions to decide
 * whether a delta is safe to send at all, and a divergence between the two
 * would corrupt a live query silently. See that module's header.
 */

import { decodeWire } from "@lunora/wire";

import { ID_FIELD, insertionIndexFor, PAGE_FIELD, rowListOf } from "../../../shared/page-result";
import decodeShared from "./structural-share";
import type { ServerDataMessage } from "./types";

/**
 * One row change as emitted by `@lunora/do`'s `broadcastDelta`. Mirrors
 * `MutationDelta` in `@lunora/do` structurally so the client carries no
 * dependency on it. `row` is absent on `delete` events (and may be absent on
 * older servers for any op).
 */
interface MutationDelta {
    /** Row id (`_id`) the change applies to. */
    key: string;
    op: "delete" | "insert" | "update";
    row?: Record<string, unknown>;

    /**
     * On a re-execution delta, the query's only read table, or `"__lunora__"` when it
     * read several, none, or depends on every table. On a `broadcastDelta` frame, the
     * string the server stamped (the subscription's registered `table`). The merge
     * never uses it (protocol README §5.1.1).
     */
    table: string;
}

/** Read a row's `_id`, coercing to string; `undefined` when the row has none. */
const rowId = (row: unknown): string | undefined => {
    if (typeof row !== "object" || row === null) {
        return undefined;
    }

    const id = (row as Record<string, unknown>)[ID_FIELD];

    return typeof id === "string" ? id : undefined;
};

/**
 * Structural guard: is `value` a `MutationDelta` the client knows how to merge?
 * We require `op`, `table`, and a string `key` so opaque payloads that merely
 * happen to be objects (e.g. an aggregate `{ count: 1 }` a query returns
 * verbatim) are never mistaken for a row delta and keep replacing the cached
 * value wholesale.
 */
const isMutationDelta = (value: unknown): value is MutationDelta => {
    if (typeof value !== "object" || value === null) {
        return false;
    }

    const candidate = value as Record<string, unknown>;

    return (
        typeof candidate["key"] === "string" &&
        typeof candidate["table"] === "string" &&
        (candidate["op"] === "insert" || candidate["op"] === "update" || candidate["op"] === "delete")
    );
};

/**
 * Merge one row delta into an id-keyed row list, returning a new array.
 *
 * Matched by `_id`:
 * - `insert`: spliced at {@link insertionIndexFor} if absent; treated as an
 * update when a row with the same id is already present (idempotent — guards
 * against a delta replayed after a snapshot already included it).
 * - `update`: replaces the matching row in place, preserving its position.
 * - `delete`: removes the matching row; a delete for a row this list never held
 * is a legitimate no-op, not a failure.
 * @returns the merged rows, or `undefined` when the list isn't id-keyable or an insert/update carries no row
 */
const mergeRows = (list: ReadonlyArray<unknown>, delta: MutationDelta): undefined | unknown[] => {
    const { key, op, row } = delta;

    // One pass builds the new array and finds the first row with this id. Every
    // delta runs this over the whole cached result, so it copies the list once.
    const next: Record<string, unknown>[] = [];
    let existingIndex = -1;

    for (const element of list) {
        const id = rowId(element);

        // Only merge when every element is an id-bearing object; a list of scalars
        // (or rows without `_id`) has no stable key to splice against.
        if (id === undefined) {
            return undefined;
        }

        if (id === key) {
            // A delete drops every row with the id; a delete for a row this list never
            // held is a legitimate no-op.
            if (op === "delete") {
                continue;
            }

            if (existingIndex === -1) {
                existingIndex = next.length;
            }
        }

        next.push(element as Record<string, unknown>);
    }

    if (op === "delete") {
        return next;
    }

    // insert / update both need the new row body to splice in.
    if (row === undefined) {
        return undefined;
    }

    if (existingIndex === -1) {
        next.splice(insertionIndexFor(next, row), 0, row);
    } else {
        next[existingIndex] = row;
    }

    return next;
};

/**
 * Apply a structured `MutationDelta` to a cached list result, returning a new
 * value (never mutating the input). Returns `undefined` when the delta can't be
 * applied cleanly — the caller should then fall back to the existing
 * full-replacement behaviour (or trust the next snapshot to reconcile).
 *
 * Mergeable shapes: an array of id-bearing row objects, or a `.paginate()`
 * result wrapping one in `page` (see `rowListOf`). A paginated value keeps its
 * other fields and comes back as a new object with a new `page`. When those
 * fields changed too, the frame carries them and {@link resolveDataPayload} puts
 * them in, so the merged value matches the snapshot the server chose not to send.
 * @returns the merged value, or `undefined` when the delta cannot be applied
 */
const applyDelta = (current: unknown, delta: MutationDelta): Record<string, unknown> | undefined | unknown[] => {
    const list = rowListOf(current);

    if (list === undefined) {
        return undefined;
    }

    const next = mergeRows(list, delta);

    // Re-wrap the way it arrived: a bare array stays an array, a paginated
    // result keeps `isDone`/`continueCursor` and swaps its page. One wrap point,
    // so no merge outcome can accidentally skip it.
    if (next === undefined || Array.isArray(current)) {
        return next;
    }

    return { ...(current as Record<string, unknown>), [PAGE_FIELD]: next };
};

export { applyDelta, isMutationDelta };
export type { MutationDelta };

/**
 * Sentinel returned by `resolveDataPayload` for a frame the client RECOGNISED as
 * a row delta but could not merge. Distinct from any real payload (a symbol can
 * never come off the wire), so the caller can re-snapshot instead of publishing
 * the raw `{ key, op, table, row }` envelope as the query's value.
 */
export const UNMERGEABLE_DELTA: unique symbol = Symbol("lunora.unmergeableDelta");

/**
 * Resolve a `data` or `delta` frame into the value the subscription should adopt.
 *
 * `serverBase` is the authoritative base, not the displayed value, which may carry
 * an optimistic overlay: a delta describes a change to server truth, and the overlay
 * is re-folded over the result afterwards.
 *
 * Returns the payload to commit, or {@link UNMERGEABLE_DELTA} when the frame is a row
 * delta that cannot be spliced into the base. The caller must then re-snapshot.
 */
export const resolveDataPayload = (message: ServerDataMessage, serverBase: unknown): unknown => {
    if ("data" in message && message.data !== undefined) {
        // Wire-decode the snapshot so a `bytes`/`bigint` column arrives as a real value.
        return decodeShared(serverBase, message.data);
    }

    const delta = decodeWire(message.delta);

    if (isMutationDelta(delta)) {
        // No cached base is not a merge failure: there is nothing to corrupt. This is
        // the legacy `broadcastDelta` fan-out, which stamps no cursor, so handing the
        // change to an unseeded subscriber strands nothing. Asking for a snapshot here
        // would turn every such broadcast into a re-subscribe.
        if (serverBase === undefined) {
            return delta;
        }

        // A base we hold and cannot splice into is the dangerous case: publishing the
        // raw row envelope over a real result would never be reconciled, because a
        // frame carrying a cursor advances past it. Ask for a snapshot instead.
        const merged = applyDelta(serverBase, delta) ?? UNMERGEABLE_DELTA;

        if (message.envelope === undefined || merged === UNMERGEABLE_DELTA) {
            return merged;
        }

        // Only a `{ page, … }` value has fields beside its rows, so on anything else the two sides hold different values.
        return Array.isArray(merged) ? UNMERGEABLE_DELTA : { ...(decodeWire(message.envelope) as Record<string, unknown>), [PAGE_FIELD]: merged[PAGE_FIELD] };
    }

    // An opaque payload, such as a full result sent verbatim, replaces the base.
    return delta;
};
