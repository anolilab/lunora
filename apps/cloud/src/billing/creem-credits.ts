/**
 * Creem credits-ledger adapter — the concrete
 * {@link CreditsLedgerPort} over Creem's first-party `customerCredits` API.
 * Account ids are resolved through an injected lookup (the platform stores
 * each org's credits-account id at first purchase), so the adapter never
 * needs Creem's paginated account listing. Narrow client type so tests can pass
 * a double; its request types come from the SDK, so a real `Creem` instance
 * satisfies it and a newly required request field fails the type check.
 *
 * Credit amounts cross the wire as strings (Creem uses bigint-safe strings);
 * platform credits are integer cents, so `String(n)`/`parseInt` round-trips
 * exactly.
 */

import type { Creem } from "creem";

import type { CreditsLedgerPort } from "./overage";

type CustomerCredits = Creem["customerCredits"];
type RequestOf<K extends "createAccount" | "creditAccount" | "debitAccount" | "getAccountBalance"> = Parameters<CustomerCredits[K]>[0];

/** The `customerCredits` surface this adapter uses; a real `Creem` instance satisfies it. */
export interface CreemCreditsClientLike {
    customerCredits: {
        createAccount: (request: RequestOf<"createAccount">) => Promise<{ id: string }>;
        creditAccount: (request: RequestOf<"creditAccount">) => Promise<unknown>;
        debitAccount: (request: RequestOf<"debitAccount">) => Promise<unknown>;
        getAccountBalance: (request: RequestOf<"getAccountBalance">) => Promise<{ balance: string }>;
    };
}

export interface CreemCreditsLedgerOptions {
    client: CreemCreditsClientLike;
    /** The org's credits-account id (stored at first purchase), or null when none exists yet. */
    resolveAccountId: (organizationId: string) => Promise<null | string>;
}

/** Build the {@link CreditsLedgerPort} the overage reconciliation drives. */
export const createCreemCreditsLedger = (options: CreemCreditsLedgerOptions): CreditsLedgerPort => {
    return {
        balance: async (organizationId) => {
            const accountId = await options.resolveAccountId(organizationId);

            if (!accountId) {
                return null;
            }

            const { balance } = await options.client.customerCredits.getAccountBalance({ id: accountId });
            const parsed = Number.parseInt(balance, 10);

            return Number.isFinite(parsed) ? parsed : 0;
        },
        debit: async (organizationId, credits, reference) => {
            const accountId = await options.resolveAccountId(organizationId);

            if (!accountId) {
                throw new Error(`no credits account for organization ${organizationId}`);
            }

            // The reference already encodes org+period+watermark, so a retried debit of the same delta dedupes.
            await options.client.customerCredits.debitAccount({
                debitRequestDto: { amount: String(credits), idempotencyKey: reference, reference },
                id: accountId,
            });
        },
    };
};

export interface CreditPurchase {
    /** Existing credits-account id, when the org already has one. */
    accountId?: null | string;
    credits: number;
    /** The org's Creem customer id (from the `payment_customers` table). */
    customerId: string;
    /** The Creem payment/checkout id of the pack purchase; also the idempotency key, so a redelivered webhook dedupes. */
    reference: string;
}

/**
 * Apply a credit-pack purchase (driven off the billing webhook): credit the
 * org's account, creating it seeded with the purchased balance on first
 * purchase. Returns the account id for the caller to persist on the org.
 */
interface PendingAccount {
    promise: Promise<string>;
    reference: string;
}

// One createAccount per customer while in flight: Creem has no idempotency key
// on account creation, so overlapping first-purchase webhooks share one account.
// The entry is removed once the creation settles, so a stale id is not served
// forever after the account changes. A concurrent purchase with a different
// payment reference still credits its own pack once the shared account exists.
const accountCreations = new Map<string, PendingAccount>();

const credit = async (client: CreemCreditsClientLike, accountId: string, purchase: CreditPurchase): Promise<void> => {
    await client.customerCredits.creditAccount({
        creditDebitRequestDto: { amount: String(purchase.credits), idempotencyKey: purchase.reference, reference: purchase.reference },
        id: accountId,
    });
};

const ensureCreditAccount = async (client: CreemCreditsClientLike, purchase: CreditPurchase): Promise<string> => {
    const existing = accountCreations.get(purchase.customerId);

    if (existing !== undefined) {
        const accountId = await existing.promise;

        if (existing.reference !== purchase.reference) {
            await credit(client, accountId, purchase);
        }

        return accountId;
    }

    const entry: PendingAccount = { promise: Promise.resolve(""), reference: purchase.reference };

    entry.promise = client.customerCredits
        .createAccount({ customerId: purchase.customerId, initialBalance: String(purchase.credits) })
        .then((account) => account.id)
        .finally(() => {
            if (accountCreations.get(purchase.customerId) === entry) {
                accountCreations.delete(purchase.customerId);
            }
        });
    accountCreations.set(purchase.customerId, entry);

    return entry.promise;
};

export const applyCreditPurchase = async (client: CreemCreditsClientLike, purchase: CreditPurchase): Promise<{ accountId: string }> => {
    if (!purchase.accountId) {
        const accountId = await ensureCreditAccount(client, purchase);

        return { accountId };
    }

    await credit(client, purchase.accountId, purchase);

    return { accountId: purchase.accountId };
};
