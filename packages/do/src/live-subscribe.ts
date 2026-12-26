/**
 * The shard's live-topic subscribe path: validating a control body, refusing a subscribe, replaying a retained topic's log to the
 * connection that follows it, and the revoke marks that stop a subscribe the worker admitted before a revoke.
 *
 * Everything here is synchronous after the body is read, so a publish lands wholly before or after a subscribe. It reaches the
 * shard only through {@link LiveGrantContext}, and imports nothing from `shard-do.ts` (which imports this).
 */
import type { LiveSocketControlCall, LiveTopicLog } from "@lunora/shard-engine";

import { jsonResponse } from "../../../shared/json-response";
import type { LiveRetentionClaim } from "../../../shared/live-retention-signature";
import { LIVE_RETENTION_SIGNATURE_HEADER, verifyLiveRetention } from "../../../shared/live-retention-signature";
import type { ResolvedLiveRetention } from "../../../shared/live-stream";
import {
    encodeLiveFrame,
    encodeLiveGapFrame,
    encodeLiveSyncedFrame,
    LIVE_RETENTION_SSE_ONLY_CODE,
    liveRetainBoundProblem,
    liveSubscriptionKey,
    MAX_LIVE_CONTROL_BODY_BYTES,
    MAX_LIVE_CONTROL_KEY_LENGTH,
    MAX_LIVE_RETAIN_AGE_MS,
    MAX_LIVE_RETAIN_MESSAGES,
    parseLiveSubscriptionKey,
} from "../../../shared/live-stream";
import { readBodyTextCapped } from "../../../shared/read-body-text-capped";

/** What one subscription id on an SSE connection holds. */
interface LiveSubscription {
    follow: number | undefined;
    key: string;
}

/**
 * One live-topic SSE connection held by the shard. The `enqueue` callback is
 * captured by the connect handler and driven by
 * `ShardDO.broadcastLiveTopic`; `subscriptions` maps the caller's
 * subscription id to its topic, so a re-subscribe is idempotent and two
 * subscriptions can share a topic without one unsubscribe evicting the other.
 */
interface LiveSubscriber {
    /** Bytes the response can still queue before the reader is too far behind; a replay that would not fit becomes a gap. */
    capacity: () => number;
    /** Ends the SSE response; used when the identity behind the connection expires. */
    close: () => void;

    /**
     * Queue a chunk. `"ended"` when the connection could not take it (its queue is full, or it was already closed): it has been
     * deregistered and closed, so the caller is writing to nothing.
     */
    enqueue: (chunk: Uint8Array) => "ended" | "queued";
    /** Epoch ms after which the connection's credential has lapsed, if it carries one. */
    expiresAt?: number;
    /** The client IP the runtime minted for this connection, when it had one; keys the per-client limit. */
    ip?: string;

    /**
     * Topics (`stream` + topic keys) a revoke ended for this connection's user, each with the time its mark lapses. A subscribe that
     * the worker admitted before the revoke may still be on its way to the shard, where it would write its grant after the revoke and
     * replay the topic's retained history; while the mark lasts it is answered 404, so the client reconnects and `onSubscribe`
     * decides again. A control call is in flight for seconds, so a mark lapses after `ShardDO.LIVE_REVOKE_MARK_TTL_MS`: a member
     * who is admitted again is not refused for the rest of the connection.
     */
    revokedKeys: Map<string, number>;

    /**
     * Each subscription id's `stream` + topic key, and the follow it named, so a subscribe for a topic the connection already follows
     * can tell a repeat of that follow from a new one.
     */
    subscriptions: Map<string, LiveSubscription>;
    /** The caller's user id, or `""` for an anonymous connection; keys the per-caller limit. */
    userId: string;
}

/** The newest of `frames`, in order, that together with `reserved` more bytes fit in `capacity`. */
const newestFitting = (frames: Uint8Array[], reserved: number, capacity: number): Uint8Array[] => {
    let total = reserved;
    let start = frames.length;

    while (start > 0 && total + (frames[start - 1]?.byteLength ?? 0) <= capacity) {
        start -= 1;
        total += frames[start]?.byteLength ?? 0;
    }

    return frames.slice(start);
};

/**
 * The share of a connection's free queue one replay may fill. A replay that took every free byte would end the connection on the
 * next frame of any topic, so it leaves room for what is published while its reader catches up; a second replay on the same
 * connection then gets half of what the first left.
 */
const LIVE_REPLAY_QUEUE_SHARE = 0.5;

/**
 * The frames a replay writes (ending with `synced`, which the caller adds), or `undefined` when it must be a gap instead. A subscriber
 * with a cursor gets everything after it or nothing; one without gets the newest messages that fit.
 */
const planReplay = (all: Uint8Array[], synced: Uint8Array, since: number | undefined, capacity: number): Uint8Array[] | undefined => {
    const budget = Math.floor(capacity * LIVE_REPLAY_QUEUE_SHARE);
    const frames = since === undefined ? newestFitting(all, synced.byteLength, budget) : all;

    return frames.reduce((total, frame) => total + frame.byteLength, synced.byteLength) <= budget ? frames : undefined;
};

/** Whether `subscriber` already holds a subscription to `key` that is this follow, or any follow when the subscribe names none. */
const isFollowHeld = (subscriber: LiveSubscriber, key: string, follow: number | undefined): boolean =>
    [...subscriber.subscriptions.values()].some((held) => held.key === key && (follow === undefined || held.follow === follow));

/**
 * The 404 that refuses a subscribe for `key` admitted before a revoke of this user and topic and arriving after it, or
 * `undefined` when `marks` (the revokes a connection has seen) hold none that is still recent. The revoke found no grant to end,
 * so granting now would hand the topic to a member who no longer has access.
 */
const refuseRevokedSubscribe = (marks: Map<string, number> | undefined, key: string): Response | undefined => {
    const lapsesAt = marks?.get(key);

    if (lapsesAt === undefined) {
        return undefined;
    }

    if (lapsesAt <= Date.now()) {
        marks?.delete(key);

        return undefined;
    }

    return jsonResponse({ error: { code: "LIVE_CONNECTION_NOT_FOUND", message: "access to this topic was revoked; reconnect to subscribe again" } }, 404);
};

/** Remember in `marks` that `key` was revoked at `now`, for `markTtlMs`. Marks that have lapsed are dropped here, so only recent revokes are held. */
const markLiveRevoked = (marks: Map<string, number>, key: string, now: number, markTtlMs: number): void => {
    for (const [markedKey, lapsesAt] of marks) {
        if (lapsesAt <= now) {
            marks.delete(markedKey);
        }
    }

    marks.set(key, now + markTtlMs);
};

/**
 * Take `key` off an SSE connection of a revoked user: its grants for the topic are removed, and the topic is remembered as revoked
 * for `markTtlMs` whether or not the connection held one, because the subscribe the revoke has to stop is the one that has none
 * yet. Only recent marks are held, so only recent revokes count toward the cap `revokeLiveLocal` enforces.
 * @returns the ids of the subscriptions that were ended
 */
const endConnectionLiveGrants = (subscriber: LiveSubscriber, key: string, now: number, markTtlMs: number): string[] => {
    markLiveRevoked(subscriber.revokedKeys, key, now, markTtlMs);

    const ended = [...subscriber.subscriptions].filter(([, held]) => held.key === key).map(([id]) => id);

    for (const id of ended) {
        subscriber.subscriptions.delete(id);
    }

    return ended;
};

/** What every validated live control request names. */
interface LiveControlFields {
    connectionId: string;
    follow: number | undefined;
    key: string;
    /** The Worker's signature over a subscribe's `retention`, as it arrived; checked before the request is returned, and carried on to a relay. */
    retentionSignature: string | undefined;
    since: number | undefined;
    stream: string;
    subscriptionId: string;
    topic: string;
}

/**
 * A validated live control request, or the 400/404 response that refuses it. A subscribe always carries the worker's verdict on what
 * its topic keeps (`null` for a topic that keeps nothing; a subscribe without one was refused); any other action carries none, and
 * keeps its raw `action` so `reauth` and an unknown one reach the socket path's own answer.
 */
type LiveControlRead =
    | { response: Response }
    | (LiveControlFields & { action: "subscribe"; retention: ResolvedLiveRetention | null; subscribe: true })
    | (LiveControlFields & { action: unknown; subscribe: false });

/** Whether `value` can be a retained topic's position: a non-negative whole number a client was handed by the shard. */
const isLiveCursor = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

/** An optional body field that must be a non-negative whole number: its value, `undefined` when absent, or the 400 that refuses it. */
const readLivePosition = (value: unknown, field: string): number | undefined | { response: Response } => {
    if (value === undefined) {
        return undefined;
    }

    return isLiveCursor(value)
        ? value
        : { response: jsonResponse({ error: { code: "BAD_REQUEST", message: `${field} must be a non-negative integer` } }, 400) };
};

/** Whether `value` is a retention a topic can declare: both bounds positive whole numbers within their ceilings. */
const isLiveRetention = (value: unknown): value is ResolvedLiveRetention => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
        return false;
    }

    const { maxAgeMs, maxMessages } = value as { maxAgeMs?: unknown; maxMessages?: unknown };

    return liveRetainBoundProblem("maxAgeMs", maxAgeMs) === undefined && liveRetainBoundProblem("maxMessages", maxMessages) === undefined;
};

/**
 * The 400 that refuses a subscribe whose retention the Worker did not sign, or `undefined` when it did. The shard has no secret of
 * its own to check against: it shares the Worker's, so a shard without one cannot tell a retention the Worker resolved from one a
 * client named, and refuses rather than trust it.
 */
const refuseUnsignedRetention = async (
    secret: string | undefined,
    supplied: null | string | undefined,
    claim: LiveRetentionClaim,
): Promise<Response | undefined> => {
    if (secret === undefined) {
        return jsonResponse(
            {
                error: {
                    code: "BAD_REQUEST",
                    message:
                        "a live subscribe is signed by the Worker and checked here: set the same LUNORA_RELAY_SECRET on the Worker and on every Durable Object",
                },
            },
            400,
        );
    }

    return (await verifyLiveRetention(secret, supplied, claim))
        ? undefined
        : jsonResponse({ error: { code: "BAD_REQUEST", message: "the retention on this subscribe was not signed by the Worker" } }, 400);
};

/**
 * The retention a subscribe carries, or the 400 that refuses it. The worker sets it from the stream's declaration after
 * `onSubscribe` admitted the caller (it never comes from the browser), so the shard answers a subscribe without loading that
 * declaration. A subscribe that carries none is refused rather than read as "keeps nothing": a worker that predates the field
 * would otherwise drop every replay without a sign. Both bounds are checked because the message count becomes an SQL `LIMIT`.
 * An unsubscribe carries none, and one that does has it dropped.
 */
const readLiveRetention = (action: unknown, value: unknown): { response: Response } | { retention: ResolvedLiveRetention | null | undefined } => {
    if (action !== "subscribe") {
        return { retention: undefined };
    }

    if (value === null || isLiveRetention(value)) {
        // Rebuilt from the two bounds, so no other field the body carried rides along.
        // eslint-disable-next-line unicorn/no-null -- wire value: null is the worker's "keeps nothing", distinct from absent
        return { retention: value === null ? null : { maxAgeMs: value.maxAgeMs, maxMessages: value.maxMessages } };
    }

    return {
        response: jsonResponse(
            {
                error: {
                    code: "BAD_REQUEST",
                    message:
                        value === undefined
                            ? "retention is required on a subscribe"
                            : `retention must be null or { maxAgeMs, maxMessages } whole numbers from 1 to ${String(MAX_LIVE_RETAIN_AGE_MS)} and 1 to ${String(MAX_LIVE_RETAIN_MESSAGES)}`,
                },
            },
            400,
        ),
    };
};

/**
 * The positions a control body names, or the 400 that refuses one. A `since` that is not a position is refused rather than read as
 * "no cursor", which would replay the whole window to a client that believes it is resuming. `follow` is the client's name for this
 * follow, echoed on the frames that answer it so a frame queued for a follow the client has since released is told apart from the
 * new one's; it is opaque to the shard and never stored or compared.
 */
const readLivePositions = (body: { follow?: unknown; since?: unknown }): { follow: number | undefined; since: number | undefined } | { response: Response } => {
    const since = readLivePosition(body.since, "since");

    if (typeof since === "object") {
        return since;
    }

    const follow = readLivePosition(body.follow, "follow");

    return typeof follow === "object" ? follow : { follow, since };
};

/** The signature check for a subscribe; any other action carries no retention to check. */
const refuseUnsignedSubscribe = async (
    secret: string | undefined,
    supplied: null | string | undefined,
    { action, retention, ...claim }: Omit<LiveRetentionClaim, "retention"> & { action: unknown; retention: ResolvedLiveRetention | null | undefined },
): Promise<Response | undefined> =>
    action === "subscribe" && retention !== undefined ? refuseUnsignedRetention(secret, supplied, { ...claim, retention }) : undefined;

/** The tagged request for a validated body: a subscribe carries its retention (the worker's verdict), any other action none. */
const tagLiveControl = (
    fields: LiveControlFields,
    action: unknown,
    retention: ResolvedLiveRetention | null | undefined,
): Exclude<LiveControlRead, { response: Response }> =>
    retention === undefined ? { ...fields, action, subscribe: false } : { ...fields, action: "subscribe", retention, subscribe: true };

interface LiveControlBody {
    action?: unknown;
    connectionId?: unknown;
    follow?: unknown;
    retention?: unknown;
    since?: unknown;
    stream?: unknown;
    subscriptionId?: unknown;
    topic?: unknown;
}

/**
 * The JSON body of a control call, or `undefined` when it is malformed or past the cap. A chunked body declares no length,
 * so the cap is enforced while the bytes arrive.
 */
const readControlBody = async (request: Request): Promise<LiveControlBody | undefined> => {
    try {
        const text = await readBodyTextCapped(request, MAX_LIVE_CONTROL_BODY_BYTES);

        return text === null ? undefined : (JSON.parse(text) as LiveControlBody);
    } catch {
        return undefined;
    }
};

/**
 * Read and validate a live subscribe/unsubscribe body. The connection lookup is
 * left to the caller; an absent id comes back as `""`, which matches no connection.
 */
const readLiveControl = async (request: Request, secret: string | undefined): Promise<LiveControlRead> => {
    const body = await readControlBody(request);

    if (body === undefined) {
        return { response: jsonResponse({ error: { code: "BAD_REQUEST", message: "invalid JSON body" } }, 400) };
    }

    const topic = typeof body.topic === "string" && body.topic.length > 0 ? body.topic : undefined;

    if (topic === undefined) {
        return { response: jsonResponse({ error: { code: "BAD_REQUEST", message: "topic is required" } }, 400) };
    }

    const stream = typeof body.stream === "string" && body.stream.length > 0 ? body.stream : undefined;

    if (stream === undefined) {
        return { response: jsonResponse({ error: { code: "BAD_REQUEST", message: "stream is required" } }, 400) };
    }

    const subscriptionId = typeof body.subscriptionId === "string" && body.subscriptionId.length > 0 ? body.subscriptionId : undefined;

    if (subscriptionId === undefined) {
        return { response: jsonResponse({ error: { code: "BAD_REQUEST", message: "subscriptionId is required" } }, 400) };
    }

    if (topic.length > MAX_LIVE_CONTROL_KEY_LENGTH || subscriptionId.length > MAX_LIVE_CONTROL_KEY_LENGTH) {
        return {
            response: jsonResponse(
                { error: { code: "BAD_REQUEST", message: `topic and subscriptionId may be at most ${String(MAX_LIVE_CONTROL_KEY_LENGTH)} characters` } },
                400,
            ),
        };
    }

    const positions = readLivePositions(body);

    if ("response" in positions) {
        return positions;
    }

    const { follow, since } = positions;

    const read = readLiveRetention(body.action, body.retention);

    if ("response" in read) {
        return read;
    }

    const connectionId = typeof body.connectionId === "string" ? body.connectionId : "";
    const retentionSignature = request.headers.get(LIVE_RETENTION_SIGNATURE_HEADER) ?? undefined;

    // Before anything else reads this retention: what a topic keeps is what a connection is replayed, and the Worker's say-so
    // is the only one the shard takes. Verified here, ahead of the connection lookup, because the replay that follows must stay
    // one synchronous step and a signature check cannot.
    const unsigned = await refuseUnsignedSubscribe(secret, retentionSignature, {
        action: body.action,
        connectionId,
        retention: read.retention,
        stream,
        subscriptionId,
        topic,
    });

    if (unsigned !== undefined) {
        return { response: unsigned };
    }

    const fields: LiveControlFields = {
        connectionId,
        follow,
        key: liveSubscriptionKey(stream, topic),
        retentionSignature,
        since,
        stream,
        subscriptionId,
        topic,
    };

    return tagLiveControl(fields, body.action, read.retention);
};

/**
 * The refusal a WebSocket subscribe gets, or `undefined` when it may be granted. A topic that keeps its recent messages is
 * refused: replay is written to an SSE connection, and a socket, which may be held by a relay, has neither the replay nor a
 * cursor. A subscribe that names no retention is refused too: the owner that forwarded it predates the field, and reading that
 * as "keeps nothing" would grant a retained topic without its replay.
 */
const refuseSocketSubscribe = async (call: LiveSocketControlCall, secret: string | undefined): Promise<Response | undefined> => {
    if (call.action !== "subscribe") {
        return undefined;
    }

    if (call.retention === undefined) {
        return jsonResponse({ error: { code: "BAD_REQUEST", message: "retention is required on a subscribe" } }, 400);
    }

    // Checked again here: a relay holds the socket and answers a call the owner forwarded, so it cannot lean on the owner's check.
    const named = parseLiveSubscriptionKey(call.key);
    const unsigned = await refuseUnsignedRetention(secret, call.retentionSignature, {
        connectionId: call.connectionId,
        retention: call.retention,
        stream: named?.stream ?? "",
        subscriptionId: call.subscriptionId,
        topic: named?.topic ?? "",
    });

    if (unsigned !== undefined) {
        return unsigned;
    }

    if (call.retention === null) {
        return undefined;
    }

    const topic = named?.topic ?? call.key;

    return jsonResponse(
        {
            error: {
                code: LIVE_RETENTION_SSE_ONLY_CODE,
                message: `"${topic}" keeps its recent messages, and replay is served over SSE only: follow it with connectLiveStream or subscribeLiveTopic, not a WebSocket grant`,
            },
        },
        400,
    );
};

/**
 * Why a live subscribe is refused, or `undefined` when it may be granted. Checks the
 * connection's credential and the caller's own, the id/topic binding, and the topic cap.
 */
const refuseLiveSubscribe = (
    subscriber: { expiresAt?: number; subscriptions: ReadonlyMap<string, { key: string }> },
    subscriptionId: string,
    key: string,
    callerExpiry: number | undefined,
    maxTopics: number,
): Response | undefined => {
    const now = Date.now();

    if ((subscriber.expiresAt !== undefined && subscriber.expiresAt <= now) || (callerExpiry !== undefined && callerExpiry <= now)) {
        return jsonResponse({ error: { code: "TOKEN_EXPIRED", message: "the credential for this live connection has expired" } }, 401);
    }

    // A subscription id names one (stream, topic) on this connection. Re-using it for a
    // different one would silently replace another stream's grant, so refuse it.
    const existingKey = subscriber.subscriptions.get(subscriptionId)?.key;

    if (existingKey !== undefined && existingKey !== key) {
        return jsonResponse({ error: { code: "CONFLICT", message: "subscriptionId is already in use for another topic" } }, 409);
    }

    if (!subscriber.subscriptions.has(subscriptionId) && subscriber.subscriptions.size >= maxTopics) {
        return jsonResponse(
            {
                error: {
                    code: "TOO_MANY_LIVE_TOPICS",
                    message: `a live connection may follow at most ${String(maxTopics)} topics`,
                },
            },
            429,
        );
    }

    return undefined;
};

/** What {@link grantLiveSubscribe} needs of the shard. */
interface LiveGrantContext {
    /** The SSE connections the shard holds; a grant that waited at the read gate may find its connection gone. */
    connections: ReadonlyMap<string, LiveSubscriber>;
    /** Read at call time, so a replacement of `read` on the shard's own log is the one used. */
    log: Pick<LiveTopicLog, "read">;
    /** How many topics one connection may follow. */
    maxTopics: number;
}

/**
 * Catch a connection up on a retained topic it has just been subscribed to, from the position `since` or from the
 * start of the window. Runs in the same synchronous step that registered the subscription, so a publish cannot fall
 * between the replay and the live stream: it lands before (and is replayed, not delivered) or after (and is delivered,
 * not replayed).
 *
 * Authorization is not decided here. The worker's `onSubscribe` admitted this caller to the topic before the control
 * call reached the shard, and the topic's whole retained history goes to whoever it admits. A revoke that ran after that
 * verdict is the one thing the shard knows about: {@link LiveSubscriber.revokedKeys} refuses the subscribe before it gets here.
 *
 * Overrunning the connection's queue closes the connection, so a replay is sized to it first (see {@link planReplay}). A
 * subscriber with a cursor gets all of what it missed or a gap: a delta that does not fit is a gap, since a client acting on a
 * partial history would miss messages without knowing. A subscriber with no cursor asked for "what is retained", and gets the
 * newest of it that fits, with no sign that older ones were left out. A cursor the log cannot continue from is a gap too, and a
 * client told of one refetches state.
 * @returns `false` when the connection ended while the replay was written, which the caller answers 404
 */
const replayLiveTopic = (
    log: Pick<LiveTopicLog, "read">,
    subscriber: LiveSubscriber,
    { follow, key, since, topic }: { follow: number | undefined; key: string; since: number | undefined; topic: string },
    retention: ResolvedLiveRetention,
): boolean => {
    const encoder = new TextEncoder();
    const replay = log.read(key, since, retention);

    if (replay.outcome === "ok") {
        const synced = encoder.encode(encodeLiveSyncedFrame(topic, replay.latest, follow));
        const frames = planReplay(
            replay.messages.map((message) => encoder.encode(encodeLiveFrame(topic, message.dataJson, message.seq))),
            synced,
            since,
            subscriber.capacity(),
        );

        if (frames !== undefined) {
            return [...frames, synced].every((frame) => subscriber.enqueue(frame) === "queued");
        }
    }

    return subscriber.enqueue(encoder.encode(encodeLiveGapFrame(topic, replay.latest, follow))) === "queued";
};

/** Catch an SSE connection up on the topic and record its subscription; synchronous, so a publish lands wholly before or after it. */
const grantLiveSubscribe = (
    { connections, log, maxTopics }: LiveGrantContext,
    subscriber: LiveSubscriber,
    connectionId: string,
    call: {
        callerExpiry: number | undefined;
        follow: number | undefined;
        key: string;
        retention: ResolvedLiveRetention | null;
        since: number | undefined;
        subscriptionId: string;
        topic: string;
    },
): Response => {
    const { callerExpiry, follow, key, retention, since, subscriptionId, topic } = call;

    // A grant that waited at the read gate may find its connection gone.
    if (connections.get(connectionId) !== subscriber) {
        return jsonResponse({ error: { code: "LIVE_CONNECTION_NOT_FOUND", message: "no such live connection" } }, 404);
    }

    const refusal = refuseLiveSubscribe(subscriber, subscriptionId, key, callerExpiry, maxTopics);

    if (refusal !== undefined) {
        return refusal;
    }

    const revoked = refuseRevokedSubscribe(subscriber.revokedKeys, key);

    if (revoked !== undefined) {
        return revoked;
    }

    // Caught up before the grant is recorded, so a log that cannot be read fails the subscribe instead of leaving a
    // registered subscription that was never caught up. Another handle of the follow the connection already holds needs no replay:
    // the first one's reached every handler. A new follow does, even while the one it replaces is still granted (its unsubscribe may
    // not have arrived, or may never). A connection whose queue could not take even the gap frame ended itself with neither `synced`
    // nor `gap` sent: acknowledging that would tell the client it is caught up, and 404 reads as "reconnect and ask again".
    if (retention !== null && !isFollowHeld(subscriber, key, follow) && !replayLiveTopic(log, subscriber, { follow, key, since, topic }, retention)) {
        return jsonResponse({ error: { code: "LIVE_CONNECTION_NOT_FOUND", message: "no such live connection" } }, 404);
    }

    subscriber.subscriptions.set(subscriptionId, { follow, key });

    return jsonResponse({ ok: true });
};

export type { LiveControlFields, LiveControlRead, LiveGrantContext, LiveSubscriber, LiveSubscription };
export { endConnectionLiveGrants, grantLiveSubscribe, markLiveRevoked, readLiveControl, refuseLiveSubscribe, refuseRevokedSubscribe, refuseSocketSubscribe };
