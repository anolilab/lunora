/**
 * Present a {@link NodeShard} in the shape `ShardDO` expects of a
 * `DurableObjectState`, so the real shard class can run on this host.
 *
 * # Why this exists, and why it is the wrong shape long-term
 *
 * `@lunora/do`'s `ShardDO` is the shard request handler — the thing a resolved
 * stub's `fetch` has to reach for an app to actually serve a query. Its
 * constructor takes a `state` and builds the Cloudflare adapters from it
 * itself (`createShardHost(state)`, `createSocketHost(state)`), so it cannot be
 * handed the `@lunora/platform` contracts a host already implements. The
 * platform seam stops one layer below where it needs to be.
 *
 * That leaves two options: fork `ShardDO`, or adapt in the other direction —
 * project this host's contracts back into the `DurableObjectState` shape
 * `ShardDO` will re-adapt into contracts. This module is the second, and it is
 * deliberately the smaller mistake: it is ~100 lines that disappear the day
 * `ShardDO` accepts a `ShardPlatform`, whereas a fork is 8,700 lines that
 * diverge forever.
 *
 * It is honest about being a bridge rather than a destination. Recorded as a
 * finding in `plans/234-node-host-findings.md`; the fix belongs in
 * `@lunora/do`, not here.
 *
 * # What makes it viable
 *
 * `ShardDOState` is fully structural, and almost every member is optional —
 * only `acceptWebSocket`, `getWebSockets` and `storage.sql` are required,
 * because the class is already driven by plain-object doubles in its own unit
 * suite. Every member below is backed by a real implementation rather than a
 * stub: SQL and transactions by `better-sqlite3`, alarms by the durable
 * `_lunora_alarm` row, the key-value surface by `_lunora_kv`, and sockets by
 * the persisted registry. Nothing here is a no-op that would let a request
 * appear to succeed while doing nothing.
 */

import type { NodeShardKvListOptions } from "./node-kv-store";
import type { NodeShard } from "./node-shard-registry";

/**
 * The `DurableObjectState` subset `ShardDO` consumes.
 *
 * Declared here rather than imported so this package keeps no dependency on
 * `@lunora/do` (which depends on `@lunora/platform-cloudflare`, and through it
 * on Cloudflare's types). Structural typing does the rest: a value of this type
 * satisfies `ShardDO`'s constructor parameter without the two ever meeting at
 * the type level.
 */
export interface NodeShardState {
    acceptWebSocket: (socket: unknown, tags?: string[]) => void;
    blockConcurrencyWhile: <T>(callback: () => Promise<T>) => Promise<T>;
    getWebSockets: (tag?: string) => unknown[];
    id: { name?: string };
    /** Open a connection pair. Read by `@lunora/platform-cloudflare`'s socket host, which has no `WebSocketPair` here. */
    openSocketPair: () => { client: unknown; server: unknown };

    /**
     * The shard host's read gate, which `@lunora/platform-cloudflare`'s `createShardHost` passes through as
     * `ShardHost.runShared`: one shared connection has no input gate, so a query has to wait for an open mutation here.
     */
    runShared?: <T>(function_: () => Promise<T>) => Promise<T>;
    storage: {
        delete: (key: string) => Promise<boolean>;
        deleteAlarm: () => Promise<void>;
        get: <T = unknown>(key: string) => Promise<T | undefined>;
        getAlarm: () => Promise<number | null>;
        list: <T = unknown>(options?: NodeShardKvListOptions) => Promise<Map<string, T>>;
        put: (key: string, value: unknown) => Promise<void>;
        setAlarm: (scheduledTime: Date | number) => Promise<void>;
        sql: {
            readonly databaseSize?: number;
            exec: (query: string, ...bindings: unknown[]) => unknown;
        };
        transaction: <T>(closure: () => Promise<T>) => Promise<T>;
    };
    /** Build the upgrade response for a pair's client end. A Node `Response` cannot carry status 101, so this is a marker. */
    upgradeResponse: (client: unknown) => Response;
    waitUntil: (promise: Promise<unknown>) => void;
}

/**
 * Project a shard's platform contracts into the `DurableObjectState` shape.
 *
 * Deliberately **not** exposing the native-PITR members
 * (`getBookmarkForTime` / `getCurrentBookmark` /
 * `onNextSessionRestoreBookmark`) or `setWebSocketAutoResponse`: those are
 * Cloudflare runtime features with no Node equivalent, and `ShardDO` probes for
 * each before use. Omitting them takes the documented degraded path — the same
 * one local `wrangler dev` takes — whereas supplying a stub that resolves would
 * report a point-in-time restore that never happened.
 */

/**
 * `onBlockConcurrency` sees each `blockConcurrencyWhile` promise as it starts, so a caller can tell when the work an object's
 * constructor gated behind it has finished (see `createNodeDurableObjectFactory`).
 */
export const createNodeShardState = (shard: NodeShard, onBlockConcurrency?: (work: Promise<unknown>) => void): NodeShardState => {
    return {
        // The socket host adopts the transport AS its handle and stamps
        // `serializeAttachment`/`deserializeAttachment`/`close` onto it, so
        // there is nothing to bridge here and — the part that matters —
        // `getWebSockets` below hands back the very objects the adapter
        // accepted. Cloudflare's `createSocketHost` returns the runtime socket
        // from `accept`/`handleFor` and enumerates the same objects from
        // `getSockets`; a host that enumerated a second, wrapper object made
        // every fan-out frame (pokes, deltas, relay broadcast) write into an
        // in-process array instead of the wire, and made per-socket memos and
        // `ws !== closing` comparisons miss.
        acceptWebSocket: (socket, tags) => {
            shard.sockets.accept(socket, undefined, tags);
        },
        blockConcurrencyWhile: (callback) => {
            const work = shard.shard.runSerialized(callback);

            onBlockConcurrency?.(work);

            return work;
        },
        getWebSockets: (tag) => shard.sockets.getSockets(tag),
        // `ShardDO` reads `id.name` to detect the root shard (`__root__`), so
        // this has to carry the real key rather than an opaque id.
        id: { name: shard.shardKey },
        storage: {
            delete: (key) => {
                if (Array.isArray(key)) {
                    return Promise.all(key.map((entry) => shard.kv.delete(entry))).then((results) => results.some(Boolean));
                }

                return shard.kv.delete(key);
            },
            deleteAlarm: async () => {
                await shard.shard.alarms.delete();
            },
            get: (key) => shard.kv.get(key),
            getAlarm: async () => shard.shard.alarms.get(),
            list: (options) => shard.kv.list(options),
            put: async (key, value) => {
                if (typeof key === "string") {
                    await shard.kv.put(key, value);

                    return;
                }

                for (const [entryKey, entryValue] of Object.entries(key)) {
                    // eslint-disable-next-line no-await-in-loop -- preserve entry order for multi-key puts
                    await shard.kv.put(entryKey, entryValue);
                }
            },
            setAlarm: async (scheduledTime) => {
                await shard.shard.alarms.set(scheduledTime);
            },
            sql: {
                // A live getter, matching the contract's "recomputed on each
                // read, do not cache" note — a cached size reports the shard's
                // birth weight for its whole life.
                get databaseSize(): number | undefined {
                    return shard.shard.sql.databaseSize;
                },
                exec: (query, ...bindings) => shard.shard.sql.exec(query, ...bindings),
            },
            transaction: (closure) => shard.shard.transaction(closure),
        },
        waitUntil: (promise) => {
            shard.shard.waitUntil?.(promise);
        },
        openSocketPair: () => shard.sockets.newPair(),
        ...(shard.shard.runShared === undefined ? {} : { runShared: shard.shard.runShared }),
        upgradeResponse: (client) => shard.sockets.upgradeResponse(client),
    };
};

/** The two socket hooks a `ShardDO` runs on the Cloudflare runtime's behalf. */
export interface ShardSocketHooks {
    // Method syntax on purpose: a method's parameters are bivariant, so a `ShardDO` whose hooks take its own socket type is accepted.
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps the parameters bivariant, see above
    webSocketClose(ws: unknown, code: number, reason: string, wasClean: boolean): unknown;
    // eslint-disable-next-line @typescript-eslint/method-signature-style -- method syntax keeps the parameters bivariant, see above
    webSocketMessage(ws: unknown, message: string | ArrayBuffer): unknown;
}

/**
 * Deliver a shard's inbound socket events. The Cloudflare runtime calls
 * `webSocketMessage` and `webSocketClose` on the Durable Object for a hibernated
 * socket. On Node nothing does, so the embedder calls this once per shard
 * instance, at the same point it builds the shard.
 */
export const bindShardSockets = (shard: ShardSocketHooks, inbound: Pick<NodeShard["inbound"], "onClose" | "onMessage">): void => {
    // An async function runs its body synchronously up to the first `await`, so the hook is still called now, and a
    // synchronous throw from it becomes a rejection that reaches the same handler as an async failure.
    const deliverMessage = async (socket: unknown, data: string | ArrayBuffer): Promise<void> => {
        await shard.webSocketMessage(socket, data);
    };

    inbound.onMessage((socket, data) => {
        // A handler error must not take the process down, and the Cloudflare runtime logs the same failure for a Durable Object.
        // The executor runs synchronously, so the hook is still called now; a synchronous throw from it becomes a rejection
        // and reaches the same log line as an async failure.
        deliverMessage(socket, data).catch((error: unknown) => {
            // eslint-disable-next-line no-console -- the frame is dropped, so the failure is only visible here
            console.error("[lunora] webSocketMessage threw:", error);
        });
    });

    inbound.onClose(async (socket, code, reason, wasClean) => {
        // Awaited so the host releases the socket only after the hook has run.
        try {
            await shard.webSocketClose(socket, code, reason, wasClean);
        } catch (error: unknown) {
            // eslint-disable-next-line no-console -- the close has already happened; only the hook's failure is reported
            console.error("[lunora] webSocketClose threw:", error);
        }
    });
};
