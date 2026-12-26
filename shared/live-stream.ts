/**
 * Live topic streams — the shared wire vocabulary for the SSE transport.
 *
 * Sits in `shared/` rather than a package because three packages need to agree
 * on the exact strings without an edge between them: `@lunora/do` serves the
 * endpoints, `@lunora/server` forwards to them, and `@lunora/runtime` publishes
 * through them. `@lunora/runtime` treats `@lunora/shard-engine` as a peer and
 * imports it for types only, so a value export there would create exactly the
 * runtime dependency edge this avoids.
 *
 * A live stream lets server code publish an arbitrary event to a named topic
 * (`ctx.live.publish`), end a user's open subscriptions to it (`ctx.live.revoke`),
 * and lets a browser follow several topics over ONE Server-Sent Events connection. The subscriber registry IS the shard Durable
 * Object. A live event also reaches a WebSocket whisper member of the same topic
 * that holds a live grant for the publishing stream (`deliverLiveLocal`). The
 * grant comes only from the control route, after `onSubscribe`. SSE connections
 * and sockets are local to the DO they connected to. The owner's relays do carry
 * live control calls and published frames for their own shard, so a whisper
 * member held by a relay still receives an event it was granted.
 */

/** Internal shard DO path serving a live SSE connection (`GET`). */
export const LIVE_CONNECT_PATH = "/_lunora/live/connect";

/** Internal shard DO path for subscribe / unsubscribe control (`POST`). A browser reaches it through `defineLiveStream`. */
export const LIVE_CONTROL_PATH = "/_lunora/live/control";

/** Internal shard DO path for a server publish (`POST`). Only `ctx.live.publish` reaches it; `defineLiveStream` never mounts it. */
export const LIVE_PUBLISH_PATH = "/_lunora/live/publish";

/** Internal shard DO path for a server revoke (`POST`). Only `ctx.live.revoke` reaches it; `defineLiveStream` never mounts it. */
export const LIVE_REVOKE_PATH = "/_lunora/live/revoke";

/** SSE `event:` name for a revocation: the shard ended some of the connection's subscriptions. */
export const LIVE_REVOKED_EVENT_NAME = "revoked";

/** `type` of the WebSocket frame that announces a revocation, the counterpart of {@link LIVE_REVOKED_EVENT_NAME}. */
export const LIVE_REVOKED_FRAME_TYPE = "live_revoked";

/** The `code` a client's subscribe error carries when the server ended the subscription. */
export const LIVE_REVOKED_CODE = "REVOKED";

/** What a revocation tells the client: the topic and the subscription ids the shard ended on that connection. */
export interface LiveRevocation {
    /** Why the access ended, when the server said. Shown to the subscriber's `onError` as its message. */
    reason?: string;
    subscriptionIds: string[];
    topic: string;
}

/** Format one revocation as an SSE frame. The connection stays open: only the named subscriptions end. */
export const encodeLiveRevokedFrame = (revocation: LiveRevocation): string => `event: ${LIVE_REVOKED_EVENT_NAME}\ndata: ${JSON.stringify(revocation)}\n\n`;

/**
 * The key a live subscription is held under on the shard. It is scoped by the
 * stream that authorized the topic, so a public stream cannot tap a topic a
 * private stream granted: a publish reaches only the subscribers of its own
 * stream. JSON keeps the pair unambiguous whatever characters either side holds.
 */
export const liveSubscriptionKey = (stream: string, topic: string): string => JSON.stringify([stream, topic]);

/** The `(stream, topic)` a {@link liveSubscriptionKey} names, or `undefined` for a string that is not one. */
export const parseLiveSubscriptionKey = (key: string): undefined | { stream: string; topic: string } => {
    try {
        const parsed: unknown = JSON.parse(key);

        return Array.isArray(parsed) && parsed.length === 2 && typeof parsed[0] === "string" && typeof parsed[1] === "string"
            ? { stream: parsed[0], topic: parsed[1] }
            : undefined;
    } catch {
        return undefined;
    }
};

/**
 * Response header carrying the server-minted connection id on a live SSE
 * response. The client echoes it on every control request so a subscribe is
 * scoped to ONE stream rather than to the caller's whole session.
 */
export const LIVE_CONNECTION_HEADER = "x-lunora-live-connection";

/** SSE `event:` name for a delivered live payload. */
export const LIVE_EVENT_NAME = "live";

/** SSE `event:` name telling a subscriber its cursor fell outside what a retained topic still holds. */
export const LIVE_GAP_EVENT_NAME = "gap";

/** SSE `event:` name closing a retained topic's replay: the topic's newest position, so a quiet topic still hands the client a cursor. */
export const LIVE_SYNCED_EVENT_NAME = "synced";

/** The `code` of the refusal a WebSocket grant gets for a topic that keeps messages: replay is an SSE feature. */
export const LIVE_RETENTION_SSE_ONLY_CODE = "LIVE_RETENTION_SSE_ONLY";

/**
 * Hard ceiling on how long a retained message is kept: seven days. The shard's log also uses it to outlive its messages, so a
 * subscriber away longer than any topic keeps is told it missed some.
 */
export const MAX_LIVE_RETAIN_AGE_MS: number = 7 * 24 * 60 * 60 * 1000;

/** Hard ceiling on the messages one retained topic keeps, so one declaration cannot take the shard's storage. */
export const MAX_LIVE_RETAIN_MESSAGES: number = 1000;

/** A topic's retention as declared: both bounds are optional, and an omitted one is its ceiling (1000 messages, seven days). */
export interface LiveTopicRetention {
    /** How long a message is kept, in milliseconds. A positive integer up to {@link MAX_LIVE_RETAIN_AGE_MS}. */
    maxAgeMs?: number;
    /** How many messages are kept. A positive integer up to 1000. */
    maxMessages?: number;
}

/**
 * Why `value` cannot be a retention bound, or `undefined` when it can: a whole number from 1 up to the bound's ceiling. The
 * Worker checks a declaration with it and the shard checks what a subscribe carries, so the two cannot disagree on what is valid.
 */
export const liveRetainBoundProblem = (field: keyof LiveTopicRetention, value: unknown): string | undefined => {
    const ceiling = field === "maxMessages" ? MAX_LIVE_RETAIN_MESSAGES : MAX_LIVE_RETAIN_AGE_MS;

    return typeof value === "number" && Number.isSafeInteger(value) && value >= 1 && value <= ceiling
        ? undefined
        : `retain.${field} must be a whole number from 1 to ${String(ceiling)}`;
};

/** A topic's retention with both bounds settled. */
export interface ResolvedLiveRetention {
    maxAgeMs: number;
    maxMessages: number;
}

/**
 * Headers on a live SSE response. The same uncacheable set the typed `.stream()`
 * route uses, so a proxy never coalesces or buffers live frames.
 */
export const LIVE_SSE_HEADERS: Record<string, string> = {
    "cache-control": "no-cache, no-transform",
    "content-type": "text/event-stream; charset=utf-8",
    "x-accel-buffering": "no",
};

/**
 * Format one live SSE frame. `dataJson` is the already-serialized, wire-encoded
 * payload (the producer encodes once so a `bigint`/`Uint8Array` survives); the
 * topic rides alongside it so the client can route one multiplexed stream to the
 * right subscription. The payload is embedded verbatim — re-parsing it here
 * would only risk a lossy round-trip.
 *
 * A retained topic's frame also carries `seq`, its position in the topic's log: the cursor a client
 * sends back to resume. A topic that keeps nothing writes the frame without it, byte for byte as before.
 */
export const encodeLiveFrame = (topic: string, dataJson: string, seq?: number): string =>
    `event: ${LIVE_EVENT_NAME}\ndata: {"topic":${JSON.stringify(topic)},${seq === undefined ? "" : `"seq":${String(seq)},`}"data":${dataJson}}\n\n`;

const encodeLivePositionFrame = (event: string, topic: string, latest: number, follow: number | undefined): string =>
    `event: ${event}\ndata: ${JSON.stringify({ ...(follow === undefined ? {} : { follow }), latest, topic })}\n\n`;

/**
 * Format the signal that `topic`'s cursor fell outside what it still holds. `latest` is the newest position, the cursor to continue from.
 * `follow` is the subscribe's own `follow` token, echoed so the client can tell this answer from one queued for a follow it released.
 */
export const encodeLiveGapFrame = (topic: string, latest: number, follow?: number): string =>
    encodeLivePositionFrame(LIVE_GAP_EVENT_NAME, topic, latest, follow);

/**
 * Format the end of a retained topic's replay: `latest` is the newest position, which a topic with nothing to replay still reports.
 * `follow` is echoed from the subscribe, as on {@link encodeLiveGapFrame}.
 */
export const encodeLiveSyncedFrame = (topic: string, latest: number, follow?: number): string =>
    encodeLivePositionFrame(LIVE_SYNCED_EVENT_NAME, topic, latest, follow);

/**
 * The whisper-topic prefix a `defineRoom` lives under. A server publish may not name a room
 * topic: the room's members trust a frame there as its handler's output.
 */
export const ROOM_TOPIC_PREFIX = "room:";

/**
 * Prefix of the reserved whisper topic a `defineWebSocket` route's sockets join. No
 * client-supplied or published topic may address a route channel.
 */
export const SOCKET_TOPIC_PREFIX = "__lunora_socket__:";

/**
 * Longest topic or subscription id a live control call may name, and the longest topic a
 * publish may name. Both are held in the shard's memory for the life of the connection, so
 * an unbounded name is a memory lever. It applies to the ENCODED topic string.
 */
export const MAX_LIVE_CONTROL_KEY_LENGTH = 256;

/** Largest subscribe or unsubscribe control body read: a topic, a stream and a few options, never more than a few hundred bytes. */
export const MAX_LIVE_CONTROL_BODY_BYTES = 65_536;

/** `GET` path of a stream's SSE connection. The one place the route shape is spelled. */
export const liveConnectPath = (id: string): string => `/live/${id}/connect`;

/** `POST` path of a stream's subscribe / unsubscribe control. */
export const liveControlPath = (id: string): string => `/live/${id}/control`;

/**
 * A declared topic name or key field: an identifier. It cannot hold `:` (the segment
 * delimiter) or `%` (the escape), which is what keeps {@link encodeLiveTopic} injective.
 */
const LIVE_IDENTIFIER = /^[A-Za-z]\w*$/u;

/** Whether `name` is usable as a declared topic name or key field. */
export const isLiveIdentifier = (name: string): boolean => LIVE_IDENTIFIER.test(name);

/** Whether a topic named `name` would encode into a topic space a live publish cannot address. */
export const isReservedLiveTopicName = (name: string): boolean => `${name}:`.startsWith(ROOM_TOPIC_PREFIX) || `${name}:`.startsWith(SOCKET_TOPIC_PREFIX);

/**
 * The wire topic for a declared topic `name` and its `key`: `name` alone for a keyless
 * topic, otherwise `name:<seg>:<seg>…` with one percent-encoded segment per key field, in
 * `fields` order (the declaration's order, never the caller's object order).
 *
 * Injective: `encodeURIComponent` escapes `:`, so a segment can never hold the delimiter,
 * and a declared name cannot either. Two different `(name, key)` pairs never share a string.
 */
export const encodeLiveTopic = (name: string, fields: readonly string[], key: Readonly<Record<string, string>>): string =>
    [
        name,
        ...fields.map((field) => {
            const value = key[field];

            if (typeof value !== "string") {
                throw new TypeError(`live topic "${name}" needs a string key.${field}`);
            }

            return encodeURIComponent(value);
        }),
    ].join(":");

/**
 * Parse a raw wire topic back into its declared `(name, key)`, or `undefined` when it is
 * not exactly what {@link encodeLiveTopic} would have produced for a declared topic.
 *
 * Rejects an undeclared name, the wrong number of segments, undecodable escapes, and any
 * non-canonical spelling (`post:%31`, `post:%3a`): two raw strings that decode to the same
 * key would otherwise be two subscription-registry entries for one logical topic.
 */
export const parseLiveTopic = (
    raw: string,
    declared: Readonly<Record<string, readonly string[]>>,
): undefined | { key: Record<string, string>; name: string } => {
    if (raw.length > MAX_LIVE_CONTROL_KEY_LENGTH) {
        return undefined;
    }

    const [name, ...segments] = raw.split(":");

    if (name === undefined || !Object.hasOwn(declared, name)) {
        return undefined;
    }

    const fields = declared[name] as readonly string[];

    if (segments.length !== fields.length) {
        return undefined;
    }

    const key: Record<string, string> = {};

    try {
        for (const [index, field] of fields.entries()) {
            key[field] = decodeURIComponent(segments[index] as string);
        }

        return encodeLiveTopic(name, fields, key) === raw ? { key, name } : undefined;
    } catch {
        // A malformed escape, or a lone surrogate that cannot re-encode.
        return undefined;
    }
};

/**
 * A reference to one declared live topic, as `_generated/live.ts` hands it out. Plain data
 * (no server code), so a client bundle can hold it; the phantom `Payload` is what lets
 * `ctx.live.publish` and the framework hooks type the event.
 */
export interface LiveTopicRef<Payload = unknown> {
    /** Phantom: carries the declared payload type. Never present at runtime. */
    readonly __payload?: Payload;
    /** The `id` of the `defineLiveStream` that declares and authorizes this topic. */
    readonly __lunoraLive: string;
    /** The encoded wire topic (see {@link encodeLiveTopic}). */
    readonly topic: string;
}
