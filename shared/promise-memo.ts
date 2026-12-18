/**
 * `memoizePromise` — the keyed "initialise this once, and let a failure retry"
 * cache shared by every lazily-built async singleton in the codebase: the
 * per-tool x402 charge middleware (`@lunora/mcp`), the per-procedure one
 * (`@lunora/x402`), and the per-secret HMAC key cache (`shared/hmac-key.ts`).
 *
 * Each had hand-rolled the same three moves — look the key up, start the work
 * and store the PROMISE (not the value, so concurrent callers coalesce onto one
 * run), drop the entry if it rejects. Storing the promise is the load-bearing
 * half: a burst of first calls in a cold isolate then pays one initialisation
 * instead of one each.
 *
 * ## Why a rejection must not stay cached
 *
 * These caches hold work that reaches the network — fetching a facilitator's
 * supported schemes, importing a key. A transient outage that lands in the map
 * as a rejected promise is served to every later caller for the isolate's whole
 * life, turning one bad second into minutes of hard failure. So a rejection
 * evicts.
 *
 * ## Why the eviction is conditional
 *
 * The obvious `.catch(() => { map.delete(key) })` deletes whatever is under
 * `key` at rejection time, which need not be the entry it started. A slow first
 * attempt that fails after a second caller has already evicted it and installed
 * a fresh, healthy promise would delete that one — the retry loses its cache and
 * the next caller starts a third run. Comparing identity before deleting makes
 * an entry only ever able to evict itself.
 *
 * ## Why a waiter must be able to outlive the request that started the work
 *
 * On Workers a promise can only settle inside the request that created it. If that request is
 * cancelled (a client disconnecting during a cold start) while the work is in flight, the entry
 * stays in the map for good: the creator's own eviction handler never runs. A later request that
 * awaits it is then failed by the runtime ("This promise was created by a request that has since
 * ended, so it can never settle"), and so is every request after it, for the life of the isolate.
 * A caller that finds an entry in that state evicts it and starts the work itself.
 *
 * The runtime's wording is the only handle there is: the check matches that message, so it is inert
 * on a runtime that reports the condition differently. It has been seen in production but not
 * reproduced against the `workerd` the repository ships, so it is exercised with a simulated error.
 *
 * The FIFO bound is `evictOldestEntry`'s, not a second implementation. That
 * helper's contract — "every caller inserts exactly one entry immediately after
 * calling" — is structurally true here, where it used to be a promise each
 * caller kept on its own.
 *
 * Like the other `shared/` helpers this is deliberately **not** a package:
 * consumers import it by relative path and the bundler inlines it — no runtime
 * dependency edge. Keep it genuinely zero-dependency. A consumer that sets
 * `rootDir` in its `tsconfig.json` must drop it (a set `rootDir` raises TS6059
 * for this out-of-package file under `tsc --noEmit`).
 */
import { evictOldestEntry } from "./evict-oldest";

/**
 * What {@link memoizePromise} needs of its cache. A `Map` fits, and so does a `WeakMap` keyed on an object (a
 * binding, a schema), which only a cache without a FIFO bound may be.
 */
interface PromiseCache<K, V> {
    delete: (key: K) => unknown;
    get: (key: K) => Promise<V> | undefined;
    set: (key: K, value: Promise<V>) => unknown;
}

/** The runtime's error for awaiting a promise whose creating request has ended (see the module docblock). */
const ORPHANED_PROMISE = /created by a request that has since ended/iu;

const isOrphanedPromise = (error: unknown): boolean => error instanceof Error && ORPHANED_PROMISE.test(error.message);

/**
 * The promise stored under `key`, starting (and storing) one via `start` on the
 * first call.
 *
 * Concurrent callers for the same key share one run. A rejection removes the
 * entry — but only while the entry is still the one this call installed — so the
 * next caller retries instead of being handed the old failure. A caller that
 * finds the entry orphaned by a request that has ended evicts it and starts its
 * own run (see the module docblock).
 *
 * `maxEntries` bounds the map: the oldest entry is evicted immediately before a
 * new one is stored, never on a hit (a hit adds no entry). Omit it for a cache
 * whose keys are a closed set — a declared tool name, a `functionPath` — where
 * there is nothing to bound.
 * @param map The cache. With `maxEntries` it must be an insertion-ordered `Map`, so the bound evicts FIFO.
 * @param key The cache key.
 * @param start Starts the work. Called only on a miss.
 * @param maxEntries Optional FIFO bound on the map's size.
 * @returns The cached or freshly started promise.
 */
const memoizePromise = <K, V>(map: PromiseCache<K, V>, key: K, start: () => Promise<V>, maxEntries?: number): Promise<V> => {
    const cached = map.get(key);

    if (cached !== undefined) {
        return cached.catch((error: unknown) => {
            if (!isOrphanedPromise(error)) {
                throw error;
            }

            if (map.get(key) === cached) {
                map.delete(key);
            }

            return memoizePromise(map, key, start, maxEntries);
        });
    }

    if (maxEntries !== undefined) {
        evictOldestEntry(map as Map<K, Promise<V>>, maxEntries);
    }

    const pending = start().catch((error: unknown) => {
        // Identity-checked: only evict the entry THIS call installed. See the
        // module docblock — an unconditional delete can drop a healthy retry
        // that replaced this one while it was still in flight.
        if (map.get(key) === pending) {
            map.delete(key);
        }

        throw error;
    });

    map.set(key, pending);

    return pending;
};

export type { PromiseCache };
export { memoizePromise };
