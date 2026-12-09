import { createFileRoute } from "@tanstack/react-router";

import { handleWaitlist } from "@/lib/waitlist";

/** `POST /api/waitlist` — see `handleWaitlist` for what is checked and stored. */
export const Route = createFileRoute("/api/waitlist")({
    server: {
        handlers: {
            // Imported per request, not at the top: the deploy prerenders the site in Node, which
            // loads every route module and cannot resolve the `cloudflare:` scheme.
            POST: async ({ request }) => {
                const { env } = await import("cloudflare:workers");

                return handleWaitlist(request, { limiter: env.WAITLIST_LIMITER, store: env.WAITLIST, turnstileSecret: env.TURNSTILE_SECRET_KEY });
            },
        },
    },
});
