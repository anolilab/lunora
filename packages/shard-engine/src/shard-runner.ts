/**
 * `ShardRunner` — the host-neutral orchestrator that mounts the Lunora reactive
 * engine on any `@lunora/platform` host.
 *
 * The runner owns the operations that are the same on every host: resolving a
 * socket to its stable identity, enumerating live sockets, deferring background
 * work, and composing the single-writer gate with the durable transaction. A
 * host wrapper (`ShardDO` on Cloudflare) keeps only what is genuinely
 * provider-specific.
 *
 * The request router, reactive subscription refresh, and poke protocol have not
 * moved yet; they are injected through the `handlers` option, so `handleFetch`
 * and `handleAlarm` remain a stable seam while that extraction continues.
 */

import type { ShardHost, SocketHandle, SocketHost } from "@lunora/platform";

import type { ShardSocketLike } from "./types";

/** Options accepted by {@link ShardRunner}. */
export interface ShardRunnerOptions {
    /**
     * Host-specific handlers that implement `handleFetch` / `handleAlarm` for
     * this slice. As the engine is extracted, these hooks will shrink and
     * eventually disappear.
     */
    handlers?: {
        /** Platform-specific alarm implementation. */
        handleAlarm?: () => Promise<void>;
        /** Platform-specific fetch implementation. */
        handleFetch?: (request: Request) => Promise<Response>;
    };
}

/**
 * Host-neutral shard engine runner.
 *
 * One instance per shard. It is intentionally cheap to construct so the
 * host can create it eagerly in its constructor.
 */
export class ShardRunner {
    /** The shard execution slot this runner operates on. */
    public readonly shardHost: ShardHost;

    /** The socket subscription host this runner operates on. */
    public readonly socketHost: SocketHost;

    /** Construction-time options, including host-specific handler overrides. */
    public readonly options: ShardRunnerOptions;

    public constructor(shardHost: ShardHost, socketHost: SocketHost, options: ShardRunnerOptions = {}) {
        this.shardHost = shardHost;
        this.socketHost = socketHost;
        this.options = options;
    }

    /** The shard key this runner serves, when the host names its shards. */
    public get shardKey(): string | undefined {
        return this.shardHost.shardKey;
    }

    /**
     * Resolve a socket handed to a message or close callback to the identity the rest of the engine keys on.
     *
     * Per-socket state lives in `WeakMap`s keyed by the object passed, so two objects for one socket miss every
     * lookup with no error. Where the transport socket is the `SocketHandle` (Cloudflare) this is the identity,
     * but the contract lets a host wrap, and this call reconciles the two. A socket the host cannot map is one
     * enumeration cannot see either, so the raw object is safe to return.
     */
    public socketFor(raw: unknown): ShardSocketLike {
        return this.socketHost.handleFor(raw) ?? (raw as ShardSocketLike);
    }

    /** Live sockets for this shard, optionally narrowed to one fan-out tag. */
    public sockets(tag?: string): SocketHandle[] {
        return this.socketHost.getSockets(tag);
    }

    /**
     * Let `work` outlive the current response where the host supports it.
     *
     * Returns whether the host took ownership, so a caller that must not drop
     * the work can await it instead of assuming it was scheduled.
     */
    public background(work: Promise<unknown>): boolean {
        if (this.shardHost.waitUntil === undefined) {
            return false;
        }

        this.shardHost.waitUntil(work);

        return true;
    }

    /**
     * Run `work` as a durable, serialized mutation: the single-writer gate wraps
     * the transaction, so the commit boundary cannot interleave with another
     * dispatch on this shard.
     *
     * Both halves are required and belong together — a transaction without the
     * gate could interleave with a concurrent handler, and the gate without a
     * transaction would not roll back. Composing them here means a host cannot
     * accidentally take one and not the other.
     *
     * `onCommitted` runs INSIDE the gate, once the commit has landed and before
     * the next dispatch is admitted — the only point in this composition where
     * "this transaction committed" and "no other transaction has committed
     * since" are both true. A host uses it to order work that must follow the
     * commit sequence (the after-commit side effects of `ShardDO`); it is
     * deliberately synchronous, because awaiting remote I/O here would hold the
     * single-writer gate for its duration and stall every other dispatch on the
     * shard. Enqueue here, await outside.
     * @param work the transactional body
     * @param onCommitted called in commit order, inside the gate, after the commit
     */
    public async runInTransaction<T>(work: () => Promise<T>, onCommitted?: () => void): Promise<T> {
        return this.shardHost.runSerialized(async () => {
            const result = await this.shardHost.transaction(work);

            onCommitted?.();

            return result;
        });
    }

    /**
     * Handle an HTTP request routed to this shard.
     *
     * Delegates to the host-specific `handlers.handleFetch` while the request
     * router still lives in the host wrapper; returns a 501 when a host mounts
     * the runner without one.
     */
    public async handleFetch(request: Request): Promise<Response> {
        if (this.options.handlers?.handleFetch) {
            return this.options.handlers.handleFetch(request);
        }

        return new Response("Not implemented", { status: 501 });
    }

    /**
     * Handle a scheduled alarm wake-up for this shard.
     *
     * Delegates to the host-specific `handlers.handleAlarm` when supplied,
     * otherwise no-ops.
     */
    public async handleAlarm(): Promise<void> {
        if (this.options.handlers?.handleAlarm) {
            await this.options.handlers.handleAlarm();
        }
    }
}
