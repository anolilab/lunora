/**
 * Server-rendered pages of the development payment provider. Plain HTML with no script: every
 * action is a `POST` form, and every interpolated value passes through {@link escapeHtml}.
 */
import type { SubscriptionAction } from "../state-machine";
import { nextSubscriptionState } from "../state-machine";
import type { Money, SubscriptionState } from "../types";
import type { PortalAction } from "./dev-events";
import type { CheckoutRecord } from "./dev-records";

const HTML_ESCAPES: Record<string, string> = { '"': "&quot;", "&": "&amp;", "'": "&#39;", "<": "&lt;", ">": "&gt;" };

const escapeHtml = (value: string): string => value.replaceAll(/["&'<>]/g, (character) => HTML_ESCAPES[character] ?? character);

const LINKABLE_URL = /^(?:https?:\/\/|\/(?!\/))/i;

/** A URL that may be linked from a page: `http(s)` or a relative path. `javascript:` and friends are dropped. */
const linkable = (url: string | undefined): string | undefined => (url !== undefined && LINKABLE_URL.test(url) ? url : undefined);

const formatAmount = (value: Money): string => `${value.minorUnits.toString()} ${value.currency} (minor units)`;

const STYLE = [
    "body{font:16px/1.5 system-ui,sans-serif;max-width:40rem;margin:2rem auto;padding:0 1rem}",
    ".banner{background:#fff3cd;border:1px solid #e0c36a;padding:.5rem 1rem;border-radius:.25rem}",
    ".error{background:#fde2e2;border:1px solid #d77;padding:.5rem 1rem;border-radius:.25rem}",
    ".warning{background:#fff3cd;border:1px solid #c9a227;padding:.5rem 1rem;border-radius:.25rem}",
    "form{display:inline-block;margin:.25rem .25rem .25rem 0}section{border-top:1px solid #ccc;margin-top:1rem;padding-top:.5rem}",
    "input{width:12rem}",
].join("");

const layout = (title: string, body: string): string =>
    [
        `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">`,
        `<title>${escapeHtml(title)}</title><style>${STYLE}</style></head><body>`,
        `<p class="banner">Development payment provider. Nothing here is charged.</p>`,
        `<h1>${escapeHtml(title)}</h1>${body}</body></html>`,
    ].join("");

const hiddenFields = (fields: Readonly<Record<string, string>>): string =>
    Object.entries(fields)
        .map(([name, value]) => `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`)
        .join("");

const button = (action: string, label: string, fields: Readonly<Record<string, string>> = {}): string =>
    `<form method="post" action="${escapeHtml(action)}">${hiddenFields(fields)}<button type="submit">${escapeHtml(label)}</button></form>`;

/** A message above the page: an `error` the action failed with, or a `warning` for an action that went through but was not applied by the app. */
interface Notice {
    readonly kind: "error" | "warning";
    readonly text: string;
}

const noticeBlock = (notice: Notice | undefined): string => {
    if (notice === undefined) {
        return "";
    }

    const role = notice.kind === "error" ? "alert" : "status";

    return `<p class="${notice.kind}" role="${role}">${escapeHtml(notice.text)}</p>`;
};

interface CheckoutView {
    readonly amount?: Money;
    readonly baseAction: string;
    readonly id: string;
    readonly mode: "payment" | "subscription";
    readonly notice?: Notice;
    readonly priceId: string;
    readonly quantity: number;
    readonly referenceId: string;
    readonly refundable: boolean;
    readonly status: CheckoutRecord["status"];
}

const renderCheckoutPage = (view: CheckoutView): string => {
    const rows = [
        ["Checkout", view.id],
        ["Reference", view.referenceId],
        ["Mode", view.mode],
        ["Price", view.priceId],
        ["Quantity", String(view.quantity)],
        ...(view.amount === undefined ? [] : [["Amount", formatAmount(view.amount)]]),
        ["Status", view.status],
    ]
        .map(([label, value]) => `<tr><th scope="row" align="left">${escapeHtml(label ?? "")}</th><td>${escapeHtml(value ?? "")}</td></tr>`)
        .join("");
    let actions = "";

    if (view.status === "open") {
        actions =
            button(`${view.baseAction}/pay`, "Pay") + button(`${view.baseAction}/fail`, "Fail the payment") + button(`${view.baseAction}/cancel`, "Cancel");
    } else if (view.status === "paid" && view.mode === "payment" && view.refundable) {
        actions = button(`${view.baseAction}/refund`, "Refund");
    }

    return layout("Checkout", `${noticeBlock(view.notice)}<table>${rows}</table><p>${actions}</p>`);
};

interface PortalSubscriptionView {
    readonly cancelAtPeriodEnd: boolean;
    readonly id: string;
    readonly priceId: string;
    readonly quantity: number;
    readonly state: SubscriptionState;
}

interface PortalView {
    readonly baseAction: string;
    readonly customerId: string;
    readonly notice?: Notice;
    readonly returnUrl?: string;
    readonly subscriptions: ReadonlyArray<PortalSubscriptionView>;
}

const PORTAL_LABELS: Readonly<Record<Exclude<PortalAction, "change">, string>> = {
    "cancel-at-period-end": "Cancel at period end",
    "cancel-now": "Cancel now",
    "past-due": "Mark past due",
    pause: "Pause",
    recover: "Recover (active)",
    resume: "Resume",
};

/** The state-machine action each state-changing portal action takes; the others only edit fields. */
const MACHINE_ACTION: Partial<Record<PortalAction, SubscriptionAction>> = {
    "cancel-now": "cancel",
    "past-due": "mark_past_due",
    pause: "pause",
    recover: "activate",
};

/**
 * The actions a subscription offers in its current state. A state-changing one is offered only when the state
 * machine moves the subscription somewhere else, so the page never offers an event the app would refuse.
 */
const portalActions = (subscription: PortalSubscriptionView): ReadonlyArray<readonly [Exclude<PortalAction, "change">, string]> => {
    const { cancelAtPeriodEnd, state } = subscription;
    const offered = (action: Exclude<PortalAction, "change">): boolean => {
        if (state === "canceled") {
            return false;
        }

        if (action === "cancel-at-period-end") {
            return !cancelAtPeriodEnd;
        }

        if (action === "resume") {
            return cancelAtPeriodEnd || nextSubscriptionState(state, "resume") === "active";
        }

        const machine = MACHINE_ACTION[action];
        const next = machine === undefined ? undefined : nextSubscriptionState(state, machine);

        return next !== undefined && next !== state;
    };

    return (Object.keys(PORTAL_LABELS) as Exclude<PortalAction, "change">[])
        .filter((action) => offered(action))
        .map((action) => [action, PORTAL_LABELS[action]] as const);
};

const changeForm = (action: string, subscription: PortalSubscriptionView, carried: Readonly<Record<string, string>>): string =>
    [
        `<form method="post" action="${escapeHtml(action)}">${hiddenFields(carried)}`,
        `<label>Plan <input name="priceId" value="${escapeHtml(subscription.priceId)}"></label> `,
        `<label>Seats <input name="quantity" type="number" min="1" value="${String(subscription.quantity)}"></label> `,
        `<button type="submit">Change plan / seats</button></form>`,
    ].join("");

const portalSubscription = (view: PortalView, subscription: PortalSubscriptionView): string => {
    const base = `${view.baseAction}/subscription/${encodeURIComponent(subscription.id)}`;
    const carried: Record<string, string> = view.returnUrl === undefined ? {} : { return: view.returnUrl };
    const ended = subscription.state === "canceled";
    const buttons = portalActions(subscription)
        .map(([action, label]) => button(`${base}/${action}`, label, carried))
        .join("");
    const pending = subscription.cancelAtPeriodEnd ? " (cancels at period end)" : "";

    return [
        `<section><h2>${escapeHtml(subscription.id)}</h2>`,
        `<p>State: ${escapeHtml(subscription.state)}${pending}. Plan: ${escapeHtml(subscription.priceId)}. Seats: ${String(subscription.quantity)}.</p>`,
        `<p>${buttons}</p><p>${ended ? "" : changeForm(`${base}/change`, subscription, carried)}</p></section>`,
    ].join("");
};

const renderPortalPage = (input: PortalView): string => {
    // Sanitised once, for the back link and for the hidden fields that carry it through each action.
    const view = { ...input, returnUrl: linkable(input.returnUrl) };
    const list =
        view.subscriptions.length === 0
            ? "<p>No subscriptions.</p>"
            : view.subscriptions.map((subscription) => portalSubscription(view, subscription)).join("");
    const back = view.returnUrl === undefined ? "" : `<p><a href="${escapeHtml(view.returnUrl)}">Back to the app</a></p>`;

    return layout("Billing portal", `${noticeBlock(view.notice)}<p>Customer ${escapeHtml(view.customerId)}</p>${list}${back}`);
};

const renderMessagePage = (title: string, message: string): string => layout(title, `<p>${escapeHtml(message)}</p>`);

export type { Notice };
export { linkable, renderCheckoutPage, renderMessagePage, renderPortalPage };
