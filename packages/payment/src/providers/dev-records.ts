/**
 * Provider-side records of the development payment provider, as JSON values under prefixed keys of
 * the app-supplied key/value store. Read, modify, write only: there is no listing and no compare-and-set.
 */
import { LunoraPaymentError } from "../errors";
import type { MoneyJSON } from "../money";
import { fromMoneyJSON, subtractMoney } from "../money";
import type { Money, PaymentState, SubscriptionState } from "../types";
import type { DevPaymentState } from "./dev-types";

interface CustomerRecord {
    readonly createdAt: number;
    readonly email?: string;
    readonly id: string;
    readonly referenceId: string;
    readonly subscriptions: ReadonlyArray<string>;
}

interface CheckoutRecord {
    readonly amount?: MoneyJSON;
    readonly cancelUrl?: string;
    readonly id: string;
    readonly mode: "payment" | "subscription";
    readonly priceId: string;
    readonly quantity: number;
    readonly referenceId: string;
    /** `paying` is the claim a pay or fail holds while its event is being delivered, so a second click usually finds the checkout taken. It is not atomic: the store has no compare-and-set. */
    readonly status: "canceled" | "failed" | "open" | "paid" | "paying";
    readonly successUrl: string;
}

interface SubscriptionRecord {
    readonly cancelAtPeriodEnd: boolean;
    readonly createdAt: number;
    readonly currentPeriodEnd: number;
    readonly currentPeriodStart: number;
    readonly id: string;
    /** The time of the newest event applied, so ordering holds per subscription across provider instances. */
    readonly lastEventAt?: number;
    readonly priceIds: ReadonlyArray<string>;
    readonly quantity: number;
    readonly referenceId: string;
    readonly state: SubscriptionState;
}

/** One refund booked on a payment, with the request that produced it, so a retry under the same id can be recognised. */
interface BookedRefundRecord {
    readonly amount: MoneyJSON;
    readonly id: string;
    readonly requested: { readonly amount?: MoneyJSON; readonly kind: "absolute" | "delta" };
    /** A lost dispute rather than a refund: a provider's refunded total leaves it out, as the app's reconcile expects. */
    readonly reversal?: "dispute";
}

interface PaymentRecord {
    readonly amount: MoneyJSON;
    readonly bookedRefunds: ReadonlyArray<BookedRefundRecord>;
    readonly capturedAmount: MoneyJSON;
    readonly createdAt: number;
    readonly id: string;
    readonly referenceId: string;
    readonly refundedAmount: MoneyJSON;
    readonly state: PaymentState;
    readonly updatedAt: number;
}

/** A portal link a customer opens; its unguessable id is the credential, as with a real provider's portal session. */
interface PortalSessionRecord {
    readonly customerId: string;
    readonly id: string;
    readonly returnUrl: string;
}

interface RecordStore<T> {
    get: (id: string) => Promise<T | undefined>;
    /** Like `get`, but a missing record is a `NOT_FOUND`. */
    getOrThrow: (id: string) => Promise<T>;
    put: (id: string, value: T) => Promise<void>;
}

const recordStore = <T>(state: DevPaymentState, kind: string): RecordStore<T> => {
    const get = async (id: string): Promise<T | undefined> => {
        const raw = await state.get(`${kind}:${id}`);

        return raw === null ? undefined : (JSON.parse(raw) as T);
    };

    return {
        get,
        getOrThrow: async (id) => {
            const record = await get(id);

            if (record === undefined) {
                throw new LunoraPaymentError("NOT_FOUND", `dev ${kind} "${id}" does not exist`);
            }

            return record;
        },
        put: async (id, value) => state.put(`${kind}:${id}`, JSON.stringify(value)),
    };
};

interface DevStores {
    /** Keyed by the facade's outbound idempotency key, so a retried checkout request returns the checkout it already made. */
    readonly checkoutKeys: RecordStore<{ readonly checkoutId: string }>;
    readonly checkouts: RecordStore<CheckoutRecord>;
    /** Keyed by reference id; {@link customerIdFor} derives the customer id from it, so no reverse index is kept. */
    readonly customers: RecordStore<CustomerRecord>;
    readonly payments: RecordStore<PaymentRecord>;
    readonly portalSessions: RecordStore<PortalSessionRecord>;
    readonly subscriptions: RecordStore<SubscriptionRecord>;
}

const createDevStores = (state: DevPaymentState): DevStores => {
    return {
        checkoutKeys: recordStore<{ readonly checkoutId: string }>(state, "checkout-key"),
        checkouts: recordStore<CheckoutRecord>(state, "checkout"),
        customers: recordStore<CustomerRecord>(state, "customer"),
        payments: recordStore<PaymentRecord>(state, "payment"),
        portalSessions: recordStore<PortalSessionRecord>(state, "portal-session"),
        subscriptions: recordStore<SubscriptionRecord>(state, "subscription"),
    };
};

const CUSTOMER_ID_PREFIX = "dev_cus_";

const customerIdFor = (referenceId: string): string => `${CUSTOMER_ID_PREFIX}${referenceId}`;

/** The customer a portal path names, or `undefined` for an id that is not one of ours. */
const customerById = async (stores: DevStores, customerId: string): Promise<CustomerRecord | undefined> =>
    customerId.startsWith(CUSTOMER_ID_PREFIX) ? stores.customers.get(customerId.slice(CUSTOMER_ID_PREFIX.length)) : undefined;

const remainingToRefund = (record: PaymentRecord): Money => subtractMoney(fromMoneyJSON(record.capturedAmount), fromMoneyJSON(record.refundedAmount));

export { createDevStores, customerById, customerIdFor, remainingToRefund };
export type { BookedRefundRecord, CheckoutRecord, CustomerRecord, DevStores, PaymentRecord, PortalSessionRecord, SubscriptionRecord };
