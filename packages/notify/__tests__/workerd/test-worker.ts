/**
 * Entry-point Worker for the `workerd` vitest project. The suites drive
 * `d1SubscriptionStore` over `env.DB` and the web-push transport directly; the
 * Worker only has to boot.
 */
interface Env {
    DB: D1Database;
}

export default {
    fetch: async (): Promise<Response> => new Response("Not found", { status: 404 }),
};

export type { Env };
