"use client";

import type { LiveStreamSubscribeError, LiveTopicOptions, LiveTopicRef } from "@lunora/client";
import { liveTopicSubscription, subscribeLiveTopic } from "@lunora/client";
import { stableWireKey } from "@lunora/wire";
import { useEffect, useRef, useState } from "react";

import { useLunora } from "./lunora-provider";

/** Options for {@link useLiveTopic}: the transport tuning and callbacks, with the callbacks read through a ref. */
type UseLiveTopicOptions<Payload = unknown> = LiveTopicOptions<Payload>;

interface UseLiveTopicResult<Payload = unknown> {
    /** Set when the shard refuses the subscription (403, 409, 429 and similar). */
    error: LiveStreamSubscribeError | undefined;
    /** The last payload delivered on the topic, or `undefined` until the first event. */
    lastEvent: Payload | undefined;
}

interface LiveTopicState {
    error: LiveStreamSubscribeError | undefined;
    /** The client's `fetch` the value arrived through: a new one opens a new stream, as a new `key` does. */
    fetch: typeof fetch | undefined;
    key: string;
    lastEvent: unknown;
}

/**
 * `useLiveTopic` — follow one live topic of a `defineLiveStream` for the life of
 * the component. Pass the reference `_generated/live.ts` hands out
 * (`live.posts.post({ postId })`): the stream's route is resolved against the
 * `LunoraClient` from the nearest `<LunoraProvider>`, and `lastEvent` and `onEvent`
 * are typed by the payload the topic declares.
 *
 * It is a lifecycle wrapper over `subscribeLiveTopic`: the connection itself is
 * shared by URL, so mounting this hook ten times still opens one stream. It
 * subscribes on mount, unsubscribes on unmount, and resubscribes only when the
 * connection inputs (topic, shard, credentials, headers, retry tuning) change.
 * Building the reference inline on every render is fine, since only its content
 * counts. Changing `onEvent` or `onError` identity does not resubscribe — the
 * latest callback is read through a ref.
 *
 * It is a no-op during SSR: effects do not run on the server, so the hook returns
 * its initial values there.
 */
// eslint-disable-next-line func-style -- a generic arrow `<Payload>(…) =>` is misread as JSX in this package's TSX-mode parser (see use-admin-auth.ts for the same workaround).
function useLiveTopic<Payload>(topic: LiveTopicRef<Payload>, options: UseLiveTopicOptions<Payload> = {}): UseLiveTopicResult<Payload> {
    const subscription = liveTopicSubscription(useLunora(), topic, options);
    // Anything that changes which stream is opened lands in `connectionKey`; the callbacks are left
    // out so their identity never matters, and `stableWireKey` ignores property order, so the same
    // headers in a new order do not resubscribe.
    const { fetch: configuredFetch, headers, idleTimeoutMs, maxDelayMs, retryDelay, sessionKey, topic: wireTopic, url, withCredentials } = subscription;
    const connectionKey = stableWireKey({ headers, idleTimeoutMs, maxDelayMs, retryDelay, sessionKey, topic: wireTopic, url, withCredentials });

    const [state, setState] = useState<LiveTopicState>();
    const current = state?.key === connectionKey && state.fetch === configuredFetch ? state : undefined;

    // Latest options, so callback identity never re-runs the subscribe effect. Declared
    // before the subscribe effect, so it has already run when the subscription reads it.
    const latestRef = useRef(subscription);

    useEffect(() => {
        latestRef.current = subscription;
    });

    useEffect(() => {
        const unsubscribe = subscribeLiveTopic({
            ...latestRef.current,
            onError: (error) => {
                setState((previous) => {
                    return {
                        error,
                        fetch: configuredFetch,
                        key: connectionKey,
                        lastEvent: previous?.key === connectionKey && previous.fetch === configuredFetch ? previous.lastEvent : undefined,
                    };
                });
                latestRef.current.onError?.(error);
            },
            onEvent: (payload) => {
                setState({ error: undefined, fetch: configuredFetch, key: connectionKey, lastEvent: payload });
                latestRef.current.onEvent?.(payload);
            },
            onGap: (gap) => {
                latestRef.current.onGap?.(gap);
            },
        });

        return () => {
            unsubscribe();
            // A retired subscription's value must not come back when the hook
            // returns to this topic before the next event arrives.
            setState(undefined);
        };
        // react-doctor-disable-next-line react-doctor/exhaustive-deps -- intentional: the subscription re-opens on `connectionKey`, a key over every connection field (url, topic, credentials, retry tuning, headers, sessionKey), and on the client's configured `fetch`, which is a function and so cannot be part of the key. The field values are read from `latestRef`, so a caller passing a fresh `headers` literal with the same content does not resubscribe. The callbacks are read through `latestRef` too, so their identity never resubscribes.
    }, [connectionKey, configuredFetch]);

    return { error: current?.error, lastEvent: current?.lastEvent as Payload | undefined };
}

export type { UseLiveTopicOptions, UseLiveTopicResult };
export { useLiveTopic };
