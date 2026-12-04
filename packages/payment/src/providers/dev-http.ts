/**
 * The HTTP side of the development payment provider: routes the hosted checkout and portal pages and
 * turns their form posts into simulated events. An event is delivered to the app first, and provider-side
 * state is committed only when the app took it, so a page action never leaves the provider ahead of the app.
 */
import { compareMoney, fromMoneyJSON, zeroMoney } from "../money";
import { isPortalAction, subscriptionEvent } from "./dev-events";
import type { Notice } from "./dev-pages";
import { linkable, renderCheckoutPage, renderMessagePage, renderPortalPage } from "./dev-pages";
import type { CheckoutRecord, CustomerRecord, DevStores } from "./dev-records";
import { customerById, remainingToRefund } from "./dev-records";
import type { DevDeliver, DevPaymentEvent, SignedDevWebhook } from "./dev-types";

interface PreparedDevEvent {
    /** Writes the event's effect to provider-side state. */
    readonly commit: () => Promise<void>;
    readonly signed: SignedDevWebhook;
}

interface DevHttpDependencies {
    readonly basePath: string;
    readonly ensureCustomer: (referenceId: string) => Promise<CustomerRecord>;
    readonly newId: (kind: string) => string;
    readonly prepare: (event: DevPaymentEvent) => Promise<PreparedDevEvent>;
    readonly stores: DevStores;
}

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

const redirect = (location: string): Response => new Response(undefined, { headers: { location }, status: 303 });

const page = (html: string, status = 200): Response =>
    new Response(html, { headers: { "cache-control": "no-store", "content-type": "text/html; charset=utf-8" }, status });

const message = (title: string, text: string, status: number): Response => page(renderMessagePage(title, text), status);

const formField = (form: FormData, name: string): string => {
    const value = form.get(name);

    return typeof value === "string" ? value : "";
};

/**
 * What a delivery's answer means for the page. A real provider's state moves whether or not the app applied the
 * event, so any answer below 400 is committed; `applied: false` is shown as a warning. From 400 up the app never
 * took the delivery, so nothing is committed and the error is shown.
 */
const deliveryNotice = (result: Awaited<ReturnType<DevDeliver>>): Notice | undefined => {
    const reason = result.reason === undefined ? "" : `, ${result.reason}`;

    if (result.status >= 400) {
        return { kind: "error", text: `The app's webhook route refused the event (status ${String(result.status)}${reason}). Nothing changed.` };
    }

    return result.applied
        ? undefined
        : { kind: "warning", text: `The app answered ${String(result.status)} but did not apply the event${reason}. The provider's state changed anyway.` };
};

/** An error is a bad gateway answer; a warning is still a page the developer is meant to read. */
const noticeStatus = (notice: Notice): number => (notice.kind === "error" ? 502 : 200);

const createDevHttp = (deps: DevHttpDependencies): ((request: Request, deliver: DevDeliver) => Promise<Response | undefined>) => {
    const { basePath, stores } = deps;

    /** Deliver one event and commit it unless the app refused the delivery (status 400 or above); what the page should say, if anything. */
    const send = async (event: DevPaymentEvent, deliver: DevDeliver): Promise<Notice | undefined> => {
        const { commit, signed } = await deps.prepare(event);
        const notice = deliveryNotice(await deliver(signed.body, signed.headers));

        if (notice?.kind !== "error") {
            await commit();
        }

        return notice;
    };

    const checkoutPage = async (checkout: CheckoutRecord, notice?: Notice, status = 200): Promise<Response> => {
        const payment = checkout.mode === "payment" ? await stores.payments.get(checkout.id) : undefined;

        return page(
            renderCheckoutPage({
                amount: checkout.amount === undefined ? undefined : fromMoneyJSON(checkout.amount),
                baseAction: `${basePath}/checkout/${encodeURIComponent(checkout.id)}`,
                notice,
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

        const customer = await deps.ensureCustomer(checkout.referenceId);

        if (checkout.mode === "payment" && amount !== undefined) {
            return { data: { ...common, amount, customerId: customer.id, sessionId: checkout.id }, type: "payment.captured" };
        }

        return { data: { ...common, customerId: customer.id, priceId: checkout.priceId, subscriptionId: deps.newId("sub") }, type: "subscription.active" };
    };

    const refundCheckout = async (checkout: CheckoutRecord, deliver: DevDeliver): Promise<Response> => {
        const payment = checkout.status === "paid" && checkout.mode === "payment" ? await stores.payments.get(checkout.id) : undefined;

        if (payment === undefined || compareMoney(remainingToRefund(payment), zeroMoney(payment.amount.currency)) <= 0) {
            return checkoutPage(checkout, { kind: "error", text: "There is nothing to refund on this checkout." }, 409);
        }

        const notice = await send({ data: { referenceId: checkout.referenceId, sessionId: checkout.id }, type: "payment.refunded" }, deliver);

        return notice === undefined
            ? redirect(`${basePath}/checkout/${encodeURIComponent(checkout.id)}`)
            : checkoutPage(checkout, notice, noticeStatus(notice));
    };

    /** Pay or fail an open checkout. The `paying` claim is saved before delivery, so a second click finds it taken. */
    const settleCheckout = async (checkout: CheckoutRecord, action: "fail" | "pay", deliver: DevDeliver): Promise<Response> => {
        await stores.checkouts.put(checkout.id, { ...checkout, status: "paying" });

        let notice: Notice | undefined;

        try {
            notice = await send(await openCheckoutEvent(checkout, action), deliver);
        } catch (error) {
            await stores.checkouts.put(checkout.id, checkout);

            throw error;
        }

        if (notice?.kind === "error") {
            await stores.checkouts.put(checkout.id, checkout);

            return checkoutPage(checkout, notice, noticeStatus(notice));
        }

        const settled: CheckoutRecord = { ...checkout, status: action === "fail" ? "failed" : "paid" };

        await stores.checkouts.put(checkout.id, settled);

        if (notice !== undefined) {
            return checkoutPage(settled, notice);
        }

        return redirect(action === "fail" ? `${basePath}/checkout/${encodeURIComponent(checkout.id)}` : checkout.successUrl);
    };

    const checkoutAction = async (checkout: CheckoutRecord, action: string, deliver: DevDeliver): Promise<Response> => {
        if (action !== "pay" && action !== "fail" && action !== "cancel" && action !== "refund") {
            return message("Not found", `There is no "${action}" action.`, 404);
        }

        if (action === "refund") {
            return refundCheckout(checkout, deliver);
        }

        if (checkout.status !== "open") {
            return checkoutPage(checkout, { kind: "error", text: `This checkout is already ${checkout.status}.` }, 409);
        }

        if (action === "cancel") {
            await stores.checkouts.put(checkout.id, { ...checkout, status: "canceled" });

            return redirect(linkable(checkout.cancelUrl) ?? `${basePath}/checkout/${encodeURIComponent(checkout.id)}`);
        }

        return settleCheckout(checkout, action, deliver);
    };

    const portalPage = async (customerId: string, returnUrl: string | undefined, notice?: Notice, status = 200): Promise<Response> => {
        const customer = await customerById(stores, customerId);

        if (!customer) {
            return message("Not found", "There is no such customer.", 404);
        }

        const loaded = await Promise.all(customer.subscriptions.map(async (id) => stores.subscriptions.get(id)));

        return page(
            renderPortalPage({
                baseAction: `${basePath}/portal/${encodeURIComponent(customerId)}`,
                customerId,
                notice,
                returnUrl,
                subscriptions: loaded.flatMap((record) =>
                    record === undefined
                        ? []
                        : [
                              {
                                  cancelAtPeriodEnd: record.cancelAtPeriodEnd,
                                  id: record.id,
                                  priceId: record.priceIds[0] ?? "",
                                  quantity: record.quantity,
                                  state: record.state,
                              },
                          ],
                ),
            }),
            status,
        );
    };

    const portalAction = async (customerId: string, subscriptionId: string, action: string, request: Request, deliver: DevDeliver): Promise<Response> => {
        const form = await request.formData().catch(() => new FormData());
        const returnUrl = formField(form, "return") || undefined;
        const customer = await customerById(stores, customerId);
        const subscription = customer?.subscriptions.includes(subscriptionId) ? await stores.subscriptions.get(subscriptionId) : undefined;

        if (!subscription) {
            return message("Not found", "There is no such subscription for this customer.", 404);
        }

        const quantity = Number(formField(form, "quantity") || subscription.quantity);

        if (!isPortalAction(action) || (action === "change" && !(Number.isSafeInteger(quantity) && quantity >= 1))) {
            return portalPage(
                customerId,
                returnUrl,
                { kind: "error", text: "That action is not valid: check the action and that seats are a whole number of at least 1." },
                400,
            );
        }

        const event = subscriptionEvent(action, subscription, {
            priceId: formField(form, "priceId").trim() || undefined,
            quantity: action === "change" ? quantity : undefined,
        });
        const notice = await send(event, deliver);

        if (notice !== undefined) {
            return portalPage(customerId, returnUrl, notice, noticeStatus(notice));
        }

        const carried = returnUrl === undefined ? "" : `?return=${encodeURIComponent(returnUrl)}`;

        return redirect(`${basePath}/portal/${encodeURIComponent(customerId)}${carried}`);
    };

    return async (request, deliver) => {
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
                const checkout = await stores.checkouts.get(route.id);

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
};

export { createDevHttp };
export type { PreparedDevEvent };
