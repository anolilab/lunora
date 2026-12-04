/**
 * Public types of the development payment provider, in a module of their own so the HTTP pages and
 * the simulator share them without importing each other.
 */
import type { PaymentAdapter } from "../adapter";
import type { WebhookOutcome } from "../create-payment";
import type { Money, WebhookAction, WebhookActionType } from "../types";

/**
 * Where provider-side state lives, shared by the shard and the HTTP route. A KV namespace satisfies it.
 */
interface DevPaymentState {
    get: (key: string) => Promise<null | string>;
    put: (key: string, value: string) => Promise<void>;
}

/**
 * How the pages hand a signed event to the app's real webhook path (`ctx.runAction(internal.payment.processWebhook, …)`).
 * `reason` is the sync layer's reason (`illegal_transition`, `stale`, …) when the route passes it on; it is only shown.
 */
type DevDeliver = (body: string, headers: Record<string, string>) => Promise<Pick<WebhookOutcome, "applied" | "status"> & { reason?: string }>;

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
    /** Public origin used to build checkout and portal URLs (`APP_BASE_URL`); a path on it is dropped. */
    readonly baseUrl: string;

    /**
     * The Worker's `env`. The provider builds only when it names a development environment, by the rule mail
     * capture uses: at least one of `CF_ENV`, `ENVIRONMENT`, `NODE_ENV` and `WORKER_ENV` is set, and every one
     * that is set names development. `lunora dev` and the Vite and Rspack plugins set `WORKER_ENV=development`.
     * Anything else throws `CONFIG_INVALID` at construction.
     */
    readonly env: object;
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

export type { DevDeliver, DevEventData, DevEventType, DevPaymentEvent, DevPaymentProvider, DevPaymentProviderOptions, DevPaymentState, SignedDevWebhook };
