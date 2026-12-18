import type { CustomAdapter } from "better-auth/adapters";
import { createAdapterFactory } from "better-auth/adapters";

import { decodeAuthDate, encodeAuthDate } from "./date-codec";
import type { DoStorageLike } from "./do-store";
import { doExecutor, doTransactionRunner } from "./do-store";
import { provisionedExecutor } from "./provision";
import { d1TableInfo, doTableInfo, withAuthSchemaCheck } from "./schema-check";
import type { SqlExecutor } from "./sql-store";
import { createSqlAuthStore, d1Executor } from "./sql-store";
import type { AuthRow, AuthStore } from "./store";

/**
 * Runs `closure` atomically. Supplied by stores whose backend has real
 * transactions — a Durable Object's storage does; D1 does not.
 */
type TransactionRunner = <R>(closure: () => Promise<R>) => Promise<R>;

// better-auth's `CustomAdapter` methods are generic over the caller's row type;
// our store speaks the opaque `AuthRow`. These three name that (necessary)
// boundary conversion per result shape, so the unsound-but-required cast lives in
// one labelled place instead of scattered `as never` at every return.

/** A single stored row, as better-auth's generic result. */
const asRow = (row: AuthRow): never => row as never;

/** A stored row or "not found" — better-auth's contracts return `null` for the miss. */
// eslint-disable-next-line unicorn/no-null -- better-auth's findOne/update/consumeOne return null when nothing matched
const asRowOrNull = (row: AuthRow | undefined): never => (row ?? null) as never;

/** A page of stored rows, as better-auth's generic result. */
const asRows = (rows: AuthRow[]): never => rows as never;

/** Translate better-auth's cleaned CRUD calls onto an {@link AuthStore}. */
const customAdapter = (store: AuthStore): CustomAdapter => {
    return {
        consumeOne: async ({ model, where }) => asRowOrNull(await store.consumeOne(model, where)),
        count: async ({ model, where }) => store.count(model, where ?? []),
        create: async ({ data, model }) => asRow(await store.create(model, data)),
        delete: async ({ model, where }) => {
            await store.remove(model, where);
        },
        deleteMany: async ({ model, where }) => store.remove(model, where),
        findMany: async ({ limit, model, offset, sortBy, where }) => asRows(await store.read(model, { limit, offset, sortBy, where: where ?? [] })),
        findOne: async ({ model, where }) => {
            const [row] = await store.read(model, { limit: 1, where });

            return asRowOrNull(row);
        },
        incrementOne: async ({ increment, model, set, where }) => asRowOrNull(await store.incrementOne(model, where, increment, set)),
        update: async ({ model, update, where }) => {
            const [row] = await store.update(model, where, update as AuthRow);

            return asRowOrNull(row);
        },
        updateMany: async ({ model, update, where }) => {
            const updated = await store.update(model, where, update as AuthRow);

            return updated.length;
        },
    };
};

/**
 * A better-auth database adapter backed by an {@link AuthStore} — the bridge
 * that routes better-auth's reads and writes through Lunora's data layer
 * instead of better-auth's built-in D1/Kysely adapter. Pass the result as
 * `createAuth({ database: lunoraAuthAdapter(store) })`; better-auth's
 * `createAdapterFactory` handles id generation, default values, field-name
 * mapping and output shaping, so this only translates the cleaned CRUD calls
 * onto the store.
 *
 * ```ts
 * const auth = createAuth({
 *     secret: env.AUTH_SECRET,
 *     emailAndPassword: { enabled: true },
 *     database: lunoraAuthAdapter(lunoraStore), // lunoraStore writes via ctx.db
 * });
 * ```
 *
 * Scope: the {@link AuthStore} interface is single-table CRUD. better-auth's
 * relational `join` reads (an advanced opt-in) are not handled — pair the
 * adapter with `disableJoins` or let better-auth fall back to per-table reads.
 *
 * No schema check either: an {@link AuthStore} is opaque CRUD with nothing to
 * introspect, so better-auth logs that validation is unavailable for this adapter
 * and proceeds. {@link lunoraD1Adapter} and {@link lunoraDoAdapter} know which
 * SQLite backend they sit on and register one — see `schema-check.ts`.
 */
const lunoraAuthAdapter = (store: AuthStore, runInTransaction?: TransactionRunner): ReturnType<typeof createAdapterFactory> => {
    type AdapterOptions = Parameters<ReturnType<typeof createAdapterFactory>>[0];

    /**
     * better-auth's own shape for the config entry. It differs from
     * {@link TransactionRunner}: the adapter's callback receives a transaction-scoped
     * adapter, whereas a store's runner merely brackets a closure.
     */
    type AdapterTransaction = Parameters<typeof createAdapterFactory>[0]["config"]["transaction"];

    /**
     * Build the factory. `transaction` yields the config entry for a given set of
     * better-auth options — `false` for stores with no atomicity (D1), or a wrapper
     * around the store's runner for those that have it.
     */
    const factory =
        (transaction: (options: AdapterOptions) => AdapterTransaction): ReturnType<typeof createAdapterFactory> =>
        (options) =>
            createAdapterFactory({
                adapter: (): CustomAdapter => customAdapter(store),
                config: {
                    adapterId: "lunora",
                    adapterName: "Lunora Adapter",
                    // Plugins that need atomicity (notably `@better-auth/scim`) check for a
                    // transaction *function* here and refuse the adapter otherwise.
                    transaction: transaction(options),
                    // Conservative flags so the adapter is store-agnostic: better-auth
                    // serializes booleans/json to primitives before a write and parses them
                    // back after a read, so a store — in-memory or SQL — only ever handles
                    // primitives, never schema-aware codecs.
                    supportsBooleans: false,
                    // Dates are the exception: better-auth would serialise them as ISO
                    // strings, while `authTables` declares them `v.date()` (epoch ms) and
                    // Lunora re-validates the whole row on every `ctx.db.patch`. So they
                    // reach the transforms below as `Date`s and are stored as numbers.
                    // The where-clause path runs the same input transform, so a range
                    // filter binds a number against a number.
                    supportsDates: true,
                    customTransformInput: ({ data, fieldAttributes }): unknown => (fieldAttributes.type === "date" ? encodeAuthDate(data) : (data as unknown)),
                    customTransformOutput: ({ data, fieldAttributes }): unknown => (fieldAttributes.type === "date" ? decodeAuthDate(data) : (data as unknown)),
                    supportsJSON: false,
                    supportsNumericIds: false,
                },
            })(options);

    /** No atomicity available: better-auth then runs the operations sequentially. */
    const withoutTransactions = (): AdapterTransaction => false;

    if (!runInTransaction) {
        return factory(withoutTransactions);
    }

    return factory(
        (options) => async (callback) =>
            runInTransaction(async () =>
                // The nested adapter has transactions disabled — it must not open a
                // second one. Its writes still land inside the open transaction,
                // because the backend's transaction is connection-scoped.
                callback(factory(withoutTransactions)(options)),
            ),
    );
};

/**
 * One-liner for the common case: a better-auth `database` backed by a Cloudflare
 * D1 binding, via Lunora's SQL store — equivalent to
 * `lunoraAuthAdapter(createSqlAuthStore(d1Executor(d1)))`.
 *
 * Prefer this over passing the raw `env.DB` as `database`. With raw D1,
 * better-auth resolves its Kysely adapter through a runtime `await import(...)`
 * inside `auth.$context`, and that dynamic import never settles under
 * `@cloudflare/vite-plugin`'s worker runner — so it hangs *every* auth request
 * in `pnpm dev` (a standalone `wrangler dev` or a deployed worker bundle it
 * up-front, so they're unaffected — which makes the hang baffling to debug).
 * This explicit adapter skips that import entirely, so dev and prod behave the
 * same. The migration instance is the one exception — it wants raw `env.DB` so
 * `ensureMigrated`'s Kysely migrator can create the tables (its `$context` is
 * never resolved, so the hang doesn't apply there).
 *
 * Carries a schema check: before the first write — better-auth awaits it in the
 * router ahead of the rate limiter, which is the first thing that writes — the
 * tables this configuration needs are compared against the ones D1 holds, and a
 * mismatch fails with the table and column named instead of `no such table: …`
 * inside an empty 500. See `schema-check.ts`.
 *
 * **`provision`** — for auth tables declared `.global()` in the app's Lunora
 * schema. Those are created lazily on the first ORM access, and better-auth's SQL
 * bypasses the ORM, so on a fresh database its first statement (usually the rate
 * limiter's) fails with `no such table`, and the schema check above caches that
 * as a mismatch for the isolate. With `provision`, every statement this adapter
 * sends — the schema check's included — waits until it has run once over the
 * binding: one catalog read per isolate on a provisioned database. A failed run
 * is retried by the next statement rather than kept. Statements that arrive while
 * a run is in flight each start their own (an in-flight promise shared across
 * requests would hang the isolate if the request that created it were cancelled),
 * so pass a `provision` that coalesces them, as the `Once` variant of the sweep in `@lunora/d1` does.
 *
 * ```ts
 * lunoraD1Adapter(env.DB, { provision: (exec) => runD1GlobalTableMigrationsOnce(env.DB, exec, schema) });
 * ```
 */
/** Options for {@link lunoraD1Adapter}. */
interface LunoraD1AdapterOptions {
    /**
     * Create the tables auth uses if they are missing, before its first statement: typically
     * `(executor) => runD1GlobalTableMigrationsOnce(binding, executor, schema)` from `@lunora/d1`, which also
     * coalesces concurrent runs. Not run again once it has finished for the binding, whichever of this adapter and
     * `prepareAuthData(…, { provision })` ran it.
     */
    provision?: (executor: SqlExecutor) => Promise<void>;
}

const lunoraD1Adapter = (d1: Parameters<typeof d1Executor>[0], options: LunoraD1AdapterOptions = {}): ReturnType<typeof lunoraAuthAdapter> => {
    // One executor for both: the check reads the schema through the same seam the
    // store writes through, so it can never be introspecting a different database
    // than the one the adapter is about to emit SQL against.
    const raw = d1Executor(d1);
    const executor = options.provision === undefined ? raw : provisionedExecutor(raw, options.provision);

    return withAuthSchemaCheck(lunoraAuthAdapter(createSqlAuthStore(executor)), { database: d1, executor, tableInfo: d1TableInfo });
};

/**
 * A better-auth `database` backed by a Durable Object's own SQLite —
 * `lunoraAuthAdapter(createSqlAuthStore(doExecutor(storage)), doTransactionRunner(storage))`.
 *
 * Unlike `lunoraD1Adapter` this one exposes real transactions, so plugins that
 * demand them (`@better-auth/scim`) accept it. Read the trade-offs in `do-store.ts`
 * before reaching for it: the auth tables then live inside a single Durable Object.
 *
 * Schema-checked like {@link lunoraD1Adapter}, against the object's own SQLite.
 */
const lunoraDoAdapter = (storage: DoStorageLike): ReturnType<typeof lunoraAuthAdapter> => {
    const executor = doExecutor(storage);

    return withAuthSchemaCheck(lunoraAuthAdapter(createSqlAuthStore(executor), doTransactionRunner(storage)), {
        database: storage,
        executor,
        tableInfo: doTableInfo,
    });
};

export type { LunoraD1AdapterOptions };
export { lunoraAuthAdapter, lunoraD1Adapter, lunoraDoAdapter };
