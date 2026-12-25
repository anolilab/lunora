/**
 * Development payment provider: an offline stand-in for a real provider, so checkout, the portal,
 * plan changes, seats and failed-payment handling run on a developer machine and in CI without an
 * account or keys.
 *
 * Provider-side truth lives in an app-supplied key/value store ({@link DevPaymentState}; a KV
 * namespace fits, and `wrangler dev` persists it). It cannot be an in-memory default: the shard
 * builds one provider instance for `createCheckout` and the HTTP route builds another for the
 * hosted pages, and two instances would hold two maps. Simulated events are signed Standard Webhooks
 * deliveries, so they go through the app's real webhook route and the same `handleWebhook` as
 * production. The factory refuses to build outside `development`; being its own subpath, it is in a
 * bundle only when imported.
 *
 * This module is the adapter and the simulator. Every state change, whether from the adapter's own
 * calls or from a simulated event, goes through one handler per event type ({@link Handler}), so
 * there is a single transition path; the pages live in `dev-http.ts`.
 */
import { isDevelopmentEnvironment, nonDevelopmentEnvironment } from "../../../../shared/dev-environment";
import type { PaymentAdapter } from "../adapter";
import { LunoraPaymentError } from "../errors";
import { asRecord, readBoolean, readNumber, readString, readStrings } from "../json";
import { addMoney, compareMoney, fromMoneyJSON, money, subtractMoney, toMoneyJSON, zeroMoney } from "../money";
import type { PaymentAction, SubscriptionAction } from "../state-machine";
import { nextPaymentState, nextSubscriptionState } from "../state-machine";
import type { Money, PaymentSession, PaymentState, Subscription, SubscriptionState } from "../types";
import { assertWebhookSecret, signStandardWebhook, verifyStandardWebhook } from "../webhook";
import { isActionAvailable, replacePrimaryPrice, subscriptionEvent } from "./dev-events";
import type { PreparedDevEvent } from "./dev-http";
import { createDevHttp } from "./dev-http";
import type { BookedRefundRecord, CustomerRecord, PaymentRecord, SubscriptionRecord } from "./dev-records";
import { createDevStores, customerIdFor, remainingToRefund } from "./dev-records";
import type {
    DevEventData,
    DevEventType,
    DevPaymentEvent,
    DevPaymentProvider,
    DevPaymentProviderOptions,
    DevPaymentState,
    SignedDevWebhook,
} from "./dev-types";

/** What applying an event decides: the data the delivered webhook carries, and the write that makes it true provider-side. */
interface Planned {
    readonly at: number;
    readonly commit: () => Promise<void>;
    readonly data: DevEventData;
}

type Handler = (data: DevEventData, at: number) => Promise<Planned>;

const DEFAULT_BASE_PATH = "/payment/dev";
const PERIOD_MS = 30 * 24 * 60 * 60 * 1000;
const SUBSCRIPTION_STATE_BY_TYPE: Partial<Record<DevEventType, SubscriptionState>> = {
    "subscription.active": "active",
    "subscription.canceled": "canceled",
    "subscription.past_due": "past_due",
    "subscription.paused": "paused",
};

/** The state-machine action a lifecycle event takes, as the app's sync picks it; `active` from `paused` is a resume. */
const SUBSCRIPTION_ACTION_BY_TYPE: Partial<Record<DevEventType, SubscriptionAction>> = {
    "subscription.active": "activate",
    "subscription.canceled": "cancel",
    "subscription.past_due": "mark_past_due",
    "subscription.paused": "pause",
};

/** Refuse a lifecycle event the app's state machine would reject, so the provider never holds a state the app cannot reach. */
const assertSubscriptionTransition = (type: DevEventType, from: SubscriptionState, to: SubscriptionState, subscriptionId: string): void => {
    if (from === to) {
        return;
    }

    const action = to === "active" && from === "paused" ? "resume" : SUBSCRIPTION_ACTION_BY_TYPE[type];

    if (action === undefined || nextSubscriptionState(from, action) !== to) {
        throw new LunoraPaymentError("INVALID_TRANSITION", `dev subscription "${subscriptionId}" is ${from}; ${type} is not a legal next event`);
    }
};

/** The state-machine action a payment event stands for, so an event the machine refuses is refused here too. */
const PAYMENT_ACTION: Partial<Record<DevEventType, PaymentAction>> = {
    "payment.authorized": "authorize",
    "payment.captured": "capture",
    "payment.failed": "fail",
};

/** An in-memory {@link DevPaymentState}, for tests. A running app cannot use it: the shard and the HTTP route would each get their own map. */
const createMemoryDevPaymentState = (): DevPaymentState => {
    const values = new Map<string, string>();

    return {
        // eslint-disable-next-line unicorn/no-null -- the `KVNamespace.get` contract: a missing key reads as null
        get: (key) => Promise.resolve(values.get(key) ?? null),
        put: (key, value) => {
            values.set(key, value);

            return Promise.resolve();
        },
    };
};

const newId = (kind: string): string => `dev_${kind}_${crypto.randomUUID()}`;

const assertPaymentTransition = (type: DevEventType, sessionId: string, from: PaymentState, action: PaymentAction): void => {
    if (nextPaymentState(from, action) === undefined) {
        throw new LunoraPaymentError("INVALID_TRANSITION", `dev payment "${sessionId}" is ${from}; ${type} is not a legal next event`);
    }
};

const invalid = (message: string): LunoraPaymentError => new LunoraPaymentError("VALIDATION_ERROR", message);

const assertSeats = (quantity: number): void => {
    if (!Number.isSafeInteger(quantity) || quantity < 1) {
        throw invalid(`a dev checkout or subscription needs a whole number of seats of at least 1 (got ${String(quantity)})`);
    }
};

const readMoney = (value: unknown): Money | undefined => {
    const record = asRecord(value);
    const currency = readString(record, "currency");
    const minorUnits = readString(record, "minorUnits");

    if (currency === undefined || minorUnits === undefined) {
        return undefined;
    }

    try {
        return fromMoneyJSON({ currency, minorUnits });
    } catch {
        throw invalid("dev webhook amount is not a valid money value");
    }
};

/** The wire form of a simulated event's data: money becomes JSON-safe, absent fields are dropped by `JSON.stringify`. */
const dataToWire = (data: DevEventData): Record<string, unknown> => {
    return { ...data, amount: data.amount === undefined ? undefined : toMoneyJSON(data.amount) };
};

/** The data a subscription event delivers: everything the provider record holds, so the app's row matches it. */
const subscriptionData = (record: SubscriptionRecord, extra: DevEventData): DevEventData => {
    return {
        ...extra,
        cancelAtPeriodEnd: record.cancelAtPeriodEnd,
        currentPeriodEnd: record.currentPeriodEnd,
        currentPeriodStart: record.currentPeriodStart,
        priceId: record.priceIds[0],
        priceIds: record.priceIds,
        quantity: record.quantity,
        referenceId: record.referenceId,
        subscriptionId: record.id,
    };
};

const toSubscription = (record: SubscriptionRecord, updatedAt: number): Subscription => {
    return {
        cancelAtPeriodEnd: record.cancelAtPeriodEnd,
        createdAt: record.createdAt,
        currentPeriodEnd: record.currentPeriodEnd,
        currentPeriodStart: record.currentPeriodStart,
        id: record.id,
        priceId: record.priceIds[0] ?? "",
        priceIds: record.priceIds,
        provider: "dev",
        quantity: record.quantity,
        referenceId: record.referenceId,
        state: record.state,
        updatedAt,
    };
};

const toPayment = (record: PaymentRecord): PaymentSession => {
    // The record's total counts disputes too, so the remainder stays right; what a provider reports counts refunds only,
    // and the app's reconcile adds its own disputed amount on top.
    let disputed = zeroMoney(fromMoneyJSON(record.refundedAmount).currency);

    for (const refund of record.bookedRefunds) {
        if (refund.reversal === "dispute") {
            disputed = addMoney(disputed, fromMoneyJSON(refund.amount));
        }
    }

    return {
        amount: fromMoneyJSON(record.amount),
        bookedRefunds: record.bookedRefunds.map((refund) => {
            return { amount: fromMoneyJSON(refund.amount), id: refund.id, ...(refund.reversal === undefined ? {} : { reversal: refund.reversal }) };
        }),
        capturedAmount: fromMoneyJSON(record.capturedAmount),
        createdAt: record.createdAt,
        id: record.id,
        provider: "dev",
        referenceId: record.referenceId,
        refundedAmount: subtractMoney(fromMoneyJSON(record.refundedAmount), disputed),
        state: record.state,
        updatedAt: record.updatedAt,
    };
};

/** Book one refund on a payment record; a refund past what was captured is capped at the remainder. */
const withRefund = (
    record: PaymentRecord,
    refundId: string,
    amount: Money,
    requested: BookedRefundRecord["requested"],
    reversal?: "dispute",
): { booked: Money; record: PaymentRecord } => {
    const remaining = remainingToRefund(record);
    const booked = compareMoney(amount, remaining) > 0 ? remaining : amount;
    const refunded = addMoney(fromMoneyJSON(record.refundedAmount), booked);

    return {
        booked,
        record: {
            ...record,
            bookedRefunds: [...record.bookedRefunds, { amount: toMoneyJSON(booked), id: refundId, requested, ...(reversal === undefined ? {} : { reversal }) }],
            refundedAmount: toMoneyJSON(refunded),
            state: compareMoney(refunded, fromMoneyJSON(record.capturedAmount)) >= 0 ? "refunded" : "partially_refunded",
        },
    };
};

/**
 * The amount a refund event adds, or `undefined` to refund the rest. An absolute amount is the refunded total to date, as
 * the app's sync reads it, so only its increase is new; it must grow and stay within what was captured.
 */
const refundIncrement = (record: PaymentRecord, data: DevEventData, remaining: Money): Money | undefined => {
    if (data.amount === undefined) {
        return undefined;
    }

    if (data.amountKind !== "absolute") {
        if (compareMoney(data.amount, zeroMoney(data.amount.currency)) <= 0) {
            throw invalid("a dev refund needs an amount above zero");
        }

        return data.amount;
    }

    const increment = subtractMoney(data.amount, fromMoneyJSON(record.refundedAmount));

    if (compareMoney(increment, zeroMoney(increment.currency)) <= 0) {
        throw invalid("an absolute dev refund total must exceed the total refunded so far");
    }

    if (compareMoney(increment, remaining) > 0) {
        throw invalid("an absolute dev refund total cannot exceed what was captured");
    }

    return increment;
};

const sameMoney = (a: Money | undefined, b: Money | undefined): boolean =>
    a === undefined || b === undefined ? a === b : a.currency === b.currency && compareMoney(a, b) === 0;

/**
 * A refund id that is already booked: an exact retry of the request that booked it books nothing and delivers the
 * original again (the booked delta, or for an absolute request its total); any other request under that id is refused.
 */
const replayRefund = (booked: BookedRefundRecord, data: DevEventData, kind: "absolute" | "delta", at: number) => {
    const bookedAmount = fromMoneyJSON(booked.amount);
    const { requested } = booked;
    const requestedAmount = requested.amount === undefined ? undefined : fromMoneyJSON(requested.amount);

    if (requested.kind !== kind || !sameMoney(requestedAmount, data.amount)) {
        throw invalid(`dev refund "${booked.id}" was booked for another request`);
    }

    return {
        at,
        commit: () => Promise.resolve(),
        data: { ...data, amount: kind === "absolute" ? requestedAmount : bookedAmount, refundId: booked.id },
    };
};

const createDevPaymentProvider = (options: DevPaymentProviderOptions): DevPaymentProvider => {
    if (!isDevelopmentEnvironment(options.env)) {
        const vetoed = nonDevelopmentEnvironment(options.env);

        throw new LunoraPaymentError(
            "CONFIG_INVALID",
            vetoed === undefined
                ? "the dev payment provider only runs in development, and none of CF_ENV, ENVIRONMENT, NODE_ENV or WORKER_ENV is set (lunora dev sets WORKER_ENV=development)"
                : `the dev payment provider only runs in development, and ${vetoed[0]}=${vetoed[1]} names another environment`,
        );
    }

    assertWebhookSecret(options.webhookSecret);

    let parsed: URL;

    try {
        parsed = new URL(options.baseUrl);
    } catch (error) {
        throw new LunoraPaymentError("CONFIG_INVALID", `the dev payment provider needs \`baseUrl\` to be an absolute URL (got "${options.baseUrl}")`, {
            cause: error,
        });
    }

    // Any other scheme parses but has no origin (`null`), so every page link would be unreachable.
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new LunoraPaymentError("CONFIG_INVALID", `the dev payment provider needs an http(s) \`baseUrl\` (got "${options.baseUrl}")`);
    }

    const { origin } = parsed;

    const stores = createDevStores(options.state);
    // One canonical form for links and routing: the path as a URL serialises it, so a space or other character the URL
    // encodes cannot make a link differ from the prefix the router matches.
    const joinedPath = (options.basePath ?? DEFAULT_BASE_PATH).split("/").filter(Boolean).join("/");
    const { pathname: basePath } = new URL(`/${joinedPath}`, "https://dev.invalid");

    // The pages need a path of their own: at the root every page link would read `origin//checkout/…` and never match.
    if (basePath === "/") {
        throw new LunoraPaymentError("CONFIG_INVALID", "the dev payment provider needs `basePath` to name a sub-path, not the root");
    }
    const pagesUrl = `${origin}${basePath}`;
    const clock = (): number => options.now?.() ?? Date.now();

    // Strictly increasing, so two events emitted in one millisecond are still ordered: the facade
    // drops a re-entitling event whose time ties the last applied one.
    let lastStamp = 0;
    const stamp = (): number => {
        lastStamp = Math.max(clock(), lastStamp + 1);

        return lastStamp;
    };

    const ensureCustomer = async (referenceId: string, email?: string): Promise<CustomerRecord> => {
        const existing = await stores.customers.get(referenceId);

        if (existing) {
            return existing;
        }

        const created: CustomerRecord = { createdAt: clock(), email, id: customerIdFor(referenceId), referenceId, subscriptions: [] };

        await stores.customers.put(referenceId, created);

        return created;
    };

    /** Link a subscription to its customer, which the portal lists them from. */
    const linkSubscription = async (referenceId: string, subscriptionId: string): Promise<void> => {
        const customer = await ensureCustomer(referenceId);

        if (!customer.subscriptions.includes(subscriptionId)) {
            await stores.customers.put(referenceId, { ...customer, subscriptions: [...customer.subscriptions, subscriptionId] });
        }
    };

    const subscriptionHandler =
        (type: DevEventType): Handler =>
        async (data, at) => {
            const { subscriptionId } = data;

            if (subscriptionId === undefined) {
                throw invalid(`${type} needs a subscriptionId`);
            }

            if (data.quantity !== undefined) {
                assertSeats(data.quantity);
            }

            // The app's sync keeps its primary price when an event names none, so an empty set would split the two records.
            if (data.priceIds?.length === 0) {
                throw invalid(`${type} needs at least one price in priceIds`);
            }

            const existing = await stores.subscriptions.get(subscriptionId);

            // The app's sync creates a row only from a lifecycle event; an update to a subscription it never saw is orphaned there.
            if (existing === undefined && type === "subscription.updated") {
                throw invalid(`subscription.updated needs an existing subscription; start "${subscriptionId}" with subscription.active`);
            }

            const referenceId = existing?.referenceId ?? data.referenceId;

            if (referenceId === undefined) {
                throw invalid(`${type} for a new subscription needs a referenceId`);
            }

            // Ordered per subscription, so two provider instances (the shard's and the route's) cannot stamp
            // one subscription's events with the same time: the facade fails closed on a tied re-entitling event.
            const state = SUBSCRIPTION_STATE_BY_TYPE[type] ?? existing?.state ?? "active";

            if (existing !== undefined) {
                assertSubscriptionTransition(type, existing.state, state, subscriptionId);
            }

            const eventAt = Math.max(at, (existing?.lastEventAt ?? 0) + 1);
            const next: SubscriptionRecord = {
                // An immediate cancel ends any pending period-end cancel with it.
                cancelAtPeriodEnd: type === "subscription.canceled" ? false : (data.cancelAtPeriodEnd ?? existing?.cancelAtPeriodEnd ?? false),
                createdAt: existing?.createdAt ?? at,
                currentPeriodEnd: data.currentPeriodEnd ?? existing?.currentPeriodEnd ?? at + PERIOD_MS,
                currentPeriodStart: data.currentPeriodStart ?? existing?.currentPeriodStart ?? at,
                id: subscriptionId,
                lastEventAt: eventAt,
                priceIds:
                    data.priceIds ?? (data.priceId === undefined ? existing?.priceIds : replacePrimaryPrice(existing?.priceIds ?? [], data.priceId)) ?? [],
                quantity: data.quantity ?? existing?.quantity ?? 1,
                referenceId,
                state,
            };

            return {
                at: eventAt,
                commit: async () => {
                    await stores.subscriptions.put(subscriptionId, next);
                    await linkSubscription(referenceId, subscriptionId);
                },
                data: subscriptionData(next, data),
            };
        };

    /** A payment moving to `authorized`, `captured` or `failed`; a failure with no amount to book has no payment to record. */
    const paymentHandler =
        (type: DevEventType, state: PaymentRecord["state"]): Handler =>
        async (data, at) => {
            const { sessionId } = data;
            const action = PAYMENT_ACTION[type];

            if (sessionId === undefined || action === undefined) {
                throw invalid(`${type} needs a sessionId`);
            }

            const existing = await stores.payments.get(sessionId);

            assertPaymentTransition(type, sessionId, existing?.state ?? "initiated", action);

            const total = existing ? fromMoneyJSON(existing.amount) : data.amount;

            if (total === undefined) {
                if (state === "failed") {
                    return { at, commit: () => Promise.resolve(), data };
                }

                throw invalid(`${type} needs an amount for a payment that does not exist yet`);
            }

            const value = data.amount ?? total;

            if (state === "captured" && (compareMoney(value, zeroMoney(value.currency)) <= 0 || compareMoney(value, total) > 0)) {
                throw invalid(`dev payment "${sessionId}" can only capture an amount above zero and up to its total`);
            }

            const referenceId = existing?.referenceId ?? data.referenceId;

            if (referenceId === undefined) {
                throw invalid(`${type} for a new payment needs a referenceId`);
            }

            const next: PaymentRecord = {
                amount: toMoneyJSON(total),
                bookedRefunds: existing?.bookedRefunds ?? [],
                capturedAmount: state === "captured" ? toMoneyJSON(value) : (existing?.capturedAmount ?? toMoneyJSON(zeroMoney(total.currency))),
                createdAt: existing?.createdAt ?? at,
                id: sessionId,
                referenceId,
                refundedAmount: existing?.refundedAmount ?? toMoneyJSON(zeroMoney(total.currency)),
                state,
                updatedAt: at,
            };

            return { at, commit: async () => stores.payments.put(sessionId, next), data: { ...data, amount: value, referenceId } };
        };

    const refundHandler: Handler = async (data, at) => {
        const { sessionId } = data;
        const existing = sessionId === undefined ? undefined : await stores.payments.get(sessionId);

        if (sessionId === undefined || existing === undefined) {
            throw invalid("payment.refunded needs a payment that was captured first");
        }

        const kind = data.amountKind === "absolute" ? "absolute" : "delta";

        if (kind === "absolute" && data.amount === undefined) {
            throw invalid("an absolute dev refund needs the refunded total as its amount");
        }

        // A refund id already booked is a redelivery: it books nothing again, and a changed request is a mistake.
        const repeated = data.refundId === undefined ? undefined : existing.bookedRefunds.find((refund) => refund.id === data.refundId);

        if (repeated !== undefined) {
            return replayRefund(repeated, data, kind, at);
        }

        assertPaymentTransition("payment.refunded", sessionId, existing.state, "refund");

        const remaining = remainingToRefund(existing);

        if (compareMoney(remaining, zeroMoney(remaining.currency)) <= 0) {
            throw new LunoraPaymentError("INVALID_TRANSITION", `dev payment "${sessionId}" has nothing left to refund`);
        }

        const increment = refundIncrement(existing, data, remaining);
        const refundId = data.refundId ?? newId("re");
        const { booked, record } = withRefund(
            existing,
            refundId,
            increment ?? remaining,
            { amount: data.amount === undefined ? undefined : toMoneyJSON(data.amount), kind },
            data.reversal,
        );

        return {
            at,
            commit: async () => stores.payments.put(sessionId, { ...record, updatedAt: at }),
            data: { ...data, amount: kind === "absolute" ? data.amount : booked, refundId },
        };
    };

    /** An event that reports something the provider keeps no state for. */
    const passthrough: Handler = (data, at) => Promise.resolve({ at, commit: () => Promise.resolve(), data });

    const handlers: Record<DevEventType, Handler> = {
        "payment.authorized": paymentHandler("payment.authorized", "authorized"),
        "payment.captured": paymentHandler("payment.captured", "captured"),
        "payment.failed": paymentHandler("payment.failed", "failed"),
        "payment.refund_failed": passthrough,
        "payment.refunded": refundHandler,
        "subscription.active": subscriptionHandler("subscription.active"),
        "subscription.canceled": subscriptionHandler("subscription.canceled"),
        "subscription.past_due": subscriptionHandler("subscription.past_due"),
        "subscription.paused": subscriptionHandler("subscription.paused"),
        "subscription.updated": subscriptionHandler("subscription.updated"),
    };

    const plan = async (event: DevPaymentEvent): Promise<Planned> => handlers[event.type](event.data, stamp());

    /** Apply an event to provider-side state with nothing signed or delivered; the data it ended up carrying. */
    const apply = async (event: DevPaymentEvent): Promise<DevEventData> => {
        const planned = await plan(event);

        await planned.commit();

        return planned.data;
    };

    /** The event signed as a Standard Webhooks delivery, with the write that makes it true provider-side held back. */
    const prepare = async (event: DevPaymentEvent): Promise<PreparedDevEvent> => {
        // The app's sync trims the id and refuses a blank one, so the provider must refuse it before committing anything.
        if (event.id?.trim() === "") {
            throw invalid("a dev event id must not be blank");
        }

        const planned = await plan(event);
        const id = event.id ?? newId("evt");
        const body = JSON.stringify({ data: dataToWire(planned.data), id, occurredAt: planned.at, type: event.type });
        const timestamp = String(Math.floor(planned.at / 1000));
        const webhookSignature = await signStandardWebhook({
            // A plain `.dev.vars` string is the key, not a base64 `whsec_` value.
            keyEncoding: "utf8",
            payload: body,
            secret: options.webhookSecret,
            webhookId: id,
            webhookTimestamp: timestamp,
        });

        return {
            commit: planned.commit,
            signed: { body, headers: { "webhook-id": id, "webhook-signature": webhookSignature, "webhook-timestamp": timestamp } },
        };
    };

    const emit = async (event: DevPaymentEvent): Promise<SignedDevWebhook> => {
        const { commit, signed } = await prepare(event);

        await commit();

        return signed;
    };

    const priceFor = (priceId: string, quantity: number): Money => {
        const prices = options.prices ?? {};
        // Own keys only: `constructor` and the like are not prices.
        const price = Object.hasOwn(prices, priceId) ? prices[priceId] : undefined;

        if (price === undefined) {
            throw new LunoraPaymentError("CONFIG_INVALID", `the dev payment provider has no price for "${priceId}"; add it to \`prices\``);
        }

        return money(price.minorUnits * BigInt(quantity), price.currency);
    };

    /** The subscription as the provider holds it after `event`. */
    const changeSubscription = async (subscriptionId: string, event: (record: SubscriptionRecord) => DevPaymentEvent): Promise<Subscription> => {
        await apply(event(await stores.subscriptions.getOrThrow(subscriptionId)));

        return toSubscription(await stores.subscriptions.getOrThrow(subscriptionId), clock());
    };

    const requirePaymentIn = async (sessionId: string, states: ReadonlyArray<PaymentRecord["state"]>, verb: string): Promise<PaymentRecord> => {
        const record = await stores.payments.getOrThrow(sessionId);

        if (!states.includes(record.state)) {
            throw new LunoraPaymentError("INVALID_TRANSITION", `dev payment "${sessionId}" is ${record.state} and cannot be ${verb}`);
        }

        return record;
    };

    const adapter: PaymentAdapter = {
        cancelPayment: async (sessionId) => {
            const record = await requirePaymentIn(sessionId, ["authorized", "initiated"], "canceled");
            const next: PaymentRecord = { ...record, state: "canceled", updatedAt: clock() };

            // No webhook event reports a canceled payment, so this one write has no event path.
            await stores.payments.put(sessionId, next);

            return toPayment(next);
        },

        cancelSubscription: async (subscriptionId, cancelOptions) =>
            changeSubscription(subscriptionId, (record) => {
                // An ended subscription has no period left to cancel at the end of.
                if (cancelOptions?.atPeriodEnd && record.state === "canceled") {
                    throw new LunoraPaymentError("INVALID_TRANSITION", `dev subscription "${subscriptionId}" is already canceled`);
                }

                return subscriptionEvent(cancelOptions?.atPeriodEnd ? "cancel-at-period-end" : "cancel-now", record);
            }),

        capabilities: { affiliateCode: false, checkoutExpiry: false, merchantOfRecord: false, portal: true, referenceSource: "server", usageMetering: false },

        capturePayment: async (input) => {
            // The states the payment machine captures from: a failed attempt may still be captured, as at a real provider.
            await requirePaymentIn(input.sessionId, ["authorized", "failed"], "captured");
            await apply({ data: { amount: input.amount, sessionId: input.sessionId }, type: "payment.captured" });

            return toPayment(await stores.payments.getOrThrow(input.sessionId));
        },

        createCheckout: async (input) => {
            const quantity = input.quantity ?? 1;

            assertSeats(quantity);

            const amount = input.mode === "payment" ? priceFor(input.priceId, quantity) : undefined;
            // A retried request carries the same key, and gets the checkout it already made rather than a second payable one.
            // The facade derives the key from the request alone, so it repeats for every checkout of one plan: only a checkout
            // still open is reused, and once it was paid, failed, canceled or got stuck, the key points at a fresh one.
            const known = input.idempotencyKey === undefined ? undefined : await stores.checkoutKeys.get(input.idempotencyKey);
            const reusable = known === undefined ? undefined : await stores.checkouts.get(known.checkoutId);

            if (reusable?.status === "open") {
                // Like Stripe, refuse a key that comes back with different parameters rather than hand out another checkout.
                const same =
                    reusable.mode === input.mode &&
                    reusable.priceId === input.priceId &&
                    reusable.quantity === quantity &&
                    reusable.referenceId === input.referenceId &&
                    reusable.successUrl === input.successUrl &&
                    reusable.cancelUrl === input.cancelUrl;

                if (!same) {
                    throw invalid(`idempotency key "${input.idempotencyKey ?? ""}" was used for a different checkout`);
                }

                return { id: reusable.id, provider: "dev", url: `${pagesUrl}/checkout/${reusable.id}` };
            }

            const id = newId("co");

            await stores.checkouts.put(id, {
                amount: amount === undefined ? undefined : toMoneyJSON(amount),
                cancelUrl: input.cancelUrl,
                id,
                mode: input.mode,
                priceId: input.priceId,
                quantity,
                referenceId: input.referenceId,
                status: "open",
                successUrl: input.successUrl,
            });

            if (input.idempotencyKey !== undefined) {
                await stores.checkoutKeys.put(input.idempotencyKey, { checkoutId: id });
            }

            return { id, provider: "dev", url: `${pagesUrl}/checkout/${id}` };
        },

        createPortalSession: async (input) => {
            const id = newId("ps");

            await stores.portalSessions.put(id, { customerId: input.customerId, id, returnUrl: input.returnUrl });

            return { url: `${pagesUrl}/portal/${id}` };
        },

        getOrCreateCustomer: async (ref) => {
            const record = await ensureCustomer(ref.referenceId, ref.email);

            return { createdAt: record.createdAt, email: record.email, id: record.id, provider: "dev", referenceId: record.referenceId };
        },

        getPaymentStatus: async (sessionId) => toPayment(await stores.payments.getOrThrow(sessionId)),

        getSubscriptionStatus: async (subscriptionId) => toSubscription(await stores.subscriptions.getOrThrow(subscriptionId), clock()),

        identifier: "dev",

        parseWebhook: async ({ headers, payload }) => {
            await verifyStandardWebhook({
                keyEncoding: "utf8",
                now: clock(),
                payload,
                secret: options.webhookSecret,
                webhookId: headers.get("webhook-id") ?? "",
                webhookSignature: headers.get("webhook-signature") ?? "",
                webhookTimestamp: headers.get("webhook-timestamp") ?? "",
            });

            let event: Record<string, unknown>;

            try {
                event = asRecord(JSON.parse(payload));
            } catch {
                throw invalid("dev webhook body is not JSON");
            }

            const eventId = readString(event, "id") ?? "";
            const type = readString(event, "type") ?? "";

            if (!Object.hasOwn(handlers, type)) {
                return { eventId, provider: "dev", type: "unhandled" };
            }

            const data = asRecord(event.data);
            const amountKind = readString(data, "amountKind");

            return {
                amount: readMoney(data.amount),
                amountKind: amountKind === "absolute" || amountKind === "delta" ? amountKind : undefined,
                cancelAtPeriodEnd: readBoolean(data, "cancelAtPeriodEnd"),
                currentPeriodEnd: readNumber(data, "currentPeriodEnd"),
                currentPeriodStart: readNumber(data, "currentPeriodStart"),
                customerId: readString(data, "customerId"),
                eventId,
                occurredAt: readNumber(event, "occurredAt"),
                priceId: readString(data, "priceId"),
                priceIds: readStrings(data, "priceIds"),
                provider: "dev",
                quantity: readNumber(data, "quantity"),
                referenceId: readString(data, "referenceId"),
                refundId: readString(data, "refundId"),
                reversal: readString(data, "reversal") === "dispute" ? "dispute" : undefined,
                sessionId: readString(data, "sessionId"),
                subscriptionId: readString(data, "subscriptionId"),
                type: type as DevEventType,
            };
        },

        refundPayment: async (input) => {
            // The facade's key names the refund, so a retried call finds the one it already booked instead of booking another.
            const keyed = input.idempotencyKey === undefined ? undefined : `dev_re_${input.idempotencyKey}`;
            const record = await stores.payments.getOrThrow(input.sessionId);

            if (!record.bookedRefunds.some((refund) => refund.id === keyed)) {
                await requirePaymentIn(input.sessionId, ["captured", "partially_refunded"], "refunded");
            }

            const { amount, refundId } = await apply({ data: { amount: input.amount, refundId: keyed, sessionId: input.sessionId }, type: "payment.refunded" });

            if (amount === undefined || refundId === undefined) {
                throw new LunoraPaymentError("PROVIDER_ERROR", "the dev provider booked a refund without an id or amount");
            }

            return { ...toPayment(await stores.payments.getOrThrow(input.sessionId)), refundId, refundedAmount: amount };
        },

        resumeSubscription: async (subscriptionId) =>
            changeSubscription(subscriptionId, (record) => {
                // Only a paused subscription or a pending period-end cancel has anything to resume.
                if (!isActionAvailable("resume", record)) {
                    throw new LunoraPaymentError("INVALID_TRANSITION", `dev subscription "${subscriptionId}" is ${record.state} with nothing to resume`);
                }

                return subscriptionEvent("resume", record);
            }),

        updateSubscription: async (subscriptionId, patch) =>
            changeSubscription(subscriptionId, (record) => subscriptionEvent("change", record, { priceId: patch.priceId, quantity: patch.quantity })),
    };

    const handle = createDevHttp({ basePath, ensureCustomer, prepare, stores });

    return { adapter, emit, handle };
};

export { isDevelopmentEnvironment } from "../../../../shared/dev-environment";
export { createDevPaymentProvider, createMemoryDevPaymentState };
export type {
    DevDeliver,
    DevEventData,
    DevEventType,
    DevPaymentEvent,
    DevPaymentProvider,
    DevPaymentProviderOptions,
    DevPaymentState,
    SignedDevWebhook,
} from "./dev-types";
