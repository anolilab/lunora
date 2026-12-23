/**
 * Which checkouts may name a subscription's or payment's owner.
 *
 * Most adapters read the owner from checkout metadata. `createCheckout` pins `referenceId` there, but
 * a provider's hosted payment link or pricing table writes the same metadata from the buyer's URL
 * (`?metadata[referenceId]=…`) without ever passing through `createCheckout`. So the facade records
 * an unguessable token for each checkout it starts, the adapter pins it beside `referenceId`, and
 * sync keeps a metadata-sourced reference only when its event carries the token recorded for it.
 *
 * Both records are event-claim markers (see `PaymentStore.markEventProcessed`), so they need no table
 * of their own: one maps the outbound request key to its token, so a retried request sends the same
 * parameters, and one maps the token to a hash of the reference it was minted for.
 */
import { LunoraPaymentError } from "./errors";
import { sha256Hex } from "./idempotency";
import type { PaymentStore } from "./store";
import type { ProviderCapabilities, ProviderId, WebhookAction } from "./types";

const REQUEST_TYPE_PREFIX = "marker.checkout-request:";

const requestKey = (outboundKey: string): string => `checkout-request:${outboundKey}`;

const tokenKey = (token: string): string => `checkout-token:${token}`;

// Hashed so the events log, which an app may keep past an erasure, does not hold the reference itself.
const referenceType = async (referenceId: string): Promise<string> => `marker.checkout-reference:${await sha256Hex(referenceId)}`;

/**
 * How long a request's token is reused. The derived outbound key repeats for every checkout of one
 * plan, so without a limit one token, and the marker that has to outlive it, would serve a reference
 * for good, and a store that prunes the events table would drop it under an open checkout. Far
 * longer than any provider's idempotency window, so a replayed request still sends its parameters.
 */
const CHECKOUT_TOKEN_REUSE_MS = 30 * 24 * 60 * 60 * 1000;

const requestType = (mintedAt: number, token: string): string => `${REQUEST_TYPE_PREFIX}${String(mintedAt)}:${token}`;

const parseRequestType = (type: string | undefined): { mintedAt: number; token: string } | undefined => {
    const [mintedAt, token] = type?.startsWith(REQUEST_TYPE_PREFIX) ? type.slice(REQUEST_TYPE_PREFIX.length).split(":") : [];

    return mintedAt && token ? { mintedAt: Number(mintedAt), token } : undefined;
};

const claimRequest = async (store: PaymentStore, provider: ProviderId, outboundKey: string, now: number): Promise<string | undefined> => {
    const candidate = requestType(now, crypto.randomUUID());

    return (await store.markEventProcessed(provider, requestKey(outboundKey), candidate)) ? candidate : store.getEventClaim(provider, requestKey(outboundKey));
};

const requestToken = async (store: PaymentStore, provider: ProviderId, outboundKey: string, now: number): Promise<string> => {
    let recorded = await claimRequest(store, provider, outboundKey, now);
    let parsed = parseRequestType(recorded);

    if (parsed !== undefined && now - parsed.mintedAt >= CHECKOUT_TOKEN_REUSE_MS) {
        // Released only while it still holds the stale token: of two callers that both read it, one mints and the other reads that.
        await store.releaseEvent(provider, requestKey(outboundKey), recorded);
        recorded = await claimRequest(store, provider, outboundKey, now);
        parsed = parseRequestType(recorded);
    }

    if (parsed === undefined) {
        throw new LunoraPaymentError(
            "PROVIDER_ERROR",
            `the checkout token recorded for this ${provider} request is unreadable; retry with a new idempotencyKey`,
        );
    }

    return parsed.token;
};

/**
 * The token for the checkout request `outboundKey` names, recorded for `referenceId`. A retry of the
 * same request gets the token the first attempt recorded, because providers refuse a replayed
 * idempotency key whose parameters changed.
 */
export const recordCheckoutToken = async (
    store: PaymentStore,
    provider: ProviderId,
    outboundKey: string,
    referenceId: string,
    now = Date.now(),
): Promise<string> => {
    const token = await requestToken(store, provider, outboundKey, now);
    const expected = await referenceType(referenceId);

    // Written after the request marker and on every retry, so an attempt that stopped between the two still records it.
    if (!(await store.markEventProcessed(provider, tokenKey(token), expected)) && (await store.getEventClaim(provider, tokenKey(token))) !== expected) {
        throw new LunoraPaymentError("PROVIDER_ERROR", `the checkout token for this ${provider} request is recorded for another reference`);
    }

    return token;
};

/**
 * `action` with its `referenceId` removed unless the adapter's reference cannot come from a buyer, the
 * action's `checkoutToken` is the one `createCheckout` recorded for that reference, or the action is
 * about a subscription the store already holds for that reference. The last covers a renewal payment
 * of a subscription whose token is gone (started before tokens existed, or its marker pruned): a buyer
 * cannot get the provider to sign an event for a subscription that is someone else's.
 */
export const attributedAction = async (
    store: PaymentStore,
    action: WebhookAction,
    referenceSource: ProviderCapabilities["referenceSource"],
): Promise<WebhookAction> => {
    const { checkoutToken, referenceId } = action;

    if (referenceSource === "server" || referenceId === undefined || referenceId.trim() === "") {
        return action;
    }

    const recorded = checkoutToken ? await store.getEventClaim(action.provider, tokenKey(checkoutToken)) : undefined;

    if (recorded !== undefined && recorded === (await referenceType(referenceId))) {
        return action;
    }

    const subscription = action.subscriptionId === undefined ? undefined : await store.getSubscription(action.provider, action.subscriptionId);

    return subscription?.referenceId === referenceId ? action : { ...action, referenceId: undefined };
};
