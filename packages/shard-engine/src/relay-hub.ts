/**
 * Auto-elastic fan-out relay tier — the stateful transport, split by ROLE (plan
 * 075, review-hardened). A `ShardDO` is, for its whole life, EITHER the owner of
 * a shard or one of its relays — fixed by its DO name. So the relay state +
 * methods live on two role-typed collaborators chosen ONCE from the name:
 *
 * - {@link OwnerRelay} (the shard owner) owns the relay set, the relay-uniform shape
 * registry + proxy registry + uniform-cache, the RLS-uniform gate, the cohort
 * multicast and per-socket proxy, and the seed-frame builder.
 * - {@link RelayMember} (a relay DO) owns its per-socket cohort memos and its announce
 * latch; it seeds its sockets' shard-local shapes THROUGH the owner and delivers the
 * owner's multicast/proxy pokes. `.global()` shapes are not seeded or poked through
 * here: the relay's DO serves them from the global store.
 *
 * Both share {@link RelayLink} (sibling addressing + whisper local-delivery + the
 * `/_lunora/relay` control-channel dispatch). The owning DO reaches everything it
 * needs through the narrow {@link RelayHost} seam — so this whole subsystem is
 * decoupled from the 8k-line DO class, and owner-only state can never sit next to
 * relay-only state. Everything here is internal: the wire frames are NOT the
 * public client protocol (the relay tier is invisible runtime elasticity).
 */

// eslint-disable-next-line max-classes-per-file -- three cohesive collaborators by design: the RelayLink base plus the OwnerRelay and RelayMember roles
import { LunoraError, toErrorBody } from "@lunora/errors";
import { decodeWire, encodeWire } from "@lunora/wire";

import { connectionIdRelay } from "../../../shared/relay-name";
import type { SqlExec } from "./ctx-db";
import type { RelayMemoRow, RelayShapeMemo } from "./ctx-db-relay-memos";
import { deleteAllRelayMemos, deleteRelayMemo, deleteRelayMemosForConnection, migrateRelayMemos, readRelayMemos, writeRelayMemos } from "./ctx-db-relay-memos";
import {
    deleteAllRelayShapes,
    deleteRelayShape,
    deleteRelayShapesForConnection,
    deleteRelayShapesForRelay,
    migrateRelayShapes,
    readRelayShapes,
    writeRelayShape,
    writeRelayShapeCursor,
} from "./ctx-db-relay-shapes";
import { envPositiveInt } from "./env-int";
import { encodeFrameErrorData } from "./error-data";
import type { MaskPoliciesResult, RlsPoliciesResult } from "./introspect";
import { KeyedQueue } from "./keyed-queue";
import { stableWireKey } from "./reactive-cache";
import type { IndexKeyEntry } from "./read-write-set";
import type {
    LiveRevokeCall,
    LiveSocketControlCall,
    OwnerRelayFrame,
    PromotionState,
    RelayDelta,
    RelayedError,
    RelayedSocket,
    RelayFrame,
    RelayLiveFrame,
    RelayLiveRevoke,
    RelayQueryReply,
    RelayQueryRequest,
    RelayQueryRun,
    RelayRoomEvent,
    RelayRoomVerdict,
    RelayShapePoke,
    RelayShapeSeed,
    RelayShapeSubscribe,
    RelayShapeUnsubscribe,
    RelayStreamOpen,
    RelayTablesChanged,
} from "./relay";
import { clampPromotionThresholds, DEFAULT_PROMOTION_THRESHOLDS, nextPromotionState, parseRelayName, relayName, relayProxyKey, shapeRoutingKey } from "./relay";
import RelayOwedChanges from "./relay-owed-changes";
import type { RelayedRun } from "./relay-query-batch";
import { RelayQueryBatcher } from "./relay-query-batch";
import { pumpRelayStream } from "./relay-stream";
import type { CheckpointSubject } from "./shape-checkpoint";
import { shapeCheckpointScope, signCheckpointFor } from "./shape-checkpoint";
import type { ShapeRowOp } from "./shape-global-diff";
import { buildPokeFrames, encodeRowsPatch } from "./shape-global-diff";
import type { SiblingStub } from "./sibling-channel";
import { RELAY_SIGNATURE_HEADER, siblingSecretOf, siblingStub, signSiblingBody, verifySiblingBody } from "./sibling-channel";
import { awaitWsDrain, trySendFrame } from "./subscription-delivery";
import type { MutationDelta, ResolvedShape, ShapeSubscriptionQuery, ShardSocketLike, SocketAttachment, SubscriptionIdentity } from "./types";

/** An error body as it crosses the relay hop: the code and message, and the client-visible detail when the body has any. */
const relayedError = (body: RelayedError): RelayedError => {
    return {
        code: body.code,
        message: body.message,
        ...(body.data === undefined ? {} : { data: body.data }),
        ...(body.docsUrl === undefined ? {} : { docsUrl: body.docsUrl }),
        ...(body.hint === undefined ? {} : { hint: body.hint }),
        ...(body.why === undefined ? {} : { why: body.why }),
    };
};

/** Fixed relay-fan when a shard promotes (per-deployment via `LUNORA_RELAY_FAN`). */
const DEFAULT_RELAY_FAN = 2;

/** Whether the deployment gates sockets behind `LUNORA_WS_BEARER`: only then can a socket be pending. */
const isBearerGated = (env: unknown): boolean => {
    const bearer = (env as Record<string, unknown> | undefined)?.LUNORA_WS_BEARER;

    return typeof bearer === "string" && bearer.length > 0;
};

/** Hard ceiling on relays per shard (per-deployment via `LUNORA_MAX_RELAYS`) — the cost cap a viral shard can never exceed. */
const DEFAULT_MAX_RELAYS = 8;

/**
 * How long the owner waits on one relay's answer to a forwarded live control call. A relay that has not answered by then counts as not
 * holding the socket, so a stalled relay cannot hold up a subscribe that another relay has already answered.
 * ponytail: one fixed ceiling for every relay; a measured per-relay latency is the upgrade path if it is ever hit in practice.
 */
const RELAY_LIVE_CONTROL_TIMEOUT_MS = 2000;

/**
 * How long a relay waits on its owner's answer to an attach or a detach. Every connect and shape subscribe on the relay awaits the shared attach, so an
 * owner that never answers would stall them all; past this, the attach counts as failed and the next caller retries it.
 * ponytail: one fixed ceiling, the same as the live-control one; tune it if a cold owner routinely takes longer.
 */
const RELAY_ATTACH_TIMEOUT_MS = 2000;

/**
 * How long a relay waits on the owner to answer a batch of live queries. A stalled owner would otherwise hold the relay's whole
 * refresh pass. An owner that is only slow answers before this with what it has (see `ShardDO.runRelayedQueries`).
 */
const RELAY_QUERY_TIMEOUT_MS = 10_000;

/**
 * `request`, or `undefined` once `ms` passes without an answer. Used for a relay's attach and detach, its lifecycle and query
 * forwards, and the owner's change notices.
 *
 * The deadline only stops the wait: the request still runs and can land after a later one. A late detach is refused by its sequence
 * (see {@link OwnerRelay.onDetach}). A late attach does apply, but the relay it re-registers has no sockets, so it answers the next
 * forwarded frame as idle and the owner drops it.
 */
const withRelayDeadline = async <T>(request: Promise<T>, ms: number = RELAY_ATTACH_TIMEOUT_MS): Promise<T | undefined> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<undefined>((resolve) => {
        timer = setTimeout(() => {
            resolve(undefined);
        }, ms);
    });

    return Promise.race([request, deadline]).finally(() => {
        clearTimeout(timer);
    });
};

/**
 * The identity the owner computes a relay-multicast shape delta under (plan 075
 * Phase 3). It is the empty (anonymous) identity, and it is **load-bearing for
 * RLS**: a shape may only be relay-multicast if the uniform gate has PROVEN its
 * resolved query is identical for this exact identity and every other — so the
 * one delta computed here is correct for every cohort subscriber. The gate probes
 * this same constant (see {@link OwnerRelay.probeShapeRelayUniform}), so the
 * validated identity and the multicast identity can never drift apart.
 */
const RELAY_MULTICAST_IDENTITY: SubscriptionIdentity = {};

/**
 * One registered relay-uniform shape: the cohort the owner multicasts a single
 * delta to. `cursor` is the frontier that delta has been computed up to, and
 * `key` is its row in `__lunora_relay_shapes` — every move of the cursor writes
 * through to it, so an evicted owner rehydrates the frontier instead of the
 * literal `0` a fresh `Map` would imply.
 */
interface CohortShapeEntry {
    args: Record<string, unknown>;
    cursor: number;
    key: string;
    name: string;

    /**
     * The table the shape resolved to, so a flush can skip it on the changed-table set before re-resolving. Kept in memory only: it is
     * unset after an owner wake, and a re-point ships with a deploy, which gives the new code an empty cache rather than a stale one.
     */
    table?: string;
}

/**
 * One registered NON-uniform (identity-scoped) relay shape: a single relayed
 * socket, served by a poke computed under its OWN forwarded identity and
 * addressed to its connection. Carries the cohort fields so the shared poke
 * pipeline can take either.
 */
interface ProxyShapeEntry extends CohortShapeEntry {
    connectionId: string;
    identity: SubscriptionIdentity;
    relayIndex: number;
}

/** Exhaustiveness guard for the {@link OwnerRelayFrame} dispatch — an unhandled member is a compile error here, and an impossible runtime frame throws rather than silently mis-routing. */
const assertNeverFrame = (frame: never): never => {
    throw new LunoraError("INTERNAL", `unhandled relay frame: ${JSON.stringify(frame)}`);
};

/**
 * The narrow seam the relay tier reaches the owning DO through — shape resolution,
 * the op-log diff/seed primitives, the socket set + attachment reader, the namespace
 * binding, and the shared poke-id / fan-out counters. Keeps the relay collaborators
 * decoupled from the DO class and from each other.
 */
interface RelayHost {
    /** Relay side: re-run this DO's live queries that read a table the owner's writes changed. */
    applyChangedTables: (changed: Set<string>, keys: Map<string, IndexKeyEntry[] | undefined>, bookmarks: ReadonlySet<string>) => void;
    /** Relay side: deliver an owner's `broadcastDelta` to this DO's own delta subscriptions. */
    broadcastDelta: (delta: MutationDelta) => void;

    /**
     * Resolve a shape's op-log diff over `(fromCursor, toCursor]` against this DO's SQLite (the owner's op-log).
     * `undefined` means the log cannot say which changed keys a subscriber held, so no delta may name them: the poke
     * then carries `reseed` and each receiving socket is re-seeded under its own identity.
     */
    buildShapeDiff: (resolved: ResolvedShape, fromCursor: number, toCursor: number) => ShapeRowOp[] | undefined;
    /** Compute a shape's seed (cursor/epoch/resume base + membership patch) without sending — the shared core of the local seed and the relayed seed. */
    computeOpLogShapeSeed: (
        shape: ShapeSubscriptionQuery,
        resolved: ResolvedShape,
        subject: CheckpointSubject,
    ) => { baseCheckpoint: number | undefined; cursor: number; epoch: string | undefined; reset: boolean; rowsPatch: ShapeRowOp[] };
    /** The current CDC epoch (changelog timeline token); `undefined` when CDC is off. */
    currentCdcEpoch: () => string | undefined;
    /** Deliver a live frame to the DO's local WebSocket members holding grant `key` on `topic`; returns how many it reached. */
    deliverLiveLocal: (topic: string, key: string, frame: string) => number;
    /** Deliver an already-serialized whisper frame to the DO's local `topic` members (the base whisper fan-out, used whether or not the relay tier is active). */
    deliverWhisperLocal: (topic: string, frame: string, exclude: undefined | ShardSocketLike) => number;
    /** This DO's name (the shard key for an owner, the `…::relay::N` name for a relay), or `undefined` for an unnamed DO. */
    doName: () => string | undefined;
    /** Close `ws` when its credential or revalidation window has lapsed (the DO's own check, shared with every other delivery path); `true` when it was dropped. */
    dropIfLapsed: (ws: ShardSocketLike) => boolean;
    /** This DO's env record (read for relay binding + threshold/fan/cap knobs). */
    env: () => unknown;

    /**
     * The shard's live sockets, as the host's handles — the same identity the
     * relay's per-socket memos are keyed on. Raw provider sockets would key
     * differently and silently miss every memo lookup.
     */
    getWebSockets: () => ShardSocketLike[];

    /** Apply a forwarded live grant to the socket this DO holds for `connectionId`, or answer 404 when it holds none. */
    liveControl: (control: LiveSocketControlCall) => Promise<Response>;
    /** End the live grants `call.userId` holds for `call.key` on the sockets this DO holds, and tell those sockets; returns how many grants ended. Local only: never forwards. */
    liveRevoke: (call: LiveRevokeCall) => number;
    /** This DO's live hibernatable sockets. */

    /** The schema's masked columns (codegen-emitted), for the gate's mask check. */
    maskMetadata: () => MaskPoliciesResult;
    /** A fresh, process-unique poke id (shared monotonic counter with the owner-local poke path). */
    nextPokeId: () => string;
    /** Deserialize a socket's hibernation attachment. */
    readAttachment: (ws: ShardSocketLike) => SocketAttachment;
    /** Record a shape-poke fan-out pass into `getFanoutMetrics.shapePoke`. */
    recordShapePokeFanout: (iterated: number, delivered: number, elapsedMs: number) => void;
    /** Owner side: run the app's connect or disconnect hooks for a relay-held socket. */
    relayLifecycle: (event: "connect" | "disconnect", socket: RelayedSocket) => Promise<void>;
    /** Owner side: run a relay's batch of live queries, each under its own socket's identity. */
    relayQueryRun: (message: RelayQueryRun) => Promise<RelayQueryReply>;
    /** Run a room event a relay forwarded (join, leave or message) as the relay-hosted socket on the owner, and report whether it was admitted. */
    relayRoomEvent: (event: RelayRoomEvent) => Promise<RelayRoomVerdict>;
    /** Owner side: run a stream for a relay-held socket, answered with a body that carries its frames until it ends or `signal` aborts. */
    relayStream: (message: RelayStreamOpen, signal: AbortSignal) => Response;
    /** Owner side: the app's `onWhisper` verdict for a relay-held socket. */
    relayWhisperAuthorize: (socket: RelayedSocket, topic: string, action: "send" | "subscribe") => Promise<boolean>;
    /** Resolve a shape under a given identity (RLS-correct); the codegen subclass dispatches via its generated registry. */
    resolveShape: (name: string, args: Record<string, unknown>, identity?: SubscriptionIdentity) => ResolvedShape | undefined;
    /** The schema's RLS policies (codegen-emitted), for the gate's static read-policy guard. */
    rlsMetadata: () => RlsPoliciesResult;
    /** The key this DO signs shape checkpoints with, or `undefined` when it holds none (its pokes then carry no signature and a client reconnects cold). */
    shapeCheckpointKey: () => Uint8Array | undefined;
    /** The namespace binding name this DO was reached through (learned from `x-lunora-shard-binding`), or `undefined` until known. */
    shardBinding: () => string | undefined;

    /**
     * The data-residency jurisdiction this DO itself lives in
     * (`ctx.id.jurisdiction`), or `undefined` when unpinned. Siblings must be
     * resolved through the SAME subnamespace: the binding name above is the raw
     * env key, and a jurisdiction subnamespace maps a name to a different DO id.
     */
    shardJurisdiction: () => string | undefined;
    /** This DO's SQLite executor — the owner's `__lunora_relays` set table, and a relay's `__lunora_relay_memos` cohort baselines. */
    sql: () => SqlExec;
}

/**
 * Whether an owner-multicast poke may be applied to a relay socket sitting at
 * `memo` for that shape.
 *
 * The cursor test is a RANGE, not an equality. A socket at exactly `fromCursor`
 * is the normal case, but the owner rewinds a shape's frontier whenever a POST
 * to any relay in the cohort failed, so the next poke legitimately reopens a
 * range the sockets on the surviving relays have already applied. Admitting
 * those is what makes that repair land: a shape diff ships each changed key's
 * CURRENT membership and value, so a reopened range re-applies rows the socket
 * already holds and adds the ones it missed. An equality test dropped it
 * instead — and since the frontier never came back, dropped every future poke
 * too, leaving the socket frozen on stale rows for the rest of its life.
 *
 * The two refusals are real, though. BEHIND the poke's base (`memo.cursor <
 * fromCursor`, or no memo at all) means the socket missed the keys changed in
 * `(memo.cursor, fromCursor]`, so this patch would leave it wrong in a way it
 * could never detect. At or past `checkpoint` means it has already applied this
 * range, and rewinding its memo would only widen the next diff. A memo on a
 * different `epoch` is a different timeline entirely.
 */
const pokeAppliesToMemo = (memo: RelayShapeMemo | undefined, poke: RelayShapePoke): boolean => {
    if (memo === undefined || memo.epoch !== poke.epoch) {
        return false;
    }

    return memo.cursor >= poke.fromCursor && memo.cursor < poke.checkpoint;
};

/**
 * What one `relay_shape_poke` actually did on the receiving relay: the
 * `(socket, shape)` pairs its admission rule matched, and how many of those took
 * every frame.
 *
 * They differ when a socket's `send` throws (a closed socket, or an outbound
 * buffer that is gone) — the only delivery-failure signal the runtime exposes.
 * The gap is what the relay reports back so the owner can rewind; see
 * {@link RelayMember.pokeSocketShapes}.
 */
interface RelayPokeDelivery {
    delivered: number;
    matched: number;
}

/** Build a JSON `Response` (the owner's seed reply on the control channel). */
const jsonRelayResponse = (body: unknown): Response => Response.json(body, { headers: { "content-type": "application/json" } });

/** The frames whose `relayIndex` is required: each one is meaningless without the relay slot it came from. */
const FRAMES_NAMING_A_RELAY = new Set<OwnerRelayFrame["type"]>([
    "relay_attach",
    "relay_detach",
    "relay_query_run",
    "relay_room_event",
    "relay_shape_unsubscribe",
]);

/** The frames an owner fans out, which a relay with no sockets answers as idle (see {@link RelayLink.refusesAsIdle}). */
const FRAMES_REFUSED_WHEN_IDLE = new Set<OwnerRelayFrame["type"]>([
    "relay_delta",
    "relay_frame",
    "relay_live_frame",
    "relay_shape_poke",
    "relay_tables_changed",
]);

/**
 * The frames that add relay state, so only they are bounded by `LUNORA_MAX_RELAYS`. A relay admitted under a larger cap that a
 * deploy has since lowered must still be able to detach, unsubscribe and report room events, or its rows and sockets are stranded.
 */
const FRAMES_GROWING_RELAY_STATE = new Set<OwnerRelayFrame["type"]>(["relay_attach", "relay_shape_subscribe"]);

/**
 * Parse a control frame, or `undefined` when it is not JSON, or names (or omits a required) relay slot this shard cannot have.
 * Every frame carrying `relayIndex` is checked here, once: a non-integer index would otherwise be persisted to `__lunora_relays`,
 * and an index past the cap would let an attach or subscribe grow state beyond it.
 */
const parseControlFrame = (raw: string, maxRelays: number): OwnerRelayFrame | undefined => {
    let parsed: unknown;

    try {
        parsed = JSON.parse(raw);
    } catch {
        return undefined;
    }

    // `JSON.parse("null")` is a valid parse, and destructuring it below would throw rather than answer 400.
    if (typeof parsed !== "object" || parsed === null) {
        return undefined;
    }

    const message = parsed as OwnerRelayFrame;
    const { relayIndex } = message as { relayIndex?: unknown };
    const valid =
        relayIndex === undefined
            ? !FRAMES_NAMING_A_RELAY.has(message.type)
            : Number.isSafeInteger(relayIndex) &&
              (relayIndex as number) >= 0 &&
              (!FRAMES_GROWING_RELAY_STATE.has(message.type) || (relayIndex as number) < maxRelays);

    if (!valid) {
        return undefined;
    }

    return message;
};

/** End the live grants a forwarded revoke names on this DO's own sockets, and answer how many ended. */
const applyLiveRevoke = (host: RelayHost, message: RelayLiveRevoke): Response => {
    const { key, reason, stream, topic, userId } = message;

    // The body is signed, but a revoke that names no user must not become "every anonymous socket".
    if (typeof key !== "string" || typeof stream !== "string" || typeof topic !== "string" || typeof userId !== "string" || userId === "") {
        return new Response("bad request", { status: 400 });
    }

    return jsonRelayResponse({ revoked: host.liveRevoke({ key, ...(typeof reason === "string" ? { reason } : {}), stream, topic, userId }) });
};

// eslint-disable-next-line unicorn/no-null -- 204 No Content has no body; null is the standard "no body" value
const noContent = (): Response => new Response(null, { status: 204 });

/** Once `pending` lands, cancel its body unless it is the `kept` response, so an unread cross-DO stream is released rather than held until GC. */
const releaseUnread = (pending: Promise<Response | undefined>, kept: Response | undefined): void => {
    pending
        .then(async (response) => (response === kept ? undefined : response?.body?.cancel()))
        // The request failed or the body is already released: nothing left to cancel.
        .catch(() => undefined);
};

/**
 * How long a relay remembers the sequence of a live control call it applied. The race the sequence guards against is a late frame: a call
 * the owner stopped waiting on after {@link RELAY_LIVE_CONTROL_TIMEOUT_MS} that still lands. A record older than this is pruned, so a
 * long-lived socket that keeps subscribing and unsubscribing holds only its recent calls.
 * ponytail: a fixed window; a cross-DO request delayed longer than this could still apply out of order. Lengthen it if one ever is.
 */
const LIVE_CONTROL_SEQ_TTL_MS = 30_000;

/** Status a relay answers a forwarded frame with when it holds no sockets, so the owner stops fanning out to it. */
const RELAY_IDLE_STATUS = 410;

/** Answer to a detach the receiver has already superseded: the sender has stopped waiting, so the status only has to say "not applied". */
const staleRelayFrame = (): Response => new Response("stale relay frame", { status: 409 });

/** A sequence for a frame this DO sends: a timestamp in microseconds, bumped past the last one so ties within a millisecond stay ordered. A restart keeps it increasing too, since the clock has moved on. */
const nextSequence = (last: number): number => Math.max(Date.now() * 1000, last + 1);

/**
 * Shared owner↔relay link: sibling addressing, whisper local-delivery, and the
 * `/_lunora/relay` control-channel dispatch (a single exhaustive switch over the
 * frame union, with role-specific hooks the subclasses implement). The role
 * identity (`roleId`) is fixed at construction from the DO name.
 */
abstract class RelayLink {
    /** The binding this DO last saw or read back; `{ binding: undefined }` once known to be absent. See {@link RelayLink.bindingName}. */
    protected recorded: { binding: string | undefined } | undefined;

    /** The last sequence this DO stamped on an outgoing control frame; see {@link nextSequence}. */
    private lastSequence = 0;

    protected constructor(
        protected readonly host: RelayHost,
        /** This DO's fixed role addressing — an owner's own key (no index), or a relay's owner key + slot. */
        protected readonly roleId: { ownerKey: string; relayIndex?: number },
    ) {}

    /**
     * Serve the internal `/_lunora/relay` control channel: parse the frame, then
     * dispatch to the role hooks. One exhaustive switch means a new frame type added
     * to `relay.ts` without a case here is a COMPILE error, not a runtime mis-route.
     */
    public async handleControl(request: Request): Promise<Response> {
        // Read the raw body first so we can authenticate it before parsing (L6).
        let raw: string;

        try {
            raw = await request.text();
        } catch {
            return new Response("bad request", { status: 400 });
        }

        // When a relay secret is configured, require a valid HMAC over the raw
        // body. Fail closed on a missing/mismatched signature so a forged frame
        // can't reach the dispatch below. Unconfigured ⇒ legacy network-trust.
        if (!(await verifySiblingBody(this.host.env(), request.headers.get(RELAY_SIGNATURE_HEADER), raw))) {
            return new Response("forbidden", { status: 403 });
        }

        // The sender names the binding it was reached through. An owner may do nothing but answer relays until it is evicted, and the
        // write that wakes it next carries no binding, so it is recorded here rather than when it is first used.
        this.bindingName();

        const message = parseControlFrame(raw, this.maxRelays());

        if (message === undefined) {
            return new Response("bad request", { status: 400 });
        }

        if (FRAMES_REFUSED_WHEN_IDLE.has(message.type) && this.refusesAsIdle()) {
            return new Response(undefined, { status: RELAY_IDLE_STATUS });
        }

        switch (message.type) {
            case "relay_attach": {
                return this.onAttach(message.relayIndex, message.seq) ? noContent() : staleRelayFrame();
            }
            case "relay_delta": {
                this.host.broadcastDelta(decodeWire(message.delta) as MutationDelta);

                return noContent();
            }
            case "relay_detach": {
                return this.onDetach(message.relayIndex, message.seq) ? noContent() : staleRelayFrame();
            }
            case "relay_frame": {
                // The joiner of a room's own join broadcast is held on this relay: skip it by connection id.
                const { exceptConnectionId } = message;
                const except =
                    exceptConnectionId === undefined
                        ? undefined
                        : this.host.getWebSockets().find((ws) => this.host.readAttachment(ws).connectionId === exceptConnectionId);

                this.host.deliverWhisperLocal(message.topic, message.frame, except);
                await this.onWhisperFrame(message);

                return noContent();
            }
            case "relay_lifecycle": {
                await this.host.relayLifecycle(message.event, message.socket);

                return noContent();
            }
            case "relay_live_control": {
                return this.onLiveControl(message.control);
            }
            case "relay_live_frame": {
                this.host.deliverLiveLocal(message.topic, message.key, message.frame);

                return noContent();
            }
            case "relay_live_revoke": {
                return applyLiveRevoke(this.host, message);
            }
            case "relay_query_run": {
                return this.onQueryRun(message);
            }
            case "relay_room_event": {
                return jsonRelayResponse(await this.host.relayRoomEvent(message));
            }
            case "relay_shape_poke": {
                // Deliver to this relay's cohort sockets, recording the fan-out so a
                // relay's metrics reflect the delivery work it actually does. Decode
                // ONLY the wire-encoded `args` (they cross the hub's JSON hop encoded
                // so a `bigint`/`Date`/bytes arg survives) — the routing match keys
                // decoded args on both sides. `rowsPatch` stays encoded on purpose:
                // the relay re-frames it verbatim (`preEncoded`).
                const iterated = this.host.getWebSockets().length;
                const startMs = Date.now();
                const { delivered, matched } = await this.onShapePoke({ ...message, args: decodeWire(message.args) as Record<string, unknown> });

                this.host.recordShapePokeFanout(iterated, delivered, Date.now() - startMs);

                // A poke a matched socket did not take is reported UP. Nothing on
                // this side retries — the owner's `rewindShapeCursor` is the only
                // repair, and it acts on a non-ok response, exactly as it already
                // does for a POST that never landed. Answering 204 regardless is
                // what let the owner advance its frontier past frames that were
                // never sent.
                return delivered < matched ? Response.json({ delivered, matched }, { status: 503 }) : noContent();
            }
            case "relay_shape_subscribe": {
                // Decode the wire-encoded shape args (see `seedRelayShape`, the
                // sending side) so the owner resolves/registers under REAL values —
                // mirroring the shard's own `shape_subscribe` decode-at-entry.
                return jsonRelayResponse(this.onShapeSubscribe({ ...message, args: decodeWire(message.args) as Record<string, unknown> }));
            }
            case "relay_shape_unsubscribe": {
                this.onShapeUnsubscribe(message);

                return noContent();
            }
            case "relay_stream_open": {
                return this.onStreamOpen(message, request.signal);
            }
            case "relay_tables_changed": {
                this.host.applyChangedTables(new Set(message.changed), new Map(message.keys), new Set(message.bookmarks));

                return noContent();
            }
            case "relay_whisper_authorize": {
                return jsonRelayResponse({ admitted: await this.host.relayWhisperAuthorize(message.socket, message.topic, message.action) });
            }
            default: {
                return assertNeverFrame(message);
            }
        }
    }

    /** The hard cap on relays per shard (`LUNORA_MAX_RELAYS`) — a deployment constant the runtime surfaces in Studio as the cost ceiling. */
    public maxRelays(): number {
        return envPositiveInt(this.host.env(), "LUNORA_MAX_RELAYS", DEFAULT_MAX_RELAYS);
    }

    /**
     * Whether this DO can currently address its siblings (a namespace binding
     * has been learned) — the relay tier is inert in single-DO mode. Probed
     * through the same resolution the sends use, so "can address" and "did
     * address" can never disagree.
     */
    protected canAddressSiblings(): boolean {
        return this.siblingStub(this.roleId.ownerKey) !== undefined;
    }

    /**
     * Whether the server has admitted this socket. A pending socket has not proved its credential, and a peer can open one
     * freely, so promotion, drain and idle count only admitted sockets.
     */
    protected isAdmitted(ws: ShardSocketLike): boolean {
        return this.host.readAttachment(ws).authenticated !== false;
    }

    /** Resolve a sibling owner/relay by name off this DO's namespace binding. */
    protected siblingStub(targetName: string): SiblingStub | undefined {
        return siblingStub(this.host.env(), this.bindingName(), targetName, this.host.shardJurisdiction());
    }

    /**
     * The namespace binding this DO addresses siblings through, falling back to the one it durably recorded.
     *
     * The runtime stamps it on a WebSocket upgrade, not on an `/rpc` call, and neither an alarm nor a hibernated socket's frame
     * carries a request at all. So a DO woken by one of those knows only what it recorded: an owner whose data changes on a timer
     * would skip its fan-out, and a relay woken by a `subscribe` could not reach the owner that must answer it.
     *
     * Recorded when first asked for after it was learned, and read back at most once per wake. Deliberately NOT provisioned before reading: the read sits behind
     * the `canAddressSiblings` guard that keeps a single-DO shard's flush off SQLite, so a missing table means "nothing recorded".
     */
    protected bindingName(): string | undefined {
        const live = this.host.shardBinding();

        if (live !== undefined && live !== "") {
            if (live !== this.recorded?.binding) {
                this.recorded = { binding: live };

                const sql = this.host.sql();

                sql.exec("CREATE TABLE IF NOT EXISTS __lunora_relay_binding (id INTEGER PRIMARY KEY, binding TEXT NOT NULL)");
                sql.exec("INSERT INTO __lunora_relay_binding (id, binding) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET binding = excluded.binding", live);
            }

            return live;
        }

        if (this.recorded !== undefined) {
            return this.recorded.binding;
        }

        try {
            const sql = this.host.sql();
            // No table yet means nothing was ever recorded, which is an answer like any row.
            const recorded = sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = '__lunora_relay_binding'").toArray().length > 0;

            this.recorded = {
                binding: recorded ? sql.exec<{ binding: string }>("SELECT binding FROM __lunora_relay_binding WHERE id = 1").toArray()[0]?.binding : undefined,
            };
        } catch {
            // A read that threw tells nothing, so it stays unknown and the next call tries again.
        }

        return this.recorded?.binding;
    }

    /** A fresh sequence for an outgoing control frame, strictly above every one this DO has stamped. */
    protected nextRelaySeq(): number {
        this.lastSequence = nextSequence(this.lastSequence);

        return this.lastSequence;
    }

    /** POST a control frame to a sibling by name, fire-and-forget. Best-effort: a transient cross-DO failure drops the frame rather than throwing into the handler. */
    protected async postRelayMessage(targetName: string, message: OwnerRelayFrame): Promise<void> {
        await this.requestRelayMessage(targetName, message);
    }

    /**
     * POST a control frame to a sibling by name and return its response (the shape-seed
     * path needs the owner's frames back). Best-effort: a transient cross-DO failure
     * returns `undefined` rather than throwing.
     * @returns the sibling's response, or `undefined` when it can't be reached
     */
    protected async requestRelayMessage(targetName: string, message: OwnerRelayFrame): Promise<Response | undefined> {
        const stub = this.siblingStub(targetName);

        if (stub === undefined) {
            return undefined;
        }

        const body = JSON.stringify(message);
        const headers: Record<string, string> = { "content-type": "application/json", "x-lunora-shard-binding": this.bindingName() ?? "" };

        // Sign the control-frame body when a relay secret is configured (L6), so
        // the receiver can authenticate it. Signed over the exact bytes we send.
        const secret = siblingSecretOf(this.host.env());

        if (secret !== undefined) {
            headers[RELAY_SIGNATURE_HEADER] = await signSiblingBody(secret, body);
        }

        try {
            return await stub.fetch("https://relay.internal/_lunora/relay", {
                body,
                headers,
                method: "POST",
            });
        } catch {
            // Best-effort hub forwarding — a dropped ephemeral frame is tolerable.
            return undefined;
        }
    }

    /** Forward an opaque whisper frame through the hub (owner → its relays, or relay → its owner). No-op in single-DO mode. */
    public abstract forwardWhisper(topic: string, frame: string, exceptConnectionId?: string): Promise<void>;

    /** Hand a `broadcastDelta` to the relays' own delta subscriptions; a no-op on a relay. */
    public abstract forwardDelta(delta: MutationDelta): Promise<void>;

    /**
     * Owner-side per-flush fan-out: cohort multicast, per-socket proxy, and the changed tables the relays' live queries re-run on.
     * A no-op on a relay (relays never flush their own writes).
     */
    public abstract onFlush(
        changed: Set<string>,
        frameCursor: number,
        changedKeys?: ReadonlyMap<string, IndexKeyEntry[] | undefined>,
        bookmark?: string,
    ): Promise<void>;

    /**
     * Send again the changed tables a relay did not confirm; a no-op on a relay.
     * @returns whether any relay is still owed some
     */
    public abstract resendOwedChanges(): Promise<boolean>;

    /** Whether a relay is owed changed tables it did not confirm, so the DO arms a retry; `false` on a relay. */
    public abstract owesChanges(): boolean;

    /** Seed a shape held by a socket on a relay through the owner; `undefined` on an owner (the caller falls through to its local seed path). */
    public abstract seedRelayShape(
        ws: ShardSocketLike,
        subId: string,
        shape: ShapeSubscriptionQuery,
        identity: SubscriptionIdentity,
    ): Promise<"ok" | undefined | RelayedError>;

    /**
     * A relay announces itself to its owner on its first subscriber (so the owner forwards to it); a no-op on an owner.
     * @returns `false` only when the attach to the owner failed; the relay then stays unannounced, and the next call attaches again
     */
    public abstract announce(): Promise<boolean>;

    /** A relay detaches from its owner once its last socket closes; a no-op on an owner. */
    public abstract announceDrain(closing: ShardSocketLike): Promise<void>;

    /**
     * A relay tells its owner that `ws` has given up a relayed shape — one
     * subscription (`subId`) or, on close, all of them — so the owner can drop
     * the per-socket proxy registrations it would otherwise hold for the life of
     * the relay. A no-op on an owner (its own sockets register nothing relayed)
     * and on a socket that carries no connection id (nothing was ever
     * registered for it — {@link OwnerRelay.buildShapeSeedFrames} refuses that
     * seed outright).
     */
    public abstract releaseRelayShapes(ws: ShardSocketLike, subId?: string): Promise<void>;

    /** How many relays the runtime should spread new connections across for this shard (owner decides; a relay returns 0). */
    public abstract relayCount(): number;

    /** Whether a reactive shape may be relay-multicast (the RLS-uniform gate); `false` on a relay (the gate is an owner concern). */
    public abstract isShapeRelayUniform(name: string, args: Record<string, unknown>): boolean;

    /**
     * The lowest op-log cursor any relayed shape still has to be diffed from, or
     * `undefined` when this tier holds none.
     *
     * A relayed subscriber's resume position lives here and nowhere else — unlike
     * a local socket, it records no `__shape_poke_cursor` row. So a changelog
     * retention sweep that reads only that table sees a relayed cohort as having
     * no cursor at all and is free to delete the very rows the next
     * {@link RelayHost.buildShapeDiff} has to read. That produces no error: the
     * diff simply finds fewer changed keys than there were, and every relayed
     * client silently keeps rows that moved. (The owner's registry is itself
     * durable — `__lunora_relay_shapes` — so this answer survives the eviction
     * that used to zero it, which is precisely the moment the floor mattered.)
     *
     * Exposing the frontier is what lets `ShardDO.retentionFloor` pull the floor
     * down to cover them. It is a pure read — deliberately, since a retention
     * sweep must not advance a promotion latch or any other state.
     */
    public abstract minShapeCursor(): number | undefined;

    /** Control-channel hook: an owner adds a relay to its set and raises its sequence mark; a relay no-ops. */
    protected abstract onAttach(index: number, seq: number | undefined): boolean;

    /** Control-channel hook: an owner drops a relay from its set unless `seq` is older than its mark; a relay no-ops. */
    protected abstract onDetach(index: number, seq: number | undefined): boolean;

    /** Control-channel hook: an owner forwards a live control call to its socket's host; a relay refuses a call superseded on its subscription. */
    protected abstract onLiveControl(control: LiveSocketControlCall): Promise<Response>;

    /** Control-channel hook: an owner re-distributes a relay-forwarded whisper to its OTHER relays; a relay no-ops. */
    protected abstract onWhisperFrame(message: RelayFrame): Promise<void>;

    /**
     * Whether this DO answers a forwarded frame as an idle relay: a relay with no sockets left, which a late attach can leave
     * registered on its owner. The owner drops a relay that answers so, which heals any such registration. An owner never does.
     */
    protected abstract refusesAsIdle(): boolean;

    /** Control-channel hook: an owner runs a relay's live queries; a relay refuses (it holds no rows to run them on). */
    protected abstract onQueryRun(message: RelayQueryRun): Promise<Response>;

    /** Control-channel hook: an owner runs a stream for a relay's socket; a relay refuses (it holds no rows to run it on). */
    protected abstract onStreamOpen(message: RelayStreamOpen, signal: AbortSignal): Response;

    /** Control-channel hook: an owner builds the seed frames for a relay subscriber; a relay errors (it can't seed). */
    protected abstract onShapeSubscribe(message: RelayShapeSubscribe): RelayShapeSeed;

    /** Control-channel hook: an owner drops a relay socket's proxy registrations; a relay no-ops. */
    protected abstract onShapeUnsubscribe(message: RelayShapeUnsubscribe): void;

    /** Control-channel hook: a relay delivers an owner-multicast poke to its cohort sockets and reports what landed ({@link RelayPokeDelivery}); an owner delivers nothing. */
    protected abstract onShapePoke(poke: RelayShapePoke): Promise<RelayPokeDelivery> | RelayPokeDelivery;
}

/**
 * The shard OWNER's relay collaborator (plan 075). It holds the only op-log, so it
 * computes every relayed shape delta — the cohort multicast for relay-uniform
 * shapes and a per-socket proxy for non-uniform ones — and decides promotion. Its
 * state (relay set + registries + uniform cache) is owner-only by construction.
 */
class OwnerRelay extends RelayLink {
    /** Memoized RLS-uniform verdict per `(name, args)` shape — uniformity is stable, so the gate probe runs at most once per distinct shape. */
    private readonly shapeUniformCache = new Map<string, boolean>();

    /** Active relay indices, hydrated once from `__lunora_relays` and cached for the synchronous forward path. */
    private relaySetCache: Set<number> | undefined;

    /** Relay indices that have answered a grant, hydrated once from `__lunora_relay_grants`. See {@link OwnerRelay.liveGrantRelaySet}. */
    private liveGrantRelayCache: Set<number> | undefined;

    /** Whether {@link OwnerRelay.ensureRelayTables} has run its DDL this wake. */
    private relayTablesReady = false;

    /** The changed tables a relay did not confirm, resent with its next notice or by {@link OwnerRelay.resendOwedChanges}. */
    private readonly owedChanges = new RelayOwedChanges(() => this.host.sql());

    /** Each relay's sequence mark, read once from `__lunora_relay_seqs` and kept in step with it, so a forward costs no query. */
    private readonly relaySeqMarks = new Map<number, number | undefined>();

    /**
     * Relays with a subscribe still unanswered, by count. A subscribe past its deadline may still store the grant, so an unsubscribe
     * reaches these relays too: it arrives behind that subscribe and removes what it stored.
     */
    private readonly pendingSubscribeRelays = new Map<number, number>();

    /**
     * The shape registry, hydrated once per wake from `__lunora_relay_shapes` —
     * see {@link OwnerRelay.relayShapes} for why it is read back from SQLite
     * rather than started empty. `cohort` holds the relay-uniform shapes keyed
     * by `(name, args)`, whose one delta is multicast to the whole relay set;
     * `proxies` holds the NON-uniform ones, one entry per relay socket keyed
     * `relayIndex:connectionId:subId`, each served by its own identity-scoped
     * poke.
     */
    private registryCache: { cohort: Map<string, CohortShapeEntry>; proxies: Map<string, ProxyShapeEntry> } | undefined;

    /** The owner's current promotion state (plan 075 Phase 4), carried across `relayCount()` calls so hysteresis has memory — a shard hovering near the threshold can't flap. */
    private promotionState: PromotionState = "owned";

    public constructor(host: RelayHost, ownerKey: string) {
        super(host, { ownerKey });
    }

    public override async forwardWhisper(topic: string, frame: string, exceptConnectionId?: string): Promise<void> {
        if (!this.canAddressSiblings()) {
            return;
        }

        const relays = this.ownerRelaySet();

        if (relays.size === 0) {
            return;
        }

        await Promise.all([...relays].map((index) => this.forwardToRelay(index, { exceptConnectionId, frame, topic, type: "relay_frame" })));
    }

    /**
     * Forward a live grant the owner could not place on a local socket to every relay and return
     * the first answer that is not a 404. A connection id lives on exactly one DO, so at most one
     * relay applies it. The worker has already run `onSubscribe`; the relay repeats only the
     * socket ownership and grant checks.
     *
     * Resolves on the first non-404 answer, without waiting for the others, and each relay is
     * bounded by {@link RELAY_LIVE_CONTROL_TIMEOUT_MS}. A relay is recorded as a grant holder only
     * when it stored the grant (an OK answer), so a refused subscribe does not pull later publishes
     * to a relay that cannot deliver them.
     * ponytail: fans out to every relay on a miss; index connection id to relay if the cap grows.
     * @returns the holding relay's response, or `undefined` when no relay holds the socket
     */
    public forwardLiveControl(call: LiveSocketControlCall): Promise<Response | undefined> {
        if (!this.canAddressSiblings()) {
            return Promise.resolve(undefined);
        }

        // Every relay gets the same stamp, so a relay can order this call against a later one on the same subscription.
        const control: LiveSocketControlCall = { ...call, seq: this.nextRelaySeq() };

        // An unsubscribe can only find its socket on a relay that has held a grant, so it skips
        // the relays that never have. A subscribe fans out to every relay: it is how a first grant
        // reaches the relay that will hold it.
        // ponytail: a publish that lands while a relay's first subscribe is still in flight misses
        // that relay, since it is recorded as a holder only once its answer returns.
        let targets = control.action === "unsubscribe" ? new Set([...this.liveGrantRelaySet(), ...this.pendingSubscribeRelays.keys()]) : this.ownerRelaySet();

        // A re-auth runs for every socket every half window, so it goes to the relay its connection id names rather
        // than to all of them. A holder that is down or does not answer leaves the socket unrefreshed (the caller
        // answers 404 and the client reconnects it, else its own window closes it with 4005): asking the other relays
        // could not find a socket that lives on exactly one. An id naming no attached relay (a bare or forged one) fans out.
        const holder = control.action === "reauth" ? connectionIdRelay(control.connectionId) : undefined;

        if (holder !== undefined && targets.has(holder)) {
            targets = new Set([holder]);
        }

        if (targets.size === 0) {
            return Promise.resolve(undefined);
        }

        // The first non-404 answer names the holder. `Promise.any` settles on it without waiting for the other relays; a 404 rejects, so
        // the wait goes on, and only when every relay has refused to hold the socket does it settle as `undefined`.
        const legs = [...targets].map((index) => this.liveControlAnswer(index, control));

        return Promise.any(
            legs.map(async (leg) => {
                const response = await leg;

                if (response === undefined || response.status === 404) {
                    throw new Error("relay does not hold the socket");
                }

                return response;
            }),
        )
            .catch(() => undefined)
            .then((winner) => {
                // Only the winner's answer is read: release every other leg's body, now or when it lands.
                for (const leg of legs) {
                    releaseUnread(leg, winner);
                }

                return winner;
            });
    }

    /**
     * Hand a server-published live frame to the relays that have answered a grant with a non-404,
     * the only ones that can hold a grant to deliver to. Best-effort, like a whisper.
     * ponytail: the set only shrinks when a relay detaches, so a relay that once held a grant keeps
     * receiving publishes until then; per-grant tracking if that set is ever a measured cost.
     */
    public async forwardLiveFrame(topic: string, key: string, frame: string): Promise<void> {
        if (!this.canAddressSiblings()) {
            return;
        }

        const targets = this.liveGrantRelaySet();

        if (targets.size === 0) {
            return;
        }

        await Promise.all([...targets].map((index) => this.forwardToRelay(index, { frame, key, topic, type: "relay_live_frame" })));
    }

    /**
     * End `call.userId`'s live grants on every relay that may hold one, and add up how many ended. Unlike a published frame this is not
     * best-effort: one user can hold sockets on several relays, so it asks every candidate (not the first to answer) and rejects when any
     * does not answer, because a relay left out is a socket that keeps receiving. The revoke is idempotent, so the caller retries it.
     *
     * The candidates are the relays that answered a grant plus those with a subscribe still in flight: that subscribe may store its
     * grant after this call, and a revoke that skipped the relay would leave it standing.
     * @throws Error when a candidate relay is unreachable, answers an error, or misses {@link RELAY_LIVE_CONTROL_TIMEOUT_MS}
     * @returns the number of grants the relays ended
     */
    public async forwardLiveRevoke(call: LiveRevokeCall): Promise<number> {
        if (!this.canAddressSiblings()) {
            return 0;
        }

        const targets = new Set([...this.liveGrantRelaySet(), ...this.pendingSubscribeRelays.keys()]);
        const counts = await Promise.all(
            [...targets].map(async (index) => {
                let timer: ReturnType<typeof setTimeout> | undefined;
                const deadline = new Promise<undefined>((resolve) => {
                    timer = setTimeout(() => {
                        resolve(undefined);
                    }, RELAY_LIVE_CONTROL_TIMEOUT_MS);
                });

                try {
                    const answer = this.requestRelayMessage(relayName(this.roleId.ownerKey, index), { ...call, type: "relay_live_revoke" });
                    const response = await Promise.race([answer, deadline]);

                    // Past the deadline the answer is dropped unread; release its body whenever it lands.
                    if (response === undefined) {
                        releaseUnread(answer, undefined);
                    }

                    if (response?.ok !== true) {
                        await response?.body?.cancel().catch(() => undefined);

                        throw new Error(`relay ${String(index)} did not confirm the live revoke`);
                    }

                    const body = (await response.json()) as { revoked?: unknown };

                    return typeof body.revoked === "number" ? body.revoked : 0;
                } finally {
                    clearTimeout(timer);
                }
            }),
        );

        return counts.reduce((sum, count) => sum + count, 0);
    }

    public override async forwardDelta(delta: MutationDelta): Promise<void> {
        if (!this.canAddressSiblings()) {
            return;
        }

        const message: RelayDelta = { delta: encodeWire(delta), type: "relay_delta" };

        await Promise.all([...this.ownerRelaySet()].map((index) => this.forwardToRelay(index, message)));
    }

    public override async onFlush(
        changed: Set<string>,
        frameCursor: number,
        changedKeys?: ReadonlyMap<string, IndexKeyEntry[] | undefined>,
        bookmark?: string,
    ): Promise<void> {
        // An owner that cannot address a sibling has no relay to fan out to, and
        // every send below would resolve to `undefined` and drop. Checking here
        // keeps the whole tier — including the SQLite reads behind the relay set
        // and the shape registry — off the flush path of a single-DO shard,
        // which is the overwhelming majority of them.
        if (!this.canAddressSiblings()) {
            return;
        }

        await Promise.all([
            this.multicastShapePokes(changed, frameCursor),
            this.proxyShapePokes(changed, frameCursor),
            ...[...this.ownerRelaySet()].map((index) => this.sendChangedTables(index, changed, changedKeys, bookmark)),
        ]);
    }

    public override async resendOwedChanges(): Promise<boolean> {
        if (!this.canAddressSiblings()) {
            // Still unknown means reading it back failed, not that there is none: ask for another try rather than drop what is owed.
            return this.recorded === undefined;
        }

        await Promise.all(this.owedChanges.relays().map((index) => this.sendChangedTables(index, new Set())));

        return this.owesChanges();
    }

    public override owesChanges(): boolean {
        // Behind the same check as `onFlush`, which keeps a single-DO shard's flush off SQLite.
        return this.canAddressSiblings() && this.owedChanges.pending;
    }

    // eslint-disable-next-line class-methods-use-this -- role hook: an owner serves its own shape subscribers locally, never through a relay
    public override seedRelayShape(): Promise<"ok" | undefined | RelayedError> {
        return Promise.resolve(undefined);
    }

    // eslint-disable-next-line class-methods-use-this -- role hook: only a relay announces
    public override announce(): Promise<boolean> {
        return Promise.resolve(true);
    }

    // eslint-disable-next-line class-methods-use-this -- role hook: only a relay drains
    public override announceDrain(): Promise<void> {
        return Promise.resolve();
    }

    // eslint-disable-next-line class-methods-use-this -- role hook: an owner's own sockets register no relayed shapes, so there is nothing to release
    public override releaseRelayShapes(): Promise<void> {
        return Promise.resolve();
    }

    /**
     * How many relays the runtime should spread new connections across for this shard
     * (plan 075 Phase 2, hysteresis added in Phase 4). `0` keeps every connection on
     * the owner. The owner promotes once its live socket count reaches
     * `LUNORA_RELAY_THRESHOLD` (`tUp`), fanning to a fixed `LUNORA_RELAY_FAN` (capped
     * by `LUNORA_MAX_RELAYS`, the cost ceiling), and only collapses back to
     * owner-served once subscribers drain below `LUNORA_RELAY_COLLAPSE_THRESHOLD`
     * (`tDown`) — the band between the two holds the current state so a shard
     * hovering near the threshold can't flap. {@link clampPromotionThresholds}
     * guarantees a valid `tDown < tUp` band even under a misconfigured collapse
     * threshold. Advances the promotion latch, so it is not a pure read.
     */
    public override relayCount(): number {
        // A pending socket has not proved its credential, and a peer can open one freely, so it must not promote the owner.
        // Pending sockets exist only behind the bearer gate, so an ungated owner counts without reading any attachment.
        const sockets = this.host.getWebSockets();
        const subscribers = isBearerGated(this.host.env()) ? sockets.filter((ws) => this.isAdmitted(ws)).length : sockets.length;
        const tUp = envPositiveInt(this.host.env(), "LUNORA_RELAY_THRESHOLD", DEFAULT_PROMOTION_THRESHOLDS.tUp);
        const tDownRaw = envPositiveInt(this.host.env(), "LUNORA_RELAY_COLLAPSE_THRESHOLD", DEFAULT_PROMOTION_THRESHOLDS.tDown);

        this.promotionState = nextPromotionState(this.promotionState, subscribers, clampPromotionThresholds(tUp, tDownRaw));

        if (this.promotionState === "owned") {
            return 0;
        }

        const fan = envPositiveInt(this.host.env(), "LUNORA_RELAY_FAN", DEFAULT_RELAY_FAN);

        return Math.min(this.maxRelays(), Math.max(1, fan));
    }

    /**
     * The owner's relayed-shape frontier: the minimum over the cohort registry and
     * the per-socket proxies. See {@link RelayLink.minShapeCursor} for why a
     * retention sweep must consult it.
     */
    public override minShapeCursor(): number | undefined {
        const { cohort, proxies } = this.relayShapes();
        let floor: number | undefined;

        for (const entry of [...cohort.values(), ...proxies.values()]) {
            floor = floor === undefined ? entry.cursor : Math.min(floor, entry.cursor);
        }

        return floor;
    }

    /**
     * The RLS-uniform gate (plan 075 Phase 3, review-hardened): whether a reactive
     * shape may be relay-multicast — i.e. one delta is correct for **every**
     * subscriber. Fail-closed on four grounds — a static RLS read-policy guard, the
     * anonymous multicast identity as the probe base, two `Proxy`-backed probes that
     * yield a distinct value for ANY accessed claim (so any claim a `where` reads —
     * even a custom one outside `rls()` — diverges), and a wholesale-copy backstop.
     * Cached per `(name, args)`, whose uniformity is stable.
     */
    public override isShapeRelayUniform(name: string, args: Record<string, unknown>): boolean {
        const cacheKey = shapeRoutingKey(name, args);
        const cached = this.shapeUniformCache.get(cacheKey);

        if (cached !== undefined) {
            return cached;
        }

        const uniform = this.probeShapeRelayUniform(name, args);

        this.shapeUniformCache.set(cacheKey, uniform);

        return uniform;
    }

    /**
     * Drop the proxy registrations a relay socket held, in memory and durably.
     * `subId` scopes it to one subscription; absent covers the whole connection
     * (its socket closed). Cohort entries are untouched — one serves the entire
     * relay set, so no single socket may retire it.
     */
    protected override onShapeUnsubscribe(message: RelayShapeUnsubscribe): void {
        const { proxies } = this.relayShapes();
        const scoped = message.subId === undefined ? undefined : relayProxyKey(message.relayIndex, message.connectionId, message.subId);

        for (const [key, entry] of proxies) {
            if (entry.relayIndex !== message.relayIndex || entry.connectionId !== message.connectionId) {
                continue;
            }

            if (scoped === undefined || key === scoped) {
                proxies.delete(key);
            }
        }

        deleteRelayShapesForConnection(this.host.sql(), message.relayIndex, message.connectionId, message.subId);
    }

    protected override onAttach(index: number, seq: number | undefined): boolean {
        // An attach always applies: refusing one would strand a relay that has live sockets, which is the failure the sequence
        // exists to prevent. It only raises the mark a later, older detach is checked against.
        this.recordRelaySeq(index, seq);
        this.addRelayToSet(index);

        return true;
    }

    protected override onDetach(index: number, seq: number | undefined): boolean {
        if (!this.acceptRelaySeq(index, seq)) {
            return false;
        }

        this.removeRelayFromSet(index);

        return true;
    }

    // eslint-disable-next-line class-methods-use-this -- role hook: an owner is never an idle relay
    protected override refusesAsIdle(): boolean {
        return false;
    }

    protected override onLiveControl(control: LiveSocketControlCall): Promise<Response> {
        // An owner holds no relay's sockets, so a forwarded live control only reaches it by mistake; answer as the host does.
        return this.host.liveControl(control);
    }

    protected override async onWhisperFrame(message: RelayFrame): Promise<void> {
        // The owner re-distributes a relay-forwarded whisper to every OTHER relay, so
        // one whisper reaches the whole shard exactly once per socket.
        await Promise.all(
            [...this.ownerRelaySet()]
                .filter((index) => index !== message.originRelay)
                .map((index) => this.forwardToRelay(index, { frame: message.frame, topic: message.topic, type: "relay_frame" })),
        );
    }

    protected override async onQueryRun(message: RelayQueryRun): Promise<Response> {
        // A relay that runs a query has a subscriber, so it must hear about writes even when its attach was lost. Registered
        // before the run: a write that commits after the run read its rows then reaches the relay. A relay past a since-lowered
        // cap is still answered, but not added.
        if (message.relayIndex < this.maxRelays()) {
            // With the relay's sequence when its attach was not confirmed, so a detach still on its way from before cannot undo this.
            this.onAttach(message.relayIndex, message.seq);
        }

        return jsonRelayResponse(await this.host.relayQueryRun(message));
    }

    protected override onStreamOpen(message: RelayStreamOpen, signal: AbortSignal): Response {
        return this.host.relayStream(message, signal);
    }

    protected override onShapeSubscribe(message: RelayShapeSubscribe): RelayShapeSeed {
        return this.buildShapeSeedFrames(message);
    }

    // eslint-disable-next-line class-methods-use-this -- role hook: an owner doesn't receive multicast pokes (it sends them)
    protected override onShapePoke(): RelayPokeDelivery {
        return { delivered: 0, matched: 0 };
    }

    /**
     * Tell relay `index` which tables changed, together with any it is still owed. Sent to every relay, since only the relay knows
     * what its sockets read; it skips the queries the change cannot touch. A relay that does not confirm is owed the tables.
     */
    private async sendChangedTables(
        index: number,
        changed: ReadonlySet<string>,
        changedKeys?: ReadonlyMap<string, IndexKeyEntry[] | undefined>,
        bookmark?: string,
    ): Promise<void> {
        const owed = this.owedChanges.of(index);
        const bookmarks = [...new Set([...(bookmark === undefined ? [] : [bookmark]), ...[...owed.values()].flatMap((attempt) => attempt.bookmarks)])];
        const message: RelayTablesChanged = {
            ...(bookmarks.length === 0 ? {} : { bookmarks }),
            changed: [...new Set([...changed, ...owed.keys()])],
            // An owed table goes without its keys, so every query that reads it re-runs.
            keys: [...(changedKeys ?? [])].filter((entry): entry is [string, IndexKeyEntry[]] => entry[1] !== undefined && !owed.has(entry[0])),
            type: "relay_tables_changed",
        };
        const answer = await withRelayDeadline(this.requestDroppingIdle(index, message));

        if (answer?.response?.ok === true) {
            this.owedChanges.confirm(index, owed);
        } else if (answer?.dropped !== true && this.ownerRelaySet().has(index)) {
            this.owedChanges.fail(index, message.changed, bookmarks);
        }
    }

    /** The newest attach or detach sequence applied for relay `index`, or `undefined` before the first sequenced frame. */
    private relaySeqMark(index: number): number | undefined {
        if (this.relaySeqMarks.has(index)) {
            return this.relaySeqMarks.get(index);
        }

        this.ensureRelayTables();

        const [row] = this.host.sql().exec<{ seq: bigint | number }>("SELECT seq FROM __lunora_relay_seqs WHERE idx = ?", index).toArray();
        const mark = row === undefined ? undefined : Number(row.seq);

        this.relaySeqMarks.set(index, mark);

        return mark;
    }

    /** Raise relay `index`'s mark to `seq`, never lowering it. A frame without `seq` leaves it as it is. */
    private recordRelaySeq(index: number, seq: number | undefined): void {
        if (seq === undefined) {
            return;
        }

        const mark = this.relaySeqMark(index);

        if (mark === undefined || seq > mark) {
            this.host.sql().exec("INSERT OR REPLACE INTO __lunora_relay_seqs (idx, seq) VALUES (?, ?)", index, seq);
            this.relaySeqMarks.set(index, seq);
        }
    }

    /**
     * Whether a detach from relay `index` may apply. A detach older than the relay's newest applied frame is a late one (it answered after
     * the relay's next attach), so it is refused rather than unregister a relay that has live sockets. The mark is its own row, kept across
     * a detach, because the detach it guards against is the one that removes the relay's set row. A frame without `seq` always applies.
     */
    private acceptRelaySeq(index: number, seq: number | undefined): boolean {
        if (seq === undefined) {
            return true;
        }

        const mark = this.relaySeqMark(index);

        if (mark !== undefined && seq < mark) {
            return false;
        }

        this.recordRelaySeq(index, seq);

        return true;
    }

    /**
     * The shared owner-side poke pipeline: resolve `entry`'s shape under
     * `identity`, skip (`undefined`) when resolution failed / the shape is
     * global / its table didn't change / its membership diff over
     * `(entry.cursor, frameCursor]` is empty, and otherwise advance the
     * entry's cursor **synchronously** (before any await — see the callers'
     * interleaving guarantees) and return the wire-encoded poke.
     */
    private buildShapePoke(
        entry: CohortShapeEntry,
        identity: SubscriptionIdentity,
        changed: Set<string>,
        frameCursor: number,
        epoch: string | undefined,
    ): RelayShapePoke | undefined {
        // The seed already resolved this shape: when its table did not change, skip it without re-resolving.
        if (entry.table !== undefined && !changed.has(entry.table)) {
            return undefined;
        }

        let resolved: ResolvedShape | undefined;

        try {
            resolved = this.host.resolveShape(entry.name, entry.args, identity);
        } catch {
            return undefined;
        }

        if (resolved === undefined || resolved.global === true) {
            return undefined;
        }

        // Alias so the cursor advance and the remembered table mutate a local
        // binding, not the parameter (no-param-reassign) — same pattern as `createGeoBuilder`.
        const staged = entry;
        staged.table = resolved.table;

        if (!changed.has(resolved.table)) {
            return undefined;
        }

        const fromCursor = staged.cursor;
        const rowsPatch = this.host.buildShapeDiff(resolved, fromCursor, frameCursor);

        if (rowsPatch?.length === 0) {
            return undefined; // the shape's membership didn't change — leave the cursor put
        }

        staged.cursor = frameCursor;
        // Write the advance through to `__lunora_relay_shapes` on the same
        // synchronous step, so an owner evicted before the next flush rehydrates
        // this frontier rather than re-diffing from the bottom of the log. The
        // caller rewinds BOTH on a failed send ({@link OwnerRelay.rewindShapeCursor}).
        writeRelayShapeCursor(this.host.sql(), staged.key, frameCursor);

        return {
            // `args` wire-encoded for the same reason as `rowsPatch` below; the
            // relay decodes them at `handleControl` before the routing match.
            args: encodeWire(entry.args) as Record<string, unknown>,
            checkpoint: frameCursor,
            epoch,
            fromCursor,
            name: entry.name,
            // Wire-encode before the poke crosses the owner→relay `JSON.stringify`
            // hop (`requestRelayMessage`); the relay re-frames it with
            // `preEncoded` so a `bytes`/`bigint` shape column isn't dropped/truncated.
            // An undiffable range carries no rows: the receiving relay re-seeds each socket from the owner under that socket's
            // own identity, so no key outside a subscriber's scope is named on the multicast.
            rowsPatch: rowsPatch === undefined ? [] : encodeRowsPatch(rowsPatch),
            ...(rowsPatch === undefined ? { reseed: true } : {}),
            scope: shapeCheckpointScope(entry.name, entry.args, resolved),
            type: "relay_shape_poke",
        };
    }

    /**
     * Owner side (slice B.2): for every registered relay-uniform shape whose table
     * changed this flush, compute the membership diff ONCE over `(cohort cursor,
     * frameCursor]` and multicast the `rowsPatch` to every relay. Advances the cohort
     * cursor synchronously (before any await) so a seed interleaving during the
     * multicast registers at `frameCursor` and is skipped by this in-flight poke.
     *
     * The cohort cursor is per SHAPE, not per relay, so a delivery that fails to
     * ONE relay leaves that relay's sockets memoing a cursor no future poke's
     * `fromCursor` would ever equal again — a permanent, silent freeze on stale
     * rows. {@link OwnerRelay.multicastToRelays} therefore rewinds the shared
     * frontier when any leg failed, and the next write to that table re-sends
     * the whole range to everyone. Both constraints hold: the advance is still
     * synchronous for the interleaving seed, and the frontier still never
     * outruns what was actually delivered.
     */
    private async multicastShapePokes(changed: Set<string>, frameCursor: number): Promise<void> {
        const relays = this.ownerRelaySet();

        if (relays.size === 0) {
            return;
        }

        const { cohort } = this.relayShapes();

        if (cohort.size === 0) {
            return;
        }

        const epoch = this.host.currentCdcEpoch();
        const sends: Promise<void>[] = [];

        for (const entry of cohort.values()) {
            const poke = this.buildShapePoke(entry, RELAY_MULTICAST_IDENTITY, changed, frameCursor, epoch);

            if (!poke) {
                continue;
            }

            sends.push(this.multicastToRelays(relays, poke, entry));
        }

        await Promise.all(sends);
    }

    /**
     * POST one cohort poke to every relay, and rewind the shape's frontier if
     * ANY leg failed.
     *
     * A cross-DO POST is best-effort by design — `requestRelayMessage` swallows
     * a transient failure — which is fine for a whisper (an ephemeral frame) and
     * fatal for a poke (a durable position advanced past it). Rewinding turns a
     * failed leg into a re-send on the next write to that table instead of a
     * subscriber that never hears anything again. A relay that DID receive the
     * poke re-applies the reopened range harmlessly; see
     * {@link OwnerRelay.rewindShapeCursor}.
     *
     * The trade is deliberate: a relay that stays unreachable holds this shape's
     * frontier — and so the op-log retention floor — where it is, instead of
     * running ahead and silently stranding it. Nothing here evicts a relay for
     * being unresponsive (nothing ever did — only the relay itself detaches), so
     * a permanently dead relay makes the log grow and each diff widen. That is
     * a visible, measurable cost; the alternative was an invisible one.
     */
    private async multicastToRelays(relays: Set<number>, poke: RelayShapePoke, entry: CohortShapeEntry): Promise<void> {
        const legs = await Promise.all(
            [...relays].map(async (index) => {
                const { dropped, response } = await this.requestDroppingIdle(index, poke);

                // An idle relay holds no cohort socket, so the poke it refused is owed to nobody: no rewind.
                return dropped || response?.ok === true;
            }),
        );

        if (legs.includes(false)) {
            this.rewindShapeCursor(entry, poke.fromCursor);
        }
    }

    /**
     * Owner side (review MEDIUM-3): for every NON-uniform relay-shape proxy whose
     * table changed this flush, compute that one subscriber's diff over `(entry.cursor,
     * frameCursor]` UNDER ITS OWN forwarded identity (RLS-correct) and deliver a
     * `targetConnectionId`-addressed poke to just that socket's relay. Each entry
     * tracks its own cursor — the diffs are identity-specific, no cohort sharing —
     * and, exactly as for the cohort multicast, a POST that never landed rewinds
     * that cursor so the next write re-sends the range rather than stranding the
     * socket one delta behind forever.
     */
    private async proxyShapePokes(changed: Set<string>, frameCursor: number): Promise<void> {
        if (this.ownerRelaySet().size === 0) {
            return;
        }

        const { proxies } = this.relayShapes();

        if (proxies.size === 0) {
            return;
        }

        const epoch = this.host.currentCdcEpoch();
        const sends: Promise<void>[] = [];

        for (const entry of proxies.values()) {
            const poke = this.buildShapePoke(entry, entry.identity, changed, frameCursor, epoch);

            if (!poke) {
                continue;
            }

            sends.push(this.proxyToRelay(poke, entry));
        }

        await Promise.all(sends);
    }

    /** POST one per-socket proxy poke to its relay, rewinding the entry's cursor when the POST never landed (same reasoning as {@link OwnerRelay.multicastToRelays}). */
    private async proxyToRelay(poke: RelayShapePoke, entry: ProxyShapeEntry): Promise<void> {
        const { dropped, response } = await this.requestDroppingIdle(entry.relayIndex, {
            ...poke,
            targetConnectionId: entry.connectionId,
        });

        if (!dropped && response?.ok !== true) {
            this.rewindShapeCursor(entry, poke.fromCursor);
        }
    }

    /**
     * Serialize a shape's seed poke frames for a relay to deliver verbatim. Resolves
     * under the forwarded socket identity (so RLS applies exactly as for a local
     * subscribe), self-heals the relay set, registers the shape for live updates
     * (cohort multicast when uniform, per-socket proxy when not), and stamps the
     * relay's cohort memo at the registry FRONTIER (not the global cursor) so a late
     * joiner is never stranded. `lastMutationId` is omitted (relayed sockets are
     * owner-served for custom mutators).
     * @returns the serialized frames + the cohort-memo cursor, or an error
     */
    private buildShapeSeedFrames(request: RelayShapeSubscribe): RelayShapeSeed {
        const identity: SubscriptionIdentity = { identity: request.identity, userId: request.userId };

        let resolved: ResolvedShape | undefined;

        try {
            resolved = this.host.resolveShape(request.name, request.args, identity);
        } catch (error) {
            // eslint-disable-next-line no-secrets/no-secrets -- mirrors ShardDO's seedShapeSubscription local-path catch, not a credential
            // Mirrors `ShardDO.seedShapeSubscription`'s local-path catch: preserve a
            // structured error's real `code`/`message` (e.g. a cross-shard-join
            // guard), but redact an internal-coded or unrecognized throw instead of
            // relaying raw error text to the subscribing socket.
            const { body } = toErrorBody(error, {
                encodeData: encodeFrameErrorData,
                fallbackCode: "SHAPE_RESOLVE_FAILED",
                redactedMessage: "shape resolution failed",
            });

            // The detail rides the hop so a relayed subscriber gets what a local one does: the link `toErrorBody` resolved, custom ones included, and the `hint` and `why`.
            return { error: relayedError(body) };
        }

        if (resolved === undefined) {
            return { error: { code: "SHAPE_NOT_FOUND", message: `shape "${request.name}" not found or not permitted` } };
        }

        // A relay serves these itself. One that asks anyway must not be seeded from this shard's op-log, which has none of the rows.
        if (resolved.global === true) {
            return { error: { code: "RELAY_SHAPE_UNROUTABLE", message: `shape "${request.name}" reads a .global() table, which the relay serves itself` } };
        }

        // Self-heal the relay set from the seed itself: a relay that seeds a shape
        // provably has a subscriber, so register it (idempotent) — forwarding stays
        // robust to a dropped `relay_attach` (LOW-4).
        if (request.relayIndex !== undefined) {
            this.addRelayToSet(request.relayIndex);
        }

        const { baseCheckpoint, cursor, epoch, reset, rowsPatch } = this.host.computeOpLogShapeSeed(
            { args: request.args, name: request.name, sinceEpoch: request.sinceEpoch, sinceSeq: request.sinceSeq, sinceSig: request.sinceSig },
            resolved,
            { identity: request.identity, userId: request.userId },
        );

        // A UNIFORM shape joins the cohort multicast: the relay stamps the socket's
        // memo at the registry FRONTIER (entry.cursor), not the global cursor the
        // frames were computed at — the frontier only advances on a multicast poke, so
        // an unrelated-table write bumping the global cursor would otherwise leave a
        // joiner's memo past every future fromCursor (silent freeze, HIGH-2). Seeding
        // the full membership while memoing at the older frontier is correct because a
        // shape's membership is invariant between pokes. A NON-uniform shape registers
        // a per-socket proxy instead (MEDIUM-3). Either way the memo baseline is cohortCursor.
        let cohortCursor = cursor;

        const { cohort, proxies } = this.relayShapes();

        if (this.isShapeRelayUniform(request.name, request.args)) {
            const routingKey = shapeRoutingKey(request.name, request.args);
            let entry = cohort.get(routingKey);

            if (entry === undefined) {
                entry = { args: request.args, cursor, key: routingKey, name: request.name, table: resolved.table };
                cohort.set(routingKey, entry);
                // Register durably on the SEED path — once per cohort, not per
                // write — so the registry survives the owner eviction a
                // socket-less relay-mode owner is always one idle moment away
                // from. See `ctx-db-relay-shapes.ts`.
                writeRelayShape(this.host.sql(), entry);
            }

            cohortCursor = entry.cursor;
        } else if (request.relayIndex !== undefined && request.connectionId !== undefined) {
            const key = relayProxyKey(request.relayIndex, request.connectionId, request.subId);
            const proxy: ProxyShapeEntry = {
                args: request.args,
                connectionId: request.connectionId,
                cursor,
                identity,
                key,
                name: request.name,
                relayIndex: request.relayIndex,
                table: resolved.table,
            };

            proxies.set(key, proxy);
            // The forwarded identity rides along: without it a rehydrated proxy
            // could not compute the RLS-scoped diff this socket is owed, and
            // resolving it anonymously would be a cross-tenant leak rather than
            // a missing poke.
            writeRelayShape(this.host.sql(), proxy);
        } else {
            // A non-uniform shape is routed per socket, and BOTH halves of that
            // route are needed: the relay slot to address, and the connection to
            // target inside it. `connectionId` is optional on the attachment, so
            // this is reachable. Falling through would register nothing while
            // still returning seed frames — the subscriber would render an
            // initial snapshot and then never be poked again, for the life of the
            // socket, with nothing logged. Refuse the seed instead so the
            // `shape_subscribe` reply carries the failure.
            return {
                error: {
                    code: "RELAY_SHAPE_UNROUTABLE",
                    message: `shape ${request.name} is per-socket on a relay, but the subscribe carries no ${request.relayIndex === undefined ? "relay index" : "connection id"}`,
                },
            };
        }

        // `reset` rides on the part, not the meta: this is the relay's copy of
        // the local op-log seed, and without the flag a re-seed that could not
        // resume would be spliced onto whatever rows the client still held —
        // a full seed emits only inserts, so nothing it kept would ever leave.
        // Stamped at `cohortCursor`, NOT at the `cursor` the frames were computed
        // at: the client records the seed's checkpoint as its base, the relay
        // records `cohortCursor` as the socket's memo, and the next multicast
        // poke stamps that memo as its `baseCheckpoint`. Reporting the two at
        // different points made every joiner to an already-lagging cohort fail
        // its own base check on the first poke and re-seed. Under-reporting is
        // the safe direction: the first poke then re-sends the ops in
        // `(cohortCursor, cursor]`, which the seed already carried, and row ops
        // are idempotent by id.
        const checkpointSig = signCheckpointFor(
            this.host.shapeCheckpointKey(),
            { identity: request.identity, userId: request.userId },
            shapeCheckpointScope(request.name, request.args, resolved),
            cohortCursor,
            epoch,
        );
        const frames = buildPokeFrames([{ checkpointSig, reset, rowsPatch, shapeId: request.subId }], {
            baseCheckpoint,
            checkpoint: cohortCursor,
            epoch,
            lastMutationId: undefined,
            pokeId: this.host.nextPokeId(),
        });

        return { cursor: cohortCursor, epoch, frames };
    }

    /** Ensure the reserved owner-side relay tables exist (both auto-hidden from the data browser by the `__lunora` prefix). Idempotent, and independent of `runShardMigrations` so the control channel never depends on migration ordering. */
    private ensureRelayTables(): void {
        if (this.relayTablesReady) {
            return;
        }

        this.relayTablesReady = true;
        this.host.sql().exec("CREATE TABLE IF NOT EXISTS __lunora_relays (idx INTEGER PRIMARY KEY)");
        this.host.sql().exec("CREATE TABLE IF NOT EXISTS __lunora_relay_grants (idx INTEGER PRIMARY KEY)");
        this.host.sql().exec("CREATE TABLE IF NOT EXISTS __lunora_relay_seqs (idx INTEGER PRIMARY KEY, seq INTEGER NOT NULL)");
        migrateRelayShapes(this.host.sql());
    }

    /**
     * The owner's shape registry, hydrated once per wake from
     * `__lunora_relay_shapes`.
     *
     * It is read back from SQLite because an owner in relay mode holds NO
     * sockets of its own — every subscriber sits on a relay — so nothing keeps
     * it resident and it is evicted freely between writes. An in-memory-only
     * registry came back EMPTY from that eviction, which the multicast reads as
     * "nothing to fan out": every relayed subscriber then goes silent for every
     * subsequent write, with no error and no retry, until each client happens to
     * reconnect. Rehydrating restores the cohort frontiers and the per-socket
     * proxies (identity included) exactly as they stood.
     *
     * Costs one `SELECT` per owner wake, and only on a shard that has relays
     * attached — the flush-path callers check the (already cached) relay set
     * first.
     */
    private relayShapes(): { cohort: Map<string, CohortShapeEntry>; proxies: Map<string, ProxyShapeEntry> } {
        const cached = this.registryCache;

        if (cached !== undefined) {
            return cached;
        }

        this.ensureRelayTables();

        const hydrated = { cohort: new Map<string, CohortShapeEntry>(), proxies: new Map<string, ProxyShapeEntry>() };

        for (const row of readRelayShapes(this.host.sql())) {
            if (row.relayIndex === undefined || row.connectionId === undefined) {
                // A cohort row is multicast without a per-socket check, so it must still pass the gate: one written by a
                // build whose gate admitted a shape this build routes per socket would keep sending every relayed
                // socket the anonymous resolve's rows. Dropping it is safe; a socket that subscribes again registers
                // the way this build decides.
                if (!this.isShapeRelayUniform(row.name, row.args)) {
                    deleteRelayShape(this.host.sql(), row.key);
                    continue;
                }

                hydrated.cohort.set(row.key, { args: row.args, cursor: row.cursor, key: row.key, name: row.name });
            } else {
                hydrated.proxies.set(row.key, {
                    args: row.args,
                    connectionId: row.connectionId,
                    cursor: row.cursor,
                    identity: row.identity ?? {},
                    key: row.key,
                    name: row.name,
                    relayIndex: row.relayIndex,
                });
            }
        }

        this.registryCache = hydrated;

        return hydrated;
    }

    /**
     * Put an entry's cursor back to `fromCursor` after a delivery that never
     * landed — in memory and in the table together, the other half of the
     * synchronous advance in {@link OwnerRelay.buildShapePoke}.
     *
     * Re-opening that range is safe because a shape diff is not a log replay:
     * `buildShapeDiff` ships each changed key's CURRENT membership and CURRENT
     * value, so a wider `(fromCursor, toCursor]` is the same answer plus
     * redundant keys. That is what lets ONE relay's failure be repaired without
     * corrupting the relays that did receive the poke — they simply re-apply
     * rows they already hold (see the delivery gate in
     * {@link RelayMember.deliverShapePoke}, which admits a memo at or after
     * `fromCursor` for exactly this reason).
     *
     * `Math.min` semantics — a rewind may only ever pull the frontier DOWN. The
     * retention floor is derived from it, and a floor that moves up past an
     * undelivered range is how the log gets trimmed out from under the diff that
     * still has to read it.
     */
    private rewindShapeCursor(entry: CohortShapeEntry, fromCursor: number): void {
        // Alias so the rewind mutates a local binding, not the parameter
        // (no-param-reassign) — same pattern as `buildShapePoke`.
        const staged = entry;

        if (staged.cursor <= fromCursor) {
            return;
        }

        staged.cursor = fromCursor;
        writeRelayShapeCursor(this.host.sql(), staged.key, fromCursor);
    }

    /** The owner's active relay indices, hydrated once from `__lunora_relays` and cached for the synchronous forward path. */
    private ownerRelaySet(): Set<number> {
        if (this.relaySetCache === undefined) {
            this.ensureRelayTables();
            const rows = this.host.sql().exec<{ idx: bigint | number }>("SELECT idx FROM __lunora_relays").toArray();

            this.relaySetCache = new Set(rows.map((row) => Number(row.idx)));
        }

        return this.relaySetCache;
    }

    /**
     * The relays that have answered a forwarded grant with a non-404, so they may hold a live socket.
     * Hydrated from `__lunora_relay_grants` like {@link OwnerRelay.ownerRelaySet}: an owner that
     * hibernates would otherwise forget which relays hold grants and drop their live events.
     */
    private liveGrantRelaySet(): Set<number> {
        if (this.liveGrantRelayCache === undefined) {
            this.ensureRelayTables();
            const rows = this.host.sql().exec<{ idx: bigint | number }>("SELECT idx FROM __lunora_relay_grants").toArray();

            this.liveGrantRelayCache = new Set(rows.map((row) => Number(row.idx)));
        }

        return this.liveGrantRelayCache;
    }

    /** Record that relay `index` answered a grant, so live publishes reach it (idempotent, durable). */
    private recordLiveGrantRelay(index: number): void {
        const set = this.liveGrantRelaySet();

        if (!set.has(index)) {
            this.host.sql().exec("INSERT OR IGNORE INTO __lunora_relay_grants (idx) VALUES (?)", index);
            set.add(index);
        }
    }

    /** Record a relay as active (idempotent), persisting it so the set survives the owner's hibernation. */
    private addRelayToSet(index: number): void {
        this.ensureRelayTables();
        this.host.sql().exec("INSERT OR IGNORE INTO __lunora_relays (idx) VALUES (?)", index);
        this.ownerRelaySet().add(index);
    }

    /**
     * Forward a whisper, live frame or delta to relay `index`. A relay that answers it is idle (no sockets left) is dropped from the set: a
     * late or out-of-sequence attach can leave such a relay registered, and nothing else would ever remove it.
     */
    private async forwardToRelay(index: number, message: RelayDelta | RelayFrame | RelayLiveFrame): Promise<void> {
        await this.requestDroppingIdle(index, message);
    }

    /**
     * POST `message` to relay `index`, dropping the relay from the set when it answers as idle. An attach that lands while the request is
     * in flight raises the relay's mark: its idle answer is then stale, and dropping it would unregister a relay that has a socket again.
     * @returns the relay's response, and whether it was dropped as idle
     */
    private async requestDroppingIdle(index: number, message: OwnerRelayFrame): Promise<{ dropped: boolean; response: Response | undefined }> {
        const markBefore = this.relaySeqMark(index);
        const response = await this.requestRelayMessage(relayName(this.roleId.ownerKey, index), message);

        if (response?.status !== RELAY_IDLE_STATUS || this.relaySeqMark(index) !== markBefore) {
            return { dropped: false, response };
        }

        this.removeRelayFromSet(index);

        return { dropped: true, response };
    }

    /**
     * Drop a drained relay from the set and prune its dead per-socket proxy
     * entries; on full drain, clear the (now dead) registry + uniform cache to
     * bound growth. Every prune goes through to `__lunora_relay_shapes` as well
     * — this detach is the ONLY reclamation those rows get, and a row that
     * outlives its subscriber pins the op-log retention floor at its cursor for
     * as long as it survives.
     */
    private removeRelayFromSet(index: number): void {
        this.ensureRelayTables();
        this.host.sql().exec("DELETE FROM __lunora_relays WHERE idx = ?", index);
        const set = this.ownerRelaySet();
        set.delete(index);
        this.owedChanges.forget(index);

        // A detached relay has no sockets left, so it holds no grant either.
        this.host.sql().exec("DELETE FROM __lunora_relay_grants WHERE idx = ?", index);
        this.liveGrantRelaySet().delete(index);

        const { cohort, proxies } = this.relayShapes();

        for (const [key, entry] of proxies) {
            if (entry.relayIndex === index) {
                proxies.delete(key);
            }
        }

        deleteRelayShapesForRelay(this.host.sql(), index);

        if (set.size === 0) {
            cohort.clear();
            this.shapeUniformCache.clear();
            deleteAllRelayShapes(this.host.sql());
        }
    }

    /**
     * The one-shot computation behind {@link OwnerRelay.isShapeRelayUniform}, made
     * sound against the cross-identity row-leak (review). Resolves under the anonymous
     * multicast identity (the base) plus two `Proxy`-backed identities that return a
     * distinct value for ANY accessed claim, requires all to agree on table + where +
     * columns, rejects any table with an RLS read policy or ANY masked column
     * defined (even if unprojected — see {@link OwnerRelay.tableHasAnyMask}), and
     * fails closed if the claims are enumerated (a wholesale copy the proxy can't
     * differentiate).
     *
     * Every per-subscriber input a shape's `where` can read must be varied across
     * the probes, or the gate answers "uniform" for a shape that is not. `ip` is
     * one: it reaches `where` as `ctx.ip` through {@link SubscriptionIdentity},
     * so the two populated probes carry distinct addresses as well as distinct
     * claims. Adding a field to that interface means adding it here.
     */
    private probeShapeRelayUniform(name: string, args: Record<string, unknown>): boolean {
        let base: ResolvedShape | undefined;

        // Output equality cannot prove a shape ignores the caller: a `where` that
        // narrows only for particular callers (a denylist, a literal claim check)
        // resolves identically for the anonymous probe and two synthetic users. A
        // shape whose resolve READS the caller is never uniform, whatever it returns.
        const callerRead = { value: false };
        const noteRead = (): void => {
            callerRead.value = true;
        };
        const anonymous: SubscriptionIdentity = { ...RELAY_MULTICAST_IDENTITY, onCallerRead: noteRead };

        try {
            base = this.host.resolveShape(name, args, anonymous);
        } catch {
            return false;
        }

        if (base === undefined || base.global === true) {
            return false;
        }

        if (this.host.rlsMetadata().policies.some((policy) => policy.on === "read" && policy.table === base.table)) {
            return false;
        }

        if (this.tableHasAnyMask(base.table)) {
            return false;
        }

        // `stableWireKey`, not `stableStringify`: a shape `where` predicate can
        // carry a wire-typed literal (a `bigint` arg folded into the predicate),
        // which must compare deterministically rather than throw mid-probe.
        const baseWhere = stableWireKey(base.effectiveWhere);
        const baseColumns = stableWireKey(base.columns);

        const enumerated = { value: false };
        const populate = (side: string): SubscriptionIdentity => {
            // Type-correct values for common collection claims so an array op doesn't
            // throw and over-reject; a distinct string sentinel for every other key.
            const backing: Record<string, unknown> = { groups: [`grp_${side}`], roles: [side], sub: `__lunora_probe_${side}__` };
            const claims = new Proxy(backing, {
                get: (target, key) => {
                    if (typeof key === "symbol" || key in target) {
                        return Reflect.get(target, key) as unknown;
                    }

                    return `${side}:${key}`;
                },
                getOwnPropertyDescriptor: (target, key) => {
                    enumerated.value = true;

                    return Reflect.getOwnPropertyDescriptor(target, key);
                },
                has: (target, key) => (typeof key === "symbol" ? Reflect.has(target, key) : true),
                ownKeys: (target) => {
                    enumerated.value = true;

                    return Reflect.ownKeys(target);
                },
            });

            // `ip` varies across the probes for the same reason the claims do: it
            // is a per-subscriber value the shape's `where` can read through
            // `ctx.ip`, so a shape keyed on it must resolve DIFFERENTLY here and
            // fall back to the per-socket proxy path. Left undefined, an ip-keyed
            // shape would read uniform and every socket in the cohort would get
            // the membership computed for nobody's address.
            return { identity: claims, ip: `__lunora_probe_${side}__`, onCallerRead: noteRead, userId: `__lunora_probe_${side}__` };
        };

        const matches = [anonymous, populate("a"), populate("b")].every((probe) => {
            let resolved: ResolvedShape | undefined;

            try {
                resolved = this.host.resolveShape(name, args, probe);
            } catch {
                return false;
            }

            return (
                resolved !== undefined &&
                resolved.global !== true &&
                resolved.table === base.table &&
                stableWireKey(resolved.effectiveWhere) === baseWhere &&
                stableWireKey(resolved.columns) === baseColumns
            );
        });

        return matches && !enumerated.value && !callerRead.value;
    }

    /**
     * Whether `table` has ANY masked column defined (L7). Deliberately conservative:
     * we disqualify a shape from relay-multicast if its table declares any mask at
     * all, even when the current query doesn't project the masked column. A masked
     * value is identity-dependent, and keying uniformity off the *projected* set
     * meant a later column addition (or a `select` change) could silently widen a
     * cohort to include an identity-dependent value. Refusing on any table-level
     * mask removes that footgun; the cost is a few extra shapes falling back to the
     * per-identity path, which is always correct.
     */
    private tableHasAnyMask(table: string): boolean {
        return this.host.maskMetadata().columns.some((entry) => entry.table === table);
    }

    /**
     * One relay's answer to a forwarded live control call: `undefined` when the relay did not answer within
     * {@link RELAY_LIVE_CONTROL_TIMEOUT_MS}. An OK answer means the relay stored the grant, so it is recorded as a grant holder here.
     */
    private async liveControlAnswer(index: number, control: LiveSocketControlCall): Promise<Response | undefined> {
        // The relay keeps working past the deadline and may store the grant after it. Recording on the request itself, not on the
        // race below, means that late OK still makes the relay a holder, so later publishes and unsubscribes reach it.
        const subscribing = control.action === "subscribe";

        if (subscribing) {
            this.pendingSubscribeRelays.set(index, (this.pendingSubscribeRelays.get(index) ?? 0) + 1);
        }

        const answer = this.requestRelayMessage(relayName(this.roleId.ownerKey, index), { control, type: "relay_live_control" })
            .then((response) => {
                // Only a subscribe stores a grant: an OK unsubscribe is no proof the relay holds one. No answer at all is an
                // unknown outcome, not a refusal: the relay may have stored the grant and lost only its reply, so it stays a
                // holder candidate, or a revoke would report success without ever asking the relay that still serves the user.
                // A connection id names the relay that holds its socket, and a relay that detached meanwhile holds none: neither
                // can have stored this grant, so recording it would only make later revokes wait on a relay with nothing to end.
                const namedHolder = connectionIdRelay(control.connectionId);
                const mayHold = (namedHolder === undefined || namedHolder === index) && this.ownerRelaySet().has(index);

                if (subscribing && (response?.ok === true || (response === undefined && mayHold))) {
                    this.recordLiveGrantRelay(index);
                }

                return response;
            })
            .finally(() => {
                if (!subscribing) {
                    return;
                }

                const left = (this.pendingSubscribeRelays.get(index) ?? 1) - 1;

                if (left === 0) {
                    this.pendingSubscribeRelays.delete(index);
                } else {
                    this.pendingSubscribeRelays.set(index, left);
                }
            });

        let timer: ReturnType<typeof setTimeout> | undefined;
        const deadline = new Promise<undefined>((resolve) => {
            timer = setTimeout(() => {
                resolve(undefined);
            }, RELAY_LIVE_CONTROL_TIMEOUT_MS);
        });

        return Promise.race([answer, deadline])
            .then((response) => {
                // Past the deadline the answer is dropped unread; release its body whenever it lands.
                if (response === undefined) {
                    releaseUnread(answer, undefined);
                }

                return response;
            })
            .finally(() => {
                clearTimeout(timer);
            });
    }
}

/**
 * A RELAY DO's collaborator (plan 075). A relay holds no op-log, so it seeds its
 * sockets' shard-local shapes THROUGH the owner and delivers the owner's multicast/proxy
 * pokes. Its state (per-socket cohort memos + the announce latch) is relay-only.
 */
class RelayMember extends RelayLink {
    /** `true` once this relay has announced itself to its owner this wake, so a hot socket churn doesn't re-attach on every subscribe. */
    private relayAnnounced = false;

    /**
     * The newest live control sequence applied per connection and subscription, keyed by both and kept oldest first, so expired records
     * are pruned from the front; see {@link RelayMember.onLiveControl}.
     */
    private readonly liveControlSeqs = new Map<string, { appliedAt: number; seq: number }>();

    /** The attach to the owner while one is in flight, so concurrent announces share it. */
    private pendingAnnounce: Promise<boolean> | undefined;

    /**
     * Bumped by every drain. An attach records the generation it started in and sets the latch only if it is still current:
     * a drain detaches the relay from the owner, so an attach that answers after it must not mark the relay announced.
     */
    private announceGeneration = 0;

    /**
     * The detach a drain sent, while the owner has not yet answered it. A later attach waits for it, so the owner never applies a
     * detach after the attach that followed it and drops a relay that has live sockets again.
     */
    private pendingDetach: Promise<void> | undefined;

    /**
     * Every socket's cohort memos on this relay, `connectionId → subId → memo`:
     * an in-memory CACHE over `__lunora_relay_memos`, hydrated by
     * {@link RelayMember.relayMemos} on first use and undefined until then.
     *
     * Per WAKE rather than per socket. The whole reason the table exists is that
     * an evicted relay is the steady state, and a relay only exists past the
     * promotion threshold — so a lazy `WHERE connection_id = ?` per socket meant
     * thousands of reads inside one poke handler. See
     * {@link readRelayMemos} for why one unfiltered scan is the cheaper answer,
     * and `ctx-db-relay-memos.ts` for what the rows are for.
     */
    private relayMemoCache: Map<string, Map<string, RelayShapeMemo>> | undefined;

    /**
     * Serialises a CONNECTION's shape control frames to the owner, so the owner
     * sees that connection's frames in the order the client sent them.
     *
     * `releaseRelayShapes` runs under `waitUntil` (the unsubscribe handler must
     * not block on a cross-DO POST) while `seedRelayShape` is awaited by the
     * `shape_subscribe` handler — two independent posts, arriving in whichever
     * order the network settles on. Both address the same
     * `relayIndex:connectionId:subId` proxy key, and `onShapeUnsubscribe`
     * deletes by that key with no version check, so an unsubscribe that lands
     * AFTER the resubscribe it preceded removes the replacement registration.
     * The socket then keeps its subscription and simply stops being poked, for
     * the life of that subscription, with nothing logged on either side.
     *
     * Keyed by `connectionId`, NOT one chain per relay. The hazard is the proxy
     * key, which is per connection; the queue is scoped to match it. A relay
     * only exists past the promotion threshold, so one chain for the whole
     * member would serialise thousands of sockets behind each other — every
     * seed is a cross-DO round trip with no timeout, `shape_subscribe` awaits
     * it, and `webSocketClose` awaits the release, so on a relay wake or a mass
     * disconnect the last socket would wait N x RTT and one stalled owner POST
     * would stall every subsequent subscribe and close on that relay.
     * `subId` is NOT part of the key: `releaseRelayShapes(ws)` on socket close
     * omits it and has to order against every subId of that connection.
     *
     * A queue rather than a registration incarnation on the frames: the owner's
     * proxy entries are durable, so an incarnation has to be persisted, matched
     * and reclaimed on both planes to fix an ordering problem the sender can
     * just not create.
     */
    private readonly shapeControl = new KeyedQueue();

    /** Serialises a connection's connect and disconnect, so the owner never runs a disconnect hook before the connect it ends. */
    private readonly lifecycleControl = new KeyedQueue();

    private readonly queries = new RelayQueryBatcher(async (batch) => {
        // Attached first, and in sequence with any detach still in flight, so the owner announces the writes that follow the run.
        const attached = await this.announce();

        return withRelayDeadline(
            this.requestOwnerJson<RelayQueryReply>({
                ...batch,
                relayIndex: this.roleId.relayIndex as number,
                ...(attached ? {} : { seq: this.nextRelaySeq() }),
                type: "relay_query_run",
            }),
            RELAY_QUERY_TIMEOUT_MS,
        );
    });

    public constructor(host: RelayHost, ownerKey: string, relayIndex: number) {
        super(host, { ownerKey, relayIndex });
    }

    public override async forwardWhisper(topic: string, frame: string): Promise<void> {
        if (!this.canAddressSiblings()) {
            return;
        }

        // A relay sends the frame UP to its owner, stamped with its own index so the
        // owner won't echo it back.
        await this.postRelayMessage(this.roleId.ownerKey, { frame, originRelay: this.roleId.relayIndex, topic, type: "relay_frame" });
    }

    /**
     * Record the binding the current request named. Called on every upgrade, since a relay evicted before its first owner call would
     * otherwise be woken by its sockets' frames without knowing where its owner is.
     */
    public rememberBinding(): void {
        this.bindingName();
    }

    /**
     * Forward one room event to the owner, which runs the room handler. Resolves
     * `false` when the owner refuses it or cannot be reached, so the relay refuses
     * the event too rather than run a room it has no state for.
     */
    public async forwardRoomEvent(event: Omit<RelayRoomEvent, "relayIndex" | "type">): Promise<boolean> {
        const verdict = await this.requestOwnerJson<RelayRoomVerdict>({ ...event, relayIndex: this.roleId.relayIndex as number, type: "relay_room_event" });

        return verdict?.admitted ?? false;
    }

    /**
     * Have the owner run the app's connect or disconnect hooks for `socket`: they read and write rows only the owner holds.
     * @returns `false` when the owner did not confirm, in which case the hooks may not have run
     */
    public async forwardLifecycle(event: "connect" | "disconnect", socket: RelayedSocket): Promise<boolean> {
        const response = await withRelayDeadline(
            this.lifecycleControl.run(socket.connectionId, async () =>
                this.requestRelayMessage(this.roleId.ownerKey, { event, socket, type: "relay_lifecycle" }),
            ),
        );

        return response?.ok === true;
    }

    /** The app's `onWhisper` verdict for `socket`, from the owner; `undefined` when the owner did not answer. */
    public async forwardWhisperAuthorize(socket: RelayedSocket, topic: string, action: "send" | "subscribe"): Promise<boolean | undefined> {
        const verdict = await withRelayDeadline(this.requestOwnerJson<RelayRoomVerdict>({ action, socket, topic, type: "relay_whisper_authorize" }));

        return verdict?.admitted;
    }

    /** Run a live query on the owner for one of this relay's sockets; see {@link RelayQueryBatcher}. */
    public runQuery(functionPath: string, request: RelayQueryRequest, bookmark?: string): Promise<RelayedRun> {
        return this.queries.run(functionPath, request, bookmark);
    }

    /**
     * Run a stream on the owner for `ws` and deliver its frames, until it ends or `controller` aborts; see {@link pumpRelayStream}.
     * @returns `false` when the owner did not answer, or went away and the stream cannot be continued; the client has not been told
     */
    public runStream(ws: ShardSocketLike, request: Omit<RelayStreamOpen, "type">, controller: AbortController): Promise<boolean> {
        return pumpRelayStream({
            controller,
            dropIfLapsed: () => this.host.dropIfLapsed(ws),
            open: async (message) => {
                const pending = this.requestRelayMessage(this.roleId.ownerKey, message);
                // The owner answers before it runs anything, so only the start of the body is bounded, never the stream.
                const response = await withRelayDeadline(pending, RELAY_QUERY_TIMEOUT_MS);
                const body = response?.ok === true && !controller.signal.aborted ? response.body : undefined;

                if (!body) {
                    // An answer nobody reads, now or past the deadline, would keep the stream running on the owner.
                    releaseUnread(pending, undefined);
                }

                return body ?? undefined;
            },
            request: { ...request, type: "relay_stream_open" },
            ws,
        });
    }

    // eslint-disable-next-line class-methods-use-this -- role hook: only an owner broadcasts deltas
    public override forwardDelta(): Promise<void> {
        return Promise.resolve();
    }

    // eslint-disable-next-line class-methods-use-this -- role hook: only an owner announces changed tables
    public override resendOwedChanges(): Promise<boolean> {
        return Promise.resolve(false);
    }

    // eslint-disable-next-line class-methods-use-this -- role hook: only an owner announces changed tables
    public override owesChanges(): boolean {
        return false;
    }

    // eslint-disable-next-line class-methods-use-this -- role hook: a relay receives no writes, so it never flushes its own CDC
    public override onFlush(): Promise<void> {
        return Promise.resolve();
    }

    /**
     * Seed a shape held by a socket on this relay by forwarding the request to the
     * owner: the owner resolves under this socket's verified identity and computes the
     * seed frames, which the relay delivers verbatim. Returns a structured error
     * (surfaced as a `shape_subscribe` error) when the owner can't be reached.
     */
    public override async seedRelayShape(
        ws: ShardSocketLike,
        subId: string,
        shape: ShapeSubscriptionQuery,
        identity: SubscriptionIdentity,
    ): Promise<"ok" | RelayedError> {
        if (!this.canAddressSiblings()) {
            return { code: "RELAY_MISCONFIGURED", message: "relay cannot address its owner" };
        }

        const { connectionId } = this.host.readAttachment(ws);
        const request: RelayShapeSubscribe = {
            // Wire-encode before the relay->owner `JSON.stringify` hop: the shard
            // decoded these args at its `shape_subscribe` entry point, so a
            // `bigint`/`Date`/bytes arg would otherwise throw (or corrupt) here.
            args: encodeWire(shape.args ?? {}) as Record<string, unknown>,
            connectionId,
            identity: identity.identity,
            name: shape.name,
            relayIndex: this.roleId.relayIndex,
            sinceEpoch: shape.sinceEpoch,
            sinceSeq: shape.sinceSeq,
            sinceSig: shape.sinceSig,
            subId,
            type: "relay_shape_subscribe",
            userId: identity.userId,
        };

        // `announce()` is INSIDE the queued slot, not before it. On the first
        // subscribe of a relay wake it is a real cross-DO fetch, and an
        // unsubscribe delivered while it was in flight used to take the slot
        // ahead of the subscribe it followed — inverting the pair and leaking
        // the owner's proxy registration until the relay detached.
        const response = await this.shapeControl.run(connectionId, async () => {
            // Announce so the owner adds this relay to the set it multicasts deltas to.
            await this.announce();

            return this.requestRelayMessage(this.roleId.ownerKey, request);
        });

        if (response === undefined) {
            return { code: "RELAY_SEED_FAILED", message: "owner did not answer the shape seed" };
        }

        let seed: RelayShapeSeed;

        try {
            // `json()` is `any`; assert to the wire shape the same way
            // `handleControl` does for inbound frames. Safe to assert rather
            // than validate because every field of `RelayShapeSeed` is optional
            // and the checks below treat a missing one as a seed failure.
            seed = (await response.json()) as RelayShapeSeed;
        } catch {
            return { code: "RELAY_SEED_FAILED", message: "malformed shape seed from owner" };
        }

        if (seed.error !== undefined) {
            return seed.error;
        }

        if (seed.frames === undefined) {
            return { code: "RELAY_SEED_FAILED", message: "owner returned no shape frames" };
        }

        await awaitWsDrain(ws);

        // The owner round trip and the drain both yield; a socket whose credential or window lapsed meanwhile is closed
        // by the host and is owed none of these rows.
        if (this.host.dropIfLapsed(ws)) {
            return { code: "IDENTITY_STALE", message: "the socket lapsed before its shape seed was delivered" };
        }

        for (const frame of seed.frames) {
            trySendFrame(ws, frame);
        }

        // Stamp this socket's cohort memo at the owner's returned frontier so the next
        // multicast poke lands exactly once (HIGH-2 / LOW-6).
        this.recordRelayShapeMemo(ws, subId, seed.cursor ?? 0, seed.epoch);

        return "ok";
    }

    /**
     * A relay announces itself to its owner (once per wake) on its first subscriber, retrying on a failed attach so a dropped frame can't strand its sockets (LOW-4).
     * A burst of callers shares the one attach in flight, so none of them is told the relay is registered before the owner has answered.
     * @returns `false` when the attach failed; the relay then stays unannounced, and the next call attaches again
     */
    public override announce(): Promise<boolean> {
        if (this.relayAnnounced || !this.canAddressSiblings()) {
            return Promise.resolve(true);
        }

        if (this.pendingAnnounce === undefined) {
            const generation = this.announceGeneration;

            this.pendingAnnounce = (this.pendingDetach ?? Promise.resolve())
                .then(async () =>
                    withRelayDeadline(
                        this.requestRelayMessage(this.roleId.ownerKey, {
                            relayIndex: this.roleId.relayIndex as number,
                            seq: this.nextRelaySeq(),
                            type: "relay_attach",
                        }),
                    ),
                )
                .then((response) => {
                    const attached = response?.ok === true;

                    if (generation === this.announceGeneration) {
                        this.relayAnnounced = attached;
                    }

                    return attached;
                })
                .finally(() => {
                    if (generation === this.announceGeneration) {
                        this.pendingAnnounce = undefined;
                    }
                });
        }

        return this.pendingAnnounce;
    }

    /**
     * Once this relay loses its last socket (the `closing` one excluded), clear
     * the cohort memos it no longer has a reader for, detach from the owner and
     * re-arm the announce latch for a future subscriber.
     *
     * The memo sweep is the backstop for the closes that reclaim nothing:
     * `releaseRelayShapes` is driven from `webSocketClose`, which the runtime
     * does not dispatch for a SERVER-initiated close, so an expired-credential
     * drop (`dropExpiredCredentialSocket`'s `ws.close(4001)`) leaves that
     * connection's rows behind with nothing else to ever remove them. Last-socket
     * is the only moment every remaining row is provably dead, and it is a
     * whole-table delete rather than a staleness heuristic for that reason.
     *
     * Local storage, so it runs BEFORE the sibling-addressing bail-out: a relay
     * that cannot reach its owner still owns its own table.
     */
    public override async announceDrain(closing: ShardSocketLike): Promise<void> {
        if (this.host.getWebSockets().some((ws) => ws !== closing && this.isAdmitted(ws))) {
            return;
        }

        this.relayMemos().clear();
        deleteAllRelayMemos(this.host.sql());
        this.liveControlSeqs.clear();

        if (!this.canAddressSiblings()) {
            return;
        }

        this.relayAnnounced = false;
        // An attach still in flight answers for a registration the owner has just dropped: the next socket starts its own attach.
        this.announceGeneration += 1;

        const inflightAttach = this.pendingAnnounce;

        this.pendingAnnounce = undefined;

        // The detach goes out only after that attach has been answered, so it can never reach the owner first and leave a relay
        // with no sockets registered as active. It is tracked from the start, so an attach begun meanwhile waits behind it.
        // Behind any earlier detach too: two overlapping drains must reach the owner in order, or the older one could land after an
        // attach that followed the newer one.
        const priorDetach = this.pendingDetach;
        const detach = Promise.all([inflightAttach?.catch(() => false), priorDetach])
            // Bounded like the attach: a detach the owner never answers must not hold every later connect behind it.
            .then(async () =>
                withRelayDeadline(
                    this.postRelayMessage(this.roleId.ownerKey, {
                        relayIndex: this.roleId.relayIndex as number,
                        seq: this.nextRelaySeq(),
                        type: "relay_detach",
                    }),
                ),
            )
            .catch(() => undefined)
            .finally(() => {
                if (this.pendingDetach === detach) {
                    this.pendingDetach = undefined;
                }
            });

        this.pendingDetach = detach;
        await detach;
    }

    /**
     * Tell the owner this socket has given up a relayed shape, so it drops the
     * per-socket proxy registration rather than holding it until this relay
     * detaches. Sent on an explicit `shape_unsubscribe` (`subId` set) and on
     * socket close (`subId` omitted — every shape the connection held).
     *
     * Fire-and-forget like every other control frame: a dropped one leaves the
     * registration to the coarser detach/full-drain reclamation, which is where
     * it lived before.
     */
    public override async releaseRelayShapes(ws: ShardSocketLike, subId?: string): Promise<void> {
        const { connectionId } = this.host.readAttachment(ws);

        // This relay's OWN memos go first, before either bail-out: they are local
        // storage rather than a sibling post, and a row left behind outlives every
        // reader of it. Cache and table in lock-step, so a later poke on a reused
        // connection id can't be admitted by a memo whose row is gone.
        if (connectionId !== undefined) {
            this.forgetRelayShapeMemos(connectionId, subId);
        }

        // No connection id means nothing was ever registered: the owner refuses
        // to seed a per-socket shape without one (`RELAY_SHAPE_UNROUTABLE`).
        if (connectionId === undefined || !this.canAddressSiblings()) {
            return;
        }

        await this.shapeControl.run(connectionId, async () =>
            this.postRelayMessage(this.roleId.ownerKey, {
                connectionId,
                relayIndex: this.roleId.relayIndex as number,
                ...(subId === undefined ? {} : { subId }),
                type: "relay_shape_unsubscribe",
            }),
        );
    }

    // eslint-disable-next-line class-methods-use-this -- role hook: a relay never spreads connections (flat single tier)
    public override relayCount(): number {
        return 0;
    }

    // eslint-disable-next-line class-methods-use-this -- role hook: the RLS-uniform gate is an owner concern
    public override isShapeRelayUniform(): boolean {
        return false;
    }

    // eslint-disable-next-line class-methods-use-this -- role hook: a relay holds no op-log, so it runs no retention sweep and has no frontier to protect
    public override minShapeCursor(): number | undefined {
        return undefined;
    }

    // eslint-disable-next-line class-methods-use-this -- role hook: only an owner tracks a relay set
    protected override onAttach(): boolean {
        return true;
    }

    /**
     * A relay with no sockets answers forwarded frames as idle, so its owner drops a registration a late attach left behind. It also
     * forgets its own attach, so the next socket attaches again rather than trust a registration the owner is about to drop.
     */
    protected override refusesAsIdle(): boolean {
        if (this.host.getWebSockets().some((ws) => this.isAdmitted(ws))) {
            return false;
        }

        this.relayAnnounced = false;
        this.announceGeneration += 1;
        this.pendingAnnounce = undefined;

        return true;
    }

    // eslint-disable-next-line class-methods-use-this -- role hook: only an owner tracks a relay set
    protected override onDetach(): boolean {
        return true;
    }

    /**
     * Refuse a live control call that a later call on the same subscription has already superseded. Both
     * calls are stamped by the owner, so the sequence orders them. Without it, an unsubscribe that reached
     * this relay first would be a no-op, and the late subscribe would then store a grant the client
     * already released.
     *
     * The entry is set before the host answers, so the check and the set cannot interleave with another call.
     * A 404 means this relay does not hold the connection, so the entry is dropped again: a relay that holds
     * no socket keeps no state for it.
     * ponytail: entries live in memory only, so a hibernation between an unsubscribe and its late subscribe
     * forgets the tombstone; they are cleared when the connection's last socket closes (see releaseRelayShapes).
     */
    protected override async onLiveControl(control: LiveSocketControlCall): Promise<Response> {
        const { connectionId, seq, subscriptionId } = control;

        if (seq === undefined) {
            return this.host.liveControl(control);
        }

        const now = Date.now();

        // Oldest first, since every record is (re)inserted when applied: prune from the front and stop at the first one still inside
        // the window, so this costs amortized constant work and every socket's records expire, busy or idle.
        for (const [recordKey, record] of this.liveControlSeqs) {
            if (now - record.appliedAt <= LIVE_CONTROL_SEQ_TTL_MS) {
                break;
            }

            this.liveControlSeqs.delete(recordKey);
        }

        const key = `${connectionId}\u0000${subscriptionId}`;
        const last = this.liveControlSeqs.get(key);

        if (last !== undefined && seq < last.seq) {
            return Response.json({ error: { code: "LIVE_CONTROL_SUPERSEDED", message: "a later live control call already applied" } }, { status: 409 });
        }

        const applied = { appliedAt: now, seq };

        this.liveControlSeqs.delete(key);
        this.liveControlSeqs.set(key, applied);

        const response = await this.host.liveControl(control);

        if (response.status === 404 && this.liveControlSeqs.get(key) === applied) {
            this.liveControlSeqs.delete(key);
        }

        return response;
    }

    // eslint-disable-next-line class-methods-use-this -- role hook: only an owner re-distributes a forwarded whisper
    protected override onWhisperFrame(): Promise<void> {
        return Promise.resolve();
    }

    // eslint-disable-next-line class-methods-use-this -- role hook: a relay holds no rows to run a query on
    protected override onQueryRun(): Promise<Response> {
        return Promise.resolve(new Response("a relay runs no queries", { status: 421 }));
    }

    // eslint-disable-next-line class-methods-use-this -- role hook: a relay holds no rows to run a stream on
    protected override onStreamOpen(): Response {
        return new Response("a relay runs no streams", { status: 421 });
    }

    // eslint-disable-next-line class-methods-use-this -- role hook: a relay can't seed (no op-log) — the owner does
    protected override onShapeSubscribe(): RelayShapeSeed {
        return { error: { code: "RELAY_CANNOT_SEED", message: "a relay has no op-log to seed from" } };
    }

    // eslint-disable-next-line class-methods-use-this -- role hook: only an owner holds the shape registry
    protected override onShapeUnsubscribe(): void {
        /* a relay registers nothing to release */
    }

    protected override onShapePoke(poke: RelayShapePoke): Promise<RelayPokeDelivery> | RelayPokeDelivery {
        return poke.reseed === true ? this.reseedShapePoke(poke) : this.deliverShapePoke(poke);
    }

    /**
     * Apply a poke whose range the owner could not diff safely: instead of rows, every socket the poke
     * applies to is re-seeded from the owner, which resolves under that socket's own identity and answers
     * with a `reset` seed. Each seed stamps the socket's memo itself; one that fails is reported as not
     * delivered, so the owner rewinds its frontier and the next write re-sends the range.
     */
    private async reseedShapePoke(poke: RelayShapePoke): Promise<RelayPokeDelivery> {
        const routingKey = shapeRoutingKey(poke.name, poke.args);
        const seeds: Promise<"ok" | { code: string; message: string }>[] = [];

        for (const ws of this.host.getWebSockets()) {
            const { connectionId, identity, shapes, userId } = this.host.readAttachment(ws);

            if (shapes === undefined || connectionId === undefined || (poke.targetConnectionId !== undefined && connectionId !== poke.targetConnectionId)) {
                continue;
            }

            if (this.host.dropIfLapsed(ws)) {
                continue;
            }

            const memos = this.connectionMemos(connectionId);

            for (const [subId, sub] of Object.entries(shapes)) {
                if (shapeRoutingKey(sub.name, sub.args) === routingKey && pokeAppliesToMemo(memos.get(subId), poke)) {
                    seeds.push(this.seedRelayShape(ws, subId, { args: sub.args, name: sub.name }, { identity, userId }));
                }
            }
        }

        const outcomes = await Promise.all(seeds);

        return { delivered: outcomes.filter((outcome) => outcome === "ok").length, matched: outcomes.length };
    }

    /** POST `message` to the owner and parse its answer; `undefined` when it did not give one. */
    private async requestOwnerJson<T>(message: OwnerRelayFrame): Promise<T | undefined> {
        const response = await this.requestRelayMessage(this.roleId.ownerKey, message);

        if (response?.ok !== true) {
            await response?.body?.cancel().catch(() => undefined);

            return undefined;
        }

        try {
            return (await response.json()) as T;
        } catch {
            return undefined;
        }
    }

    /**
     * Every connection's memos on this relay, hydrated once per wake.
     *
     * The hydration IS the provisioning: `migrateRelayMemos` runs on the same
     * cold miss, so nothing needs a "table ready" latch and every reader and
     * writer below reaches storage through here first. `OwnerRelay.ownerRelaySet`
     * provisions `__lunora_relays` the same way.
     */
    private relayMemos(): Map<string, Map<string, RelayShapeMemo>> {
        if (this.relayMemoCache === undefined) {
            migrateRelayMemos(this.host.sql());
            this.relayMemoCache = readRelayMemos(this.host.sql());
        }

        return this.relayMemoCache;
    }

    /** One connection's memos, creating the (empty) entry on first use so a caller can write straight into it. */
    private connectionMemos(connectionId: string): Map<string, RelayShapeMemo> {
        const byConnection = this.relayMemos();
        let memos = byConnection.get(connectionId);

        if (memos === undefined) {
            memos = new Map<string, RelayShapeMemo>();
            byConnection.set(connectionId, memos);
        }

        return memos;
    }

    /**
     * Record a socket's cohort cursor + epoch for `subId`, in the cache and durably.
     *
     * A socket with no `connectionId` on its attachment has no durable key and so
     * gets no memo at all: it is the same socket the owner refuses to register a
     * per-socket proxy for (`RELAY_SHAPE_UNROUTABLE`), and an in-memory-only memo
     * would be a second, undurable memo path to keep correct for a socket
     * `ShardDO`'s only accept path — which always mints a connection id — cannot
     * produce.
     */
    private recordRelayShapeMemo(ws: ShardSocketLike, subId: string, cursor: number, epoch: string | undefined): void {
        const { connectionId } = this.host.readAttachment(ws);

        if (connectionId === undefined) {
            return;
        }

        this.connectionMemos(connectionId).set(subId, { cursor, epoch });
        writeRelayMemos(this.host.sql(), [{ connectionId, cursor, epoch, subId }]);
    }

    /** Drop a connection's memos — one subscription (`shape_unsubscribe`), or all of them when `subId` is absent (socket close). */
    private forgetRelayShapeMemos(connectionId: string, subId: string | undefined): void {
        if (subId === undefined) {
            this.relayMemos().delete(connectionId);
            deleteRelayMemosForConnection(this.host.sql(), connectionId);

            return;
        }

        this.relayMemos().get(connectionId)?.delete(subId);
        deleteRelayMemo(this.host.sql(), connectionId, subId);
    }

    /**
     * Deliver an owner-multicast shape delta to this relay's cohort sockets. A
     * socket receives it only while its memo sits on the poke's `epoch` and
     * inside the range the poke covers; it then advances to `checkpoint`. A
     * targeted (per-socket proxy) poke goes ONLY to its one connection; a cohort
     * multicast goes to every matching socket.
     *
     * {@link pokeAppliesToMemo} carries the cursor/epoch rule and why it is a
     * range rather than an equality.
     * @returns how many `(socket, shape)` pairs the poke applied to, and how many
     * of those actually took every frame
     */
    private deliverShapePoke(poke: RelayShapePoke): RelayPokeDelivery {
        const routingKey = shapeRoutingKey(poke.name, poke.args);
        const advanced: RelayMemoRow[] = [];
        let delivered = 0;
        let matched = 0;

        for (const ws of this.host.getWebSockets()) {
            const { connectionId, identity, shapes, userId } = this.host.readAttachment(ws);

            // A socket past its credential or its revalidation window is owed nothing: the host closes it (4001/4005), so
            // it reconnects instead of sitting open and silent, and its memos go with it.
            if (this.host.dropIfLapsed(ws)) {
                continue;
            }

            // Address first, hydrate second. A targeted (per-socket proxy) poke
            // concerns exactly one connection, and this relay holds thousands —
            // reading every one of their memos only to discard all but one is the
            // whole cost of the poke.
            if (shapes === undefined || connectionId === undefined || (poke.targetConnectionId !== undefined && connectionId !== poke.targetConnectionId)) {
                continue;
            }

            const outcome = this.pokeSocketShapes(ws, shapes, this.connectionMemos(connectionId), poke, routingKey, { identity, userId });

            matched += outcome.matched.length;
            delivered += outcome.sent;

            for (const subId of outcome.matched) {
                advanced.push({ connectionId, cursor: poke.checkpoint, epoch: poke.epoch, subId });
            }
        }

        writeRelayMemos(this.host.sql(), advanced);

        return { delivered, matched };
    }

    /**
     * Send one poke to whichever of a single socket's shapes it applies to, and
     * advance their in-memory memos.
     * @returns the sub ids that advanced (so the caller can persist them in one
     * batch) and how many of them took every frame
     */
    private pokeSocketShapes(
        ws: ShardSocketLike,
        shapes: NonNullable<SocketAttachment["shapes"]>,
        memos: Map<string, RelayShapeMemo>,
        poke: RelayShapePoke,
        routingKey: string,
        subject: CheckpointSubject,
    ): { matched: string[]; sent: number } {
        const matched: string[] = [];
        let sent = 0;
        const key = this.host.shapeCheckpointKey();

        for (const [subId, sub] of Object.entries(shapes)) {
            const memo = memos.get(subId);

            if (shapeRoutingKey(sub.name, sub.args) !== routingKey || !pokeAppliesToMemo(memo, poke)) {
                continue;
            }

            const frames = buildPokeFrames(
                // The socket's OWN memo is the base, not `poke.fromCursor`:
                // the memo is what this socket was last told its checkpoint
                // was (the seed's `cohortCursor`, or the previous poke's
                // checkpoint), and the admission rule is a RANGE — a memo
                // ahead of `fromCursor` is admitted and would then be handed
                // a base it is not at, failing the client's divergence check
                // and forcing a re-seed. Left unstamped, the client's gap
                // check stays disarmed on the one path where a cross-DO POST
                // can actually drop a poke.
                // The signature is this recipient's own: it binds the claims of the socket the frame goes to.
                [
                    {
                        baseCheckpoint: memo?.cursor,
                        checkpointSig: signCheckpointFor(key, subject, poke.scope, poke.checkpoint, poke.epoch),
                        rowsPatch: poke.rowsPatch,
                        shapeId: subId,
                    },
                ],
                {
                    baseCheckpoint: undefined,
                    checkpoint: poke.checkpoint,
                    epoch: poke.epoch,
                    lastMutationId: undefined,
                    pokeId: this.host.nextPokeId(),
                },
                // `poke.rowsPatch` was wire-encoded by the owner before it crossed
                // the hub — don't double-encode it here.
                { preEncoded: true },
            );

            // `.map` before `.every`, never `.every` alone: a short-circuit stops
            // mid-poke, so a `pokeStart` that got out is never followed by its
            // `pokeEnd` and the client buffers frames it is never told to apply.
            // Attempt every frame, then take the verdict.
            //
            // This is NOT what the owner's local poke path does. `ShardDO`'s
            // `sendPoke` is a `try { for (…) ws.send(frame) } catch`, which stops
            // at the first throw — and its own docblock argues that is safe rather
            // than accidental: parts are buffered and applied only at `pokeEnd`, so
            // an abandoned poke leaves the client's view untouched, and
            // `PokeAssembler.start` (packages/client/src/shape-state.ts) evicts the oldest buffer once the map exceeds its
            // cap. Of the three senders, that one is the odd one out;
            // `subscriptionFrames`' sender uses this form too. The verdict is the
            // same either way — one failed frame makes `complete` false — so the
            // divergence is in what is attempted after the first throw, not in
            // what is reported.
            const complete = frames.map((frame) => trySendFrame(ws, frame)).every(Boolean);

            // The memo advances either way, and the FAILURE is reported upward
            // instead. Consecutive pokes are `(A, B]` then `(B, C]`, so a memo
            // held back at `A` is BEHIND the next poke's base and
            // `pokeAppliesToMemo` refuses it — and every poke after that — which
            // is the permanent silent freeze that rule exists to describe. The
            // owner's `rewindShapeCursor` is the only repair, it acts on a
            // non-ok response, and it reopens the range for a memo sitting at
            // `checkpoint`; a held-back memo is outside every range it could
            // reopen.
            memos.set(subId, { cursor: poke.checkpoint, epoch: poke.epoch });
            matched.push(subId);

            if (complete) {
                sent += 1;
            }
        }

        return { matched, sent };
    }
}

/**
 * Build the role-typed relay collaborator for a DO, chosen ONCE from its name:
 * an un-suffixed name is the shard owner ({@link OwnerRelay}); a `…::relay::N`
 * name is a relay ({@link RelayMember}). An unnamed DO (single-DO mode) gets no
 * collaborator — the relay tier is inert.
 * @returns the collaborator, or `undefined` for an unnamed DO
 */
const createRelayLink = (host: RelayHost): OwnerRelay | RelayMember | undefined => {
    const name = host.doName();

    if (name === undefined) {
        return undefined;
    }

    const parsed = parseRelayName(name);

    return parsed === undefined ? new OwnerRelay(host, name) : new RelayMember(host, parsed.ownerKey, parsed.relayIndex);
};

export { createRelayLink, DEFAULT_MAX_RELAYS, OwnerRelay, RelayMember };
export type { RelayHost, RelayPokeDelivery };
