/**
 * {@link withRateLimitStore} gives a hand-rolled `ctx.db` double the bucket store the rate
 * limiter needs; without one the middleware fails closed with a 503. `rateLimits` rows live in
 * their own map, so they stay out of the `inserted` / `patched` arrays tests assert on.
 * Buckets are per wrapper, so limits do not fire mid-test.
 */

/** One stored token-bucket row, matching the `rateLimits` table shape. */
interface BucketRow {
    _id: string;
    key: string;
    prev?: number;
    ts: number;
    value: number;
}

const RATE_LIMIT_TABLE = "rateLimits";

/**
 * Add `rateLimits`-scoped `insert`/`patchIf`/`delete`/`findFirst` to a hand-rolled `ctx.db` double. Returns a new object; the input is untouched.
 */
const withRateLimitStore = (database: Record<string, unknown>): Record<string, unknown> => {
    const byKey = new Map<string, BucketRow>();
    const keyById = new Map<string, string>();
    let sequence = 0;

    const originalInsert = database.insert as ((table: string, document: Record<string, unknown>) => Promise<string>) | undefined;
    const originalDelete = database.delete as ((table: string, id: string) => Promise<void>) | undefined;

    return {
        ...database,

        delete: (table: string, id: string) => {
            const key = keyById.get(id);

            if (key === undefined) {
                return originalDelete?.(table, id) ?? Promise.resolve();
            }

            byKey.delete(key);
            keyById.delete(id);

            return Promise.resolve();
        },

        insert: (table: string, document: Record<string, unknown>) => {
            if (table !== RATE_LIMIT_TABLE) {
                return originalInsert?.(table, document) ?? Promise.resolve(`${table}_new`);
            }

            sequence += 1;

            const id = `rateLimits_${String(sequence)}`;
            const key = String(document.key);

            byKey.set(key, { ...document, _id: id, key } as BucketRow);
            keyById.set(id, key);

            return Promise.resolve(id);
        },

        // The store writes an existing bucket through this compare-and-set, matching the value it
        // read; a stored row with no `prev` answers a `prev: null` condition, as the real store does.
        patchIf: (table: string, id: string, args: { patch: Record<string, unknown>; where: Record<string, unknown> }) => {
            const key = keyById.get(id);

            if (key === undefined) {
                const original = database.patchIf as ((table: string, id: string, args: unknown) => Promise<unknown>) | undefined;

                return original?.(table, id, args) ?? Promise.resolve({ applied: false, doc: null });
            }

            const existing = byKey.get(key);

            if (existing === undefined || !Object.entries(args.where).every(([field, value]) => (Reflect.get(existing, field) ?? null) === (value ?? null))) {
                return Promise.resolve({ applied: false, doc: existing ?? null });
            }

            const updated = { ...existing, ...args.patch };

            byKey.set(key, updated);

            return Promise.resolve({ applied: true, doc: updated });
        },

        // The store reads by equality through `findFirst` (`packages/ratelimit/src/store.ts`),
        // so a bucket is served by its key, and every other table goes to the double.
        findFirst: (table: string, args?: { where?: Record<string, unknown> }) => {
            if (table !== RATE_LIMIT_TABLE) {
                const original = database.findFirst as ((table: string, args?: unknown) => Promise<unknown>) | undefined;

                return original?.(table, args) ?? Promise.resolve(null);
            }

            return Promise.resolve(byKey.get(String(args?.where?.key)) ?? null);
        },
    };
};

export default withRateLimitStore;
