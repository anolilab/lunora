import { defineSchema, defineTable } from "@lunora/server";
import { describe, expect, expectTypeOf, it } from "vitest";

import { PAYMENT_TABLES } from "../src/database-store";
import paymentExtension from "../src/schema";

const paymentTables = paymentExtension.tables;

/**
 * `packages/codegen/src/discover/payment-store-tables.ts` hardcodes these columns to gate the Studio payments page, so keep both in lockstep.
 */
describe("payment store signature columns (codegen drift guard)", () => {
    it("keeps the subscriptions discriminators codegen gates on", () => {
        expect.assertions(2);

        const { subscriptions } = paymentTables;

        // Mirror of PAYMENT_SUBSCRIPTION_COLUMNS in discover/payment-store-tables.ts.
        expect(subscriptions?.shape).toHaveProperty("providerSubscriptionId");
        expect(subscriptions?.shape).toHaveProperty("state");
    });

    it("keeps the events (webhook-log) discriminators codegen gates on", () => {
        expect.assertions(2);

        const { events } = paymentTables;

        // Mirror of PAYMENT_EVENTS_COLUMNS in discover/payment-store-tables.ts.
        expect(events?.shape).toHaveProperty("providerEventId");
        expect(events?.shape).toHaveProperty("processedAt");
    });
});

describe("paymentExtension", () => {
    it("adds exactly the payment_* table names to an extended schema (#1021)", () => {
        expect.assertions(1);

        const schema = defineSchema({}).extend(paymentExtension);

        expectTypeOf<keyof typeof schema.tables>().toEqualTypeOf<
            "payment_customers" | "payment_events" | "payment_referenceRevisions" | "payment_sessions" | "payment_subscriptions" | "payment_usageEvents"
        >();

        expect(Object.keys(schema.tables).toSorted((a, b) => a.localeCompare(b))).toEqual(Object.values(PAYMENT_TABLES).toSorted((a, b) => a.localeCompare(b)));
    });

    it("declares no column a .global() table refuses, so an app can redeclare the tables global", () => {
        expect.assertions(1);

        // `defineSchema` rejects a `v.bigint()` column on a `.global()` table. An app that keeps its
        // payment rows in D1 declares these tables itself with the package's columns.
        const globalTables = Object.fromEntries(
            Object.entries(paymentExtension.tables).map(([name, table]) => [`${paymentExtension.key}_${name}`, defineTable(table.shape).global()]),
        );

        expect(() => defineSchema(globalTables)).not.toThrow();
    });
});
