/**
 * Build a payment facade from a Lunora function context.
 *
 * This is what codegen wires `ctx.payments` to: the store rides the request's `ctx.db` (the app's
 * ShardDO) with the `.rls("required")` guard taken off, and authorization defaults to "the caller
 * may only act on their own `userId`" — apps
 * keyed on org/workspace references pass a custom `authorize`, which receives the caller's `userId`
 * and the request's `db` (e.g. to check the caller is an owner/admin of the org being billed).
 * Adapters carry secrets, so the adapter is supplied by the caller (typically from a
 * `config.payment(env)` thunk).
 */
import type { PaymentAdapter } from "./adapter";
import type { LunoraPayment } from "./create-payment";
import { createPayment } from "./create-payment";
import type { PaymentDatabase, PaymentRow } from "./database-store";
import { createDatabasePaymentStore } from "./database-store";
import type { EntitlementsConfig } from "./entitlements";
import { LunoraPaymentError } from "./errors";
import type { PaymentObserver } from "./observability";

/**
 * The key a `.rls("required")` schema's guard hangs the unguarded writer off
 * (`RLS_UNWRAP_SYMBOL` in `@lunora/shard-engine`), read through the global symbol registry as the
 * `rls()` middleware does, so this package takes no dependency on the engine.
 */
const RLS_UNWRAP_SYMBOL: symbol = Symbol.for("lunora.ctxdb.rls-unwrap");

/**
 * The key an `rls()`-wrapped writer publishes its chain under (`RLS_CHAIN_SYMBOL` in
 * `@lunora/server`); its `raw` is the writer under every step, which is where the guard's own
 * unwrapped writer went. A procedure that uses `rls()` hands this package the wrapper, not the guard.
 */
const RLS_CHAIN_SYMBOL: symbol = Symbol.for("lunora.rls.wrapped-chain");

/**
 * The writer the store keeps its `payment_*` bookkeeping through. The guard refuses every table the
 * procedure reaches without an `rls()` policy, which would refuse the store's own tables on a schema
 * that requires RLS: `authorize` is what scopes a caller here, so a payment table no `rls()` step
 * names is reached unguarded. A table a step does name keeps the app's policies, which still apply on
 * top of `authorize`. Without a guard (a schema that does not require RLS, a trusted context) the
 * writer is used as it is.
 */
const bookkeepingDatabase = (database: LunoraDatabaseLike): LunoraDatabaseLike => {
    const keyed = database as unknown as Record<PropertyKey, unknown>;
    const chain = keyed[RLS_CHAIN_SYMBOL] as { raw?: LunoraDatabaseLike; steps?: ReadonlyArray<{ perTable: ReadonlyMap<string, unknown> }> } | undefined;
    const unguarded = chain?.raw ?? (keyed[RLS_UNWRAP_SYMBOL] as LunoraDatabaseLike | undefined) ?? database;

    if (chain === undefined || unguarded === database) {
        return unguarded;
    }

    const writerFor = (table: string): LunoraDatabaseLike => (chain.steps?.some((step) => step.perTable.has(table)) ? database : unguarded);

    return {
        delete: async (table, id) => writerFor(table).delete(table, id),
        findFirst: async (table, args) => writerFor(table).findFirst(table, args),
        findMany: async (table, args) => writerFor(table).findMany(table, args),
        insert: async (table, document) => writerFor(table).insert(table, document),
        patch: async (table, id, patch) => writerFor(table).patch(table, id, patch),
        patchIf: async (table, id, args) => {
            const writer = writerFor(table);

            if (writer.patchIf === undefined) {
                throw new LunoraPaymentError("CONFIG_INVALID", "@lunora/payment: a guarded write needs ctx.db.patchIf, which this database does not provide");
            }

            return writer.patchIf(table, id, args);
        },
    };
};

/**
 * Give the facade, and every `scoped` facade made from it, a `store` over the request's own writer. The raw
 * store has no `authorize` in front of it, so it answers to the guard and the app's policies, as any read of
 * `ctx.db` does; only the facade's own bookkeeping goes through {@link bookkeepingDatabase}.
 */
const withRequestStore = (payment: LunoraPayment, store: LunoraPayment["store"]): LunoraPayment => {
    return {
        ...payment,
        scoped: (authorize) => withRequestStore(payment.scoped(authorize), store),
        store,
    };
};

/**
 * Structural subset of Lunora's `ctx.db` (the `findFirst`/`findMany(tableName, { where })` form).
 *
 * `findMany` models the order/limit/cursor knobs too — {@link PaymentDatabase}
 * pushes them down so a sweep over a large match set reads bounded chunks
 * instead of materialising the lot. `continueCursor` is REQUIRED here (`ctx.db`
 * always returns it): a double that omitted it would page exactly once and then
 * silently report the rest of the table as absent.
 */
export interface LunoraDatabaseLike {
    delete: (table: string, id: string) => Promise<void>;
    findFirst: (table: string, args?: { where?: Record<string, unknown> }) => Promise<Record<string, unknown> | null>;
    findMany: (
        table: string,
        args?: { cursor?: string; limit?: number; orderBy?: Record<string, "asc" | "desc">[]; where?: Record<string, unknown> },
    ) => Promise<{ continueCursor: null | string; page: Record<string, unknown>[] }>;
    insert: (table: string, document: Record<string, unknown>) => Promise<string>;
    patch: (table: string, id: string, patch: Record<string, unknown>) => Promise<void>;
    /** Atomic conditional patch; optional on ctx.db, and a guarded payment write fails without it. */
    patchIf?: (
        table: string,
        id: string,
        args: { patch: Record<string, unknown>; where: Record<string, unknown> },
    ) => Promise<{ applied: boolean; doc: Record<string, unknown> | null }>;
}

/**
 * Structural subset of a Lunora function context used to build payments.
 */
export interface PaymentContextLike {
    auth?: { userId?: null | string };
    db: LunoraDatabaseLike;
}

/**
 * Returns whether the caller may act on `referenceId`, given who they are and the request's `db`.
 * Throwing is treated as denial. `userId` is `undefined` for an unauthenticated caller.
 */
export type AuthorizeContextReference = (
    referenceId: string,
    caller: { readonly db: LunoraDatabaseLike; readonly userId: string | undefined },
) => boolean | Promise<boolean>;

export interface PaymentsFromContextOptions {
    readonly adapter: PaymentAdapter;
    /** Override the default "caller owns the referenceId" authorization. */
    readonly authorize?: AuthorizeContextReference;
    /** Plan → features/limits map, forwarded to the facade. Required to use `ctx.payments.check`. */
    readonly entitlements?: EntitlementsConfig;
    /** Optional telemetry sink, forwarded to the facade. */
    readonly observability?: PaymentObserver;
    /** Refuse a second subscription that grants access on one reference, forwarded to the facade (see `CreatePaymentOptions`). */
    readonly singleSubscriptionPerReference?: boolean;
}

/**
 * Adapt a Lunora `ctx.db` to the {@link PaymentDatabase} port the store writes through.
 */
export const lunoraDatabaseToPaymentDatabase = (database: LunoraDatabaseLike): PaymentDatabase => {
    return {
        delete: async (table, id) => database.delete(table, id),
        findFirst: async (table, where) => (await database.findFirst(table, { where })) as PaymentRow | null,
        findMany: async (table, where, page) => {
            const result = await database.findMany(table, { ...page, where });

            return { cursor: result.continueCursor ?? undefined, rows: result.page as PaymentRow[] };
        },
        insert: async (table, document) => database.insert(table, document),
        patch: async (table, id, patch) => database.patch(table, id, patch),
        patchIf: async (table, id, where, patch) => {
            if (database.patchIf === undefined) {
                throw new LunoraPaymentError("CONFIG_INVALID", "@lunora/payment: a guarded write needs ctx.db.patchIf, which this database does not provide");
            }

            const { applied } = await database.patchIf(table, id, { patch, where });

            return applied;
        },
    };
};

export const paymentsFromContext = (context: PaymentContextLike, options: PaymentsFromContextOptions): LunoraPayment => {
    const userId = context.auth?.userId;
    const { authorize } = options;
    // A blank identity is unauthenticated, for the default rule and an app's alike — otherwise
    // `referenceId === userId` would match every orphaned (`""`) row.
    const caller = { db: context.db, userId: userId?.trim() ? userId : undefined };

    const payment = createPayment({
        adapter: options.adapter,
        authorize: authorize ? (referenceId) => authorize(referenceId, caller) : (referenceId) => caller.userId !== undefined && referenceId === caller.userId,
        entitlements: options.entitlements,
        observability: options.observability,
        singleSubscriptionPerReference: options.singleSubscriptionPerReference,
        store: createDatabasePaymentStore(lunoraDatabaseToPaymentDatabase(bookkeepingDatabase(context.db))),
    });

    return withRequestStore(payment, createDatabasePaymentStore(lunoraDatabaseToPaymentDatabase(context.db)));
};
