/** `Symbol.for`, so a second copy of this package in one bundle reads the same mark. */
const TAKES_SHARD_REQUEST = Symbol.for("lunora.takesShardRequest");

/** What {@link markTakesShardRequest} marks: a Durable Object instance or prototype, or a handler wrapped as `{ fetch }`. */
interface FetchOwner {
    fetch?: unknown;
}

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
 * Mark `owner.fetch` as taking an in-process host's stand-in for a `Request`.
 * The stand-in answers every member of `Request`, but it is not the platform's
 * own class: `new Request(it)`, `fetch(it)` and `instanceof` fail on it. The
 * mark sits on the function, so a subclass that overrides a marked `fetch` is
 * unmarked again and is handed a real `Request`.
 */
const markTakesShardRequest = (owner: FetchOwner): void => {
    if (typeof owner.fetch === "function") {
        Object.defineProperty(owner.fetch, TAKES_SHARD_REQUEST, { value: true });
    }
};

/** Whether `owner.fetch` carries the mark of {@link markTakesShardRequest}. */
const takesShardRequest = (owner: FetchOwner): boolean => typeof owner.fetch === "function" && Object.hasOwn(owner.fetch, TAKES_SHARD_REQUEST);

export type { FetchOwner, ShardRequestInit };
export { markTakesShardRequest, takesShardRequest };
