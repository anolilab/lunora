/**
 * Subscription wire-delivery for the DO store: the keyed list-diff encoder
 * (`subscriptionListDeltas` + its row-indexing helpers), the frame renderer that
 * chooses between deltas and a snapshot (`subscriptionFrames`), and the
 * best-effort sender (`trySendFrame`).
 */

import { encodeWire, isPlainObject, needsWireEncoding, stableStringify } from "@lunora/wire";

import { ID_FIELD, insertionIndexFor, PAGE_DELTA_CAPABILITY, PAGE_ENVELOPE_CAPABILITY, PAGE_FIELD } from "../../../shared/page-result";
import { ADMIN_WILDCARD, UNVOUCHABLE_DEP } from "./read-footprint";
import type { MutationDelta } from "./types";

/**
 * The `table` stamped on a row delta when the subscription's read set does not
 * name exactly one table (several, none, or the admin wildcard). A result row carries no record of
 * the table it came from, so the server cannot name the source of each changed
 * row. The leading `__` is reserved by `isInternalTableName`, so no user table
 * can collide with it. Clients merge by `key` and must not route by `table`
 * (protocol README §5.1.1).
 */
const DELTA_PLACEHOLDER_TABLE = "__lunora__";

/**
 * The `table` a subscription's row deltas carry: the one table it read, or
 * {@link DELTA_PLACEHOLDER_TABLE} when it read several, none, or the admin
 * wildcard (its result may depend on any table, so no single table is faithful).
 * Naming the first of several would claim every changed row came from that table.
 * @returns the single read table, or the placeholder
 */
const deltaTableFor = (tables: Iterable<string>): string => {
    let only: string | undefined;

    for (const table of tables) {
        if (table === ADMIN_WILDCARD) {
            return DELTA_PLACEHOLDER_TABLE;
        }

        if (table === UNVOUCHABLE_DEP) {
            continue;
        }

        if (only !== undefined) {
            return DELTA_PLACEHOLDER_TABLE;
        }

        only = table;
    }

    return only ?? DELTA_PLACEHOLDER_TABLE;
};

/**
 * Read a row's `_id` as a string; `undefined` when the row isn't a plain object with a string `_id`.
 * @returns the `_id` string, or `undefined` when the row is not a plain object with a string `_id`
 */
const readRowId = (row: unknown): string | undefined => {
    if (typeof row !== "object" || row === null || Array.isArray(row)) {
        return undefined;
    }

    const id = (row as Record<string, unknown>)[ID_FIELD];

    return typeof id === "string" ? id : undefined;
};

/** An `_id`-indexed row set: the lookup map plus the preserved insertion order. */
type RowIndex = { byId: Map<string, Record<string, unknown>>; order: string[] };

/**
 * Index an array of rows by `_id`, preserving insertion order. Returns
 * `undefined` the moment any element lacks a string `_id` (the diff can't key
 * such a list) — the caller then falls back to a full snapshot.
 *
 * Also bails on a duplicate `_id`: the delta protocol keys rows by `_id`, so a
 * list carrying the same `_id` twice (e.g. a relational join that fans a parent
 * out across children) cannot be expressed as deltas — the client would merge
 * the collisions down to a single row and silently lose the duplicates, leaving
 * its view shorter than the snapshot path. Returning `undefined` here forces the
 * full-snapshot fallback so both paths agree.
 * @returns the indexed map and insertion order, or `undefined` when any row lacks a string `_id` or ids are duplicated
 */
const indexRowsById = (rows: unknown[]): RowIndex | undefined => {
    const byId = new Map<string, Record<string, unknown>>();
    const order: string[] = [];

    for (const row of rows) {
        const id = readRowId(row);

        if (id === undefined || byId.has(id)) {
            return undefined;
        }

        byId.set(id, row as Record<string, unknown>);
        order.push(id);
    }

    return { byId, order };
};

/**
 * True when the rows present in BOTH lists keep the same relative order. The
 * client merges updates in place and never reorders, so a survivor that moved
 * can't be expressed as deltas.
 */
const survivorsKeepOrder = (previous: RowIndex, next: RowIndex): boolean => {
    const survivingPrevious = previous.order.filter((id) => next.byId.has(id));
    const survivingNext = next.order.filter((id) => previous.byId.has(id));

    if (survivingPrevious.length !== survivingNext.length) {
        return false;
    }

    return survivingPrevious.every((id, index) => survivingNext[index] === id);
};

/** A diff delta paired with its pre-serialized `delta` frame body (`JSON.stringify(delta)`). */
type FramedDelta = { delta: MutationDelta; frame: string };

/** The row deltas one change decomposes into, and the JSON of the fields beside `page` when those changed too. */
interface FramedRun {
    envelope: string | undefined;
    framed: FramedDelta[];
}

/**
 * Collect `delete` deltas for every prev row absent from `next`, in prev order.
 * Each delete's `frame` is byte-identical to `JSON.stringify({key, op, table})`.
 */
const collectDeleteDeltas = (previous: RowIndex, next: RowIndex, deltaTable: string, tableJson: string): FramedDelta[] => {
    const out: FramedDelta[] = [];

    for (const id of previous.order) {
        if (!next.byId.has(id)) {
            out.push({
                delta: { key: id, op: "delete", table: deltaTable },
                frame: `{"key":${JSON.stringify(id)},"op":"delete","table":${tableJson}}`,
            });
        }
    }

    return out;
};

/**
 * Collect `insert`/`update` deltas for every next row that is new or whose body
 * changed, in next order. Each next row is fingerprinted with a SINGLE
 * `JSON.stringify` reused for both the `prev !== next` compare and
 * the `row` slot of the frame; each prev row is fingerprinted once too. Frames
 * are byte-identical to `JSON.stringify({key, op, row, table})`.
 */
const collectUpsertDeltas = (previous: RowIndex, next: RowIndex, deltaTable: string, tableJson: string): FramedDelta[] => {
    const out: FramedDelta[] = [];

    for (const id of next.order) {
        const nextRow = next.byId.get(id) as Record<string, unknown>;
        const previousRow = previous.byId.get(id);
        // `nextRow` is the raw query row (may hold `bigint`/`ArrayBuffer`), so
        // wire-encode it before fingerprinting/framing — `JSON.stringify` alone
        // throws on a bigint and drops a buffer to `{}`. `previousRow` comes from
        // the already-encoded baseline (see the `data`-frame `json`), so it is NOT
        // re-encoded. `needsWireEncoding` skips rebuilding pure-JSON rows (this
        // runs per row per refresh); their bytes are identical either way.
        const nextFingerprint = JSON.stringify(needsWireEncoding(nextRow) ? encodeWire(nextRow) : nextRow);
        const previousFingerprint = previousRow === undefined ? undefined : JSON.stringify(previousRow);

        if (previousFingerprint === nextFingerprint) {
            continue;
        }

        const op = previousFingerprint === undefined ? "insert" : "update";

        out.push({
            delta: { key: id, op, row: nextRow, table: deltaTable },
            frame: `{"key":${JSON.stringify(id)},"op":"${op}","row":${nextFingerprint},"table":${tableJson}}`,
        });
    }

    return out;
};

/**
 * The two row lists to diff, or `undefined` when this pair of results is not
 * row-diffable at all.
 *
 * Both sides must carry a list of the same KIND — two bare arrays, or two
 * `{ page: [...] }` results. For the paginated pair a change outside `page`, such
 * as the `continueCursor` every new row moves in a newest-first window, comes back
 * as `envelope`: a row delta cannot describe it, so it needs a client that takes it
 * beside the rows ({@link PAGE_ENVELOPE_CAPABILITY}). Without one (`pageEnvelopes`)
 * the pair is not diffable and the snapshot goes out instead.
 *
 * The envelope comparison runs on the WIRE form with keys sorted, so it is
 * insensitive to property order — `previous` was parsed back out of the last
 * delivered frame, `next` is a fresh handler result — and a `bigint` or `Date`
 * cursor is compared the way the frame would carry it. `previous` is already
 * encoded; `next` is encoded here, the same asymmetry the per-row fingerprints
 * use.
 * @returns the previous and next row lists, and the JSON of a changed envelope, or `undefined` when the pair is not diffable
 */
const diffableLists = (previous: unknown, next: unknown, pageEnvelopes: boolean): undefined | { envelope?: string; next: unknown[]; previous: unknown[] } => {
    if (Array.isArray(previous) && Array.isArray(next)) {
        return { next: next as unknown[], previous: previous as unknown[] };
    }

    if (!isPlainObject(previous) || !isPlainObject(next)) {
        return undefined;
    }

    const previousPage = previous[PAGE_FIELD];
    const nextPage = next[PAGE_FIELD];

    if (!Array.isArray(previousPage) || !Array.isArray(nextPage)) {
        return undefined;
    }

    const withoutPage = (value: Record<string, unknown>): Record<string, unknown> =>
        Object.fromEntries(Object.entries(value).filter(([key]) => key !== PAGE_FIELD));

    const lists = { next: nextPage as unknown[], previous: previousPage as unknown[] };
    const nextEnvelope = encodeWire(withoutPage(next));

    if (stableStringify(withoutPage(previous)) === stableStringify(nextEnvelope)) {
        return lists;
    }

    return pageEnvelopes ? { ...lists, envelope: JSON.stringify(nextEnvelope) } : undefined;
};

/**
 * Would a client merging these deltas end up with the row order the server
 * actually has?
 *
 * `update` and `delete` are positionally exact — they name a row that already
 * exists. An `insert` is not: the delta carries no index, so the client places
 * it with {@link insertionIndexFor}, which orders by `_creationTime`. A page
 * ordered by a `.withIndex()` field instead (`paginateOrderKeys` in `ctx-db.ts`
 * orders by the staged index fields, falling back to `_creationTime` only when
 * there are none) can legitimately want the row somewhere else — a leaderboard
 * by score, a queue by priority. `survivorsKeepOrder` does not catch it, because
 * the survivors DID keep their order; only the newcomer is misplaced.
 *
 * Left unchecked that desyncs silently and permanently: the server advances its
 * diff baseline to the value it believes the client now holds, so every later
 * `update` lands in place at an index the client has wrong, and nothing
 * reconciles until a reconnect or a forced snapshot.
 *
 * So replay the run here — against the same shared helper the client will
 * use — and report whether the resulting order matches. Updates are replayed in
 * their turn too: one that changes a row's `_creationTime` changes where the
 * client puts a later insert. Only ids are compared: the row VALUES are exact by
 * construction (each delta carries the full new row), so order is the only thing
 * in doubt.
 * @returns `true` when the client's merge will reproduce the server's row order
 */
const clientOrderMatches = (previous: RowIndex, next: RowIndex, framed: ReadonlyArray<FramedDelta>): boolean => {
    // No insert, no ambiguity — updates and deletes are placed by id.
    if (!framed.some(({ delta }) => delta.op === "insert")) {
        return true;
    }

    // Start from the surviving prev rows in prev order (what the client holds
    // once the deletes have been applied), then apply the rest in frame order.
    const rows: Record<string, unknown>[] = previous.order.filter((id) => next.byId.has(id)).map((id) => previous.byId.get(id) as Record<string, unknown>);

    for (const { delta } of framed) {
        const row = delta.row as Record<string, unknown>;

        if (delta.op === "insert") {
            rows.splice(insertionIndexFor(rows, row), 0, row);
        } else if (delta.op === "update") {
            rows[rows.findIndex((held) => held[ID_FIELD] === delta.key)] = row;
        }
    }

    return rows.length === next.order.length && rows.every((row, index) => row[ID_FIELD] === next.order[index]);
};

/**
 * Diff the previously-sent list snapshot against the new query result, keyed by
 * `_id`, returning each changed row paired with its pre-serialized frame body.
 *
 * Returns `undefined` (the value is not expressible as row deltas at all)
 * unless ALL of these hold:
 *
 * 1. Both sides carry a row list of the same kind, with an envelope the client can follow when paginated (see {@link diffableLists}).
 * 2. Every row in both lists is a plain object carrying a string `_id`.
 * 3. Order preservation — rows present in BOTH lists appear in the same relative order.
 * 4. Insert placement — a merging client lands any inserted row where the server has it (see {@link clientOrderMatches}).
 *
 * These are EXPRESSIBILITY conditions only. Whether the deltas are the cheaper
 * thing to put on the wire is a separate question, answered by
 * {@link subscriptionFrames} against the frames it is about to send — see the
 * note there on why no row-count proxy stands in for it.
 *
 * Diff is keyed by `_id`: rows only in prev → `delete`; rows only in next →
 * `insert`; rows in both whose JSON differs → `update`. Insert/update carry the
 * full new `row`; delete omits it (matching the wire contract `@lunora/client`
 * parses). Deltas are ordered deletes-then-inserts/updates so the client never
 * sees a transient over-length page.
 * @returns the changed rows with their frame bodies, or `undefined` when the change is not expressible as row deltas
 */
const collectFramedDeltas = (previousJson: string, nextResult: unknown, table: string, pageEnvelopes: boolean): FramedRun | undefined => {
    let parsed: unknown;

    try {
        parsed = JSON.parse(previousJson);
    } catch {
        return undefined;
    }

    // (1): both sides must carry a row list of the same kind.
    const lists = diffableLists(parsed, nextResult, pageEnvelopes);

    if (lists === undefined) {
        return undefined;
    }

    // (2): both must be id-keyable.
    const previous = indexRowsById(lists.previous);
    const next = indexRowsById(lists.next);

    if (previous === undefined || next === undefined) {
        return undefined;
    }

    // (3): survivors keep their relative order.
    if (!survivorsKeepOrder(previous, next)) {
        return undefined;
    }

    const deltaTable = table === "" ? DELTA_PLACEHOLDER_TABLE : table;
    const tableJson = JSON.stringify(deltaTable);
    // Deletes precede upserts so the client never sees a transient over-length page.
    const framed = [...collectDeleteDeltas(previous, next, deltaTable, tableJson), ...collectUpsertDeltas(previous, next, deltaTable, tableJson)];

    // (4): the client's insert placement agrees with ours. Checked LAST because
    // it needs the deltas themselves; a mismatch discards them and sends the
    // snapshot, which is the only encoding that can carry an order the delta
    // protocol cannot express.
    return clientOrderMatches(previous, next, framed) ? { envelope: lists.envelope, framed } : undefined;
};

/**
 * {@link collectFramedDeltas} results per run outcome (the caller's `diffKey`),
 * then per table, then per baseline string: sockets that shared one run diff the
 * same result against the same last-sent text, so the diff is computed once per
 * distinct triple instead of once per socket. Keyed by the outcome, which is new
 * on every run, not by the result a handler may return again after editing it in
 * place — and weakly, so an entry lives exactly as long as that outcome.
 */
const framedDeltaMemo = new WeakMap<object, Map<string, Map<string, FramedRun | undefined>>>();

/** {@link framedDeltaMemo} for sockets that announced {@link PAGE_ENVELOPE_CAPABILITY}: the two can share a run, but not its diff. */
const envelopeDeltaMemo = new WeakMap<object, Map<string, Map<string, FramedRun | undefined>>>();

const sharedFramedDeltas = (
    previousJson: string,
    nextResult: unknown,
    table: string,
    diffKey: object | undefined,
    pageEnvelopes: boolean,
): FramedRun | undefined => {
    if (diffKey === undefined) {
        return collectFramedDeltas(previousJson, nextResult, table, pageEnvelopes);
    }

    const memo = pageEnvelopes ? envelopeDeltaMemo : framedDeltaMemo;
    let byTable = memo.get(diffKey);

    if (byTable === undefined) {
        byTable = new Map();
        memo.set(diffKey, byTable);
    }

    let byBaseline = byTable.get(table);

    if (byBaseline === undefined) {
        byBaseline = new Map();
        byTable.set(table, byBaseline);
    }

    if (byBaseline.has(previousJson)) {
        return byBaseline.get(previousJson);
    }

    const run = collectFramedDeltas(previousJson, nextResult, table, pageEnvelopes);

    byBaseline.set(previousJson, run);

    return run;
};

/**
 * The per-row {@link MutationDelta}s a change decomposes into, or `undefined`
 * when it is not expressible as row deltas — see {@link collectFramedDeltas}
 * for the four conditions.
 *
 * This is the diff as a VALUE, for callers that want to inspect it (and for the
 * unit tests that pin the diff's semantics). The delivery path does not use it:
 * {@link subscriptionFrames} needs the frame strings, not the delta objects, and
 * building both would allocate a `MutationDelta` per row per socket per
 * write-flush that nothing reads.
 *
 * `frames`, when supplied, receives the exact `JSON.stringify(delta)` string for
 * each returned delta, in the same order.
 * @returns the per-row deltas, or `undefined` when the change is not expressible as row deltas
 */
const subscriptionListDeltas = (previousJson: string, nextResult: unknown, table: string, frames?: string[]): MutationDelta[] | undefined => {
    const framed = collectFramedDeltas(previousJson, nextResult, table, false)?.framed;

    if (framed === undefined) {
        return undefined;
    }

    if (frames !== undefined) {
        for (const { frame } of framed) {
            frames.push(frame);
        }
    }

    return framed.map(({ delta }) => delta);
};

/**
 * The minimal outbound surface these helpers need.
 *
 * Deliberately structural rather than `WebSocket`: a runtime socket and a
 * `SocketHandle` from `@lunora/platform` both satisfy it, so delivery code is
 * shared between the Cloudflare-native call sites and the host-contract ones
 * while the engine migrates from one to the other.
 */
interface FrameSink {
    send: (data: string) => void;
}

/**
 * A {@link FrameSink} that may report outbound backpressure. `bufferedAmount`
 * is optional because not every transport exposes it; absent means "assume
 * drained" (see {@link awaitWsDrain}).
 */
interface DrainableSink {
    readonly bufferedAmount?: unknown;
    /** Set on a sink that reports when it can take more; it is then waited on for as long as that takes. */
    readonly drained?: () => Promise<void>;
}

/**
 * Send one frame, reporting whether it left the socket. A throw from `send`
 * (socket closed mid-flush, outbound buffer gone) is the only delivery-failure
 * signal the runtime exposes; callers use the boolean to decide whether to
 * advance a subscription's delivered-diff baseline.
 */
const trySendFrame = (ws: FrameSink, frame: string): boolean => {
    try {
        ws.send(frame);

        return true;
    } catch {
        return false;
    }
};

/** Everything {@link subscriptionFrames} needs to render one subscription's frames. */
interface SubscriptionFrameInput {
    /** The trailing `,"cursor":<n>,"epoch":"<e>"` fragment, or `""` on a non-CDC shard. */
    cursorSuffix: string;
    /** One run's outcome: sockets passing the same key share its diff (see {@link framedDeltaMemo}); absent, it is computed per call. */
    diffKey?: object;
    /** This socket's custom-mutator watermark, stamped on every frame; omitted when the socket has none. */
    lastMutationId?: number;
    /** The fresh query result, unencoded — diffed row-wise against `previousJson`. */
    nextResult: unknown;

    /**
     * Whether this socket announced {@link PAGE_DELTA_CAPABILITY}. Absent means
     * a paginated result is never diffed for it — fail-closed, and load-bearing
     * rather than a tuning knob; see that constant for why.
     */
    pageDeltas?: boolean;
    /** Whether this socket announced {@link PAGE_ENVELOPE_CAPABILITY}. Absent, a page whose other fields changed goes out as a snapshot. */
    pageEnvelopes?: boolean;
    /** The wire form of the value last DELIVERED for this subscription; `undefined` on a first send. */
    previousJson?: string;
    /** `JSON.stringify(encodeWire(nextResult))` — the exact `data` frame payload, built once by the caller. */
    snapshotJson: string;
    /** The subscription id the frames are addressed to. */
    subId: string;
    /** The table stamped on each delta; `""` falls back to {@link DELTA_PLACEHOLDER_TABLE}. */
    table: string;
}

/**
 * Render the frames that carry one subscription's new value: either a run of
 * `{type:"delta"}` frames or the single `{type:"data"}` snapshot, whichever is
 * smaller on the wire.
 *
 * **Why the choice lives here.** Every delta frame re-pays the whole
 * `{"type":"delta","id":…}` + `"table":…` + cursor/epoch/watermark envelope
 * around ONE row body, which the snapshot pays once for the entire list. So the
 * deltas stop being the cheaper encoding well before they stop being a valid
 * one, and where that happens depends on the row size, the row count, and the
 * envelope width together. No row-count proxy ("no more deltas than rows") can
 * express that: it is blind to fat rows, to a wide envelope, and to a list of
 * tiny rows where a single delta already costs more than re-sending everything.
 * Rendering the frames first and summing their real lengths is exact, needs no
 * heuristic, and cannot drift from the format — because it IS the format. That
 * is also why the envelope is written in exactly one place (here) rather than
 * modelled a second time by the caller doing the sizing.
 *
 * Lengths are UTF-16 code units, not UTF-8 bytes. Both sides carry the same row
 * content, so a multi-byte payload inflates them together and the comparison
 * holds; it only shifts the crossover slightly toward the snapshot, which is the
 * safe direction (one frame is also one `ws.send` and one client apply). A tie
 * goes to the snapshot for the same reason.
 *
 * `lastMutationId` is stamped on EVERY frame, not just the last — a client's
 * checkpoint gate reads whichever frame it happens to observe, and re-stamping
 * the same value is a no-op for one that already saw an earlier one (idempotent,
 * monotonic `Math.max` on the read side). Without it a `@lunora/db` list
 * collection — the exact id-keyed shape the delta path targets, so every write
 * after its first snapshot goes out as deltas — would never see a frame-carried
 * watermark again (plan 266 finding d).
 *
 * A `{ page, … }` result is only ever diffed for a socket that announced
 * {@link PAGE_DELTA_CAPABILITY} — see {@link SubscriptionFrameInput.pageDeltas}
 * for why that gate is a correctness requirement and not a tuning knob.
 * @returns the frames to send in order; always at least one unless the diff found no changed rows
 */
const subscriptionFrames = (input: SubscriptionFrameInput): string[] => {
    const { cursorSuffix, lastMutationId, nextResult, pageDeltas, pageEnvelopes, previousJson, snapshotJson, subId, table } = input;
    const idJson = JSON.stringify(subId);
    const watermarkSuffix = lastMutationId === undefined ? "" : `,"lastMutationId":${String(lastMutationId)}`;
    const suffix = watermarkSuffix + cursorSuffix;
    const snapshot = `{"type":"data","id":${idJson},"data":${snapshotJson}${suffix}}`;
    // No baseline (first send, or the last send never left the socket) — there is
    // nothing to diff against, so the snapshot is the only option. A paginated
    // result is additionally gated on the socket having announced that it can
    // merge into `page`; without that the diff is never even attempted.
    const diffable = previousJson !== undefined && (pageDeltas === true || Array.isArray(nextResult));
    const run = diffable ? sharedFramedDeltas(previousJson, nextResult, table, input.diffKey, pageEnvelopes === true) : undefined;

    // An EMPTY diff must still put a frame on the wire, so the two are handled
    // together. The caller only suppresses a push when the new snapshot is
    // BYTE-identical to the last one, but `diffableLists` compares a paginated
    // envelope with `stableStringify` — key-order insensitive. So a result whose
    // non-`page` fields were re-serialized in a different order reaches here
    // with nothing to diff and yet a changed `snapshotJson`. Returning no frames
    // would let the caller advance its baseline while the client never receives
    // this flush's `cursor`/`epoch`/`lastMutationId`, stranding its resume
    // position and leaving a pending optimistic layer masked until some later
    // visible change. One snapshot in a rare case is the cheap, honest answer.
    if (run === undefined || run.framed.length === 0) {
        return [snapshot];
    }

    const { envelope, framed } = run;
    const envelopeSuffix = envelope === undefined ? "" : `,"envelope":${envelope}`;
    const deltas: string[] = [];
    let total = 0;

    for (const [index, { frame }] of framed.entries()) {
        // The resume cursor rides ONLY the last frame of the run. A run is applied
        // by the client one frame at a time with no atomic envelope (unlike the
        // poke path's `pokeStart`/`pokeEnd`), so stamping it on every frame let a
        // socket that died mid-run leave the client ACKing a checkpoint whose
        // remaining rows it never received: its next `sinceSeq` then resolved as
        // "already current" and the wrong list was never re-snapshotted. The
        // watermark stays on every frame — it is idempotent and monotonic on the
        // read side, and a checkpoint gate reads whichever frame it observes.
        const isLast = index === framed.length - 1;
        // A non-final frame says so, so the client holds it until the run's last frame arrives.
        // The last frame carries no flag, which is why a shard that stops stamping cursors still
        // commits its runs.
        // So does a changed envelope: the cursor says the client holds the whole value, which the envelope is part of.
        const runTail = isLast ? envelopeSuffix + suffix : `${watermarkSuffix},"more":true`;
        const delta = `{"type":"delta","id":${idJson},"delta":${frame}${runTail}}`;

        total += delta.length;

        // The total only grows, so stop as soon as it reaches the snapshot size.
        if (total >= snapshot.length) {
            return [snapshot];
        }

        deltas.push(delta);
    }

    return deltas;
};

/**
 * Defensive WS backpressure helper. When the runtime exposes `bufferedAmount`
 * on the socket, pause iteration whenever the outbound buffer is past 1 MiB;
 * otherwise treat the socket as drained. Capped at 100 sleeps of 20 ms (≈ 2 s
 * total) so a permanently-stuck buffer can't pin the iterator forever — past
 * that we drop through and let the next `ws.send` surface the failure. A sink
 * that reports its own drain is awaited instead of polled.
 */
const awaitWsDrain = async (ws: DrainableSink): Promise<void> => {
    if (ws.drained !== undefined) {
        await ws.drained();

        return;
    }

    let attempts = 0;

    while (attempts < 100) {
        attempts += 1;

        const { bufferedAmount: buffered } = ws;

        if (typeof buffered !== "number" || buffered < 1_048_576) {
            return;
        }

        // eslint-disable-next-line no-await-in-loop -- intentional backpressure poll: sleep, then re-check the drained buffer on the next iteration
        await new Promise((resolve) => {
            setTimeout(resolve, 20);
        });
    }
};

/**
 * Wait until a stream's next frame may be sent to `ws`: the stream still runs, the socket's credential still holds, and its buffer has
 * room. All of it is checked again after the wait, which can outlast any of them. A lapse, reported by `dropIfLapsed`, ends the stream.
 */
const awaitStreamDelivery = async (ws: DrainableSink, controller: AbortController, dropIfLapsed: () => boolean): Promise<boolean> => {
    const mayDeliver = (): boolean => {
        if (controller.signal.aborted) {
            return false;
        }

        if (dropIfLapsed()) {
            controller.abort();

            return false;
        }

        return true;
    };

    if (!mayDeliver()) {
        return false;
    }

    await awaitWsDrain(ws);

    return mayDeliver();
};

export type { DrainableSink, FrameSink, SubscriptionFrameInput };
export { awaitStreamDelivery, awaitWsDrain, DELTA_PLACEHOLDER_TABLE, deltaTableFor, subscriptionFrames, subscriptionListDeltas, trySendFrame };
