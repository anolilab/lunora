/// <reference types="@cloudflare/vitest-plugin/types" />

/**
 * `createDatabasePaymentStore` over a REAL shard-engine `ctx.db` on Durable Object
 * SQLite — the storage it ships to. The node suite runs the store against an
 * in-memory double, which cannot say whether the unique indexes behind webhook
 * dedupe and usage idempotency hold, whether money survives the number column
 * codec, or whether keyset paging walks workerd's SQLite correctly.
 *
 * The `ctx.db` is built exactly as the generated ShardDO builds it
 * (`runShardMigrations` + `createShardCtxDb` over `state.storage.sql`, with the
 * same hand-off to `lunoraDatabaseToPaymentDatabase`), over a schema composed the
 * way an app composes it: `defineSchema({ ... }).extend(paymentExtension)`.
 */
import { defineSchema } from "@lunora/server";
import type { DatabaseWriterLike, SchemaLike } from "@lunora/shard-engine";
import { createShardCtxDb, runShardMigrations } from "@lunora/shard-engine";
import { env, runInDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import { recordCheckoutToken } from "../../src/attribution";
import { lunoraDatabaseToPaymentDatabase } from "../../src/context";
import { createDatabasePaymentStore } from "../../src/database-store";
import { money } from "../../src/money";
import paymentExtension from "../../src/schema";
import type { PaymentStore } from "../../src/store";
import applyWebhookAction from "../../src/sync";
import type { PaymentSession, Subscription, UsageEvent } from "../../src/types";

const schema = defineSchema({}).extend(paymentExtension) as unknown as SchemaLike;

/** What workerd's SQLite raises when a unique index refuses a row. */
const UNIQUE_VIOLATION = /unique constraint/iu;

/** Run `body` inside a fresh Durable Object, with the payment store over its own SQLite. */
const withStore = async (body: (store: PaymentStore, db: DatabaseWriterLike) => Promise<void>): Promise<void> => {
    const stub = env.PAYMENT_DO.get(env.PAYMENT_DO.newUniqueId());

    await runInDurableObject(stub, async (_instance, state) => {
        const sql = state.storage.sql as unknown as Parameters<typeof runShardMigrations>[0];

        runShardMigrations(sql, schema);

        const db = createShardCtxDb({ broadcast: () => undefined, schema, sql });

        await body(createDatabasePaymentStore(lunoraDatabaseToPaymentDatabase(db)), db);
    });
};

const session = (overrides: Partial<PaymentSession> = {}): PaymentSession => {
    return {
        amount: money(1000, "EUR"),
        capturedAmount: money(0, "EUR"),
        createdAt: 1,
        id: "cs_1",
        provider: "stripe",
        referenceId: "org_1",
        refundedAmount: money(0, "EUR"),
        state: "initiated",
        updatedAt: 1,
        ...overrides,
    };
};

const subscription = (overrides: Partial<Subscription> = {}): Subscription => {
    return {
        cancelAtPeriodEnd: false,
        createdAt: 1,
        id: "sub_1",
        priceId: "price_base",
        provider: "stripe",
        quantity: 1,
        referenceId: "org_1",
        state: "active",
        updatedAt: 1,
        ...overrides,
    };
};

const usage = (overrides: Partial<UsageEvent> & Pick<UsageEvent, "idempotencyKey">): UsageEvent => {
    return {
        createdAt: 1,
        featureId: "api_calls",
        provider: "stripe",
        quantity: 1,
        referenceId: "org_1",
        reportedToProvider: false,
        ...overrides,
    };
};

describe("database payment store on workerd", () => {
    it("upserts a customer in place and enforces the unique provider customer id", async () => {
        expect.assertions(3);

        await withStore(async (store) => {
            await store.upsertCustomer({ createdAt: 1, email: "a@example.com", id: "cus_1", provider: "stripe", referenceId: "org_1" });
            // Re-mint for the same reference: patched in place, not a second row.
            await store.upsertCustomer({ createdAt: 2, id: "cus_2", provider: "stripe", referenceId: "org_1" });

            await expect(store.getCustomerByReference("stripe", "org_1")).resolves.toEqual({
                createdAt: 2,
                email: "a@example.com",
                id: "cus_2",
                provider: "stripe",
                referenceId: "org_1",
            });
            await expect(store.getCustomerByReference("polar", "org_1")).resolves.toBeUndefined();
            // A second reference claiming the same provider customer id hits `by_provider_customer`.
            await expect(store.upsertCustomer({ createdAt: 3, id: "cus_2", provider: "stripe", referenceId: "org_2" })).rejects.toThrow(UNIQUE_VIOLATION);
        });
    });

    it("round-trips a payment session, money at the safe-integer ceiling and the subscription link included", async () => {
        expect.assertions(6);

        // The largest amount a number column holds exactly.
        const huge = BigInt(Number.MAX_SAFE_INTEGER);

        await withStore(async (store, db) => {
            await store.upsertPaymentSession(session({ amount: money(huge, "EUR"), subscriptionId: "sub_1" }));
            await store.upsertPaymentSession(
                session({
                    amount: money(huge, "EUR"),
                    capturedAmount: money(huge, "EUR"),
                    refundedAmount: money(5n, "EUR"),
                    state: "captured",
                    subscriptionId: "sub_1",
                }),
            );

            const stored = await store.getPaymentSession("stripe", "cs_1");

            expect(stored).toMatchObject(
                session({
                    amount: money(huge, "EUR"),
                    capturedAmount: money(huge, "EUR"),
                    refundedAmount: money(5n, "EUR"),
                    state: "captured",
                    subscriptionId: "sub_1",
                }),
            );
            expect(typeof stored?.amount.minorUnits).toBe("bigint");

            // Stored as a plain number, which a `.global()` table accepts and compares numerically.
            const { page } = await db.findMany("payment_sessions", {});

            expect(page.map((row) => typeof row["amountMinor"])).toStrictEqual(["number"]);

            // One past the ceiling would round, so the write is refused instead.
            await expect(store.upsertPaymentSession(session({ amount: money(huge + 2n, "EUR"), id: "cs_3" }))).rejects.toThrow(/safe-integer range/u);

            // A session without a subscription reads the column back as absent.
            await store.upsertPaymentSession(session({ id: "cs_2" }));

            await expect(store.getPaymentSession("stripe", "cs_2")).resolves.toMatchObject(session({ id: "cs_2" }));
            await expect(store.getPaymentSession("stripe", "cs_missing")).resolves.toBeUndefined();
        });
    });

    it("round-trips a session's booked refunds, and keeps them through a write that omits the list", async () => {
        expect.assertions(3);

        await withStore(async (store) => {
            const bookedRefunds = [
                { amount: money(300n, "EUR"), id: "re_1" },
                { amount: money(200n, "EUR"), id: "dp_1", reversal: "dispute" as const },
            ];
            const refunded = session({ capturedAmount: money(1000n, "EUR"), refundedAmount: money(500n, "EUR"), state: "partially_refunded" });

            await store.upsertPaymentSession(session());

            await expect(store.getPaymentSession("stripe", "cs_1").then((row) => row?.bookedRefunds)).resolves.toBeUndefined();

            await store.upsertPaymentSession({ ...refunded, bookedRefunds });

            await expect(store.getPaymentSession("stripe", "cs_1").then((row) => row?.bookedRefunds)).resolves.toStrictEqual(bookedRefunds);

            await store.upsertPaymentSession({ ...refunded, updatedAt: 2 });

            await expect(store.getPaymentSession("stripe", "cs_1").then((row) => row?.bookedRefunds)).resolves.toStrictEqual(bookedRefunds);
        });
    });

    it("finds a subscription's payment session by subscription id, only one that names an owner", async () => {
        expect.assertions(3);

        await withStore(async (store) => {
            await store.upsertPaymentSession(session({ id: "cs_orphan", referenceId: " ", subscriptionId: "sub_1" }));

            await expect(store.getPaymentSessionBySubscription("stripe", "sub_1")).resolves.toBeUndefined();

            await store.upsertPaymentSession(session({ id: "cs_owned", referenceId: "org_1", subscriptionId: "sub_1" }));
            await store.upsertPaymentSession(session({ id: "cs_other", provider: "polar", referenceId: "org_9", subscriptionId: "sub_1" }));

            await expect(store.getPaymentSessionBySubscription("stripe", "sub_1")).resolves.toMatchObject({ id: "cs_owned", referenceId: "org_1" });
            await expect(store.getPaymentSessionBySubscription("stripe", "sub_2")).resolves.toBeUndefined();
        });
    });

    it("round-trips a subscription with its price set and last event time, and lists by reference", async () => {
        expect.assertions(4);

        await withStore(async (store) => {
            await store.upsertSubscription(
                subscription({ currentPeriodEnd: 200, currentPeriodStart: 100, lastEventAt: 50, priceIds: ["price_base", "price_addon"] }),
            );

            await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject(
                subscription({ currentPeriodEnd: 200, currentPeriodStart: 100, lastEventAt: 50, priceIds: ["price_base", "price_addon"] }),
            );

            // A plan change replaces the set and moves the event clock.
            await store.upsertSubscription(subscription({ lastEventAt: 60, priceIds: ["price_pro"], state: "past_due", updatedAt: 2 }));

            await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ lastEventAt: 60, priceIds: ["price_pro"], state: "past_due" });

            // No set reported: the column stays absent and reads back `undefined`.
            await store.upsertSubscription(subscription({ id: "sub_2" }));
            await store.upsertSubscription(subscription({ id: "sub_3", referenceId: "org_2" }));

            await expect(store.getSubscription("stripe", "sub_2")).resolves.toMatchObject(subscription({ id: "sub_2" }));

            const listed = await store.listSubscriptionsByReference("org_1");

            expect(listed.map((row) => row.id).toSorted((a, b) => a.localeCompare(b))).toEqual(["sub_1", "sub_2"]);
        });
    });

    it("applies a guarded subscription write only while its revision is current, on real storage", async () => {
        expect.assertions(3);

        await withStore(async (store) => {
            await store.upsertSubscription(subscription());

            await expect(store.upsertSubscription(subscription({ state: "past_due", updatedAt: 2 }), { ifRevision: 1 })).resolves.toBe(true);
            // A second writer that read revision 1 finds the row already moved on.
            await expect(store.upsertSubscription(subscription({ state: "canceled", updatedAt: 3 }), { ifRevision: 1 })).resolves.toBe(false);
            await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ revision: 2, state: "past_due" });
        });
    });

    it("claims a webhook event once, and releases it for a retry", async () => {
        expect.assertions(5);

        await withStore(async (store, db) => {
            await expect(store.markEventProcessed("stripe", "evt_1", "payment.captured")).resolves.toBe(true);
            await expect(store.markEventProcessed("stripe", "evt_1", "payment.captured")).resolves.toBe(false);
            // Same id, other provider: a separate claim.
            await expect(store.markEventProcessed("polar", "evt_1", "payment.captured")).resolves.toBe(true);

            await store.releaseEvent("stripe", "evt_1");

            await expect(store.markEventProcessed("stripe", "evt_1", "payment.captured")).resolves.toBe(true);

            // The find-then-insert above is not the guard; the unique index is. A raw duplicate
            // insert — what a racing claim would issue — must be refused by workerd's SQLite.
            await expect(
                db.insert("payment_events", { processedAt: 1, provider: "stripe", providerEventId: "evt_1", type: "payment.captured" }),
            ).rejects.toThrow(UNIQUE_VIOLATION);
        });
    });

    it("lets only one of two interleaved claims of the same event win, and tells the loser it is claimed", async () => {
        expect.assertions(3);

        await withStore(async (store, db) => {
            // Both read "unclaimed" before either inserts; the unique index refuses the second insert, which the store
            // reports as the id already being claimed rather than as the index error.
            const results = await Promise.all([
                store.markEventProcessed("stripe", "evt_race", "payment.captured"),
                store.markEventProcessed("stripe", "evt_race", "payment.captured"),
            ]);

            expect(results.toSorted()).toStrictEqual([false, true]);
            await expect(store.markEventProcessed("stripe", "evt_race", "payment.captured")).resolves.toBe(false);
            await expect(
                db.findMany("payment_events", { where: { provider: "stripe", providerEventId: "evt_race" } }).then((result) => result.page),
            ).resolves.toHaveLength(1);
        });
    });

    it("lets only one of two interleaved first bumps of a reference's counter win, and none moves it twice", async () => {
        expect.assertions(4);

        await withStore(async (store) => {
            // Both read 0 before either writes, so the first bump is an insert race the unique `by_reference` index decides.
            const results = await Promise.all([store.bumpReferenceRevision("user_1", 0), store.bumpReferenceRevision("user_1", 0)]);

            expect(results.toSorted()).toStrictEqual([false, true]);
            await expect(store.getReferenceRevision("user_1")).resolves.toBe(1);
            await expect(store.bumpReferenceRevision("user_1", 0)).resolves.toBe(false);
            await expect(store.bumpReferenceRevision("user_1", 1)).resolves.toBe(true);
        });
    });

    it("records usage exactly once per provider and key, and sums it over a window", async () => {
        expect.assertions(6);

        await withStore(async (store, db) => {
            await expect(store.recordUsage(usage({ createdAt: 100, idempotencyKey: "k1", quantity: 5 }))).resolves.toBe(true);
            await expect(store.recordUsage(usage({ createdAt: 100, idempotencyKey: "k1", quantity: 5 }))).resolves.toBe(false);
            await expect(store.recordUsage(usage({ createdAt: 100, idempotencyKey: "k1", provider: "polar", quantity: 5 }))).resolves.toBe(true);
            await expect(
                db.insert("payment_usageEvents", {
                    createdAt: 1,
                    featureId: "api_calls",
                    idempotencyKey: "k1",
                    provider: "stripe",
                    quantity: 1,
                    referenceId: "org_1",
                    reportedToProvider: false,
                }),
            ).rejects.toThrow(UNIQUE_VIOLATION);

            await store.recordUsage(usage({ createdAt: 200, idempotencyKey: "k2", quantity: 3 }));
            await store.recordUsage(usage({ createdAt: 300, idempotencyKey: "k3", quantity: 4 }));
            await store.recordUsage(usage({ createdAt: 250, featureId: "seats", idempotencyKey: "k4", mode: "set", quantity: 10 }));
            await store.recordUsage(usage({ createdAt: 260, featureId: "seats", idempotencyKey: "k5", quantity: 2 }));

            // `since` 150 drops k1 (and polar's k1 is in the same pair, at 100): 3 + 4.
            await expect(store.sumUsage("org_1", "api_calls", 150)).resolves.toBe(7);
            await expect(store.sumUsageByFeature("org_1", ["api_calls", "seats", "storage"], 150)).resolves.toEqual(
                new Map([
                    ["api_calls", 7],
                    ["seats", 12],
                    ["storage", 0],
                ]),
            );
        });
    });

    it("pages past non-forwardable rows to list unreported usage, oldest first", async () => {
        expect.assertions(3);

        await withStore(async (store) => {
            // Older `set` rows never become reported; with limit 2 the first two pages hold
            // nothing but them, so only a keyset walk reaches the additive rows behind.
            for (const [index, key] of ["s1", "s2", "s3", "s4"].entries()) {
                // eslint-disable-next-line no-await-in-loop -- seeding in order
                await store.recordUsage(usage({ createdAt: 10 + index, idempotencyKey: key, mode: "set", quantity: 9 }));
            }

            await store.recordUsage(usage({ createdAt: 30, idempotencyKey: "a3", quantity: 1 }));
            await store.recordUsage(usage({ createdAt: 20, idempotencyKey: "a1", quantity: 1 }));
            await store.recordUsage(usage({ createdAt: 20, idempotencyKey: "a2", quantity: 1 }));
            await store.recordUsage(usage({ createdAt: 21, idempotencyKey: "zero", quantity: 0 }));

            const first = await store.listUnreportedUsage("stripe", 2, Number.POSITIVE_INFINITY);

            expect(first.map((event) => event.idempotencyKey)).toEqual(["a1", "a2"]);

            await store.markUsageReported("stripe", "a1");
            await store.markUsageReported("stripe", "a2");

            const rest = await store.listUnreportedUsage("stripe", 2, Number.POSITIVE_INFINITY);

            expect(rest.map((event) => event.idempotencyKey)).toEqual(["a3"]);
            await expect(store.listUnreportedUsage("polar", 2, Number.POSITIVE_INFINITY)).resolves.toEqual([]);
        });
    });

    it("adopts an ownerless subscription from its checkout and drops a stale redelivery", async () => {
        expect.assertions(6);

        await withStore(async (store) => {
            const subscriptionEvent = { priceId: "price_base", provider: "stripe", subscriptionId: "sub_1" } as const;

            await expect(applyWebhookAction(store, { ...subscriptionEvent, eventId: "e1", occurredAt: 2000, type: "subscription.active" })).resolves.toEqual({
                applied: true,
                reason: "ok",
            });
            await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ lastEventAt: 2000, referenceId: "" });

            // The checkout's token, recorded and read back through the Durable Object's SQLite.
            const checkoutToken = await recordCheckoutToken(store, "stripe", "checkout:cs_1", "org_1");

            await applyWebhookAction(store, {
                amount: money(1000, "USD"),
                checkoutToken,
                eventId: "e2",
                provider: "stripe",
                referenceId: "org_1",
                sessionId: "cs_1",
                subscriptionId: "sub_1",
                type: "payment.captured",
            });

            await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ referenceId: "org_1", state: "active" });
            await expect(store.getPaymentSession("stripe", "cs_1")).resolves.toMatchObject({
                referenceId: "org_1",
                state: "captured",
                subscriptionId: "sub_1",
            });

            await expect(applyWebhookAction(store, { ...subscriptionEvent, eventId: "e3", occurredAt: 1000, type: "subscription.past_due" })).resolves.toEqual({
                applied: false,
                reason: "stale",
            });
            await expect(store.getSubscription("stripe", "sub_1")).resolves.toMatchObject({ lastEventAt: 2000, state: "active" });
        });
    });
});
