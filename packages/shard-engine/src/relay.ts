/**
 * Auto-elastic fan-out relay tier — promotion state machine + internal owner↔relay
 * frame protocol (plan 075 Phase 2).
 *
 * A hot fan-out key (a shard whose subscriber count makes one isolate's per-flush
 * fan-out the bottleneck — see the measured curve in
 * `plans/075-phase0-relay-protocol-design.md` § 7) is **promoted**: the runtime
 * routes _new_ connections to relay DOs, the owner computes each delta once and
 * forwards an opaque frame to its relays, and each relay re-broadcasts to its
 * attached sockets. This module is the pure, owner-side decision layer; the
 * transport that consumes it lives in `shard-do.ts` (relay mode) and the runtime
 * (endpoint selection at the WS upgrade hop).
 *
 * Everything here is internal: the {@link OwnerRelayFrame} types are NOT part of
 * the public client protocol (the app never sees them — the relay tier is
 * invisible runtime elasticity).
 */

import type { ErrorBody } from "@lunora/errors";
import { LunoraError } from "@lunora/errors";

import type { ResolvedLiveRetention } from "../../../shared/live-stream";
import { stableWireKey } from "./reactive-cache";
import type { IndexKeyEntry, KeyRange } from "./read-write-set";
import type { ShapeRowOp } from "./shape-global-diff";
import type { SocketAttachment } from "./types";

/**
 * The single canonical cohort routing key for a reactive shape `(name, args)`,
 * used everywhere the owner and its relays must agree on "the same shape": the
 * uniform-cache key, the owner registry key, and the relay-side delivery match.
 * Normalizing `args ?? {}` in ONE place is load-bearing — the owner registers
 * with already-defaulted args while a relay matches against the live attachment's
 * possibly-undefined `args`, so any per-site disagreement on the empty-args
 * default would silently break cohort matching (dropped or double-applied deltas).
 * `stableWireKey` (byte-identical to `stableStringify` for pure-JSON args) keeps
 * every site keying DECODED args, so a wire-typed arg (`bigint`, `Date`, bytes)
 * routes deterministically instead of throwing mid-flush.
 */
const shapeRoutingKey = (name: string, args?: Record<string, unknown>): string => stableWireKey({ args: args ?? {}, name });

/**
 * The single canonical key for one relayed shape REGISTRATION — a
 * `(relayIndex, connectionId, subId)` triple, as stored in the owner's proxy
 * registry and in its durable twin.
 *
 * INVARIANT this relies on: `subId` is unique per connection for the life of that
 * connection. The owner deletes by key with no incarnation check, and the release
 * is posted from a `waitUntil` while a resubscribe travels on a separately
 * resolved stub — so if a client ever reused a `subId` across an unsubscribe and
 * a resubscribe on the SAME socket, a late release could reap the replacement and
 * that subscription would silently stop receiving pokes. Clients mint these
 * monotonically per instance (`shape_<n>` in `@lunora/client`) and the key is
 * scoped by `connectionId`, so this is a protocol violation rather than a race
 * the owner has to defend against, and its blast radius is the offending client's
 * own subscription. Ordering the frames or versioning the registration would
 * cost an incarnation field in every SDK's wire format to buy nothing for a
 * conforming client.
 *
 * Same argument as {@link shapeRoutingKey} one function up, and the same cost of
 * getting it wrong. The write site and the two reclamation sites (in-memory and
 * durable, in two different modules) must produce byte-identical keys or the
 * release silently matches nothing — and a registration that is never reclaimed
 * is exactly what pins op-log retention forever, which is the leak the release
 * path exists to close. Built here so a change to the separator or the field
 * order cannot reach one site and not the others.
 */
const relayProxyKey = (relayIndex: number, connectionId: string, subId: string): string => `${String(relayIndex)}:${connectionId}:${subId}`;

/** Whether a fan-out key is owner-served (the default) or has been promoted to a relay set. */
type PromotionState = "owned" | "promoted";

/**
 * Subscriber-count thresholds governing promotion, with hysteresis. `tDown` must
 * be strictly below `tUp`: the band between them holds the current state so a key
 * hovering near the threshold can't flap between owner-served and promoted.
 */
interface PromotionThresholds {
    /** Collapse back to owner-served below this live-subscriber count (must be `< tUp`). */
    tDown: number;
    /** Promote to a relay set at or above this live-subscriber count. */
    tUp: number;
}

/**
 * Default promotion thresholds. `tUp = 8,000` is where the measured fan-out curve
 * (~10–15 µs/socket end-to-end in workerd, ~120 ms per flush at 8k) makes per-flush
 * fan-out the bottleneck well within a single DO's ~32k connection cap; `tDown` is
 * half that, the anti-flap band. Both are tunable per deployment against the
 * Phase-1 `getFanoutMetrics` readout — never silently hardcoded into the hot path.
 */
const DEFAULT_PROMOTION_THRESHOLDS: PromotionThresholds = { tDown: 4000, tUp: 8000 };

/**
 * Pure promotion reducer: the next {@link PromotionState} given the current state
 * and the live subscriber count, under the hysteresis band. `owned` promotes at
 * `>= tUp`; `promoted` collapses at `< tDown`; in between, the state is unchanged.
 * @throws if `tDown >= tUp` (the band would be empty or inverted — a config error).
 */
const nextPromotionState = (current: PromotionState, subscribers: number, thresholds: PromotionThresholds = DEFAULT_PROMOTION_THRESHOLDS): PromotionState => {
    if (thresholds.tDown >= thresholds.tUp) {
        throw new LunoraError("INTERNAL", `invalid promotion thresholds: tDown (${String(thresholds.tDown)}) must be < tUp (${String(thresholds.tUp)})`);
    }

    if (current === "owned") {
        return subscribers >= thresholds.tUp ? "promoted" : "owned";
    }

    return subscribers < thresholds.tDown ? "owned" : "promoted";
};

/**
 * Sanitize a raw (typically env-configured) collapse threshold into a valid
 * hysteresis band for {@link nextPromotionState}, which throws when `tDown >= tUp`.
 * A `tDownRaw` already strictly below `tUp` is kept as-is; otherwise (a
 * misconfiguration) it degrades to half of `tUp`, hard-floored strictly below
 * `tUp` — so a bad `LUNORA_RELAY_COLLAPSE_THRESHOLD` never throws on the routing
 * hot path. For the degenerate `tUp = 1`, `tDown` lands at `0` (collapse simply
 * never triggers, which is the sensible behavior at that ceiling). Keeping this
 * next to the reducer means the `tDown < tUp` invariant is defended where it is
 * declared, not re-derived by every caller.
 */
const clampPromotionThresholds = (tUp: number, tDownRaw: number): PromotionThresholds => {
    if (tDownRaw < tUp) {
        return { tDown: tDownRaw, tUp };
    }

    return { tDown: Math.min(Math.max(1, Math.floor(tUp / 2)), tUp - 1), tUp };
};

/**
 * How many relays a promoted key needs to serve `subscribers` connections, given
 * each relay's capacity, capped at `maxRelays` (the cost ceiling — a viral key can
 * never silently spawn unbounded DOs; the runtime surfaces the cap in Studio when
 * approached). The owner keeps serving its own share, so this sizes the _relay_
 * set for the overflow above one DO's capacity.
 * @returns the relay count in `[0, maxRelays]`
 */
const relayCountFor = (subscribers: number, perRelayCapacity: number, maxRelays: number): number => {
    if (subscribers <= perRelayCapacity || perRelayCapacity <= 0) {
        return 0;
    }

    const overflow = subscribers - perRelayCapacity;
    const needed = Math.ceil(overflow / perRelayCapacity);

    return Math.min(needed, Math.max(0, maxRelays));
};

/**
 * A relay announces (on its first attached subscriber) that it is serving a fan-out key, so the owner adds it to the relay set it forwards to.
 * `seq` raises the owner's mark for that relay, which a later, older detach is checked against; an attach itself always applies.
 * Absent on a frame sent before sequencing.
 */
interface RelayAttach {
    relayIndex: number;
    seq?: number;
    type: "relay_attach";
}

/**
 * A relay announces it has drained to zero sockets and is detaching, so the owner stops forwarding to it. `seq` is ordered like {@link RelayAttach}: a
 * detach that lands after a newer attach is ignored, so it cannot unregister a relay that has live sockets again.
 */
interface RelayDetach {
    relayIndex: number;
    seq?: number;
    type: "relay_detach";
}

/**
 * One **opaque, already-serialized** frame to re-broadcast verbatim to a fan-out
 * key's local subscribers. `frame` is the exact wire string the owner would have
 * sent its own sockets (a whisper frame in Phase 2); the receiver never parses or
 * re-derives it. `topic` names the fan-out key so the receiver delivers only to
 * that key's members. `originRelay` is set when a relay forwarded a socket's
 * whisper up to the owner, so the owner skips re-forwarding it back to that relay
 * (no echo). `cursor`/`epoch` accompany reactive-shape frames (Phase 3); absent
 * for ephemeral whisper.
 */
interface RelayFrame {
    cursor?: number;
    epoch?: string;
    /** The connection the relay must not deliver this frame to: a room's joiner, for its own join broadcast. */
    exceptConnectionId?: string;
    frame: string;
    originRelay?: number;
    topic: string;
    type: "relay_frame";
}

/**
 * A relay forwards a reactive `shape_subscribe` up to the owner so the owner —
 * the only DO with the SQLite op-log — computes the seed under the socket's
 * VERIFIED identity (RLS-correct) and returns the serialized poke frames for the
 * relay to deliver (plan 075 Phase 3). Carries the socket's identity verbatim;
 * `sinceSeq`/`sinceEpoch` enable the owner's resume fast-path.
 */
interface RelayShapeSubscribe {
    args: Record<string, unknown>;
    /** The relay socket's stable connection id — lets the owner address per-socket proxy pokes back to exactly this socket (non-uniform shapes). */
    connectionId?: string;
    identity?: Record<string, unknown>;
    name: string;
    /** The forwarding relay's index, so the owner knows which relay to send this socket's proxy pokes to. */
    relayIndex?: number;
    sinceEpoch?: string;
    sinceSeq?: number;
    /** The signature the client echoed with `sinceSeq`; the owner verifies it, the relay does not hold the key in every deployment. */
    sinceSig?: string;
    subId: string;
    type: "relay_shape_subscribe";
    userId?: string;
}

/**
 * A relay tells the owner that one of its sockets no longer holds a relayed
 * shape — an explicit `shape_unsubscribe`, or the socket closing. The owner
 * drops the matching per-socket proxy registrations, in memory and from
 * `__lunora_relay_shapes`.
 *
 * Without it, the only reclamation those rows ever got was the relay detaching
 * (its LAST socket closing). A busy relay never detaches, `connectionId` is
 * freshly minted per upgrade, and every registration pins the op-log retention
 * floor (`OwnerRelay.minShapeCursor` is a min over the registry) — so one
 * orphan on a quiet table holds `__cdc_log` retention at its cursor forever
 * while the operator's retention setting appears to do nothing.
 *
 * `subId` scopes it to one subscription; absent means every shape held by that
 * connection (the socket-close case). Cohort registrations are untouched: they
 * belong to the relay set, not to any one socket, and are reclaimed on detach /
 * full drain.
 */
interface RelayShapeUnsubscribe {
    connectionId: string;
    relayIndex: number;
    subId?: string;
    type: "relay_shape_unsubscribe";
}

/** A refusal that crosses the relay hop: the code and message, and the client-visible detail `toErrorBody` resolved. */
type RelayedError = Pick<ErrorBody, "code" | "data" | "docsUrl" | "hint" | "message" | "why">;

/**
 * The owner's response to a {@link RelayShapeSubscribe}: the serialized poke
 * frames (pokeStart/pokePart…/pokeEnd) to send to the subscribing socket, plus
 * the **cohort frontier** the relay must stamp the socket's memo at. `cursor` is
 * deliberately NOT the global CDC cursor the frames were computed at — it is the
 * registry's cohort cursor (the point the owner has multicast this shape's deltas
 * up to). A joiner enters the cohort there so the next `relay_shape_poke`'s
 * `fromCursor` matches it; seeding the full current membership is still correct
 * because a shape's membership is invariant between multicast pokes. `epoch` pairs
 * with the cursor so a memo can't match a `fromCursor` from a different CDC epoch.
 * `error` is set instead when the shape can't be resolved (unknown / RLS-denied),
 * which the relay surfaces as a `shape_subscribe` error.
 */
interface RelayShapeSeed {
    cursor?: number;
    epoch?: string;
    error?: RelayedError;
    frames?: string[];
}

/**
 * The owner multicasts ONE shape delta per flush to its relays (plan 075 Phase 3
 * slice B.2): it computes the membership `rowsPatch` once (over plan 072's shared
 * op-range) and ships it with the cursor window `(fromCursor, checkpoint]`. A relay
 * delivers it ONLY to its sockets whose memo for this shape is `fromCursor` —
 * advancing them to `checkpoint` — so a socket that seeded at a different cursor
 * (mid-flush) is skipped and never double-applies a delta. The relay wraps the
 * `rowsPatch` in per-socket poke frames (each socket's own `subId`); `name`/`args`
 * identify the shape so the relay can match its subscribers.
 */
interface RelayShapePoke {
    args: Record<string, unknown>;
    checkpoint: number;
    epoch?: string;
    fromCursor: number;
    name: string;

    /**
     * Set when the owner could not name the changed keys safely (the log cannot say which the subscribers held):
     * `rowsPatch` is empty and the relay re-seeds each receiving socket from the owner under its own identity.
     */
    reseed?: boolean;
    rowsPatch: ShapeRowOp[];

    /** The shape's checkpoint scope (see `shapeCheckpointScope`): the relay signs each recipient's checkpoint with it. Absent when the shape has none. */
    scope?: string;

    /**
     * When set, this is a PER-SOCKET proxy poke for a non-uniform (identity-scoped)
     * shape, computed under that one socket's identity — the relay delivers it ONLY
     * to the socket with this connection id, never the whole cohort. Absent for a
     * uniform cohort multicast (delivered to every matching socket).
     */
    targetConnectionId?: string;
    type: "relay_shape_poke";
}

/**
 * What the owner needs to act as a relay-held socket: the identity its queries and hooks run under, and the admin grant
 * the owner checks again. Read off the socket's own attachment, never off the relay.
 */
type RelayedSocket = Pick<
    SocketAttachment,
    "admin" | "adminBinding" | "adminUntil" | "clientId" | "connectionId" | "context" | "expiresAt" | "identity" | "ip" | "revalidateAt" | "userId"
>;

/**
 * A room join, leave or message a relay forwards to the owner, which runs the room
 * handler as the relay-hosted socket. `attachment` carries the socket's identity
 * fields (the owner rebuilds its lifecycle info from them); `data` is the client's
 * wire-encoded message, passed through untouched.
 */
interface RelayRoomEvent {
    attachment: RelayedSocket;
    connectionId: string;
    data?: unknown;
    kind: "join" | "leave" | "message";
    relayIndex: number;
    topic: string;
    type: "relay_room_event";
}

/** The owner's verdict on a relayed room event. `false` makes the relay undo a join it had set. */
interface RelayRoomVerdict {
    admitted: boolean;
}

/**
 * A live subscribe/unsubscribe the owner could not place on a local socket, forwarded so the
 * relay holding `connectionId` applies it. The owner has already run the worker's `onSubscribe`
 * for the call, so the relay only repeats the socket ownership and grant checks.
 *
 * A subscribe carries the topic's retention as the worker declared it, so the relay answers without loading the stream's module:
 * `null` for a topic that keeps nothing, and absent only on a call that is not a subscribe. A relay refuses a subscribe without it.
 */
interface LiveSocketControlCall {
    action: unknown;

    /** Set by the worker on a `reauth` whose admin credential it verified; an admin socket is re-authenticated only by one. */
    adminReauth?: true;
    callerId: string;
    connectionId: string;
    /** The caller's verified claims; carried only by a `reauth`, which compares them with the socket's. */
    identity?: Record<string, unknown>;
    identityExpiry?: number;
    key: string;
    retention?: ResolvedLiveRetention | null;
    /** The Worker's signature over `retention`, which the holding relay checks again: the owner's check does not cover the relay's answer. */
    retentionSignature?: string;
    /** Stamped by the owner when it forwards the call; a later call on the same subscription supersedes an earlier one. Absent on a call sent before sequencing. */
    seq?: number;
    subscriptionId: string;
}

interface RelayLiveControl {
    control: LiveSocketControlCall;
    type: "relay_live_control";
}

/** A server-published live event the relay delivers to its WebSocket members holding the grant `key`. */
interface RelayLiveFrame {
    frame: string;
    key: string;
    topic: string;
    type: "relay_live_frame";
}

/**
 * A server revoke the relay applies to its own sockets: every grant `userId` holds for `key` ends. One user may hold sockets on
 * several relays, so the owner sends this to each and adds up the answers (see `OwnerRelay.forwardLiveRevoke`).
 */
interface RelayLiveRevoke {
    key: string;
    reason?: string;
    stream: string;
    topic: string;
    type: "relay_live_revoke";
    userId: string;
}

/** One socket's run of a live query. `sinceSeq` / `sinceEpoch` ask for a resume verdict beside the result. */
interface RelayQueryRequest {
    /** Wire-encoded, like every argument that crosses the hub's JSON hop. */
    args: Record<string, unknown>;
    sinceEpoch?: string;
    sinceSeq?: number;
    socket: RelayedSocket;
}

/**
 * A relay asks the owner to run a live query for its sockets, since only the owner holds the rows. The relay keeps the
 * subscription itself (registration, diff baseline, delivery), so the owner holds nothing per socket for it.
 */
interface RelayQueryRun {
    /** The D1 bookmark a refresh's `.global()` reads start at. */
    bookmark?: string;
    functionPath: string;
    relayIndex: number;
    runs: RelayQueryRequest[];
    /** Set when the relay's attach was not confirmed: the run then registers the relay in its place, ordered like {@link RelayAttach}. */
    seq?: number;
    type: "relay_query_run";
}

/** A result the owner computed, once however many runs of the batch share it. `json` is the wire-encoded value as text. */
interface RelayQueryOutcome {
    json: string;
    ranges?: [table: string, ranges: KeyRange[]][];
    tables: string[];
}

/** The answer to one {@link RelayQueryRequest}: `outcome` indexes {@link RelayQueryReply.outcomes}, absent when the query has nothing to deliver. */
interface RelayQueryResult {
    /** The socket's custom-mutator watermark, read before the run so it never claims a write the result does not show. */
    clientWatermark?: number;
    /** The reply was full before this run started: the relay asks for it again, in a batch of its own. */
    deferred?: true;
    /** Set when the run threw. `body` is absent when the owner redacted the failure. */
    error?: { body?: ErrorBody; status: number };
    outcome?: number;
    resume?: { cursor?: number; epoch?: string; resumable: boolean };
}

/** `cursor` and `epoch` are the owner's changelog position, read before any run of the batch. */
interface RelayQueryReply {
    cursor?: number;
    epoch?: string;
    outcomes: RelayQueryOutcome[];
    runs: RelayQueryResult[];
}

/** The owner's writes changed `changed`: the relay re-runs the live queries that read them. A table without `keys` changed at unknown positions. */
interface RelayTablesChanged {
    /** The D1 bookmarks of the writes reported; several when an earlier notice was lost. */
    bookmarks?: string[];
    changed: string[];
    keys: [table: string, keys: IndexKeyEntry[]][];
    type: "relay_tables_changed";
}

/** A `broadcastDelta` on the owner, wire-encoded, for the relay's own delta subscriptions. */
interface RelayDelta {
    delta: unknown;
    type: "relay_delta";
}

/** A relay-held socket connected or closed: the owner runs the app's `onConnect` / `onDisconnect` hooks for it. */
interface RelayLifecycle {
    event: "connect" | "disconnect";
    socket: RelayedSocket;
    type: "relay_lifecycle";
}

/** A relay asks the owner for the app's `onWhisper` verdict; answered with a {@link RelayRoomVerdict}. */
interface RelayWhisperAuthorize {
    action: "send" | "subscribe";
    socket: RelayedSocket;
    topic: string;
    type: "relay_whisper_authorize";
}

/**
 * A relay asks the owner to run a stream for one of its sockets. The owner answers at once with a body that stays open for the stream's
 * life, one client frame per line; see `relay-stream.ts`. Refusals and errors are frames in that body too.
 */
interface RelayStreamOpen {
    /** Wire-encoded, like every argument that crosses the hub's JSON hop. */
    args: Record<string, unknown>;
    functionPath: string;
    /** With `sinceChunk`, the durable run the client holds a prefix of, and the last chunk it has. */
    generation?: number;
    sinceChunk?: number;
    socket: RelayedSocket;
    /** The client's id for the stream, which every frame of the body carries. */
    streamId: string;
    type: "relay_stream_open";
}

/** The arguments of one revoke: what a DO needs to end `userId`'s grants for `key` on its own sockets. */
type LiveRevokeCall = Omit<RelayLiveRevoke, "type">;

/** Internal owner↔relay control messages (plan 075). NOT the public client protocol — the app never sees these. */
type OwnerRelayFrame =
    | RelayAttach
    | RelayDelta
    | RelayDetach
    | RelayFrame
    | RelayLifecycle
    | RelayLiveControl
    | RelayLiveFrame
    | RelayLiveRevoke
    | RelayQueryRun
    | RelayRoomEvent
    | RelayShapePoke
    | RelayShapeSubscribe
    | RelayShapeUnsubscribe
    | RelayStreamOpen
    | RelayTablesChanged
    | RelayWhisperAuthorize;

export { clampPromotionThresholds, DEFAULT_PROMOTION_THRESHOLDS, nextPromotionState, relayCountFor, relayProxyKey, shapeRoutingKey };
export type {
    LiveRevokeCall,
    LiveSocketControlCall,
    OwnerRelayFrame,
    PromotionState,
    PromotionThresholds,
    RelayAttach,
    RelayDelta,
    RelayDetach,
    RelayedError,
    RelayedSocket,
    RelayFrame,
    RelayLifecycle,
    RelayLiveControl,
    RelayLiveFrame,
    RelayLiveRevoke,
    RelayQueryOutcome,
    RelayQueryReply,
    RelayQueryRequest,
    RelayQueryResult,
    RelayQueryRun,
    RelayRoomEvent,
    RelayRoomVerdict,
    RelayShapePoke,
    RelayShapeSeed,
    RelayShapeSubscribe,
    RelayShapeUnsubscribe,
    RelayStreamOpen,
    RelayTablesChanged,
    RelayWhisperAuthorize,
};
// The DO-name contract lives in `shared/` so `@lunora/runtime` (which mints relay
// names) and this package (which parses them) can't drift; re-exported so `./relay`
// stays the single import surface for the relay tier inside `@lunora/do`.
export { parseRelayName, relayName } from "../../../shared/relay-name";
