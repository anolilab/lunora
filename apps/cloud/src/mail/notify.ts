import { createMailerFromEnv } from "@lunora/mail";

import type { AlertChannel } from "../telemetry/alerts";
import { isSafeWebhookUrl, webhookRequestFor } from "../telemetry/alerts";
import { ORG_ADMINS_DESTINATION } from "../telemetry/recipients";

/**
 * Transactional email for the control plane. Built on
 * `@lunora/mail`'s env-driven mailer: a Resend transport in production (or the
 * Worker `send_email` binding), captured into the studio Mail tab in dev. These
 * run at the Worker edge (the deploy router), where `env` is available — Lunora
 * mutations can't do I/O, so the email is sent here rather than inside the
 * `invitations.invite` mutation.
 */

export interface InvitationEmail {
    /** The one-time accept link carrying the invite token. */
    acceptUrl: string;
    /** Optional organization name for the copy. */
    organizationName?: string;

    /**
     * Sign-up link, when the invitee has no account yet — registration is
     * invite-only, so without one they have nothing to accept the invitation
     * with. Carries its own single-use token (`?invite=`), distinct from the
     * org-invitation token in {@link InvitationEmail.acceptUrl}.
     */
    signUpUrl?: string;
    /** Invitee address. */
    to: string;
}

/** Send a team-invitation email with the one-time accept link. */
export const sendInvitationEmail = async (env: Record<string, unknown>, invitation: InvitationEmail): Promise<void> => {
    const org = invitation.organizationName ? ` to ${invitation.organizationName}` : "";
    // Sign up FIRST when they need to: accepting requires a session, so leading
    // with the accept link sends a brand-new invitee to a screen that bounces
    // them to sign-in, where registration is closed to them.
    const body = invitation.signUpUrl
        ? `You've been invited${org} on Lunora Cloud.\n\nCreate your account:\n${invitation.signUpUrl}\n\nThen accept your invitation:\n${invitation.acceptUrl}`
        : `You've been invited${org} on Lunora Cloud.\n\nAccept your invitation:\n${invitation.acceptUrl}`;

    await createMailerFromEnv(env).send({
        subject: `You've been invited${org} on Lunora Cloud`,
        text: body,
        to: invitation.to,
    });
};

/** A fired alert to deliver over its rule's channel. */
export interface AlertNotification {
    /** Rendered notification body. */
    body: string;
    channel: AlertChannel;
    /** Email address (`email`), webhook/Slack URL, or PagerDuty routing key. */
    destination: string;
    /** Notification subject / summary line. */
    subject: string;
}

/** How long an outbound webhook delivery may take before it is treated as failed. */
const WEBHOOK_TIMEOUT_MS = 10_000;

/**
 * Deliver a fired Observability alert over its channel. `email` goes through the
 * same env-driven mailer as invitations; every other channel is a typed JSON
 * POST whose URL + body come from {@link webhookRequestFor} (`webhook` → plain
 * `{ subject, body }`, `slack` → incoming-webhook message, `pagerduty` → Events
 * API v2 event to the fixed PagerDuty endpoint). Runs at the Worker edge; throws
 * on transport failure so the caller can mark the alert failed (best-effort — a
 * failed send never blocks ingest).
 */
export const deliverAlert = async (env: Record<string, unknown>, alert: AlertNotification, recipients?: ReadonlyArray<string>): Promise<void> => {
    if (alert.channel === "email") {
        // "Owners & admins" is resolved by the caller, which can read the members
        // and the auth plane; without addresses there is nobody to send to, and a
        // failed delivery is what keeps the alert visible.
        if (alert.destination === ORG_ADMINS_DESTINATION && (recipients === undefined || recipients.length === 0)) {
            throw new Error("no owner or admin email address to deliver to");
        }

        const to = alert.destination === ORG_ADMINS_DESTINATION ? [...(recipients ?? [])] : alert.destination;

        await createMailerFromEnv(env).send({ subject: alert.subject, text: alert.body, to });

        return;
    }

    const request = webhookRequestFor(alert);

    // Defense in depth against SSRF: never fetch an unsafe destination, even if
    // one slipped past `createRule` (e.g. a rule created before this guard). The
    // fixed PagerDuty endpoint clears the same guard, so every channel goes through it.
    if (!isSafeWebhookUrl(request.url)) {
        throw new Error("unsafe webhook destination");
    }

    const response = await fetch(request.url, {
        body: request.body,
        headers: { "content-type": "application/json" },
        method: "POST",
        // `isSafeWebhookUrl` only vets the original URL, so a vetted public host that
        // 3xx-redirects to an internal address (e.g. the metadata IP) would still be
        // an SSRF sink if we followed it. `redirect: "manual"` surfaces the redirect
        // here instead of the runtime chasing the `Location` header.
        redirect: "manual",
        // A customer's webhook endpoint is not obliged to answer. Unbounded, one
        // that accepts a connection and never responds holds this call open for as
        // long as the runtime allows — blocking every other sweep on the same tick,
        // and outliving the drain's grace window so the alert is sent a second time.
        // A send that has not completed in this long has failed.
        signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
    });

    if (response.status >= 300 && response.status < 400) {
        throw new Error("unsafe webhook redirect");
    }

    // A 4xx/5xx reply means the receiver did not take the alert; resolving here would
    // mark it delivered and report a wrong destination as working.
    if (!response.ok) {
        throw new Error(`webhook delivery failed: ${String(response.status)}`);
    }
};
