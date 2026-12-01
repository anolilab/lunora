import { Creem, HTTPClient } from "creem";
import { describe, expect, it } from "vitest";

import type { CreemCreditsClientLike } from "../src/billing/creem-credits";
import { applyCreditPurchase, createCreemCreditsLedger } from "../src/billing/creem-credits";
import type { OverageOrgInput } from "../src/billing/overage";
import { reconcileAllOverages } from "../src/billing/overage";

/** Creem credits-ledger adapter + fleet overage reconciliation (GAPS.md C3). */

const clientWith = (balance: string): { calls: string[]; client: CreemCreditsClientLike } => {
    const calls: string[] = [];

    return {
        calls,
        client: {
            customerCredits: {
                createAccount: (request) => {
                    calls.push(`create:${request.customerId}:${request.initialBalance ?? ""}`);

                    return Promise.resolve({ id: "acct_new" });
                },
                creditAccount: ({ creditDebitRequestDto: request, id }) => {
                    calls.push(`credit:${id}:${request.amount}:${request.reference}:${request.idempotencyKey}`);

                    return Promise.resolve({});
                },
                debitAccount: ({ debitRequestDto: request, id }) => {
                    calls.push(`debit:${id}:${request.amount}:${request.reference}:${request.idempotencyKey}`);

                    return Promise.resolve({});
                },
                getAccountBalance: ({ id }) => {
                    calls.push(`balance:${id}`);

                    return Promise.resolve({ balance });
                },
            },
        },
    };
};

/**
 * A real `Creem` client whose HTTP layer is stubbed, so the SDK's own input
 * validation runs and the request body it would send can be read back.
 */
const realClientCapturing = (): { bodies: unknown[]; client: Creem } => {
    const bodies: unknown[] = [];
    const httpClient = new HTTPClient({
        fetcher: async (input, init) => {
            const request = new Request(input, init);
            const body = JSON.parse(await request.text()) as { idempotency_key: string; reference: string };

            bodies.push(body);

            return Response.json(
                {
                    created_at: "2026-12-01T00:00:00.000Z",
                    entries: [],
                    id: "txn_1",
                    idempotency_key: body.idempotency_key,
                    moderation_id: null,
                    reference: body.reference,
                    store_id: "sto_1",
                },
                { status: 201 },
            );
        },
    });

    return { bodies, client: new Creem({ apiKey: "test", httpClient, serverURL: "https://creem.invalid" }) };
};

describe(createCreemCreditsLedger, () => {
    it("debits through a real Creem client with the reference as the idempotency key", async () => {
        const { bodies, client } = realClientCapturing();
        const ledger = createCreemCreditsLedger({ client, resolveAccountId: () => Promise.resolve("acct_1") });

        await expect(ledger.debit("org_1", 100, "overage:org_1:1000:100")).resolves.toBeUndefined();

        expect(bodies).toStrictEqual([{ amount: "100", idempotency_key: "overage:org_1:1000:100", reference: "overage:org_1:1000:100" }]);
    });

    it("reads balances through the resolved account and debits with the idempotent reference", async () => {
        const { calls, client } = clientWith("500");
        const ledger = createCreemCreditsLedger({ client, resolveAccountId: () => Promise.resolve("acct_1") });

        await expect(ledger.balance("org_1")).resolves.toBe(500);

        await ledger.debit("org_1", 100, "overage:org_1:1000:100");

        expect(calls).toStrictEqual(["balance:acct_1", "debit:acct_1:100:overage:org_1:1000:100:overage:org_1:1000:100"]);
    });

    it("resolves a missing account to a null balance and refuses to debit into it", async () => {
        const { client } = clientWith("500");
        const ledger = createCreemCreditsLedger({ client, resolveAccountId: () => Promise.resolve(null) });

        await expect(ledger.balance("org_1")).resolves.toBeNull();
        await expect(ledger.debit("org_1", 1, "r")).rejects.toThrow(/no credits account/u);
    });
});

describe(applyCreditPurchase, () => {
    it("credits an existing account through a real Creem client with the payment id as the idempotency key", async () => {
        const { bodies, client } = realClientCapturing();

        await expect(applyCreditPurchase(client, { accountId: "acct_1", credits: 500, customerId: "cust_1", reference: "pay_2" })).resolves.toStrictEqual({
            accountId: "acct_1",
        });

        expect(bodies).toStrictEqual([{ amount: "500", idempotency_key: "pay_2", reference: "pay_2" }]);
    });

    it("creates the account seeded with the purchase on first buy", async () => {
        const { calls, client } = clientWith("0");
        const result = await applyCreditPurchase(client, { credits: 1000, customerId: "cust_1", reference: "pay_1" });

        expect(result).toStrictEqual({ accountId: "acct_new" });
        expect(calls).toStrictEqual(["create:cust_1:1000"]);
    });

    it("credits the existing account with the payment id as the idempotency reference", async () => {
        const { calls, client } = clientWith("0");
        const result = await applyCreditPurchase(client, { accountId: "acct_1", credits: 500, customerId: "cust_1", reference: "pay_2" });

        expect(result).toStrictEqual({ accountId: "acct_1" });
        expect(calls).toStrictEqual(["credit:acct_1:500:pay_2:pay_2"]);
    });
});

describe(reconcileAllOverages, () => {
    const org = (id: string, requests: number, alreadyDebitedCredits = 0): OverageOrgInput => {
        return { alreadyDebitedCredits, organizationId: id, periodStart: 1000, plan: "pro", usage: { cpuMs: 0, requests } };
    };

    it("debits owing orgs, advances watermarks, suspends the exhausted, skips the rest", async () => {
        const watermarks: string[] = [];
        const suspended: string[] = [];
        const balances: Record<string, null | number> = { org_a: 500, org_b: 10, org_c: 500 };

        const summary = await reconcileAllOverages(
            // a owes 100, b owes 100 (balance 10 → exhausted), c owes nothing.
            [org("org_a", 11_000_000), org("org_b", 11_000_000), org("org_c", 1_000_000)],
            {
                advanceWatermark: (id, periodStart, credits) => {
                    watermarks.push(`${id}:${String(periodStart)}:${String(credits)}`);

                    return Promise.resolve();
                },
                ledger: {
                    balance: (id) => Promise.resolve(balances[id] ?? null),
                    debit: () => Promise.resolve(),
                },
                onExhausted: (id) => {
                    suspended.push(id);

                    return Promise.resolve();
                },
            },
        );

        expect(summary).toStrictEqual({ debitedCredits: 100, debitedOrgs: 1, exhausted: 1 });
        expect(watermarks).toStrictEqual(["org_a:1000:100"]);
        expect(suspended).toStrictEqual(["org_b"]);
    });

    it("isolates one org's provider failure — the fleet keeps going; the failed org under-bills, never double-bills", async () => {
        const watermarks: string[] = [];
        const summary = await reconcileAllOverages([org("org_a", 11_000_000), org("org_b", 11_000_000)], {
            advanceWatermark: (id, periodStart, credits) => {
                watermarks.push(`${id}:${String(periodStart)}:${String(credits)}`);

                return Promise.resolve();
            },
            ledger: {
                balance: () => Promise.resolve(500),
                debit: (id) => (id === "org_a" ? Promise.reject(new Error("creem 500")) : Promise.resolve()),
            },
            onExhausted: () => Promise.resolve(),
        });

        // org_a's debit throws → only org_b counts toward the summary.
        expect(summary).toStrictEqual({ debitedCredits: 100, debitedOrgs: 1, exhausted: 0 });
        // The watermark is advanced BEFORE the debit (fail-safe ordering), so both
        // orgs' watermarks moved — org_a's failed debit means it is *under*-billed
        // for this delta, never charged twice on a retry after usage grows.
        expect(watermarks).toStrictEqual(["org_a:1000:100", "org_b:1000:100"]);
    });
});
