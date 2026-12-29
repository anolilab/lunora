/**
 * `evictOldestEntry` — the FIFO bound for a bounded `Map` cache.
 *
 * Relies on `Map` preserving insertion order — `keys().next().value` is the
 * oldest key. It evicts at most ONE entry (not a drain loop): every caller
 * inserts exactly one entry immediately after calling, so the size stays bounded
 * by `capacity`.
 *
 * This is only the FIFO/bound half. LRU callers (D1 statement cache, sql-store
 * table-name cache) bump a hit to the tail via delete+re-insert on their own
 * `get` path and call this only when inserting a genuinely new key — the recency
 * ordering lives in the caller, the size bound lives here. Pure FIFO/TTL callers
 * (HMAC key cache, relay-probe, poke-buffers) call it unconditionally before insert.
 */
const evictOldestEntry = <K, V>(map: Map<K, V>, capacity: number): void => {
    if (map.size < capacity) {
        return;
    }

    // Insertion-ordered Map keys → the first key is the oldest.
    const oldest = map.keys().next().value;

    if (oldest !== undefined) {
        map.delete(oldest);
    }
};

export { evictOldestEntry };
