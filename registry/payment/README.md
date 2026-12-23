# payment

Provider-agnostic payments for Lunora — checkout, metered usage tracking, entitlement checks, a billing portal, and a reactive subscription list, built on [`@lunora/payment`](../../packages/payment). Stripe is the first-class adapter; Polar and others plug in through the `PaymentAdapter` contract.

## Install

```bash
lunora registry add payment
```

This:

1. Adds `@lunora/payment`, `@lunora/server`, and `stripe` to your `package.json` (run `pnpm install` afterwards).
2. Copies `lunora/payment/index.ts` (the `checkout` / `track` / `check` / `portal` / `mySubscriptions` / `processWebhook` functions) into your project — these are **yours** to edit.
3. Scaffolds `APP_BASE_URL`, `STRIPE_SECRET_KEY`, and `STRIPE_WEBHOOK_SECRET` into `.dev.vars`.
4. Declares `APP_BASE_URL` in your `wrangler.jsonc` `vars` (an empty value you fill in — see §4). Your existing `vars` are kept; a key you already set is left alone and the skip is reported.

## 1. Merge the payment tables — do this first

Add one `.extend` to your `lunora/schema.ts`. Until you do, the first `ctx.payments.*` call — and `mySubscriptions` — fails with `UNKNOWN_TABLE`, and codegen refuses the project with `RLS_POLICY_UNKNOWN_TABLE`: `mySubscriptions` carries an `rls()` policy for `payment_subscriptions`, which the schema does not declare yet.

```ts
// lunora/schema.ts
import { paymentExtension } from "@lunora/payment";

export default defineSchema({
    // ... your app tables
}).extend(paymentExtension);
```

The tables ship with `@lunora/payment` and merge namespaced as `payment_customers`, `payment_events`, `payment_referenceRevisions`, `payment_sessions`, `payment_subscriptions` and `payment_usageEvents`. Codegen reads them from the installed package, so upgrading `@lunora/payment` brings new columns and indexes with no schema edit.

## 2. Wire the adapter

In your Worker entry's `createShardDO({ … })` call. Note that `createStripeAdapter` takes a **single options object** — not positional `(client, webhookSecret)`. The default authorizer already ties `referenceId` to `ctx.auth.userId`, so pass `authorize` only to express a different rule (an org or workspace key) — it runs per request as `(referenceId, { db, userId })`, with the caller's `userId` and the request's `ctx.db`:

```ts
import { createStripeAdapter } from "@lunora/payment/stripe";

createShardDO({
    payment: (env) => ({
        adapter: createStripeAdapter({
            // Loaded on the first provider call, which keeps `stripe` out of the Worker's startup graph.
            client: async () => {
                const { default: Stripe } = await import("stripe");

                return new Stripe(env.STRIPE_SECRET_KEY, { httpClient: Stripe.createFetchHttpClient() });
            },
            webhookSecret: env.STRIPE_WEBHOOK_SECRET,
        }),
        entitlements: { plans: { pro: { features: ["export"], limits: { api_calls: 1000 }, priceIds: ["price_xxx"] } } },
    }),
});
```

Then list the prices you sell in `PURCHASABLE_PRICE_IDS` in `lunora/payment/index.ts` — normally every id your `entitlements.plans[*].priceIds` names:

```ts
const PURCHASABLE_PRICE_IDS: ReadonlySet<string> = new Set<string>(["price_xxx"]);
```

`checkout` refuses any other `priceId` with `UNPROCESSABLE` before the provider sees it, and the list ships empty, so every checkout is refused until you fill it in. To keep the two lists from drifting, keep your plans in one exported constant and build both from it — `entitlements: { plans }` in the worker entry, and `new Set(Object.values(plans).flatMap((plan) => plan.priceIds))` here. The client picks the price, and the provider accepts any price active in your account — a grandfathered or internal one that maps to a plan included — so this list is what decides what a customer can buy.

## 3. Add the webhook route

`processWebhook` is an `internalAction`, so it runs inside the shard where `ctx.payments` and its store exist. The HTTP route at the Worker edge forwards the raw body and the signature headers to it:

```ts
import { readWebhookBody, webhookResponse } from "@lunora/payment";

// Which header carries the signature is the provider's choice — `stripe-signature`,
// `creem-signature`, the Standard-Webhooks `webhook-*` trio (Polar, Dodo Payments), or `svix-*`
// (Autumn) — so forward all of them and let the adapter read the one it verifies with. Add yours
// if you wire an adapter that signs with another header.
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

app.post(
    "/payment/webhook",
    httpAction(async (ctx, request) => {
        // Capped (413 past 1 MiB): the route is public and the body is read before its signature can be checked.
        const body = await readWebhookBody(request);

        const headers = Object.fromEntries(
            SIGNATURE_HEADERS.flatMap((name) => {
                const value = request.headers.get(name);

                return value === null ? [] : [[name, value]];
            }),
        );
        return webhookResponse(await ctx.runAction(processWebhook, { body, headers }));
    }),
);
```

An allowlist rather than `Object.fromEntries(request.headers)`: the whole header set puts a hostile POST's `cookie` / `authorization` into the RPC argument for no reason, and re-attaches entity headers (`content-encoding`, `content-length`) to a `Request` whose body has already been decoded to text.

Answer with `webhookResponse`, never `Response.json(result)`: only the JSON payload crosses the `runAction` boundary, so the HTTP status has to be re-applied at the edge. Without it an **orphaned** event — one patching a row whose create event has not arrived yet — answers `200` instead of its deliberate `500`, the provider never retries it, and the out-of-order update is lost for good.

## 4. Set the env vars

| Var                     | Secret | Notes                                                                                                                                                                          |
| ----------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `APP_BASE_URL`          | no     | var (`.dev.vars` **and** `wrangler.jsonc` `vars`). Public origin of the deployment, e.g. `https://app.example.com`. Builds the checkout success/cancel and portal return URLs. |
| `STRIPE_SECRET_KEY`     | yes    | Stripe secret key (`sk_test_…` in test mode).                                                                                                                                  |
| `STRIPE_WEBHOOK_SECRET` | yes    | Stripe webhook signing secret (`whsec_…`) for your `/payment/webhook` endpoint.                                                                                                |

`APP_BASE_URL` is read from env rather than derived from the request because a Lunora context carries no `Request` — a mutation can be replayed and a query re-run from a live subscription, so there is no request to read an origin from at handler time.

It is declared in **two** places, and both are load-bearing:

- **`wrangler.jsonc` `vars`** is what puts it on the generated env _type_. Binding types come from wrangler's config, so a var living only in `.dev.vars` reaches the running Worker and not the type-checker, and reading it is a `TS7053`. If it still errors after `wrangler types`, your `tsconfig.json`'s `include` is missing the generated `worker-configuration.d.ts` — that file is where every binding type lives.
- **`.dev.vars`** is what supplies the value locally, and it takes precedence over `vars` under `wrangler dev`.

If you deploy with a **named wrangler environment** (`wrangler deploy --env
production`), set `APP_BASE_URL` inside that `env.<name>.vars` block, not only at
the top level. Cloudflare does not inherit bindings into a named environment —
"Bindings, such as `vars` or `kv_namespaces`, are not inheritable and need to be
defined explicitly" — and `lunora registry add` writes the top-level block
because it has no way to know which environments a project uses. A top-level-only
value is simply absent under `--env production`, so `appOrigin()` throws there.

The item ships the `vars` entry **empty on purpose**. `vars` is deployed configuration, so a committed `http://localhost:…` placeholder would be consumed only in production — the one place it is wrong — and `checkout` would hand Stripe a `success_url` pointing at the customer's own machine. Empty instead means `appOrigin()` throws its actionable error, and `lunora deploy` blocks any loopback `var` before it ships. **Set it to your public origin before deploying.**

Then run `lunora codegen` to wire `ctx.payments` onto `ActionCtx`.

## On a `.rls("required")` schema

`mySubscriptions` reads `payment_subscriptions` through `rls(subscriptionPolicies)`: the rows
whose `referenceId` is the caller's user id, none for an anonymous caller. If you bill an
organisation instead, change that policy with the query. `checkout`, `track`, `check` and
`portal` need no policy: `@lunora/payment` writes its `payment_*` bookkeeping past the schema
guard, and scopes the caller with its own authorizer (by default, `referenceId` must be the
caller's user id).

## What you own

Everything under `lunora/payment/` is copied into your repo. Change the feature ids, the plan shape, the return URLs, or add your own payment-adjacent functions. `@lunora/payment` provides the adapters, the store, and the entitlement engine; this item is the idiomatic Lunora glue that turns them into `api.payment.*`.
