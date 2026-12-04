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
 */
import { toBase64 } from "../../../../shared/base64";
import { importHmacKey } from "../../../../shared/hmac-key";
import type { PaymentAdapter, WebhookInput } from "../adapter";
import { LunoraPaymentError } from "../errors";
import { asRecord, readBoolean, readNumber, readString } from "../json";
import type { MoneyJSON } from "../money";
import { addMoney, compareMoney, fromMoneyJSON, money, subtractMoney, toMoneyJSON, zeroMoney } from "../money";
import type {
    CancelSubscriptionOptions,
    CaptureInput,
    CheckoutInput,
    CheckoutResult,
    Customer,
    CustomerRef,
    Money,
    PaymentSession,
    PaymentState,
    PortalInput,
    RefundInput,
    RefundResult,
    Subscription,
    SubscriptionPatch,
    SubscriptionState,
    WebhookAction,
    WebhookActionType,
} from "../types";
import { assertWebhookSecret, verifyStandardWebhook } from "../webhook";
import { linkable, renderCheckoutPage, renderMessagePage, renderPortalPage } from "./dev-pages";

/**
 * Where provider-side state lives, shared by the shard and the HTTP route. A KV namespace satisfies it.
 */
interface DevPaymentState {
    get: (key: string) => Promise<null | string>;
    put: (key: string, value: string) => Promise<void>;
}

/** How the pages hand a signed event to the app's real webhook path (`ctx.runAction(internal.payment.processWebhook, …)`). */
type DevDeliver = (body: string, headers: Record<string, string>) => Promise<{ applied: boolean; status: number }>;

type DevEventType = Exclude<WebhookActionType, "unhandled">;

/** The fields of a {@link WebhookAction} a simulated event carries; the rest the provider fills in. */
type DevEventData = Omit<WebhookAction, "eventId" | "occurredAt" | "provider" | "raw" | "type">;

interface DevPaymentEvent {
    readonly data: DevEventData;
    /** The webhook id (the inbound idempotency key); a fresh one when omitted. */
    readonly id?: string;
    readonly type: DevEventType;
}

interface SignedDevWebhook {
    readonly body: string;
    readonly headers: Record<string, string>;
}

interface DevPaymentProviderOptions {
    /** Where the pages are served. Default `/payment/dev`. */
    readonly basePath?: string;
    /** Public origin used to build checkout and portal URLs (`APP_BASE_URL`). */
    readonly baseUrl: string;
    /** Must be the literal `"development"`; anything else throws `CONFIG_INVALID` at construction. */
    readonly environment: string | undefined;
    /** Injectable clock (ms). Use the real clock or one that only moves forward past the facade's `Date.now()`: a frozen past clock makes events stale. */
    readonly now?: () => number;
    /** Prices for one-time checkouts (priceId to amount); a missing price is a `CONFIG_INVALID` at checkout. */
    readonly prices?: Readonly<Record<string, Money>>;
    /** Provider-side state, shared by the shard and the HTTP route. Required. */
    readonly state: DevPaymentState;
    /** Signing secret for simulated webhooks, from `.dev.vars`; empty throws. */
    readonly webhookSecret: string;
}

interface DevPaymentProvider {
    readonly adapter: PaymentAdapter;
    /** Build and sign one webhook for a simulated provider event, after applying it to provider-side state. */
    emit: (event: DevPaymentEvent) => Promise<SignedDevWebhook>;
    /** Serve the hosted pages under the base path; `undefined` for any other path, so the app can fall through. */
    handle: (request: Request, deliver: DevDeliver) => Promise<Response | undefined>;
}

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
    readonly status: "canceled" | "failed" | "open" | "paid";
    readonly successUrl: string;
}

interface SubscriptionRecord {
    readonly cancelAtPeriodEnd: boolean;
    readonly createdAt: number;
    readonly currentPeriodEnd: number;
    readonly currentPeriodStart: number;
    readonly id: string;
    readonly priceIds: ReadonlyArray<string>;
    readonly quantity: number;
    readonly referenceId: string;
    readonly state: SubscriptionState;
}

interface PaymentRecord {
    readonly amount: MoneyJSON;
    readonly bookedRefunds: ReadonlyArray<{ amount: MoneyJSON; id: string }>;
    readonly capturedAmount: MoneyJSON;
    readonly createdAt: number;
    readonly id: string;
    readonly referenceId: string;
    readonly refundedAmount: MoneyJSON;
    readonly state: PaymentState;
    readonly updatedAt: number;
}

const DEFAULT_BASE_PATH = "/payment/dev";
const PERIOD_MS = 30 * 24 * 60 * 60 * 1000;
const EVENT_TYPES: ReadonlySet<string> = new Set<DevEventType>([
    "payment.authorized",
    "payment.captured",
    "payment.failed",
    "payment.refund_failed",
    "payment.refunded",
    "subscription.active",
    "subscription.canceled",
    "subscription.past_due",
    "subscription.paused",
    "subscription.updated",
]);
const SUBSCRIPTION_STATE_BY_TYPE: Partial<Record<DevEventType, SubscriptionState>> = {
    "subscription.active": "active",
    "subscription.canceled": "canceled",
    "subscription.past_due": "past_due",
    "subscription.paused": "paused",
};

const PAYMENT_STATE_BY_TYPE: Partial<Record<DevEventType, PaymentState>> = {
    "payment.authorized": "authorized",
    "payment.captured": "captured",
    "payment.failed": "failed",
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

/** `value` without trailing slashes, and without leading ones too when `leading` is set. */
const trimSlashes = (value: string, { leading }: { leading: boolean }): string => {
    let start = 0;
    let end = value.length;

    while (leading && start < end && value[start] === "/") {
        start += 1;
    }

    while (end > start && value[end - 1] === "/") {
        end -= 1;
    }

    return value.slice(start, end);
};

const formField = (form: FormData, name: string): string => {
    const value = form.get(name);

    return typeof value === "string" ? value : "";
};

const newId = (kind: string): string => `dev_${kind}_${crypto.randomUUID()}`;

const encoder = new TextEncoder();

const sign = async (secret: string, message: string): Promise<string> =>
    `v1,${toBase64(new Uint8Array(await crypto.subtle.sign("HMAC", await importHmacKey(secret), encoder.encode(message))))}`;

const invalid = (message: string): LunoraPaymentError => new LunoraPaymentError("VALIDATION_ERROR", message);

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

const readStrings = (record: Record<string, unknown>, key: string): ReadonlyArray<string> | undefined => {
    const value = record[key];

    return Array.isArray(value) && value.every((item) => typeof item === "string") ? value : undefined;
};

/** The wire form of a simulated event's data: money becomes JSON-safe, absent fields are dropped by `JSON.stringify`. */
const dataToWire = (data: DevEventData): Record<string, unknown> => {
    return { ...data, amount: data.amount === undefined ? undefined : toMoneyJSON(data.amount) };
};

/** The event a portal action stands for; `undefined` for an unknown action or an invalid seat count. */
const portalEvent = (action: string, subscription: SubscriptionRecord, form: FormData): DevPaymentEvent | undefined => {
    const data = { referenceId: subscription.referenceId, subscriptionId: subscription.id };
    const resumed = { ...data, cancelAtPeriodEnd: false };

    switch (action) {
        case "cancel-at-period-end": {
            return { data: { ...data, cancelAtPeriodEnd: true }, type: "subscription.updated" };
        }
        case "cancel-now": {
            return { data, type: "subscription.canceled" };
        }
        case "change": {
            const priceId = formField(form, "priceId").trim() || (subscription.priceIds[0] ?? "");
            const quantity = Number(formField(form, "quantity") || subscription.quantity);

            return Number.isSafeInteger(quantity) && quantity >= 1
                ? { data: { ...data, priceId, priceIds: [priceId], quantity }, type: "subscription.updated" }
                : undefined;
        }
        case "past-due": {
            return { data, type: "subscription.past_due" };
        }
        case "pause": {
            return { data, type: "subscription.paused" };
        }
        case "recover": {
            return { data, type: "subscription.active" };
        }
        case "resume": {
            return { data: resumed, type: subscription.state === "paused" ? "subscription.active" : "subscription.updated" };
        }
        default: {
            return undefined;
        }
    }
};

type Route =
    | { action: string; id: string; kind: "checkout-action" }
    | { action: string; id: string; kind: "portal-action"; subscriptionId: string }
    | { id: string; kind: "checkout-page" }
    | { id: string; kind: "portal-page" };

/** The page or action a path under the base path names; `undefined` when it names none. */
const matchRoute = (segments: ReadonlyArray<string>): Route | undefined => {
    const [area, id, third, fourth, fifth] = segments;

    if (id === undefined || (area !== "checkout" && area !== "portal")) {
        return undefined;
    }

    if (third === undefined) {
        return { id, kind: area === "checkout" ? "checkout-page" : "portal-page" };
    }

    if (area === "checkout") {
        return fourth === undefined ? { action: third, id, kind: "checkout-action" } : undefined;
    }

    return third === "subscription" && fourth !== undefined && fifth !== undefined
        ? { action: fifth, id, kind: "portal-action", subscriptionId: fourth }
        : undefined;
};

const createDevPaymentProvider = (options: DevPaymentProviderOptions): DevPaymentProvider => {
    if (options.environment !== "development") {
        throw new LunoraPaymentError("CONFIG_INVALID", 'the dev payment provider only runs when the environment is "development"');
    }

    assertWebhookSecret(options.webhookSecret);

    const { state } = options;
    const origin = trimSlashes(options.baseUrl, { leading: false });
    const basePath = `/${trimSlashes(options.basePath ?? DEFAULT_BASE_PATH, { leading: true })}`;
    const pagesUrl = `${origin}${basePath}`;
    const clock = (): number => options.now?.() ?? Date.now();

    // Strictly increasing, so two events emitted in one millisecond are still ordered: the facade
    // drops a re-entitling event whose time ties the last applied one.
    let lastStamp = 0;
    const stamp = (): number => {
        lastStamp = Math.max(clock(), lastStamp + 1);

        return lastStamp;
    };

    const load = async <T>(key: string): Promise<T | undefined> => {
        const raw = await state.get(key);

        return raw === null ? undefined : (JSON.parse(raw) as T);
    };
    const save = async (key: string, value: unknown): Promise<void> => state.put(key, JSON.stringify(value));

    const customerKey = (referenceId: string): string => `customer:${referenceId}`;
    const customerIdKey = (customerId: string): string => `customer-id:${customerId}`;

    const ensureCustomer = async (referenceId: string, email?: string): Promise<CustomerRecord> => {
        const existing = await load<CustomerRecord>(customerKey(referenceId));

        if (existing) {
            return existing;
        }

        const created: CustomerRecord = { createdAt: clock(), email, id: newId("cus"), referenceId, subscriptions: [] };

        await save(customerKey(referenceId), created);
        await state.put(customerIdKey(created.id), referenceId);

        return created;
    };

    const toCustomer = (record: CustomerRecord): Customer => {
        return { createdAt: record.createdAt, email: record.email, id: record.id, provider: "dev", referenceId: record.referenceId };
    };

    const toSubscription = (record: SubscriptionRecord): Subscription => {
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
            updatedAt: clock(),
        };
    };

    const toPayment = (record: PaymentRecord): PaymentSession => {
        return {
            amount: fromMoneyJSON(record.amount),
            bookedRefunds: record.bookedRefunds.map((refund) => {
                return { amount: fromMoneyJSON(refund.amount), id: refund.id };
            }),
            capturedAmount: fromMoneyJSON(record.capturedAmount),
            createdAt: record.createdAt,
            id: record.id,
            provider: "dev",
            referenceId: record.referenceId,
            refundedAmount: fromMoneyJSON(record.refundedAmount),
            state: record.state,
            updatedAt: record.updatedAt,
        };
    };

    const requireSubscription = async (id: string): Promise<SubscriptionRecord> => {
        const record = await load<SubscriptionRecord>(`subscription:${id}`);

        if (!record) {
            throw new LunoraPaymentError("NOT_FOUND", `dev subscription "${id}" does not exist`);
        }

        return record;
    };

    const requirePayment = async (id: string): Promise<PaymentRecord> => {
        const record = await load<PaymentRecord>(`payment:${id}`);

        if (!record) {
            throw new LunoraPaymentError("NOT_FOUND", `dev payment "${id}" does not exist`);
        }

        return record;
    };

    const saveSubscription = async (record: SubscriptionRecord): Promise<Subscription> => {
        await save(`subscription:${record.id}`, record);

        return toSubscription(record);
    };

    const savePayment = async (record: PaymentRecord): Promise<PaymentSession> => {
        const next = { ...record, updatedAt: clock() };

        await save(`payment:${record.id}`, next);

        return toPayment(next);
    };

    const remainingToRefund = (record: PaymentRecord): Money => subtractMoney(fromMoneyJSON(record.capturedAmount), fromMoneyJSON(record.refundedAmount));

    /** Book one refund on a payment record; a refund past what was captured is capped at the remainder. */
    const withRefund = (record: PaymentRecord, refundId: string, amount: Money): PaymentRecord => {
        const remaining = remainingToRefund(record);
        const booked = compareMoney(amount, remaining) > 0 ? remaining : amount;
        const refunded = addMoney(fromMoneyJSON(record.refundedAmount), booked);

        return {
            ...record,
            bookedRefunds: [...record.bookedRefunds, { amount: toMoneyJSON(booked), id: refundId }],
            refundedAmount: toMoneyJSON(refunded),
            state: compareMoney(refunded, fromMoneyJSON(record.capturedAmount)) >= 0 ? "refunded" : "partially_refunded",
        };
    };

    /** Link a subscription to its customer, which the portal lists them from. */
    const linkSubscription = async (referenceId: string, subscriptionId: string): Promise<void> => {
        const customer = await ensureCustomer(referenceId);

        if (!customer.subscriptions.includes(subscriptionId)) {
            await save(customerKey(referenceId), { ...customer, subscriptions: [...customer.subscriptions, subscriptionId] });
        }
    };

    const applySubscriptionEvent = async (type: DevEventType, data: DevEventData, at: number): Promise<void> => {
        const { subscriptionId } = data;

        if (subscriptionId === undefined) {
            throw invalid(`${type} needs a subscriptionId`);
        }

        const existing = await load<SubscriptionRecord>(`subscription:${subscriptionId}`);
        const referenceId = existing?.referenceId ?? data.referenceId;

        if (referenceId === undefined) {
            throw invalid(`${type} for a new subscription needs a referenceId`);
        }

        const priceIds = data.priceIds ?? (data.priceId === undefined ? existing?.priceIds : [data.priceId]) ?? [];

        await saveSubscription({
            cancelAtPeriodEnd: data.cancelAtPeriodEnd ?? existing?.cancelAtPeriodEnd ?? false,
            createdAt: existing?.createdAt ?? at,
            currentPeriodEnd: data.currentPeriodEnd ?? existing?.currentPeriodEnd ?? at + PERIOD_MS,
            currentPeriodStart: data.currentPeriodStart ?? existing?.currentPeriodStart ?? at,
            id: subscriptionId,
            priceIds,
            quantity: data.quantity ?? existing?.quantity ?? 1,
            referenceId,
            state: SUBSCRIPTION_STATE_BY_TYPE[type] ?? existing?.state ?? "active",
        });
        await linkSubscription(referenceId, subscriptionId);
    };

    /** Apply a payment event to provider-side state and return the data it ends up carrying (a refund gets its id and amount). */
    const applyPaymentEvent = async (type: DevEventType, data: DevEventData, at: number): Promise<DevEventData> => {
        const { sessionId } = data;

        if (sessionId === undefined) {
            throw invalid(`${type} needs a sessionId`);
        }

        const existing = await load<PaymentRecord>(`payment:${sessionId}`);
        const amount = data.amount ?? (existing ? fromMoneyJSON(existing.amount) : undefined);
        const referenceId = existing?.referenceId ?? data.referenceId ?? "";

        if (type === "payment.refunded") {
            if (!existing) {
                throw invalid("payment.refunded needs a payment that was captured first");
            }

            const refundId = data.refundId ?? newId("re");
            const refunded = data.amount ?? remainingToRefund(existing);

            await savePayment(withRefund(existing, refundId, refunded));

            return { ...data, amount: refunded, refundId };
        }

        if (type === "payment.refund_failed" || (amount === undefined && type === "payment.failed")) {
            return data;
        }

        if (amount === undefined) {
            throw invalid(`${type} needs an amount for a payment that does not exist yet`);
        }

        const captured = type === "payment.captured";
        const previouslyCaptured = existing ? fromMoneyJSON(existing.capturedAmount) : zeroMoney(amount.currency);

        await savePayment({
            amount: toMoneyJSON(amount),
            bookedRefunds: existing?.bookedRefunds ?? [],
            capturedAmount: toMoneyJSON(captured ? amount : previouslyCaptured),
            createdAt: existing?.createdAt ?? at,
            id: sessionId,
            referenceId,
            refundedAmount: existing?.refundedAmount ?? toMoneyJSON(zeroMoney(amount.currency)),
            state: PAYMENT_STATE_BY_TYPE[type] ?? "initiated",
            updatedAt: at,
        });

        return data;
    };

    const emit = async (event: DevPaymentEvent): Promise<SignedDevWebhook> => {
        const at = stamp();
        let { data } = event;

        if (event.type.startsWith("subscription.")) {
            await applySubscriptionEvent(event.type, data, at);
        } else {
            data = await applyPaymentEvent(event.type, data, at);
        }

        const id = event.id ?? newId("evt");
        const body = JSON.stringify({ data: dataToWire(data), id, occurredAt: at, type: event.type });
        const timestamp = String(Math.floor(at / 1000));

        return {
            body,
            headers: { "webhook-id": id, "webhook-signature": await sign(options.webhookSecret, `${id}.${timestamp}.${body}`), "webhook-timestamp": timestamp },
        };
    };

    const priceFor = (priceId: string, quantity: number): Money => {
        const price = options.prices?.[priceId];

        if (price === undefined) {
            throw new LunoraPaymentError("CONFIG_INVALID", `the dev payment provider has no price for "${priceId}"; add it to \`prices\``);
        }

        return money(price.minorUnits * BigInt(quantity), price.currency);
    };

    const adapter: PaymentAdapter = {
        cancelPayment: async (sessionId) => {
            const record = await requirePayment(sessionId);

            if (record.state !== "authorized" && record.state !== "initiated") {
                throw new LunoraPaymentError("INVALID_TRANSITION", `dev payment "${sessionId}" is ${record.state} and cannot be canceled`);
            }

            return savePayment({ ...record, state: "canceled" });
        },

        cancelSubscription: async (subscriptionId, cancelOptions?: CancelSubscriptionOptions) => {
            const record = await requireSubscription(subscriptionId);

            return saveSubscription(
                cancelOptions?.atPeriodEnd ? { ...record, cancelAtPeriodEnd: true } : { ...record, cancelAtPeriodEnd: false, state: "canceled" },
            );
        },

        capabilities: { checkoutExpiry: false, merchantOfRecord: false, portal: true, usageMetering: false },

        capturePayment: async (input: CaptureInput) => {
            const record = await requirePayment(input.sessionId);

            if (record.state !== "authorized") {
                throw new LunoraPaymentError("INVALID_TRANSITION", `dev payment "${input.sessionId}" is ${record.state} and cannot be captured`);
            }

            return savePayment({ ...record, capturedAmount: toMoneyJSON(input.amount ?? fromMoneyJSON(record.amount)), state: "captured" });
        },

        createCheckout: async (input: CheckoutInput): Promise<CheckoutResult> => {
            const quantity = input.quantity ?? 1;
            const amount = input.mode === "payment" ? priceFor(input.priceId, quantity) : undefined;
            const id = newId("co");

            await save(`checkout:${id}`, {
                amount: amount === undefined ? undefined : toMoneyJSON(amount),
                cancelUrl: input.cancelUrl,
                id,
                mode: input.mode,
                priceId: input.priceId,
                quantity,
                referenceId: input.referenceId,
                status: "open",
                successUrl: input.successUrl,
            } satisfies CheckoutRecord);

            return { id, provider: "dev", url: `${pagesUrl}/checkout/${id}` };
        },

        createPortalSession: (input: PortalInput) =>
            Promise.resolve({ url: `${pagesUrl}/portal/${input.customerId}?return=${encodeURIComponent(input.returnUrl)}` }),

        getOrCreateCustomer: async (ref: CustomerRef) => toCustomer(await ensureCustomer(ref.referenceId, ref.email)),

        getPaymentStatus: async (sessionId) => toPayment(await requirePayment(sessionId)),

        getSubscriptionStatus: async (subscriptionId) => toSubscription(await requireSubscription(subscriptionId)),

        identifier: "dev",

        parseWebhook: async ({ headers, payload }: WebhookInput): Promise<WebhookAction> => {
            await verifyStandardWebhook({
                // A plain `.dev.vars` string is the key, not a base64 `whsec_` value.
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

            if (!EVENT_TYPES.has(type)) {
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

        refundPayment: async (input: RefundInput): Promise<RefundResult> => {
            const record = await requirePayment(input.sessionId);

            if (record.state !== "captured" && record.state !== "partially_refunded") {
                throw new LunoraPaymentError("INVALID_TRANSITION", `dev payment "${input.sessionId}" is ${record.state} and cannot be refunded`);
            }

            const refundId = newId("re");
            const before = fromMoneyJSON(record.refundedAmount);
            const session = await savePayment(withRefund(record, refundId, input.amount ?? remainingToRefund(record)));

            return { ...session, refundId, refundedAmount: subtractMoney(session.refundedAmount, before) };
        },

        resumeSubscription: async (subscriptionId) => {
            const record = await requireSubscription(subscriptionId);

            return saveSubscription({ ...record, cancelAtPeriodEnd: false, state: record.state === "paused" ? "active" : record.state });
        },

        updateSubscription: async (subscriptionId, patch: SubscriptionPatch) => {
            const record = await requireSubscription(subscriptionId);

            return saveSubscription({
                ...record,
                priceIds: patch.priceId === undefined ? record.priceIds : [patch.priceId],
                quantity: patch.quantity ?? record.quantity,
            });
        },
    };

    const redirect = (location: string): Response => new Response(undefined, { headers: { location }, status: 303 });
    const page = (html: string, status = 200): Response =>
        new Response(html, { headers: { "cache-control": "no-store", "content-type": "text/html; charset=utf-8" }, status });
    const message = (title: string, text: string, status: number): Response => page(renderMessagePage(title, text), status);

    /** Emit one event and hand it to the app's webhook path; the error text, when the app refused it. */
    const send = async (event: DevPaymentEvent, deliver: DevDeliver): Promise<string | undefined> => {
        const signed = await emit(event);
        const result = await deliver(signed.body, signed.headers);

        return !result.applied && result.status >= 400 ? `The app's webhook route answered ${String(result.status)}.` : undefined;
    };

    const checkoutPage = async (checkout: CheckoutRecord, error?: string, status = 200): Promise<Response> => {
        const payment = checkout.mode === "payment" ? await load<PaymentRecord>(`payment:${checkout.id}`) : undefined;

        return page(
            renderCheckoutPage({
                amount: checkout.amount === undefined ? undefined : fromMoneyJSON(checkout.amount),
                baseAction: `${basePath}/checkout/${encodeURIComponent(checkout.id)}`,
                error,
                id: checkout.id,
                mode: checkout.mode,
                priceId: checkout.priceId,
                quantity: checkout.quantity,
                referenceId: checkout.referenceId,
                refundable: payment !== undefined && compareMoney(remainingToRefund(payment), zeroMoney(payment.amount.currency)) > 0,
                status: checkout.status,
            }),
            status,
        );
    };

    /** The event paying or failing an open checkout stands for. */
    const openCheckoutEvent = async (checkout: CheckoutRecord, action: "fail" | "pay"): Promise<DevPaymentEvent> => {
        const common = { quantity: checkout.quantity, referenceId: checkout.referenceId };
        const amount = checkout.amount === undefined ? undefined : fromMoneyJSON(checkout.amount);

        if (action === "fail") {
            return { data: { ...common, amount, sessionId: checkout.id }, type: "payment.failed" };
        }

        const customer = await ensureCustomer(checkout.referenceId);

        if (checkout.mode === "payment" && amount !== undefined) {
            return { data: { ...common, amount, customerId: customer.id, sessionId: checkout.id }, type: "payment.captured" };
        }

        return { data: { ...common, customerId: customer.id, priceId: checkout.priceId, subscriptionId: newId("sub") }, type: "subscription.active" };
    };

    const refundCheckout = async (checkout: CheckoutRecord, deliver: DevDeliver): Promise<Response> => {
        const here = `${basePath}/checkout/${encodeURIComponent(checkout.id)}`;
        const payment = checkout.status === "paid" && checkout.mode === "payment" ? await load<PaymentRecord>(`payment:${checkout.id}`) : undefined;

        if (payment === undefined || compareMoney(remainingToRefund(payment), zeroMoney(payment.amount.currency)) <= 0) {
            return checkoutPage(checkout, "There is nothing to refund on this checkout.", 409);
        }

        const failure = await send({ data: { referenceId: checkout.referenceId, sessionId: checkout.id }, type: "payment.refunded" }, deliver);

        return failure === undefined ? redirect(here) : checkoutPage(checkout, failure, 502);
    };

    const checkoutAction = async (checkout: CheckoutRecord, action: string, deliver: DevDeliver): Promise<Response> => {
        const here = `${basePath}/checkout/${encodeURIComponent(checkout.id)}`;

        if (action !== "pay" && action !== "fail" && action !== "cancel" && action !== "refund") {
            return message("Not found", `There is no "${action}" action.`, 404);
        }

        if (action === "refund") {
            return refundCheckout(checkout, deliver);
        }

        if (checkout.status !== "open") {
            return checkoutPage(checkout, `This checkout is already ${checkout.status}.`, 409);
        }

        if (action === "cancel") {
            await save(`checkout:${checkout.id}`, { ...checkout, status: "canceled" });

            return redirect(linkable(checkout.cancelUrl) ?? here);
        }

        const failure = await send(await openCheckoutEvent(checkout, action), deliver);

        if (failure !== undefined) {
            return checkoutPage(checkout, failure, 502);
        }

        await save(`checkout:${checkout.id}`, { ...checkout, status: action === "fail" ? "failed" : "paid" });

        return redirect(action === "fail" ? here : checkout.successUrl);
    };

    const portalPage = async (customerId: string, returnUrl: string | undefined, error?: string, status = 200): Promise<Response> => {
        const referenceId = await state.get(customerIdKey(customerId));
        const customer = referenceId === null ? undefined : await load<CustomerRecord>(customerKey(referenceId));

        if (!customer) {
            return message("Not found", "There is no such customer.", 404);
        }

        const loaded = await Promise.all(customer.subscriptions.map(async (id) => load<SubscriptionRecord>(`subscription:${id}`)));
        const subscriptions = loaded.flatMap((record) => record ?? []);

        return page(
            renderPortalPage({
                baseAction: `${basePath}/portal/${encodeURIComponent(customerId)}`,
                customerId,
                error,
                returnUrl,
                subscriptions: subscriptions.map((record) => {
                    return {
                        cancelAtPeriodEnd: record.cancelAtPeriodEnd,
                        id: record.id,
                        priceId: record.priceIds[0] ?? "",
                        quantity: record.quantity,
                        state: record.state,
                    };
                }),
            }),
            status,
        );
    };

    const portalAction = async (customerId: string, subscriptionId: string, action: string, request: Request, deliver: DevDeliver): Promise<Response> => {
        const form = await request.formData().catch(() => new FormData());
        const returnUrl = formField(form, "return") || undefined;
        const referenceId = await state.get(customerIdKey(customerId));
        const customer = referenceId === null ? undefined : await load<CustomerRecord>(customerKey(referenceId));
        const subscription = customer?.subscriptions.includes(subscriptionId) ? await load<SubscriptionRecord>(`subscription:${subscriptionId}`) : undefined;

        if (!subscription) {
            return message("Not found", "There is no such subscription for this customer.", 404);
        }

        const event = portalEvent(action, subscription, form);

        if (event === undefined) {
            return portalPage(customerId, returnUrl, "That action is not valid: check the action and that seats are a whole number of at least 1.", 400);
        }

        const failure = await send(event, deliver);

        if (failure !== undefined) {
            return portalPage(customerId, returnUrl, failure, 502);
        }

        const carried = returnUrl === undefined ? "" : `?return=${encodeURIComponent(returnUrl)}`;

        return redirect(`${basePath}/portal/${encodeURIComponent(customerId)}${carried}`);
    };

    const handle = async (request: Request, deliver: DevDeliver): Promise<Response | undefined> => {
        const { pathname, searchParams } = new URL(request.url);

        if (!pathname.startsWith(`${basePath}/`)) {
            return undefined;
        }

        let segments: string[];

        try {
            segments = pathname
                .slice(basePath.length + 1)
                .split("/")
                .filter(Boolean)
                .map((segment) => decodeURIComponent(segment));
        } catch {
            return message("Bad request", "The address is not valid.", 400);
        }

        const route = matchRoute(segments);

        if (route === undefined) {
            return undefined;
        }

        if (request.method !== (route.kind.endsWith("-page") ? "GET" : "POST")) {
            return message("Method not allowed", "This page does not accept that method.", 405);
        }

        switch (route.kind) {
            case "checkout-action":
            case "checkout-page": {
                const checkout = await load<CheckoutRecord>(`checkout:${route.id}`);

                if (!checkout) {
                    return message("Not found", "There is no such checkout.", 404);
                }

                return route.kind === "checkout-page" ? checkoutPage(checkout) : checkoutAction(checkout, route.action, deliver);
            }
            case "portal-action": {
                return portalAction(route.id, route.subscriptionId, route.action, request, deliver);
            }
            default: {
                return portalPage(route.id, searchParams.get("return") ?? undefined);
            }
        }
    };

    return { adapter, emit, handle };
};

export { createDevPaymentProvider, createMemoryDevPaymentState };
export type { DevDeliver, DevEventData, DevEventType, DevPaymentEvent, DevPaymentProvider, DevPaymentProviderOptions, DevPaymentState, SignedDevWebhook };
