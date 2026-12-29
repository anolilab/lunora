import { describe, expect, it, vi } from "vitest";

import { DUNNING_GRACE_MS } from "../src/billing/dunning";
import type { CreditsLedgerPort } from "../src/billing/overage";
import { buildOverageReconcileData, overageFleetPorts } from "../src/billing/reconcile";
import type { ControlPlaneDatabase } from "../src/store";
import { fakeControlPlaneDb } from "./_helpers/fake-control-plane-db";

const noopLedger: CreditsLedgerPort = { balance: () => Promise.resolve(0), debit: () => Promise.resolve() };

describe(buildOverageReconcileData, () => {
    it("aggregates period usage per org and joins plan + watermark + account", async () => {
        const database = fakeControlPlaneDb({
            // The column says the opposite of the subscriptions on both rows: billing reads the subscriptions.
            organizations: [
                { _id: "org_a", creditsAccountId: "acct_a", plan: "free" },
                { _id: "org_b", plan: "pro" },
            ],
            payment_subscriptions: [
                { priceId: "price_pro_monthly", provider: "creem", providerSubscriptionId: "sub_a", referenceId: "org_a", state: "active" },
            ],
            overageDebits: [{ debitedCredits: 40, organizationId: "org_a", periodStart: 500 }],
            platformUsage: [
                { kind: "requests", organizationId: "org_a", periodStart: 500, quantity: 12 },
                { kind: "cpuMs", organizationId: "org_a", periodStart: 500, quantity: 7 },
                { kind: "requests", organizationId: "org_a", periodStart: 499, quantity: 999 }, // other period → ignored
                // A real meter, but not one the overage rate card prices — the
                // cap counts it, credits never do. See `buildOverageReconcileData`.
                { kind: "r2StorageGbMonths", organizationId: "org_a", periodStart: 500, quantity: 5 },
            ],
        });

        const { accounts, inputs, suspension } = await buildOverageReconcileData(database, 500);

        expect(inputs).toContainEqual({
            alreadyDebitedCredits: 40,
            boxes: 0,
            organizationId: "org_a",
            periodStart: 500,
            plan: "pro",
            usage: { cpuMs: 7, requests: 12 },
        });
        // org_b has no usage/debits → zeroed input.
        expect(inputs).toContainEqual({
            alreadyDebitedCredits: 0,
            boxes: 0,
            organizationId: "org_b",
            periodStart: 500,
            plan: "free",
            usage: { cpuMs: 0, requests: 0 },
        });
        expect(accounts.get("org_a")).toBe("acct_a");
        expect(accounts.get("org_b")).toBeNull();
        expect(suspension.get("org_a")).toBeUndefined();
    });
});

describe(overageFleetPorts, () => {
    it("inserts a fresh watermark, and advances an existing one only forward", async () => {
        const insert = vi.fn<ControlPlaneDatabase["insert"]>(() => Promise.resolve("id"));
        const patchIf = vi.fn<NonNullable<ControlPlaneDatabase["patchIf"]>>(() => Promise.resolve({ applied: true }));
        const database = fakeControlPlaneDb(
            { overageDebits: [{ _id: "w1", debitedCredits: 30, organizationId: "org_a", periodStart: 500 }] },
            { insert, patchIf },
        );

        const ports = overageFleetPorts(database, noopLedger, 1000, new Map(), new Map());

        // org_a already at 30 → advancing to 50 compare-and-swaps forward.
        await ports.advanceWatermark("org_a", 500, 50);

        expect(patchIf).toHaveBeenCalledWith("overageDebits", "w1", {
            patch: { debitedCredits: 50, updatedAt: 1000 },
            where: { debitedCredits: 30 },
        });

        // org_b has no row → insert.
        await ports.advanceWatermark("org_b", 500, 10);

        expect(insert).toHaveBeenCalledWith("overageDebits", { debitedCredits: 10, organizationId: "org_b", periodStart: 500, updatedAt: 1000 });
    });

    it("suspends an unsuspended exhausted org with reason 'overage' + audit", async () => {
        const patch = vi.fn<ControlPlaneDatabase["patch"]>(() => Promise.resolve(undefined));
        const insert = vi.fn<ControlPlaneDatabase["insert"]>(() => Promise.resolve("id"));
        const ports = overageFleetPorts(fakeControlPlaneDb({}, { insert, patch }), noopLedger, 1000, new Map([["org_a", undefined]]), new Map());

        await ports.onExhausted("org_a");

        expect(patch).toHaveBeenCalledWith("organizations", "org_a", { suspendedAt: 1000, suspendedReason: "overage" });
        expect(insert).toHaveBeenCalledWith("auditLog", expect.objectContaining({ action: "organization.suspend", actorUserId: "system:overage" }));
    });

    it("re-suspends an org whose earlier suspension was lifted (suspendedReason: null)", async () => {
        const patch = vi.fn<ControlPlaneDatabase["patch"]>(() => Promise.resolve(undefined));
        const insert = vi.fn<ControlPlaneDatabase["insert"]>(() => Promise.resolve("id"));
        const database = fakeControlPlaneDb({ organizations: [{ _id: "org_a", suspendedAt: null, suspendedReason: null }] }, { insert, patch });
        const { suspension } = await buildOverageReconcileData(database, 500);
        const ports = overageFleetPorts(database, noopLedger, 1000, suspension, new Map());

        await ports.onExhausted("org_a");

        expect(patch).toHaveBeenCalledWith("organizations", "org_a", { suspendedAt: 1000, suspendedReason: "overage" });
        expect(insert).toHaveBeenCalledWith("auditLog", expect.objectContaining({ action: "organization.suspend", organizationId: "org_a" }));
    });

    it("never overrides a non-overage suspension on exhaustion", async () => {
        const patch = vi.fn<ControlPlaneDatabase["patch"]>(() => Promise.resolve(undefined));
        const ports = overageFleetPorts(fakeControlPlaneDb({}, { patch }), noopLedger, 1000, new Map([["org_a", "dunning"]]), new Map());

        await ports.onExhausted("org_a");

        expect(patch).not.toHaveBeenCalled();
    });

    it("lifts only an overage suspension on recovery", async () => {
        const patch = vi.fn<ControlPlaneDatabase["patch"]>(() => Promise.resolve(undefined));
        const ports = overageFleetPorts(
            fakeControlPlaneDb({}, { patch }),
            noopLedger,
            1000,
            new Map([
                ["org_dun", "dunning"],
                ["org_over", "overage"],
            ]),
            new Map(),
        );

        await ports.onRecovered?.("org_over");

        expect(patch).toHaveBeenCalledWith("organizations", "org_over", { suspendedAt: null, suspendedReason: null });

        patch.mockClear();
        await ports.onRecovered?.("org_dun"); // dunning suspension must stay

        expect(patch).not.toHaveBeenCalled();
    });

    it("hands a lifted overage suspension to dunning when the payment grace has run out", async () => {
        const patch = vi.fn<ControlPlaneDatabase["patch"]>(() => Promise.resolve(undefined));
        const insert = vi.fn<ControlPlaneDatabase["insert"]>(() => Promise.resolve("id"));
        const now = DUNNING_GRACE_MS + 5000;
        const database = fakeControlPlaneDb(
            { organizations: [{ _id: "org_a", paymentFailedAt: 5000, suspendedAt: 1, suspendedReason: "overage" }] },
            { insert, patch },
        );
        const { paymentFailedAt, suspension } = await buildOverageReconcileData(database, 500);
        const ports = overageFleetPorts(database, noopLedger, now, suspension, paymentFailedAt);

        await ports.onRecovered?.("org_a");

        expect(patch.mock.calls).toStrictEqual([["organizations", "org_a", { suspendedReason: "dunning" }]]);
        expect(insert).toHaveBeenCalledWith("auditLog", expect.objectContaining({ action: "organization.suspend", actorUserId: "system:dunning" }));
    });
});
