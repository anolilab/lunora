/**
 * Test-double support for the RPC rate limiter (`lunora/guards.ts`).
 *
 * Every public mutation/action now carries `.use(dbRateLimit(RATE_LIMITS, …))`,
 * whose store reaches for `ctx.db.query("rateLimits").withIndex("by_key", …)`.
 * The hand-rolled `db` doubles in these tests only implement the per-table
 * `findMany` facade, so the store threw `db.query is not a function` — and the
 * middleware **fails closed**, turning every call into a 503 and masking what
 * the test was actually asserting.
 *
 * {@link withRateLimitStore} wraps such a double with a real in-memory bucket
 * store. Reads and writes for the `rateLimits` table are served from an isolated
 * `Map`, so limiter bookkeeping never lands in the `inserted` / `patched` arrays
 * the tests assert on; every other table delegates to the original double.
 *
 * The buckets are per-wrapper, so each `makeCtx(...)` starts with a full bucket
 * and the limits never fire mid-test. A test that wants to *exercise* a limit
 * should call the procedure past its configured rate.
 */

/** One stored token-bucket row, matching the `rateLimits` table shape. */
interface BucketRow {
    _id: string;
    key: string;
    prev?: number;
    ts: number;
    value: number;
}

/** The narrow slice of the index-range builder `createDbStore` drives. */
interface IndexRange {
    eq: (field: string, value: unknown) => IndexRange;
}

const RATE_LIMIT_TABLE = "rateLimits";

/**
 * Add a working `query()` (plus `rateLimits`-scoped `insert`/`patch`/`patchIf`/`delete`)
 * to a hand-rolled `ctx.db` double. Returns a new object; the input is untouched.
 */
const withRateLimitStore = (database: Record<string, unknown>): Record<string, unknown> => {
    const byKey = new Map<string, BucketRow>();
    const keyById = new Map<string, string>();
    let sequence = 0;

    const originalInsert = database.insert as ((table: string, document: Record<string, unknown>) => Promise<string>) | undefined;
    const originalPatch = database.patch as ((table: string, id: string, patch: Record<string, unknown>) => Promise<void>) | undefined;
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

        patch: (table: string, id: string, patch: Record<string, unknown>) => {
            const key = keyById.get(id);

            if (key === undefined) {
                return originalPatch?.(table, id, patch) ?? Promise.resolve();
            }

            const existing = byKey.get(key);

            if (existing) {
                byKey.set(key, { ...existing, ...patch });
            }

            return Promise.resolve();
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

        query: (table: string) => {
            return {
                withIndex: (_index: string, build: (range: IndexRange) => IndexRange) => {
                    // `createDbStore` builds exactly one `.eq(keyField, storageKey)`;
                    // capture that value rather than modelling a general index scan.
                    let storageKey: unknown;

                    const range: IndexRange = {
                        eq: (_field, value) => {
                            storageKey = value;

                            return range;
                        },
                    };

                    build(range);

                    return {
                        first: () => Promise.resolve(table === RATE_LIMIT_TABLE ? (byKey.get(String(storageKey)) ?? null) : null),
                    };
                },
            };
        },
    };
};

export default withRateLimitStore;
