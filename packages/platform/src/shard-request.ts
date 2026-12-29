/**
 * What a worker hands a shard when both run in one process: the parts of a
 * request, from which the host builds something cheaper than a `Request`.
 */
interface ShardRequestInit {
    body: string;
    headers: Record<string, string>;
    method: string;
    signal?: AbortSignal;
}

/**
 * What an in-process host can send a request to: a Durable Object instance, a
 * handler function or a shard stub.
 */
interface ShardRequestTarget {
    /**
     * `true` when the target takes the host's stand-in for a `Request`. The
     * stand-in answers every member of `Request`, but it is not the platform's own
     * class: `new Request(it)`, `fetch(it)` and `instanceof` fail on it. A target
     * that does not say so is handed a real `Request`.
     */
    readonly takesShardRequest?: boolean;
}

export type { ShardRequestInit, ShardRequestTarget };
