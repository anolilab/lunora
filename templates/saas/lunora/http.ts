import { readWebhookBody, webhookResponse } from "@lunora/payment";
import { httpAction, httpRouter } from "lunorash/server";

import { internal } from "./_generated/internal";

/**
 * The provider's webhook. Answer with `webhookResponse(result)` and never
 * `Response.json(result)`: only the JSON payload crosses the `runAction`
 * boundary, so the status has to be re-applied here. Without it, an orphaned
 * (out-of-order) event's deliberate 500 becomes a 200, the provider never
 * retries it, and that update is lost for good.
 *
 * Every header any adapter verifies with is forwarded, so swapping Stripe for
 * one of the other five providers needs no change here.
 */
const SIGNATURE_HEADERS = [
    "creem-signature",
    "stripe-signature",
    "svix-id",
    "svix-signature",
    "svix-timestamp",
    "webhook-id",
    "webhook-signature",
    "webhook-timestamp",
];

/**
 * A fresh router per call, never a shared module-level one. `server.ts` adds a catch-all to the router it
 * mounts, and `vite dev` re-evaluates `server.ts` (not this module) when a file it imports changes. A router
 * that has already served a request refuses new routes ("Can not add a route since the matcher is already
 * built"), so re-adding to a cached one would fail every later request until the dev server restarts.
 */
const createHttp = () => {
    const app = httpRouter();

    app.post(
        "/payment/webhook",
        httpAction(async (ctx, request) => {
            const headers: Record<string, string> = {};

            for (const name of SIGNATURE_HEADERS) {
                const value = request.headers.get(name);

                if (value !== null) {
                    headers[name] = value;
                }
            }

            // Capped (413 past 1 MiB): the route is public and the body is read before its signature can be checked.
            const body = await readWebhookBody(request);

            const result = await ctx.runAction(internal.payment.processWebhook, { body, headers });

            return webhookResponse(result);
        }),
    );

    return app;
};

export { createHttp };
