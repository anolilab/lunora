/**
 * A {@link PaymentStore} backed by Lunora's own data layer.
 *
 * Rather than ship a bespoke `PaymentDO`, payment state rides the app's existing ShardDO: the app
 * merges `paymentExtension` (`./schema`) into its `lunora/schema.ts`, and this store reads/writes
 * those tables through a small `PaymentDatabase` port that `ctx.db` satisfies. That inherits Lunora's OCC, reactivity, sharding, and
 * `.global()`/D1 read path for free. The codecs below are the single source of truth for the
 * domain ⇄ row mapping (money split into `amountMinor` + `currency`, id ⇄ `provider<Thing>Id`).
 */
import { LunoraPaymentError } from "./errors";
import { isZeroMoney, money } from "./money";
import type { PaymentStore, RevisionGuard } from "./store";
import { foldUsage } from "./store";
import type { BookedRefund, Customer, Money, PaymentSession, PaymentState, ProviderId, Subscription, SubscriptionState, UsageEvent } from "./types";
import { usageFirstDueAt } from "./usage-due";

/**
 * The physical table names `paymentExtension` merges into an app's schema — its `payment` key
 * prefixed onto each bare table name. Every store read and write goes through this map.
 */
const PAYMENT_TABLES = {
    customers: "payment_customers",
    events: "payment_events",
    referenceRevisions: "payment_referenceRevisions",
    sessions: "payment_sessions",
    subscriptions: "payment_subscriptions",
    usageEvents: "payment_usageEvents",
} as const;

/**
 * A stored row, carrying Lunora's document id.
 */
interface PaymentRow extends Record<string, unknown> {
    readonly _id: string;
}

/**
 * Bounded-read arguments for {@link PaymentDatabase.findMany}, mirroring what
 * Lunora's `ctx.db.findMany` already accepts. `where` is equality plus the `ctx.db` range operators (e.g. `{ gte }`) — these
 * are the knobs that let a caller bound the number of rows FETCHED rather than
 * fetching everything and slicing afterwards.
 */
interface PaymentPageArgs {
    /** Keyset cursor from a previous page's {@link PaymentPage.cursor}. */
    cursor?: string;
    /** Maximum rows to FETCH. Omit to read every match. */
    limit?: number;
    /** Sort keys, pushed down to the store so the keyset cursor is well-defined. */
    orderBy?: Record<string, "asc" | "desc">[];
}

/**
 * One page of rows plus the cursor that continues it.
 */
interface PaymentPage {
    /** Cursor for the next page, or `undefined` when this was the last one. */
    readonly cursor: string | undefined;
    readonly rows: PaymentRow[];
}

/**
 * Minimal write/read surface this store needs; `ctx.db` satisfies it structurally.
 */
interface PaymentDatabase {
    delete: (table: string, id: string) => Promise<void>;
    findFirst: (table: string, where: Record<string, unknown>) => Promise<PaymentRow | null>;

    /**
     * `where` (equality or range operators), with optional order/limit/cursor pushed DOWN to the
     * store (see {@link PaymentPageArgs}). Omitting `page` reads every match — do
     * that only where the match set is inherently small (one reference's rows).
     */
    findMany: (table: string, where: Record<string, unknown>, page?: PaymentPageArgs) => Promise<PaymentPage>;
    insert: (table: string, document: Record<string, unknown>) => Promise<string>;
    patch: (table: string, id: string, patch: Record<string, unknown>) => Promise<void>;

    /**
     * Applies `patch` to row `id` only if the row still matches `where`, in one atomic step, and says
     * whether it did. A guarded write needs this: a read-then-patch leaves a window a webhook can write
     * through.
     */
    patchIf: (table: string, id: string, where: Record<string, unknown>, patch: Record<string, unknown>) => Promise<boolean>;
}

const readString = (row: PaymentRow, key: string): string => (typeof row[key] === "string" ? row[key] : "");

const readOptionalString = (row: PaymentRow, key: string): string | undefined => (typeof row[key] === "string" ? row[key] : undefined);

const readNumber = (row: PaymentRow, key: string): number => (typeof row[key] === "number" ? row[key] : 0);

const toFoldEvent = (row: PaymentRow): { createdAt: number; idempotencyKey: string; mode: "add" | "set"; quantity: number } => {
    return {
        createdAt: readNumber(row, "createdAt"),
        idempotencyKey: typeof row["idempotencyKey"] === "string" ? row["idempotencyKey"] : "",
        mode: row["mode"] === "set" ? "set" : "add",
        quantity: readNumber(row, "quantity"),
    };
};

const readOptionalNumber = (row: PaymentRow, key: string): number | undefined => (typeof row[key] === "number" ? row[key] : undefined);

const readBoolean = (row: PaymentRow, key: string): boolean => row[key] === true;

/** An optional `v.array(v.string())` column. Absent — or any non-array — reads as `undefined`. */
const readStringArray = (row: Record<string, unknown>, key: string): string[] | undefined => {
    const value = row[key];

    return Array.isArray(value) ? value.filter((entry) => typeof entry === "string") : undefined;
};

/**
 * A money column, written as a `number`. A value that is not a safe integer is not a minor-unit
 * amount, so it is refused here rather than handed to `BigInt`, which would throw a bare RangeError.
 */
const readMinorUnits = (row: PaymentRow, key: string): bigint => {
    const value = row[key];

    if (typeof value === "bigint") {
        return value;
    }

    if (typeof value === "number") {
        if (!Number.isSafeInteger(value)) {
            throw new LunoraPaymentError("VALIDATION_ERROR", `payment store: \`${key}\` is not a safe integer`);
        }

        return BigInt(value);
    }

    if (typeof value === "string") {
        try {
            return BigInt(value);
        } catch {
            throw new LunoraPaymentError("VALIDATION_ERROR", `payment store: \`${key}\` is not an integer`);
        }
    }

    // A required money column that is absent is a malformed row, not zero money.
    throw new LunoraPaymentError("VALIDATION_ERROR", `payment store: \`${key}\` is missing`);
};

/** An optional money column: absent (a row written before the column existed) reads as `undefined`. */
const readOptionalMoney = (row: PaymentRow, key: string, currency: string): Money | undefined =>
    row[key] === undefined || row[key] === null ? undefined : money(readMinorUnits(row, key), currency);

/**
 * The `bookedRefunds` column; absent reads as `undefined`. A malformed entry is refused like a malformed money column:
 * skipping it would forget that a refund was counted, and its next report would be counted again.
 */
const readBookedRefunds = (row: PaymentRow, currency: string): BookedRefund[] | undefined => {
    const value = row["bookedRefunds"];

    if (value === undefined || value === null) {
        return undefined;
    }

    if (!Array.isArray(value)) {
        throw new LunoraPaymentError("VALIDATION_ERROR", "payment store: `bookedRefunds` is not a list");
    }

    return value.map((entry: unknown) => {
        const record = (typeof entry === "object" && entry !== null ? entry : {}) as Record<string, unknown>;
        const { id } = record;

        if (typeof id !== "string") {
            throw new LunoraPaymentError("VALIDATION_ERROR", "payment store: a `bookedRefunds` entry has no id");
        }

        return {
            amount: money(readMinorUnits(record as PaymentRow, "minor"), currency),
            id,
            ...(record["dispute"] === true ? { reversal: "dispute" as const } : {}),
        };
    });
};

/**
 * Domain minor units → the `v.number()` money column. A double is exact only up to 2^53, so an
 * amount outside the safe-integer range is refused rather than written rounded.
 */
const toMinorUnitsColumn = (minorUnits: bigint, field: string): number => {
    const value = Number(minorUnits);

    if (!Number.isSafeInteger(value)) {
        throw new LunoraPaymentError(
            "VALIDATION_ERROR",
            `payment store: \`${field}\` (${String(minorUnits)}) is outside the safe-integer range and cannot be stored without rounding`,
        );
    }

    return value;
};

/**
 * Every `*ToRow` codec OMITS an optional field it has no value for rather than writing the key with
 * `undefined`.
 *
 * `upsert` below is insert-then-patch, and `ctx.db.patch` REJECTS a key whose value is explicitly
 * `undefined` (shard-engine's `assertNoExplicitUndefined`) — the merge that builds the written row
 * would silently drop the key, deleting the column instead of leaving it alone. So a row whose
 * optional columns are absent inserts fine and then throws on every LATER write of the same row.
 */
const customerToRow = (customer: Customer): Record<string, unknown> => {
    return {
        createdAt: customer.createdAt,
        ...(customer.email === undefined ? {} : { email: customer.email }),
        provider: customer.provider,
        providerCustomerId: customer.id,
        referenceId: customer.referenceId,
    };
};

const rowToCustomer = (row: PaymentRow): Customer => {
    return {
        createdAt: readNumber(row, "createdAt"),
        email: readOptionalString(row, "email"),
        id: readString(row, "providerCustomerId"),
        provider: readString(row, "provider") as ProviderId,
        referenceId: readString(row, "referenceId"),
    };
};

const sessionToRow = (session: PaymentSession): Record<string, unknown> => {
    return {
        amountMinor: toMinorUnitsColumn(session.amount.minorUnits, "amountMinor"),
        ...(session.appliedEventIds === undefined ? {} : { appliedEventIds: [...session.appliedEventIds] }),
        capturedMinor: toMinorUnitsColumn(session.capturedAmount.minorUnits, "capturedMinor"),
        createdAt: session.createdAt,
        currency: session.amount.currency,
        // Omitted when empty, like every optional column: a patch then leaves a stored list as it is, so a write that
        // never read the list cannot clear it.
        ...(session.bookedRefunds === undefined || session.bookedRefunds.length === 0
            ? {}
            : {
                  bookedRefunds: session.bookedRefunds.map((refund) => {
                      // The column holds bare minor units read back in the row's currency, so another currency would be misread.
                      if (refund.amount.currency !== session.amount.currency) {
                          throw new LunoraPaymentError(
                              "VALIDATION_ERROR",
                              `payment store: booked refund "${refund.id}" is in ${refund.amount.currency}, not the session's ${session.amount.currency}`,
                          );
                      }

                      return {
                          ...(refund.reversal === "dispute" ? { dispute: true } : {}),
                          id: refund.id,
                          minor: toMinorUnitsColumn(refund.amount.minorUnits, "bookedRefunds"),
                      };
                  }),
              }),
        ...(session.disputedAmount === undefined || isZeroMoney(session.disputedAmount)
            ? {}
            : { disputedMinor: toMinorUnitsColumn(session.disputedAmount.minorUnits, "disputedMinor") }),
        provider: session.provider,
        providerSessionId: session.id,
        referenceId: session.referenceId,
        refundedMinor: toMinorUnitsColumn(session.refundedAmount.minorUnits, "refundedMinor"),
        state: session.state,
        ...(session.subscriptionId === undefined ? {} : { subscriptionId: session.subscriptionId }),
        updatedAt: session.updatedAt,
    };
};

const rowToSession = (row: PaymentRow): PaymentSession => {
    const currency = readString(row, "currency");

    return {
        amount: money(readMinorUnits(row, "amountMinor"), currency),
        appliedEventIds: readStringArray(row, "appliedEventIds"),
        bookedRefunds: readBookedRefunds(row, currency),
        capturedAmount: money(readMinorUnits(row, "capturedMinor"), currency),
        createdAt: readNumber(row, "createdAt"),
        disputedAmount: readOptionalMoney(row, "disputedMinor", currency),
        id: readString(row, "providerSessionId"),
        provider: readString(row, "provider") as ProviderId,
        referenceId: readString(row, "referenceId"),
        refundedAmount: money(readMinorUnits(row, "refundedMinor"), currency),
        revision: readOptionalNumber(row, "revision"),
        state: readString(row, "state") as PaymentState,
        subscriptionId: readOptionalString(row, "subscriptionId"),
        updatedAt: readNumber(row, "updatedAt"),
    };
};

const subscriptionToRow = (subscription: Subscription): Record<string, unknown> => {
    return {
        ...(subscription.appliedEventIds === undefined ? {} : { appliedEventIds: [...subscription.appliedEventIds] }),
        cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
        createdAt: subscription.createdAt,
        ...(subscription.currentPeriodEnd === undefined ? {} : { currentPeriodEnd: subscription.currentPeriodEnd }),
        ...(subscription.currentPeriodStart === undefined ? {} : { currentPeriodStart: subscription.currentPeriodStart }),
        ...(subscription.lastEventAt === undefined ? {} : { lastEventAt: subscription.lastEventAt }),
        priceId: subscription.priceId,
        // Left absent when the adapter reported no set, so the column stays unwritten for the
        // single-price providers and the round-trip below falls back to `[priceId]`.
        ...(subscription.priceIds === undefined ? {} : { priceIds: [...subscription.priceIds] }),
        ...(subscription.priceEventAt === undefined ? {} : { priceEventAt: subscription.priceEventAt }),
        provider: subscription.provider,
        providerSubscriptionId: subscription.id,
        quantity: subscription.quantity,
        referenceId: subscription.referenceId,
        state: subscription.state,
        updatedAt: subscription.updatedAt,
    };
};

const rowToSubscription = (row: PaymentRow): Subscription => {
    return {
        appliedEventIds: readStringArray(row, "appliedEventIds"),
        cancelAtPeriodEnd: readBoolean(row, "cancelAtPeriodEnd"),
        createdAt: readNumber(row, "createdAt"),
        currentPeriodEnd: readOptionalNumber(row, "currentPeriodEnd"),
        currentPeriodStart: readOptionalNumber(row, "currentPeriodStart"),
        id: readString(row, "providerSubscriptionId"),
        lastEventAt: readOptionalNumber(row, "lastEventAt"),
        priceId: readString(row, "priceId"),
        revision: readOptionalNumber(row, "revision"),
        // Absent on a row written before the column existed, and on one the webhook path wrote (it
        // carries a single price id). `undefined` is what makes the entitlement read fall back to
        // `[priceId]`, so no backfill is needed — see `Subscription.priceIds`.
        priceIds: readStringArray(row, "priceIds"),
        priceEventAt: readOptionalNumber(row, "priceEventAt"),
        provider: readString(row, "provider") as ProviderId,
        quantity: readNumber(row, "quantity"),
        referenceId: readString(row, "referenceId"),
        state: readString(row, "state") as SubscriptionState,
        updatedAt: readNumber(row, "updatedAt"),
    };
};

const rowToUsageEvent = (row: PaymentRow): UsageEvent => {
    const reportRetryAt = readOptionalNumber(row, "reportRetryAt");

    return {
        createdAt: readNumber(row, "createdAt"),
        featureId: readString(row, "featureId"),
        idempotencyKey: readString(row, "idempotencyKey"),
        // An absent `mode` is "add" — see `usageEventToRow`.
        mode: row["mode"] === "set" ? "set" : "add",
        provider: readString(row, "provider") as ProviderId,
        quantity: readNumber(row, "quantity"),
        referenceId: readString(row, "referenceId"),
        reportedToProvider: readBoolean(row, "reportedToProvider"),
        ...(reportRetryAt === undefined ? {} : { reportRetryAt }),
    };
};

const usageEventToRow = (event: UsageEvent): Record<string, unknown> => {
    return {
        createdAt: event.createdAt,
        featureId: event.featureId,
        idempotencyKey: event.idempotencyKey,
        // Omitted for a plain "add" so existing rows and new ones look the same
        // (the fold treats an absent mode as "add").
        ...(event.mode === "set" ? { mode: "set" } : {}),
        provider: event.provider,
        quantity: event.quantity,
        referenceId: event.referenceId,
        reportedToProvider: event.reportedToProvider,
        ...(event.reportRetryAt === undefined ? {} : { reportRetryAt: event.reportRetryAt }),
    };
};

export const createDatabasePaymentStore = (database: PaymentDatabase): PaymentStore => {
    // Every write bumps the row's revision. An unguarded write applies unconditionally; a guarded one
    // applies only while the stored revision still matches the guard. For an existing row that is one
    // conditional patch. For an absent row there is no conditional insert, so the unique index decides:
    // a writer that inserted the row after our read makes ours fail, and that loss is reported like a
    // revision mismatch rather than as an error.
    const upsertRevisioned = async (
        table: string,
        where: Record<string, unknown>,
        row: Record<string, unknown>,
        guard?: RevisionGuard,
        eventId?: string,
    ): Promise<boolean> => {
        const existing = await database.findFirst(table, where);
        const current = existing === null ? undefined : readOptionalNumber(existing, "revision");

        if (guard !== undefined && current !== guard.ifRevision) {
            return false;
        }

        const existingEvents = existing === null ? [] : (readStringArray(existing, "appliedEventIds") ?? []);
        const appliedEventIds =
            eventId === undefined
                ? (readStringArray(row, "appliedEventIds") ?? existingEvents)
                : [...new Set([...(readStringArray(row, "appliedEventIds") ?? existingEvents), eventId])];
        const revised = { ...row, ...(appliedEventIds.length === 0 ? {} : { appliedEventIds }), revision: (current ?? 0) + 1 };

        if (existing === null) {
            if (guard === undefined) {
                await database.insert(table, revised);

                return true;
            }

            try {
                await database.insert(table, revised);
            } catch (error) {
                if ((await database.findFirst(table, where)) !== null) {
                    return false;
                }

                throw error;
            }

            return true;
        }

        if (guard === undefined) {
            await database.patch(table, existing._id, revised);

            return true;
        }

        // eslint-disable-next-line unicorn/no-null -- SQL bind value: `where` matches an unwritten column with null, not undefined.
        return database.patchIf(table, existing._id, { revision: guard.ifRevision ?? null }, revised);
    };

    // Range read through `by_reference_feature_created`: only the current period's events are
    // fetched. Events before `since` cannot matter (a "set" marker before the period start is
    // outside the window), so the fold sees exactly what it always did. Shared with `MemoryPaymentStore`
    // via `foldUsage` so a "set" marker resets the total identically in both.
    const sumUsage: PaymentStore["sumUsage"] = async (referenceId, featureId, since) => {
        const { rows } = await database.findMany(PAYMENT_TABLES.usageEvents, { createdAt: { gte: since }, featureId, referenceId });

        return foldUsage(rows.map((row) => toFoldEvent(row)));
    };

    return {
        getCustomerByReference: async (provider, referenceId) => {
            const row = await database.findFirst(PAYMENT_TABLES.customers, { provider, referenceId });

            return row ? rowToCustomer(row) : undefined;
        },

        getPaymentSession: async (provider, id) => {
            const row = await database.findFirst(PAYMENT_TABLES.sessions, { provider, providerSessionId: id });

            return row ? rowToSession(row) : undefined;
        },

        getPaymentSessionBySubscription: async (provider, subscriptionId) => {
            // Unbounded by design: one subscription's checkout plus its renewals.
            const { rows } = await database.findMany(PAYMENT_TABLES.sessions, { provider, subscriptionId });

            return rows.map((row) => rowToSession(row)).find((session) => session.referenceId.trim() !== "");
        },

        getSubscription: async (provider, id) => {
            const row = await database.findFirst(PAYMENT_TABLES.subscriptions, { provider, providerSubscriptionId: id });

            return row ? rowToSubscription(row) : undefined;
        },

        listSubscriptionsByReference: async (referenceId) => {
            // Unbounded by design: one reference holds a handful of subscriptions.
            const { rows } = await database.findMany(PAYMENT_TABLES.subscriptions, { referenceId });

            return rows.map((row) => rowToSubscription(row));
        },

        listUnreportedUsage: async (provider, limit, now) => {
            const wanted = Math.max(0, Math.floor(limit));

            if (wanted === 0) {
                return [];
            }

            // Rows written before `recordUsage` stamped `reportRetryAt` have none, and the due read
            // below cannot see them. Stamp one page per sweep through the same index (an absent
            // column matches `null`), so the backlog drains without an app-side migration. The
            // explicit order is the index's next columns: the default `_creationTime` order is not,
            // and would sort the whole legacy backlog before the limit applies.
            const legacy = await database.findMany(
                PAYMENT_TABLES.usageEvents,
                // eslint-disable-next-line unicorn/no-null -- `null` is how ctx.db matches a column the row never wrote
                { provider, reportedToProvider: false, reportRetryAt: null },
                { limit: wanted, orderBy: [{ createdAt: "asc" }, { idempotencyKey: "asc" }] },
            );

            for (const row of legacy.rows) {
                // Guarded: a concurrent sweep may have stamped and then deferred this row since the
                // read above, and an unconditional write would make it due again at `createdAt`.
                // eslint-disable-next-line no-await-in-loop -- one bounded page, serial like the sweep that reads it
                await database.patchIf(
                    PAYMENT_TABLES.usageEvents,
                    row._id,
                    // eslint-disable-next-line unicorn/no-null -- `null` is how ctx.db matches a column the row never wrote
                    { reportedToProvider: false, reportRetryAt: null },
                    { reportRetryAt: usageFirstDueAt(rowToUsageEvent(row)) },
                );
            }

            // `by_provider_unreported_due` serves this as one range: the read starts at the most overdue
            // row and stops at `now`, so rows deferred into the future, and never-forwardable rows
            // (`USAGE_NEVER_DUE`), are never fetched. Earliest-due first, then oldest.
            const orderBy: Record<string, "asc" | "desc">[] = [{ reportRetryAt: "asc" }, { createdAt: "asc" }, { idempotencyKey: "asc" }];
            const events: UsageEvent[] = [];
            let cursor: string | undefined;

            do {
                // eslint-disable-next-line no-await-in-loop -- keyset paging is inherently serial: the next cursor is only known once this page returns
                const page = await database.findMany(
                    PAYMENT_TABLES.usageEvents,
                    { provider, reportedToProvider: false, reportRetryAt: { lte: now } },
                    { cursor, limit: wanted, orderBy },
                );

                for (const row of page.rows) {
                    const event = rowToUsageEvent(row);

                    // Kept for a `now` at or past `USAGE_NEVER_DUE`, which the range above then admits.
                    if (event.mode !== "set" && event.quantity > 0) {
                        events.push(event);

                        if (events.length === wanted) {
                            return events;
                        }
                    }
                }

                cursor = page.cursor;
            } while (cursor !== undefined);

            return events;
        },

        getReferenceRevision: async (referenceId) => {
            const row = await database.findFirst(PAYMENT_TABLES.referenceRevisions, { referenceId });

            return row === null ? 0 : readNumber(row, "revision");
        },

        // Same shape as `upsertRevisioned`: an existing counter moves by one conditional patch, and an absent one by an
        // insert that the unique `by_reference` index arbitrates, so a loser reports `false` rather than throwing.
        bumpReferenceRevision: async (referenceId, ifRevision) => {
            const row = await database.findFirst(PAYMENT_TABLES.referenceRevisions, { referenceId });
            const current = row === null ? 0 : readNumber(row, "revision");

            if (current !== ifRevision) {
                return false;
            }

            if (row === null) {
                try {
                    await database.insert(PAYMENT_TABLES.referenceRevisions, { referenceId, revision: 1 });
                } catch (error) {
                    if ((await database.findFirst(PAYMENT_TABLES.referenceRevisions, { referenceId })) !== null) {
                        return false;
                    }

                    throw error;
                }

                return true;
            }

            return database.patchIf(PAYMENT_TABLES.referenceRevisions, row._id, { revision: ifRevision }, { revision: ifRevision + 1 });
        },

        markEventProcessed: async (provider, eventId, type) => {
            const existing = await database.findFirst(PAYMENT_TABLES.events, { provider, providerEventId: eventId });

            if (existing) {
                return false;
            }

            // The unique `by_provider_event` index is the real race guard in the DO; a concurrent
            // insert of the same event id fails its OCC commit, so at most one caller wins. The loser is told
            // the id is claimed, as the read above would have, rather than handed the index error.
            try {
                await database.insert(PAYMENT_TABLES.events, { processedAt: Date.now(), provider, providerEventId: eventId, type });
            } catch (error) {
                if ((await database.findFirst(PAYMENT_TABLES.events, { provider, providerEventId: eventId })) !== null) {
                    return false;
                }

                throw error;
            }

            return true;
        },

        claimWebhookEvent: async (provider, eventId, type, now) => {
            const LEASE_MS = 5 * 60 * 1000;
            const token = crypto.randomUUID();
            let existing = await database.findFirst(PAYMENT_TABLES.events, { provider, providerEventId: eventId });

            if (existing === null) {
                try {
                    await database.insert(PAYMENT_TABLES.events, {
                        claimToken: token,
                        processedAt: now,
                        provider,
                        providerEventId: eventId,
                        type,
                    });

                    return { status: "claimed" as const, token };
                } catch (error) {
                    existing = await database.findFirst(PAYMENT_TABLES.events, { provider, providerEventId: eventId });

                    if (existing === null) {
                        throw error;
                    }
                }
            }

            if (existing["completedAt"] !== undefined) {
                return { status: "completed" as const };
            }

            const processedAt = readNumber(existing, "processedAt");
            const existingToken = existing["claimToken"];

            // Rows written by the pre-claim log (no claim token, no completedAt)
            // were already processed. Released claims carry processedAt 0, so
            // they remain retryable and are not mistaken for legacy rows.
            if ((existingToken === undefined || existingToken === null) && processedAt > 0) {
                return { status: "completed" as const };
            }

            if (existingToken !== undefined && existingToken !== null && processedAt + LEASE_MS > now) {
                return { status: "processing" as const };
            }

            const applied = await database.patchIf(
                PAYMENT_TABLES.events,
                existing._id,
                // eslint-disable-next-line unicorn/no-null -- SQL bind values match absent nullable columns
                { claimToken: existing["claimToken"] ?? null, completedAt: null, processedAt },
                { claimToken: token, processedAt: now },
            );

            return applied ? { status: "claimed" as const, token } : { status: "processing" as const };
        },

        completeWebhookEvent: async (provider, eventId, token) => {
            const existing = await database.findFirst(PAYMENT_TABLES.events, { provider, providerEventId: eventId });

            if (existing === null) {
                return;
            }

            await database.patchIf(PAYMENT_TABLES.events, existing._id, { claimToken: token }, { completedAt: Date.now() });
        },

        releaseWebhookEvent: async (provider, eventId, token) => {
            const existing = await database.findFirst(PAYMENT_TABLES.events, { provider, providerEventId: eventId });

            if (existing === null) {
                return;
            }

            await database.patchIf(
                PAYMENT_TABLES.events,
                existing._id,
                { claimToken: token },
                // eslint-disable-next-line unicorn/no-null -- clearing the nullable claim column requires NULL
                { claimToken: null, processedAt: 0 },
            );
        },

        releaseEvent: async (provider, eventId, ifType) => {
            // Roll back a claim whose apply threw, so the provider's retry re-processes it. The
            // delete races nothing the insert-claim doesn't already serialize: only the caller that
            // won the claim reaches the failing apply, and only it releases its own row.
            const existing = await database.findFirst(PAYMENT_TABLES.events, { provider, providerEventId: eventId });

            if (existing && (ifType === undefined || existing["type"] === ifType)) {
                await database.delete(PAYMENT_TABLES.events, existing._id);
            }
        },

        getEventClaim: async (provider, eventId) => {
            const existing = await database.findFirst(PAYMENT_TABLES.events, { provider, providerEventId: eventId });
            const type = existing?.["type"];

            return typeof type === "string" ? type : undefined;
        },

        deferUsageReport: async (provider, idempotencyKey, retryAt) => {
            const existing = await database.findFirst(PAYMENT_TABLES.usageEvents, { idempotencyKey, provider });

            if (existing) {
                await database.patch(PAYMENT_TABLES.usageEvents, existing._id, { reportRetryAt: retryAt });
            }
        },

        markUsageReported: async (provider, idempotencyKey) => {
            const existing = await database.findFirst(PAYMENT_TABLES.usageEvents, { idempotencyKey, provider });

            if (existing) {
                await database.patch(PAYMENT_TABLES.usageEvents, existing._id, { reportedToProvider: true });
            }
        },

        recordUsage: async (event) => {
            const existing = await database.findFirst(PAYMENT_TABLES.usageEvents, { idempotencyKey: event.idempotencyKey, provider: event.provider });

            if (existing) {
                return false;
            }

            // The unique `by_idempotency` index is the real race guard in the DO: a concurrent
            // insert of the same key fails its OCC commit, so at most one caller wins.
            try {
                await database.insert(PAYMENT_TABLES.usageEvents, usageEventToRow({ ...event, reportRetryAt: event.reportRetryAt ?? usageFirstDueAt(event) }));
            } catch (error) {
                if ((await database.findFirst(PAYMENT_TABLES.usageEvents, { idempotencyKey: event.idempotencyKey, provider: event.provider })) !== null) {
                    return false;
                }

                throw error;
            }

            return true;
        },

        sumUsage,

        sumUsageByFeature: async (referenceId, featureIds, since) => {
            // ONE range read of the reference's period (`by_reference_created`), bucketed in memory, so
            // every feature's total in a balances response comes from the same ledger snapshot; a
            // read per feature could interleave with a usage write and mix two states.
            const { rows } = await database.findMany(PAYMENT_TABLES.usageEvents, { createdAt: { gte: since }, referenceId });
            const buckets = new Map<string, ReturnType<typeof toFoldEvent>[]>(featureIds.map((featureId) => [featureId, []]));

            for (const row of rows) {
                buckets.get(typeof row["featureId"] === "string" ? row["featureId"] : "")?.push(toFoldEvent(row));
            }

            return new Map([...buckets].map(([featureId, window]) => [featureId, foldUsage(window)]));
        },

        // Keyed on `(provider, referenceId)` — the same key `getCustomerByReference` reads and the
        // memory store writes — so a re-mint (race or provider-side customer replacement) updates the
        // reference's row in place instead of forking a second row the read path can never find.
        upsertCustomer: async (customer) => {
            const row = customerToRow(customer);
            const existing = await database.findFirst(PAYMENT_TABLES.customers, { provider: customer.provider, referenceId: customer.referenceId });

            if (existing) {
                await database.patch(PAYMENT_TABLES.customers, existing._id, row);

                return;
            }

            try {
                await database.insert(PAYMENT_TABLES.customers, row);
            } catch (error) {
                const raced = await database.findFirst(PAYMENT_TABLES.customers, { provider: customer.provider, referenceId: customer.referenceId });

                if (raced) {
                    await database.patch(PAYMENT_TABLES.customers, raced._id, row);

                    return;
                }

                throw error;
            }
        },

        upsertPaymentSession: async (session, guard, eventId) =>
            upsertRevisioned(PAYMENT_TABLES.sessions, { provider: session.provider, providerSessionId: session.id }, sessionToRow(session), guard, eventId),

        upsertSubscription: async (subscription, guard, eventId) =>
            upsertRevisioned(
                PAYMENT_TABLES.subscriptions,
                { provider: subscription.provider, providerSubscriptionId: subscription.id },
                subscriptionToRow(subscription),
                guard,
                eventId,
            ),
    };
};

export { PAYMENT_TABLES };
export type { PaymentDatabase, PaymentPage, PaymentPageArgs, PaymentRow };
