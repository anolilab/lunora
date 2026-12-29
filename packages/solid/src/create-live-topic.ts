import type { LiveStreamSubscribeError, LiveTopicOptions, LiveTopicRef, SubscribeLiveTopicOptions } from "@lunora/client";
import { connectionOf, liveTopicSubscription, subscribeLiveTopic } from "@lunora/client";
import type { Accessor } from "solid-js";
import { createSignal } from "solid-js";

import { useLunora } from "./context";
import { trackedArgsEffect } from "./reactive-args";

interface CreateLiveTopicResult<Payload = unknown> {
    /** The shard's refusal of this subscription (403, 409, 429 and similar), or `undefined`. */
    error: Accessor<LiveStreamSubscribeError | undefined>;
    /** The last payload delivered on the topic, or `undefined` until the first event. */
    lastEvent: Accessor<Payload | undefined>;
}

/**
 * Follow the topic `topic` names on the live connection shared by its stream's route. Pass the
 * reference `_generated/live.ts` hands out (`live.posts.post({ postId })`), plain or as an
 * accessor; the route is resolved against the `LunoraClient` from the nearest `LunoraContext`,
 * and `lastEvent` and `onEvent` are typed by the payload the topic declares.
 *
 * `options` may be a plain object or an accessor. The subscription opens when the owner
 * mounts, closes on cleanup, and reopens when the topic or the connection options change.
 * The `onEvent` and `onError` callbacks are not part of that identity: they are read at
 * call time, so a new one is invoked without reopening the subscription.
 */
const createLiveTopic = <Payload>(
    topic: LiveTopicRef<Payload> | Accessor<LiveTopicRef<Payload>>,
    options: LiveTopicOptions<Payload> | Accessor<LiveTopicOptions<Payload>> = {},
): CreateLiveTopicResult<Payload> => {
    const client = useLunora();
    const resolveTopic = typeof topic === "function" ? topic : () => topic;
    const resolveOptions = typeof options === "function" ? options : () => options;
    const resolveSubscription = (): SubscribeLiveTopicOptions => liveTopicSubscription(client, resolveTopic(), resolveOptions());

    const [lastEvent, setLastEvent] = createSignal<Payload | undefined>(undefined);
    const [error, setError] = createSignal<LiveStreamSubscribeError | undefined>(undefined);

    trackedArgsEffect(
        () => connectionOf(resolveSubscription()),
        (connection) => {
            // A new topic starts clean: the previous topic's payload must not render under it.
            setLastEvent(() => undefined);
            setError(() => undefined);

            return subscribeLiveTopic({
                ...connection,
                // Not part of the connection key (a function cannot be keyed): the client's fetch is fixed for its lifetime.
                fetch: client.configuredFetch,
                onError: (refusal) => {
                    setError(() => refusal);
                    resolveSubscription().onError?.(refusal);
                },
                onEvent: (payload) => {
                    setLastEvent(() => payload as Payload);
                    setError(() => undefined);
                    resolveSubscription().onEvent?.(payload);
                },
                onGap: (gap) => {
                    resolveSubscription().onGap?.(gap);
                },
            });
        },
    );

    return { error, lastEvent };
};

export type { CreateLiveTopicResult };
export { createLiveTopic };
