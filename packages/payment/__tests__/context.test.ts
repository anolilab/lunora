import { DatabaseSync } from "node:sqlite";

import { definePolicies, definePolicy, defineSchema, defineTable, initLunora, rls } from "@lunora/server";
import { createInProcessRuntime, resolveInProcessIdentity } from "@lunora/server/in-process";
import type { SqlExec } from "@lunora/shard-engine";
import { v } from "@lunora/values";
import { describe, expect, it, onTestFinished } from "vitest";

import type { PaymentAdapter } from "../src/adapter";
import type { LunoraDatabaseLike } from "../src/context";
import { paymentsFromContext } from "../src/context";
import paymentExtension from "../src/schema";
import type { Subscription } from "../src/types";

const makeDb = (): LunoraDatabaseLike => {
    const rows = new Map<string, Record<string, unknown>>();
    let sequence = 0;
    const matches = (row: Record<string, unknown>, where?: Record<string, unknown>): boolean =>
        Object.entries(where ?? {}).every(([key, value]) => row[key] === value);

    return {
        delete: async (_table, id) => {
            rows.delete(id);
        },
        findFirst: async (_table, args) => [...rows.values()].find((row) => matches(row, args?.where)) ?? null,
        findMany: async (_table, args) => {
            const page = [...rows.values()].filter((row) => matches(row, args?.where));

            // `ctx.db.findMany` always returns `continueCursor` (`string | null`);
            // a double that omitted it would page once and call the rest absent.
            return { continueCursor: null, page };
        },
        insert: async (_table, document) => {
            sequence += 1;
            const id = `id_${String(sequence)}`;

            rows.set(id, { ...document, _id: id });

            return id;
        },
        patch: async (_table, id, patch) => {
            // Mirror shard-engine's `assertNoExplicitUndefined`: `ctx.db.patch` rejects a key whose
            // value is explicitly `undefined` rather than silently dropping (i.e. deleting) it. A
            // permissive `{ ...row, ...patch }` double is how a store that throws on every second
            // write of an optional column stayed green here.
            for (const field of Object.keys(patch)) {
                if (patch[field] === undefined) {
                    throw new Error(
                        `Cannot patch field '${field}' to undefined \u2014 use null to clear a nullable field, or omit the key to leave it unchanged.`,
                    );
                }
            }

            rows.set(id, { ...rows.get(id), ...patch, _id: id });
        },
    };
};

const subscription = (referenceId: string): Subscription => {
    return {
        cancelAtPeriodEnd: false,
        createdAt: 0,
        id: "sub_1",
        priceId: "price_1",
        provider: "stripe",
        quantity: 1,
        referenceId,
        state: "canceled",
        updatedAt: 0,
    };
};

const fakeAdapter: PaymentAdapter = {
    cancelPayment: async () => {
        throw new Error("not used");
    },
    cancelSubscription: async () => subscription("user_1"),
    capabilities: { checkoutExpiry: false, merchantOfRecord: false, portal: true, referenceSource: "metadata", usageMetering: true },
    capturePayment: async () => {
        throw new Error("not used");
    },
    createCheckout: async (input) => {
        return { id: "cs_1", provider: "stripe", url: `https://pay.test/${input.idempotencyKey ?? ""}` };
    },
    createPortalSession: async () => {
        return { url: "https://portal.test" };
    },
    getOrCreateCustomer: async (ref) => {
        return { createdAt: 0, id: "cus_1", provider: "stripe", referenceId: ref.referenceId };
    },
    getPaymentStatus: async () => {
        throw new Error("not used");
    },
    getSubscriptionStatus: async () => subscription("user_1"),
    identifier: "stripe",
    parseWebhook: async () => {
        return { eventId: "e", provider: "stripe", type: "unhandled" };
    },
    refundPayment: async () => {
        throw new Error("not used");
    },
    resumeSubscription: async () => subscription("user_1"),
    updateSubscription: async () => subscription("user_1"),
};

describe("paymentsFromContext", () => {
    it("builds a facade whose store rides ctx.db", async () => {
        expect.assertions(1);

        const payment = paymentsFromContext({ auth: { userId: "user_1" }, db: makeDb() }, { adapter: fakeAdapter });

        const result = await payment.createCheckout({
            cancelUrl: "https://x/cancel",
            mode: "subscription",
            priceId: "price_1",
            referenceId: "user_1",
            successUrl: "https://x/ok",
        });

        expect(result.id).toBe("cs_1");
    });

    it("defaults authorization to the caller's own userId", async () => {
        expect.assertions(1);

        const payment = paymentsFromContext({ auth: { userId: "user_1" }, db: makeDb() }, { adapter: fakeAdapter });

        await expect(
            payment.createCheckout({ cancelUrl: "https://x/c", mode: "payment", priceId: "price_1", referenceId: "user_2", successUrl: "https://x/o" }),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("denies everything when the caller is unauthenticated", async () => {
        expect.assertions(1);

        const payment = paymentsFromContext({ db: makeDb() }, { adapter: fakeAdapter });

        await expect(
            payment.createCheckout({ cancelUrl: "https://x/c", mode: "payment", priceId: "price_1", referenceId: "user_1", successUrl: "https://x/o" }),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("hands a custom authorizer the caller and ctx.db so org-scoped billing can be authorized", async () => {
        expect.assertions(3);

        const db = makeDb();

        await db.insert("members", { orgId: "org_1", role: "owner", userId: "user_1" });

        const authorize = async (referenceId: string, caller: { db: LunoraDatabaseLike; userId: string | undefined }): Promise<boolean> =>
            (await caller.db.findFirst("members", { where: { orgId: referenceId, role: "owner", userId: caller.userId } })) !== null;
        const checkout = { cancelUrl: "https://x/c", mode: "subscription", priceId: "price_1", successUrl: "https://x/o" } as const;

        const owner = paymentsFromContext({ auth: { userId: "user_1" }, db }, { adapter: fakeAdapter, authorize });
        const stranger = paymentsFromContext({ auth: { userId: "user_2" }, db }, { adapter: fakeAdapter, authorize });

        await expect(owner.createCheckout({ ...checkout, referenceId: "org_1" })).resolves.toMatchObject({ id: "cs_1" });
        await expect(stranger.createCheckout({ ...checkout, referenceId: "org_1" })).rejects.toMatchObject({ code: "FORBIDDEN" });
        await expect(owner.createCheckout({ ...checkout, referenceId: "org_2" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("hands a custom authorizer an empty-string identity as undefined", async () => {
        expect.assertions(1);

        let seen: string | undefined = "unset";
        const authorize = (_referenceId: string, caller: { userId: string | undefined }): boolean => {
            seen = caller.userId;

            return false;
        };
        const payment = paymentsFromContext({ auth: { userId: "" }, db: makeDb() }, { adapter: fakeAdapter, authorize });

        await payment.createCheckout({ mode: "payment", priceId: "price_1", referenceId: "", successUrl: "https://x/o" }).catch(() => undefined);

        expect(seen).toBeUndefined();
    });

    it("treats an empty-string identity as unauthenticated (no empty-reference orphan match)", async () => {
        expect.assertions(1);

        const payment = paymentsFromContext({ auth: { userId: "" }, db: makeDb() }, { adapter: fakeAdapter });

        // A falsy-but-present identity must not be authorized against an empty/orphan referenceId.
        await expect(
            payment.createCheckout({ cancelUrl: "https://x/c", mode: "payment", priceId: "price_1", referenceId: "", successUrl: "https://x/o" }),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("scoped reaches the same adapter under the app's authorize, with no caller", async () => {
        expect.assertions(3);

        const db = makeDb();
        const payment = paymentsFromContext({ db }, { adapter: fakeAdapter });
        const checkout = { cancelUrl: "https://x/c", mode: "payment", priceId: "price_1", successUrl: "https://x/o" } as const;

        // Caller-less: the default rule refuses every reference.
        await expect(payment.createCheckout({ ...checkout, referenceId: "user_1" })).rejects.toMatchObject({ code: "FORBIDDEN" });

        const scoped = payment.scoped((referenceId) => referenceId === "user_1");

        await expect(scoped.createCheckout({ ...checkout, referenceId: "user_1" })).resolves.toMatchObject({ id: "cs_1" });
        // The app's authorize is the whole check: a reference it does not list is still refused.
        await expect(scoped.createCheckout({ ...checkout, referenceId: "user_2" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    });
});

/** The writer an action's `ctx.db` is on a `.rls("required")` schema: real SQLite behind the production guard. */
const requiredSchemaDatabase = (): LunoraDatabaseLike => {
    const sqlite = new DatabaseSync(":memory:");

    onTestFinished(() => {
        sqlite.close();
    });

    const sql: SqlExec = {
        exec: <Row>(query: string, ...params: unknown[]) => {
            const rows = sqlite.prepare(query).all(...(params as never[])) as Row[];

            return { one: () => rows[0] as Row, [Symbol.iterator]: () => rows[Symbol.iterator](), toArray: () => rows };
        },
    };
    const schema = defineSchema({ notes: defineTable({ body: v.string() }) })
        .extend(paymentExtension)
        .rls("required");
    const { database } = createInProcessRuntime(schema, { sql }).createWriters(resolveInProcessIdentity(null));

    return database as unknown as LunoraDatabaseLike;
};

describe('paymentsFromContext on a .rls("required") schema', () => {
    it("keeps its payment_* bookkeeping without an rls() policy for those tables", async () => {
        expect.assertions(3);

        const db = requiredSchemaDatabase();
        const payment = paymentsFromContext({ auth: { userId: "user_1" }, db }, { adapter: fakeAdapter });

        // The request's own writer is guarded: the app reaching the table without a policy is refused.
        await expect(async () => db.findMany("payment_customers")).rejects.toMatchObject({ code: "RLS_REQUIRED" });
        await expect(
            payment.createCheckout({ cancelUrl: "https://x/c", mode: "subscription", priceId: "price_1", referenceId: "user_1", successUrl: "https://x/o" }),
        ).resolves.toMatchObject({ id: "cs_1" });
        // The portal finds the customer the checkout stored, so the write landed.
        await expect(payment.createPortalSession("user_1", "https://x/account")).resolves.toStrictEqual({ url: "https://portal.test" });
    });

    it("keeps its bookkeeping from inside a procedure whose own tables go through rls()", async () => {
        expect.assertions(2);

        const lunora = initLunora.dataModel<Record<string, never>>().create();
        const notesPolicies = definePolicies([
            definePolicy({ on: "insert", table: "notes", when: () => true }),
            definePolicy({ on: "read", table: "notes", when: () => true }),
        ]);
        const checkoutWithNote = lunora.mutation.use(rls(notesPolicies)).mutation(async ({ ctx }) => {
            const db = ctx.db as unknown as LunoraDatabaseLike;

            await db.insert("notes", { body: "upgrading" });

            return paymentsFromContext({ auth: { userId: "user_1" }, db }, { adapter: fakeAdapter }).createCheckout({
                cancelUrl: "https://x/c",
                mode: "subscription",
                priceId: "price_1",
                referenceId: "user_1",
                successUrl: "https://x/o",
            });
        });
        const db = requiredSchemaDatabase();

        // The procedure's ctx.db is the rls() wrapper, which has no policy for payment_*.
        await expect(checkoutWithNote.handler({ auth: { userId: "user_1" }, db }, {})).resolves.toMatchObject({ id: "cs_1" });
        await expect(
            paymentsFromContext({ auth: { userId: "user_1" }, db }, { adapter: fakeAdapter }).createPortalSession("user_1", "https://x/account"),
        ).resolves.toStrictEqual({
            url: "https://portal.test",
        });
    });

    it("keeps an app's own policy on a payment table its rls() step names", async () => {
        expect.assertions(1);

        const lunora = initLunora.dataModel<Record<string, never>>().create();
        const customerPolicies = definePolicies([
            definePolicy({ on: "read", table: "payment_customers", when: () => true }),
            definePolicy({ on: "insert", table: "payment_customers", when: () => false }),
        ]);
        const checkout = lunora.mutation.use(rls(customerPolicies)).mutation(async ({ ctx }) =>
            paymentsFromContext({ auth: { userId: "user_1" }, db: ctx.db as unknown as LunoraDatabaseLike }, { adapter: fakeAdapter }).createCheckout({
                cancelUrl: "https://x/c",
                mode: "subscription",
                priceId: "price_1",
                referenceId: "user_1",
                successUrl: "https://x/o",
            }),
        );

        // authorize lets user_1 through, but the app's insert policy on payment_customers refuses the customer row.
        await expect(checkout.handler({ auth: { userId: "user_1" }, db: requiredSchemaDatabase() }, {})).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("exposes a store that answers to the guard, while the facade's own bookkeeping goes through", async () => {
        expect.assertions(3);

        const payment = paymentsFromContext({ auth: { userId: "user_1" }, db: requiredSchemaDatabase() }, { adapter: fakeAdapter });

        await expect(
            payment.createCheckout({ cancelUrl: "https://x/c", mode: "subscription", priceId: "price_1", referenceId: "user_1", successUrl: "https://x/o" }),
        ).resolves.toMatchObject({ id: "cs_1" });
        // The raw store has no authorize in front of it, so a lookup of any reference goes through the guard.
        await expect(payment.store.getCustomerByReference("stripe", "user_1")).rejects.toMatchObject({ code: "RLS_REQUIRED" });
        await expect(payment.scoped(() => true).store.getCustomerByReference("stripe", "user_1")).rejects.toMatchObject({ code: "RLS_REQUIRED" });
    });

    it("still refuses a reference the caller does not own", async () => {
        expect.assertions(1);

        const payment = paymentsFromContext({ auth: { userId: "user_1" }, db: requiredSchemaDatabase() }, { adapter: fakeAdapter });

        await expect(
            payment.createCheckout({ cancelUrl: "https://x/c", mode: "subscription", priceId: "price_1", referenceId: "user_2", successUrl: "https://x/o" }),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });
});
