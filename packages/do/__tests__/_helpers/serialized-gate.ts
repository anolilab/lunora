import { AsyncLocalStorage } from "node:async_hooks";

import type { ShardDOState } from "../../src/shard-do";
import type createSqliteExec from "./node-sqlite";
import makeState from "./shard-state";

/**
 * A `blockConcurrencyWhile` double that ACTUALLY serializes: a FIFO queue, not
 * the bare passthrough `ShardHost.runSerialized` falls back to when the state
 * omits the hook (see `createShardHost` in `@lunora/platform-cloudflare`).
 * Without it, concurrent `fetch()` calls interleave whether or not the shard
 * serializes them, and a race assertion cannot fail.
 *
 * Workerd's gate does not queue a nested `blockConcurrencyWhile` made from the
 * running callback's own call chain (`handleRpc` → `runInTransaction` →
 * `runSerialized`): it runs in place. A bare mutex would deadlock there.
 * `AsyncLocalStorage` follows one call's await chain without leaking into a
 * sibling, so only a genuinely nested call bypasses the queue.
 */
const makeSerializedState = (database: ReturnType<typeof createSqliteExec>): ShardDOState => {
    let queue: Promise<void> = Promise.resolve();
    const insideGate = new AsyncLocalStorage<true>();

    return {
        ...makeState(database),
        blockConcurrencyWhile: async <T>(callback: () => Promise<T>): Promise<T> => {
            if (insideGate.getStore() === true) {
                return callback();
            }

            const previous = queue;
            const released = Promise.withResolvers<undefined>();

            queue = released.promise;

            await previous;

            try {
                return await insideGate.run(true, callback);
            } finally {
                released.resolve(undefined);
            }
        },
    };
};

export default makeSerializedState;
