/**
 * `connectLiveStream` — browser side of live topic streams.
 *
 * Opens ONE Server-Sent Events connection to a `defineLiveStream` `connect`
 * route and multiplexes many named topics over it. `subscribe({ id, topic })`
 * registers a topic on the current connection and returns an unsubscribe
 * handle; the transport reconnects (with backoff) on a dropped stream and
 * re-registers every active subscription on the new connection.
 *
 * The server route is `<id>/connect` and the control route is its sibling
 * `<id>/control`, so the control URL is derived from `url` by swapping the
 * final `/connect` for `/control`.
 *
 * ```ts
 * const live = connectLiveStream("/live/posts/connect", { withCredentials: true, retryDelay: 500 });
 * const off = live.subscribe({ topic: "post:123", onEvent: (payload) => console.log(payload) });
 * // later
 * off();
 * live.close();
 * ```
 */

import { decodeWire } from "@lunora/wire";

import type { LiveRevocation } from "../../../shared/live-stream";
import {
    LIVE_CONNECTION_HEADER,
    LIVE_EVENT_NAME,
    LIVE_GAP_EVENT_NAME,
    LIVE_REVOKED_CODE,
    LIVE_REVOKED_EVENT_NAME,
    LIVE_SYNCED_EVENT_NAME,
} from "../../../shared/live-stream";
import { SSE_IDLE_TIMEOUT_MS } from "../../../shared/sse";
import { RESUBSCRIBE_CONCURRENCY, SOCKET_STABLE_MS } from "./client-tuning";
import onNetworkWake from "./network-wake";
import { createReconnect } from "./reconnect";
import readOrIdle from "./stream-idle";

/** Options for {@link connectLiveStream}. */
interface ConnectLiveStreamOptions {
    /** `fetch` override (a test seam, or a custom transport). */
    fetch?: typeof fetch;
    /** Extra headers sent on both the stream and the control requests. */
    headers?: Record<string, string>;

    /**
     * Treat a connection that delivers nothing — not even a keepalive — for this many milliseconds as
     * dead, and reconnect. Every target that serves live streams (Cloudflare Workers, the Node host
     * and celld) runs the same `ShardDO` live handlers, and they write a `:ka` comment every 25s
     * while a stream is open, so the default is `75000`. Set `0` to disable the bound when a proxy
     * or a server of your own in front of the shard does not forward comment frames.
     */
    idleTimeoutMs?: number;
    /** Ceiling for the reconnect backoff, in ms. Defaults to `30000`. */
    maxDelayMs?: number;
    /** Base reconnect delay in ms. Defaults to `1000`. */
    retryDelay?: number;
    /** Send cookies / credentials on the stream and control requests. */
    withCredentials?: boolean;
}

/** A delivered live event. */
interface LiveStreamEvent {
    /** The decoded payload the publisher sent. */
    payload: unknown;
    /** The topic the event was published on. */
    topic: string;
}

/**
 * A retained topic could not catch this subscription up: its cursor is older than what the topic still holds, or newer than
 * anything published, or the replay was too large to send, or it arrived behind a message of the follow before it, or the
 * connection dropped before a fresh follow's first replay ended (or before the window a later handle asked for arrived). Messages were missed, so refetch whatever state the topic describes.
 * The subscription stays live and continues from the topic's newest message.
 */
interface LiveStreamGap {
    topic: string;
}

/** A subscribe the shard refused for good: a reconnect would only be refused again. */
interface LiveStreamSubscribeError {
    /**
     * `"REVOKED"` when the server ended a subscription that was open (`ctx.live.revoke`), with `status` `403`. Absent on a
     * refusal at subscribe time. A revoked subscription is not resubscribed: following the topic again is the caller's call.
     */
    code?: "REVOKED";
    /** Set when the cause is not an HTTP refusal (`status` is `0`): what went wrong and how to fix it. For a revocation, the reason the server gave, if any. */
    message?: string;
    /** The HTTP status of the refusal, e.g. 403, 409 or 429; `0` when the runtime cannot stream (see `message`). */
    status: number;
    subscriptionId: string;
    topic: string;
}

/** Options for {@link LiveStream.subscribe}. */
interface LiveStreamSubscribeOptions {
    /** Stable caller id; a generated one is used when omitted. */
    id?: string;

    /**
     * Called when the shard refuses this subscription (403, 409, 429 and similar). The subscription is dropped
     * first, so a later subscribe with the same id is accepted. A 401 is not reported: the stream reconnects,
     * which re-authenticates and registers the subscription again.
     */
    onError?: (error: LiveStreamSubscribeError) => void;
    /** Called for every event on `topic`. */
    onEvent?: (payload: unknown) => void;

    /**
     * Called when a topic that keeps its recent messages could not replay what this subscription missed. Refetch the
     * state the topic describes: it is the only way to recover what was skipped. Never called for a topic that keeps nothing.
     */
    onGap?: (gap: LiveStreamGap) => void;
    /** The topic to follow. */
    topic: string;
}

type LiveStreamErrorListener = (error: LiveStreamSubscribeError) => void;

/** One subscription on the connection: its topic, its local handlers, and who asked to hear a refusal. */
interface LiveSubscription {
    errors: Set<LiveStreamErrorListener>;
    gaps: Set<(gap: LiveStreamGap) => void>;
    handlers: Set<(payload: unknown) => void>;
    refs: number;
    topic: string;
}

/** A live stream connection. */
interface LiveStream {
    /** Close the stream and stop reconnecting. */
    close: () => void;
    /** The server-minted connection id, or `undefined` before the first connect and while reconnecting. */
    readonly connectionId: string | undefined;
    /** Observe every event on the connection; returns an unsubscribe handle. */
    onEvent: (handler: (event: LiveStreamEvent) => void) => () => void;
    /** Resolves once the first connection is established; rejects if `close`d first, or once a response shows the runtime's `fetch` cannot stream. */
    readonly ready: Promise<void>;
    /** Follow a topic; returns an unsubscribe handle. */
    subscribe: (options: LiveStreamSubscribeOptions) => () => void;
}

/** Wrap a callback so each handle holds its own reference, even when handles share one function. */
const wrapCallback = <Args extends unknown[]>(callback: ((...args: Args) => void) | undefined): ((...args: Args) => void) | undefined =>
    callback === undefined
        ? undefined
        : (...args: Args) => {
              callback(...args);
          };

/** A single leading space after an SSE field colon. */
const LEADING_SPACE = /^ /u;

/** A retained position no topic has reached: a subscribe that asks from it is answered with a gap at the topic's newest message. */
const UNVERIFIED_CURSOR = Number.MAX_SAFE_INTEGER;

/** Bound on one control POST, so a stalled request cannot hold the stream. Same bound as `sendControl`. */
const LIVE_STREAM_CONTROL_TIMEOUT_MS = 10_000;

/**
 * Derive the control URL from the connect URL (`…/connect` → `…/control`), keeping any
 * query string. The path is split off by hand: a regex over the whole URL backtracks
 * polynomially on a crafted `/connect?/connect?…` input.
 */
const controlUrlFor = (url: string): string => {
    const queryAt = url.indexOf("?");
    const path = queryAt === -1 ? url : url.slice(0, queryAt);

    if (!path.endsWith("/connect")) {
        throw new Error(`connectLiveStream: expected a connect URL ending in "/connect", got "${url}"`);
    }

    return `${path.slice(0, -"/connect".length)}/control${queryAt === -1 ? "" : url.slice(queryAt)}`;
};

/** Parse one SSE block into its `event:` name and joined `data:` payload. */
const parseBlock = (block: string): { data: string; event: string } | undefined => {
    let event = "message";
    const dataLines: string[] = [];

    for (const line of block.split("\n")) {
        if (line.startsWith("event:")) {
            event = line.slice("event:".length).trim();
        } else if (line.startsWith("data:")) {
            dataLines.push(line.slice("data:".length).replace(LEADING_SPACE, ""));
        }
    }

    return dataLines.length === 0 ? undefined : { data: dataLines.join("\n"), event };
};

/** What a stream tracks per followed topic. */
interface TopicState {
    /**
     * The position of the newest message a retained topic has handed this stream. It outlives a connection, so a resubscribe after
     * a drop asks only for what came after, and a frame at or below it is a repeat and is dropped. A topic that keeps nothing never
     * sets one.
     */
    cursor?: number;

    /**
     * The name this client gave the follow when the first subscription took the topic up. It rides every subscribe, and the shard
     * echoes it on the `synced` and `gap` that answer it. A position frame still queued for a follow that was released names an
     * older follow, so it is ignored instead of settling the new follow's replay: it would clear the replay tracking and move the
     * cursor past messages the new follow has yet to receive.
     */
    follow: number;

    /**
     * Set while a fresh follow's replay has not yet ended in `synced` or `gap`; `first` is the position of the first message handed
     * over since. A frame for the follow before it (still queued when its last handle released) can land ahead of the new follow's
     * replay; the replay then arrives below that first position, and the messages under it can no longer be delivered in order, so
     * that is reported as a gap. Stale and replayed frames look the same on the wire, so this is the one moment the difference shows.
     */
    replay?: { first?: number };
}

/** Put one handle's callbacks on a registration; a deferred handle's event and gap callbacks wait until its window has landed. */
const registerHandle = (
    entry: LiveSubscription,
    handle: {
        errorListener: LiveStreamErrorListener | undefined;
        gapListener: ((gap: LiveStreamGap) => void) | undefined;
        listener: ((payload: unknown) => void) | undefined;
    },
    deferred: boolean,
): void => {
    if (handle.errorListener !== undefined) {
        entry.errors.add(handle.errorListener);
    }

    if (deferred) {
        return;
    }

    if (handle.listener !== undefined) {
        entry.handlers.add(handle.listener);
    }

    if (handle.gapListener !== undefined) {
        entry.gaps.add(handle.gapListener);
    }
};

/** A handle added to a topic that was already followed: it has the window to wait for that the first handle's replay already gave the rest. */
interface LateHandle {
    entry: LiveSubscription;
    /** Every frame of the topic seen since the handle asked, by position, so the replay and the live stream meeting at one message deliver it once. */
    frames: Map<number, unknown>;
    gapListener: ((gap: LiveStreamGap) => void) | undefined;
    listener: ((payload: unknown) => void) | undefined;
    /** Whether its request for the window has gone out: one added during the topic's first replay waits for that replay to end. */
    sent: boolean;
    subscriptionId: string;
    topic: string;
}

/**
 * Connect to a live topic stream. See the module docblock.
 * @param url the `connect` route URL (its sibling `control` route is derived)
 */
const connectLiveStream = (url: string, options: ConnectLiveStreamOptions = {}): LiveStream => {
    const fetchImpl = options.fetch ?? fetch;
    const controlUrl = controlUrlFor(url);
    const maxDelayMs = options.maxDelayMs ?? 30_000;
    const idleTimeoutMs = options.idleTimeoutMs ?? SSE_IDLE_TIMEOUT_MS;
    const reconnect = createReconnect({ initialDelayMs: options.retryDelay ?? 1000, maxDelayMs });
    const credentials: RequestCredentials = options.withCredentials === true ? "include" : "same-origin";
    // A `?shard=` connect is served by that shard's DO, so its control calls must
    // name the same shard or they miss the connection (`LIVE_CONNECTION_NOT_FOUND`).
    const shardKey = new URL(url, "https://lunora.invalid").searchParams.get("shard") ?? undefined;

    const subscriptions = new Map<string, LiveSubscription>();

    /**
     * What this stream knows of each topic it follows, from the subscription that took the topic up until the last one releases it.
     * A record exists exactly while some subscription follows the topic, so a frame still queued for a released follow (the replay
     * of a subscribe that was just undone, a publish landing before the shard sees the unsubscribe) finds none and writes no cursor
     * back: the next subscriber would send it as `since` and be told it is current, with none of the retained history.
     */
    const topics = new Map<string, TopicState>();

    /**
     * Handles added to a topic this stream already follows, keyed by the follow each asked the shard for. They are told apart from
     * the topic's own replay: their window arrives on the connection the other handles already read, below the shared cursor, so
     * it is held here until the `synced` or `gap` that names their follow.
     */
    const lateFollows = new Map<number, LateHandle>();
    let followCounter = 0;
    const eventHandlers = new Set<(event: LiveStreamEvent) => void>();

    let connectionId: string | undefined;
    let aborter: AbortController | undefined;
    /** Restarts the reconnect backoff once a connection has stayed up for a stable window; cleared when it ends. */
    let stableTimer: ReturnType<typeof setTimeout> | undefined;
    let closed = false;
    let idCounter = 0;
    /** Set only while the loop sleeps between attempts, so a wake during a live connection or a connect does nothing. */
    let wakeBackoff: (() => void) | undefined;

    /** A generated id that no active subscription holds, so a caller's own `live-N` id is never overwritten. */
    const nextGeneratedId = (): string => {
        let candidate: string;

        do {
            idCounter += 1;
            candidate = `live-${String(idCounter)}`;
        } while (subscriptions.has(candidate));

        return candidate;
    };

    // Read through a function so the compiler does not narrow `closed` to its
    // closed-over initial value inside `run()`'s loop — it is flipped by
    // `close()` from another task, which control-flow analysis cannot see.
    const isClosed = (): boolean => closed;

    /** The refusal every subscription gets once a response has shown this runtime's `fetch` cannot stream. */
    let cannotStream: string | undefined;
    // A function for the same reason as `isClosed`: `pump` sets `cannotStream` where the loop's narrowing cannot see it.
    const streamingRefused = (): boolean => cannotStream !== undefined;

    let resolveReady: (() => void) | undefined;
    let rejectReady: ((error: Error) => void) | undefined;
    const ready = new Promise<void>((resolve, reject) => {
        resolveReady = resolve;
        rejectReady = reject;
    });
    // Rejection is opt-in: a caller that awaits `ready` sees it, and nobody else gets an unhandled rejection.
    ready.catch(() => undefined);

    const headers: Record<string, string> = { ...options.headers };

    /** Tail of each subscription's queued control posts, so one id's requests reach the server in order. */
    const controlChains = new Map<string, Promise<void>>();

    /** Control POSTs in flight, so `close()` can cancel them rather than leave a stalled one holding the stream. */
    const controlAborters = new Set<AbortController>();

    /**
     * POST one control call. Resolves the HTTP status, or `undefined` when the request never completed or
     * did not finish within {@link LIVE_STREAM_CONTROL_TIMEOUT_MS}.
     */
    const postControl = async (body: Record<string, unknown>): Promise<number | undefined> => {
        const abort = new AbortController();
        const timer = setTimeout(() => {
            abort.abort();
        }, LIVE_STREAM_CONTROL_TIMEOUT_MS);

        controlAborters.add(abort);

        try {
            const response = await fetchImpl(controlUrl, {
                body: JSON.stringify(shardKey === undefined ? body : { ...body, shardKey }),
                credentials,
                headers: { "content-type": "application/json", ...headers },
                method: "POST",
                signal: abort.signal,
            });

            // Drain the ack so the connection can be reused by a pooling runtime.
            await response.text();

            return response.status;
        } catch {
            return undefined;
        } finally {
            clearTimeout(timer);
            controlAborters.delete(abort);
        }
    };

    /** Queue a control call behind the previous one for the same subscription id. */
    const control = (subscriptionId: string, body: Record<string, unknown>): Promise<number | undefined> => {
        const previous = controlChains.get(subscriptionId) ?? Promise.resolve();
        // A call still queued when `close()` runs is dropped: `close()` only cancels the request already in flight.
        const run = previous.then(() => (isClosed() ? undefined : postControl(body)));
        const tail = run.then(
            () => undefined,
            () => undefined,
        );

        controlChains.set(subscriptionId, tail);
        tail.then(() => {
            if (controlChains.get(subscriptionId) === tail) {
                controlChains.delete(subscriptionId);
            }

            return undefined;
        }).catch(() => undefined);

        return run;
    };

    const dispatch = (topic: string, payload: unknown): void => {
        for (const entry of subscriptions.values()) {
            if (entry.topic !== topic) {
                continue;
            }

            for (const handler of entry.handlers) {
                try {
                    handler(payload);
                } catch {
                    // A user handler threw; keep delivering to its siblings.
                }
            }
        }

        for (const handler of eventHandlers) {
            try {
                handler({ payload, topic });
            } catch {
                // Ignore a throwing observer.
            }
        }
    };

    const dispatchGap = (topic: string): void => {
        // A snapshot: a listener that releases its handle and follows the topic again adds a registration to the live map, and
        // iterating that would visit it, and call it again, forever. A follow made during this dispatch is told nothing.
        const listeners = [...subscriptions.values()].filter((entry) => entry.topic === topic).flatMap((entry) => [...entry.gaps]);

        for (const listener of listeners) {
            try {
                listener({ topic });
            } catch {
                // A user handler threw; keep telling its siblings.
            }
        }
    };

    /**
     * Forget a topic's state once nothing follows it. A cursor kept past that would grow with every keyed topic a long-lived
     * connection visits, and would make a later subscribe ask for a delta of messages its follower never had a use for.
     */
    const forgetTopicIfUnfollowed = (topic: string): void => {
        if (![...subscriptions.values()].some((entry) => entry.topic === topic)) {
            topics.delete(topic);
        }
    };

    /**
     * What a subscribe for `topic` carries: the name of the follow, and the cursor when the topic has handed this stream one.
     *
     * A subscribe made again after a drop, while the follow's first replay never ended, cannot vouch for its cursor: the
     * message it names may have been a frame left over from the follow before, with the replay's older messages still to come.
     * It asks from a position no topic has reached, which the shard answers with a gap at the topic's newest message.
     */
    const subscribeFieldsFor = (topic: string, resubscribing = false): { follow?: number; since?: number } => {
        const state = topics.get(topic);

        if (state === undefined) {
            return {};
        }

        const { cursor: since, follow } = state;

        if (since === undefined) {
            return { follow };
        }

        return { follow, since: resubscribing && state.replay !== undefined ? UNVERIFIED_CURSOR : since };
    };

    /** Drop a subscription the shard refused for good, and tell the callers that asked for it. */
    const refuse = (subscriptionId: string, entry: LiveSubscription, status: number, message?: string, code?: typeof LIVE_REVOKED_CODE): void => {
        if (subscriptions.get(subscriptionId) !== entry) {
            return;
        }

        subscriptions.delete(subscriptionId);
        forgetTopicIfUnfollowed(entry.topic);

        for (const [follow, late] of lateFollows) {
            if (late.entry === entry) {
                lateFollows.delete(follow);
            }
        }

        for (const listener of entry.errors) {
            try {
                listener({
                    ...(code === undefined ? {} : { code }),
                    ...(message === undefined ? {} : { message }),
                    status,
                    subscriptionId,
                    topic: entry.topic,
                });
            } catch {
                // A user callback threw; the other listeners and the remaining registrations still run.
            }
        }
    };

    /**
     * Register `entry` on the current connection and judge the reply. The reply is judged against the connection the subscribe was
     * sent on: one that lands after a reconnect must not abort the connection that replaced it.
     */
    const sendSubscribe = (subscriptionId: string, entry: LiveSubscription, fields: { follow?: number; since?: number }): void => {
        const sentOn = connectionId;
        const sentAborter = aborter;

        control(subscriptionId, { action: "subscribe", connectionId: sentOn, subscriptionId, topic: entry.topic, ...fields })
            .then((status) => {
                // A subscribe that never reached the shard, failed server-side, names a connection the shard
                // no longer has, or was rejected for an expired credential is retried by reconnecting, which
                // re-registers every active subscription. A reply for a connection that has since been replaced
                // needs no retry: the new connection registers it too. Nor does a reply for a subscription
                // that was released or re-registered meanwhile: a stale failure must not drop the live connection.
                if (status === undefined || status === 401 || status === 404 || status >= 500) {
                    if (sentOn === connectionId && subscriptions.get(subscriptionId) === entry) {
                        sentAborter?.abort();
                    }

                    return undefined;
                }

                // A refusal (403, 409, 429) is final for this subscription: report it rather than leave it registered.
                if (status >= 400) {
                    refuse(subscriptionId, entry, status);
                }

                return undefined;
            })
            .catch(() => undefined);
    };

    /**
     * End a late handle's catch-up: hand it the window it collected, in order, then let it share the topic's live delivery. `gap`
     * says the shard could not give the whole window (or the connection dropped first), so the handle is told to refetch. A handle
     * released while it waited is no longer in the map, and a registration the topic lost meanwhile takes nothing.
     */
    const settleLate = (follow: number, gap: boolean): void => {
        const late = lateFollows.get(follow);

        if (late === undefined) {
            return;
        }

        lateFollows.delete(follow);

        const { entry, frames, gapListener, listener, subscriptionId, topic } = late;

        if (subscriptions.get(subscriptionId) !== entry) {
            return;
        }

        for (const seq of [...frames.keys()].toSorted((a, b) => a - b)) {
            try {
                listener?.(decodeWire(frames.get(seq)));
            } catch {
                // A user handler threw; keep delivering the rest of the window.
            }
        }

        if (listener !== undefined) {
            entry.handlers.add(listener);
        }

        if (gapListener !== undefined) {
            entry.gaps.add(gapListener);

            if (gap) {
                try {
                    gapListener({ topic });
                } catch {
                    // A user handler threw.
                }
            }
        }
    };

    /** The shard's account of a retained topic: where it stands now (`synced`), or that this stream missed some of it (`gap`). */
    const handlePosition = (data: string, gap: boolean): void => {
        let position: { follow?: unknown; latest?: unknown; topic?: unknown };

        try {
            position = JSON.parse(data) as { follow?: unknown; latest?: unknown; topic?: unknown };
        } catch {
            return;
        }

        if (typeof position.topic !== "string" || typeof position.latest !== "number") {
            return;
        }

        const { latest, topic } = position;

        if (typeof position.follow === "number" && lateFollows.get(position.follow)?.topic === topic) {
            settleLate(position.follow, gap);

            return;
        }

        const state = topics.get(topic);

        // Not an answer to the follow now holding the topic: it was queued for one that released it.
        if (state === undefined || position.follow !== state.follow) {
            return;
        }

        state.replay = undefined;

        for (const [follow, late] of lateFollows) {
            if (!late.sent && late.topic === topic) {
                late.sent = true;
                sendSubscribe(late.subscriptionId, late.entry, { follow });
            }
        }

        if (gap) {
            // Continue from where the topic is now, not from where this stream last was. Zero is a position too: a topic that
            // is empty now still reports a gap to a cursor taken before its first messages expired.
            state.cursor = latest;
            dispatchGap(topic);
        } else if (latest > (state.cursor ?? -1)) {
            // A quiet topic still hands over its position, so a later drop is measured against it.
            state.cursor = latest;
        }
    };

    /**
     * The shard ended some of this connection's subscriptions: drop each as a final 403 refusal (no resubscribe, so no
     * reconnect loop). Matched by id AND topic, so an id the caller has since reused for another topic is left alone.
     */
    const handleRevoked = (data: string): void => {
        let revocation: Partial<LiveRevocation>;

        try {
            revocation = JSON.parse(data) as Partial<LiveRevocation>;
        } catch {
            return;
        }

        if (!Array.isArray(revocation.subscriptionIds) || typeof revocation.topic !== "string") {
            return;
        }

        for (const id of revocation.subscriptionIds) {
            const entry = subscriptions.get(id);

            if (entry?.topic === revocation.topic) {
                refuse(id, entry, 403, typeof revocation.reason === "string" ? revocation.reason : undefined, LIVE_REVOKED_CODE);
            }
        }
    };

    /**
     * Account for a retained topic's message at `seq`. Returns `false` when it was already delivered (the replay and the live
     * stream met at it), so the caller drops it.
     */
    const takeSequenced = (topic: string, seq: number): boolean => {
        let state = topics.get(topic);

        const first = state?.replay?.first;

        // The replay of a fresh follow arrived behind a newer frame of the follow before it: what lies below that frame cannot
        // be delivered now, so say so once and let the subscriber refetch.
        if (state !== undefined && first !== undefined && seq < first) {
            state.replay = undefined;
            dispatchGap(topic);
            // Read again: a gap listener may have released the topic, or released and followed it afresh.
            state = topics.get(topic);
        }

        if (state === undefined) {
            return true;
        }

        if (state.cursor !== undefined && seq <= state.cursor) {
            return false;
        }

        state.cursor = seq;

        if (state.replay !== undefined && first === undefined) {
            state.replay.first = seq;
        }

        return true;
    };

    const handleBlock = (block: string): void => {
        const parsed = parseBlock(block);

        if (parsed?.event === LIVE_REVOKED_EVENT_NAME) {
            handleRevoked(parsed.data);

            return;
        }

        if (parsed?.event === LIVE_GAP_EVENT_NAME || parsed?.event === LIVE_SYNCED_EVENT_NAME) {
            handlePosition(parsed.data, parsed.event === LIVE_GAP_EVENT_NAME);

            return;
        }

        if (parsed?.event !== LIVE_EVENT_NAME) {
            return;
        }

        try {
            const frame = JSON.parse(parsed.data) as { data: unknown; seq?: number; topic: string };

            if (typeof frame.seq === "number") {
                for (const late of lateFollows.values()) {
                    if (late.topic === frame.topic) {
                        late.frames.set(frame.seq, frame.data);
                    }
                }

                if (!takeSequenced(frame.topic, frame.seq)) {
                    return;
                }
            }

            dispatch(frame.topic, decodeWire(frame.data));
        } catch {
            // A malformed frame is dropped rather than tearing the stream down.
        }
    };

    /**
     * Re-register every active subscription on the current connection id, at most {@link RESUBSCRIBE_CONCURRENCY}
     * at a time: a client with many topics would otherwise send one POST per topic in the same tick. A transient
     * failure (no reply, 5xx, 404 or 401) aborts the connection, so the reconnect loop registers them again; a
     * refusal is final, as with a fresh subscribe. Statuses are judged in subscription order, as before.
     *
     * Resolves `true` only when every active subscription was registered on the connection this call started
     * on. A connection change stops the workers early; the replacement connection's own resubscribe covers the rest.
     */
    const resubscribeAll = async (): Promise<boolean> => {
        // The drain can outlive this connection: a paced call is claimed later, so it must name the id captured now.
        const sentOn = connectionId;
        const sentAborter = aborter;
        const pending = [...subscriptions];
        const replies = pending.map((): { entry: LiveSubscription; id: string; status: number | undefined } | undefined => undefined);
        // Every worker pulls from this one iterator, so each subscription is claimed by exactly one of them.
        const queue = pending.entries();

        const drain = async (): Promise<void> => {
            for (const [index, [id, entry]] of queue) {
                // The stream dropped or reconnected: the new connection's resubscribe registers what is still active.
                if (connectionId !== sentOn) {
                    return;
                }

                // Unsubscribed or replaced while it waited for a slot: a subscribe now would re-register a topic the caller dropped.
                if (subscriptions.get(id) === entry) {
                    // eslint-disable-next-line no-await-in-loop -- each worker sends its own calls in turn; the worker count is the concurrency
                    const status = await control(id, {
                        action: "subscribe",
                        connectionId: sentOn,
                        subscriptionId: id,
                        topic: entry.topic,
                        ...subscribeFieldsFor(entry.topic, true),
                    });

                    replies[index] = { entry, id, status };
                }
            }
        };

        await Promise.all(Array.from({ length: Math.min(RESUBSCRIBE_CONCURRENCY, pending.length) }, drain));

        // The connection changed: its replies need no action, because the replacement registers everything again.
        if (connectionId !== sentOn) {
            return false;
        }

        for (const reply of replies) {
            if (reply === undefined) {
                continue;
            }

            const { entry, id, status } = reply;

            // No reply, a server error, a missing connection, or an expired credential: reconnect and register again.
            if (status === undefined || status >= 500 || status === 404 || status === 401) {
                sentAborter?.abort();

                return false;
            }

            if (status >= 400) {
                refuse(id, entry, status);
            }
        }

        return true;
    };

    /**
     * The follow a handle added to a topic this stream already follows asks under, or `undefined` when it has no window to ask for.
     * Such a handle (a second hook on the topic, or a second subscription id for it) hears none of the window unless it asks: the
     * shard replays on a subscribe, and sees the follow it already holds. A topic that keeps nothing has no cursor and no window,
     * and before there is a connection the connect registers the topic for every handle. During the first follow's replay the
     * request waits for it to end (`handlePosition`): a window delivered to others already would otherwise read as a gap.
     */
    const lateFollowFor = (topic: string): number | undefined => {
        if (connectionId === undefined || topics.get(topic)?.cursor === undefined) {
            return undefined;
        }

        followCounter += 1;

        return followCounter;
    };

    /**
     * The response has no readable body: React Native's `fetch` has no streaming response, so an SSE connection
     * never delivers, and no reconnect can change that. Every subscription hears why, now or when it subscribes,
     * and `ready` rejects. The stream stays open, not closed: a shared connection is reused by the next
     * subscriber, and `subscribe` on a closed one throws inside a framework effect.
     */
    const failWithoutStreaming = (): void => {
        const message =
            "live stream: this runtime's fetch returned a response without a readable stream body, so live events cannot be delivered. Pass a streaming-capable fetch as the client's `fetch` option (on React Native, `fetch` from `expo/fetch`).";

        cannotStream = message;
        rejectReady?.(new Error(message));
        resolveReady = undefined;
        rejectReady = undefined;

        // A snapshot: `refuse` deletes entries and runs their callbacks, and one that re-subscribes under the
        // same id would otherwise be visited again, forever.
        const pending = [...subscriptions];

        for (const [id, entry] of pending) {
            refuse(id, entry, 0, message);
        }
    };

    const pump = async (response: Response): Promise<void> => {
        // Typed non-null by lib.dom, but a buffering `fetch` (React Native) hands back a response without one.
        const body = response.body as ReadableStream<Uint8Array> | null | undefined;

        // A null body is a connection that ended (a 204, or a proxy answering without one during a deploy):
        // the loop reconnects. Only a body that cannot be read as a stream means the runtime cannot stream.
        if (body === null) {
            connectionId = undefined;

            return;
        }

        if (typeof body?.getReader !== "function") {
            failWithoutStreaming();

            return;
        }

        const header = response.headers.get(LIVE_CONNECTION_HEADER);

        connectionId = header ?? undefined;

        // A 2xx is not proof of a usable stream: a server that accepts and drops at once would
        // otherwise be retried at the base delay forever. The backoff restarts only once the
        // connection has stayed up for a stable window.
        stableTimer = setTimeout(() => {
            reconnect.reset();
        }, SOCKET_STABLE_MS);

        // Subscriptions are registered before the connection reports ready, so
        // an event published right after `ready` resolves reaches a subscriber.
        // The body is read meanwhile: a slow control POST must not hold the
        // stream's bytes unread.
        const registered = (async (): Promise<void> => {
            let complete: boolean;

            try {
                complete = await resubscribeAll();
            } catch {
                // Registration failed outright: reconnect and register again rather than leave `ready` pending.
                aborter?.abort();

                return;
            }

            // Not every subscription reached this connection: leave `ready` pending for the replacement connection.
            if (!complete) {
                return;
            }

            resolveReady?.();
            resolveReady = undefined;
            rejectReady = undefined;
        })();

        const reader = body.getReader();

        const decoder = new TextDecoder();
        let buffer = "";
        // A `\r` ending a read may be the first half of a `\r\n` split across two reads.
        let carriedCr = false;

        // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- the loop exits via the `done` break or the abort below; TS cannot see the reader's side effect
        while (true) {
            let chunk: ReadableStreamReadResult<Uint8Array>;

            try {
                // eslint-disable-next-line no-await-in-loop -- sequential by nature: read a chunk, dispatch its frames, read the next
                chunk = await readOrIdle(reader, idleTimeoutMs);
            } catch (error) {
                // A silent connection (or a failed read) is dead: release it so the run loop reconnects.
                reader.cancel().catch(() => undefined);
                aborter?.abort();

                throw error;
            }

            const { done, value } = chunk;

            if (done) {
                break;
            }

            // Normalise `\r\n` and lone `\r` (SSE allows both) so frame boundaries are always `\n\n`.
            const text = decoder.decode(value, { stream: true });
            const joined: string = carriedCr ? `\r${text}` : text;

            carriedCr = joined.endsWith("\r");
            buffer += (carriedCr ? joined.slice(0, -1) : joined).replaceAll("\r\n", "\n").replaceAll("\r", "\n");

            let index = buffer.indexOf("\n\n");

            while (index !== -1) {
                handleBlock(buffer.slice(0, index));
                buffer = buffer.slice(index + 2);
                index = buffer.indexOf("\n\n");
            }
        }

        connectionId = undefined;
        registered.catch(() => undefined);
    };

    const run = async (): Promise<void> => {
        while (!isClosed() && !streamingRefused()) {
            aborter = new AbortController();

            try {
                // eslint-disable-next-line no-await-in-loop -- the reconnect loop is sequential by design
                const response = await fetchImpl(url, {
                    credentials,
                    headers: { accept: "text/event-stream", ...headers },
                    signal: aborter.signal,
                });

                if (!response.ok) {
                    throw new Error(`live stream connect failed: HTTP ${String(response.status)}`);
                }

                // eslint-disable-next-line no-await-in-loop -- see above
                await pump(response);
            } catch {
                // A fetch failure or a mid-stream throw falls through to the backoff.
            }

            clearTimeout(stableTimer);

            // The connection that id names is gone. A subscribe made during the backoff must not send it:
            // it would be refused, and its refusal would abort the next connect attempt.
            connectionId = undefined;

            // The window a late handle asked for will not arrive on this connection, and the resubscribe that follows asks from the cursor.
            for (const follow of lateFollows.keys()) {
                settleLate(follow, true);
            }

            if (isClosed() || streamingRefused()) {
                return;
            }

            const delay = reconnect.next();

            // eslint-disable-next-line no-await-in-loop -- deliberate backoff between reconnect attempts
            await new Promise<void>((resolve) => {
                const timer = setTimeout(() => {
                    wakeBackoff = undefined;
                    resolve();
                }, delay);

                // The network is back, or the tab is visible again: a wait armed before that says nothing about now.
                wakeBackoff = (): void => {
                    clearTimeout(timer);
                    wakeBackoff = undefined;
                    reconnect.reset();
                    resolve();
                };
            });
        }
    };

    const releaseWake = onNetworkWake(() => {
        wakeBackoff?.();
    });

    run()
        .finally(releaseWake)
        .catch(() => undefined);

    return {
        close: () => {
            closed = true;
            releaseWake();
            aborter?.abort();

            for (const abort of controlAborters) {
                abort.abort();
            }

            controlAborters.clear();
            subscriptions.clear();
            topics.clear();
            lateFollows.clear();
            eventHandlers.clear();

            // Closed before the first connection: `ready` settles instead of hanging.
            rejectReady?.(new Error("connectLiveStream: closed before the first connection"));
            resolveReady = undefined;
            rejectReady = undefined;
        },
        get connectionId() {
            return connectionId;
        },
        onEvent: (handler) => {
            eventHandlers.add(handler);

            return () => eventHandlers.delete(handler);
        },
        ready,
        subscribe: ({ id, onError, onEvent, onGap, topic }) => {
            if (closed) {
                throw new Error("connectLiveStream: subscribe on a closed stream");
            }

            const subscriptionId = id ?? nextGeneratedId();
            const active = subscriptions.get(subscriptionId);

            // The shard keeps one topic per subscription id. Re-using an active id for another topic
            // would leave the old registration in place and drop the new topic's events, so refuse it.
            if (active !== undefined && active.topic !== topic) {
                throw new Error(`connectLiveStream: subscription id "${subscriptionId}" already follows "${active.topic}"; unsubscribe it first`);
            }

            // A re-subscribe on an active id joins that registration: one shard-side subscription
            // carries every handler, and each handle releases only its own.
            const entry: LiveSubscription = active ?? {
                errors: new Set<LiveStreamErrorListener>(),
                gaps: new Set<(gap: LiveStreamGap) => void>(),
                handlers: new Set<(payload: unknown) => void>(),
                refs: 0,
                topic,
            };
            const listener = wrapCallback(onEvent);
            // Wrapped per handle: two handles may pass the same function, and releasing one must not drop the other's.
            const errorListener = wrapCallback(onError);
            const gapListener = wrapCallback(onGap);

            const late = lateFollowFor(topic);

            entry.refs += 1;
            // A late handle takes live delivery once its own window has landed (`settleLate`), so the window is not delivered twice.
            registerHandle(entry, { errorListener, gapListener, listener }, late !== undefined);

            if (active === undefined) {
                // Checked before the entry is registered: it is a fresh follow only when nothing else follows the topic.
                if (!topics.has(topic)) {
                    followCounter += 1;
                    topics.set(topic, { follow: followCounter, replay: {} });
                }

                subscriptions.set(subscriptionId, entry);

                if (cannotStream !== undefined) {
                    const message = cannotStream;

                    // On a later task, as a refusal from the server would arrive: an `onError` that subscribes again
                    // must not recurse into this call.
                    setTimeout(() => {
                        refuse(subscriptionId, entry, 0, message);
                    }, 0);
                }

                // Before the first connect there is no connection id to name, so nothing is sent: the connect
                // registers every active subscription (`resubscribeAll`) once it has one.
                if (connectionId !== undefined && late === undefined) {
                    sendSubscribe(subscriptionId, entry, subscribeFieldsFor(topic));
                }
            }

            if (late !== undefined) {
                const waits = topics.get(topic)?.replay !== undefined;

                lateFollows.set(late, { entry, frames: new Map(), gapListener, listener, sent: !waits, subscriptionId, topic });

                if (!waits) {
                    sendSubscribe(subscriptionId, entry, { follow: late });
                }
            }

            let released = false;

            return () => {
                if (released) {
                    return;
                }

                released = true;

                if (late !== undefined) {
                    lateFollows.delete(late);
                }

                if (listener !== undefined) {
                    entry.handlers.delete(listener);
                }

                if (errorListener !== undefined) {
                    entry.errors.delete(errorListener);
                }

                if (gapListener !== undefined) {
                    entry.gaps.delete(gapListener);
                }

                entry.refs -= 1;

                // Only the last handle tears the registration down, and only while it is still the
                // live one: a stale handle (the stream was closed, or the id was re-registered) is a no-op.
                if (entry.refs > 0 || subscriptions.get(subscriptionId) !== entry) {
                    return;
                }

                subscriptions.delete(subscriptionId);
                forgetTopicIfUnfollowed(topic);
                control(subscriptionId, { action: "unsubscribe", connectionId, subscriptionId, topic }).catch(() => undefined);
            };
        },
    };
};

export { connectLiveStream };
export type { ConnectLiveStreamOptions, LiveStream, LiveStreamEvent, LiveStreamGap, LiveStreamSubscribeError, LiveStreamSubscribeOptions };
