# @lunora/notify

Multi-channel notifications for Lunora, wrapping the [`@visulima/notification`](https://visulima.com/packages/notification) engine. Web Push + FCM first (both edge-safe under workerd), plus chat, in-app inbox, and webhook channels — with device-subscription storage and queue-backed fan-out.

- `ctx.notify` — the multi-channel facade (`send`, `chat`, `inApp`, `webhook`, `push`).
- `ctx.push` — the device-push sub-facade (`register`, `send`, `broadcast`, `list`, `unregister`).

## Edge safety

Web Push (VAPID + RFC 8291) and FCM (HTTP v1) run on `fetch` + Web Crypto — no `node:*`. **APNs** (`node:http2`) and the **BullMQ / pg-boss / SQS** queue adapters are Node-only and are **not** wired into this facade; route heavy fan-out through `@lunora/queue`. Chat and webhook sends are `fetch` too; their destination guard resolves the host over DNS-over-HTTPS, so it needs outbound `fetch` to `cloudflare-dns.com`.

## Configure

```ts
// lunora/notify.ts
import { defineNotify, webPushFromEnv, fcmFromEnv, d1SubscriptionStore } from "@lunora/notify";

export default defineNotify({
    webPush: (env) => webPushFromEnv(env), // reads VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT
    fcm: (env) => fcmFromEnv(env), // reads FCM_SERVICE_ACCOUNT (+ optional FCM_PROJECT_ID)
    store: (env) => d1SubscriptionStore(env.DB),
});
```

`.dev.vars` (scaffolded by `lunora dev` from `@lunora/config`'s package-secrets registry — only for the channels `defineNotify` configures):

```
VAPID_PUBLIC_KEY=<your-vapid-public-key>
VAPID_PRIVATE_KEY=<your-vapid-private-key>
VAPID_SUBJECT=mailto:you@example.com
FCM_SERVICE_ACCOUNT=<base64-of-your-service-account-key-json>
```

`.dev.vars` cannot hold the JSON's quotes, so store the key file base64-encoded:
`lunora env set FCM_SERVICE_ACCOUNT "$(base64 < key.json | tr -d '\n')"`. In production
the raw JSON works too: `wrangler secret put FCM_SERVICE_ACCOUNT < key.json`.
`FCM_PROJECT_ID` is optional and overrides the key file's `project_id`.

To mint tokens yourself, for example with `google-auth-library`, pass your own
`getAccessToken`: `fcm: (env) => ({ ...fcmFromEnv(env), getAccessToken })` or
`fcm: (env) => fcmFromEnv(env, { getAccessToken })`. Lunora reads that from
the `fcm` entry of an inline `defineNotify({...})` in `lunora/notify.ts`, so `lunora dev`
and `lunora deploy` then ask for `FCM_PROJECT_ID` instead of `FCM_SERVICE_ACCOUNT`. Set
it even if the key file is still in env: the preflight does not take the project id from
the key file. If the same object also sets `projectId` to a string, no FCM key is asked
for at all. A config the build cannot read keeps asking for `FCM_SERVICE_ACCOUNT`.

Generate a VAPID keypair once: `npx web-push generate-vapid-keys`.

## Register a device (browser)

```ts
import { subscribeToPush } from "@lunora/notify/web";

const { replacedEndpoint, subscription } = await subscribeToPush({ serviceWorkerUrl: "/sw.js", vapidPublicKey });
await client.mutation("registerDevice", { replacedEndpoint, subscription });
```

Without `serviceWorkerUrl`, `subscribeToPush` uses the page's existing
registration: await your own `navigator.serviceWorker.register()` first, or the
call rejects with "no service worker is registered" instead of waiting for it.

`replacedEndpoint` is set only after a **VAPID key rotation**: the stale browser
subscription is dropped and a new one minted, and the new one has a new endpoint
— hence a new store id — so it never upserts over the old row. Every send to that
row now answers `403 VapidPkHashMismatch`, which is (correctly) not a "gone"
signal, so nothing prunes it either. Forward it and unregister it:

```ts
// lunora/registerDevice.ts (a mutation — storage write is fine here)
import { webPushId } from "@lunora/notify";

export const registerDevice = mutation
    .input({ replacedEndpoint: v.optional(v.string()), subscription: v.any() })
    .mutation(async ({ ctx, args: { replacedEndpoint, subscription } }) => {
        if (replacedEndpoint !== undefined) {
            await ctx.push.unregister(webPushId(replacedEndpoint), { userId: ctx.auth?.userId });
        }

        await ctx.push.register({ subscription, userId: ctx.auth?.userId });
    });
```

`unregister`'s owner argument is **required**, and the row is removed only when
it carries that same owner. A subscription id is derived from the endpoint, so
`replacedEndpoint` is a caller-controlled key and nothing about it proves the
browser that sent it ever held the subscription it names — without the scope,
anyone who could guess or observe another user's endpoint could silence that
device. A row owned by someone else is left alone silently, so the call cannot be
used to probe which endpoints exist. Register with the same `userId` you
unregister with; devices registered anonymously (`userId` absent) all share the
one anonymous scope and get no separation from this check.

`register` is scoped the same way, because an unguarded upsert closes only half
of that: re-registering a victim's endpoint under your own `userId` (with keys of
your choosing) takes their device dark just as effectively, and hands you
`unregister` over it. An endpoint already registered to another user is
**refused** (`FORBIDDEN`) rather than re-owned — unowned rows stay claimable (the
device signed in), and a device that legitimately changes hands unregisters as
its current owner first.

**Unregister on sign-out, or the next account on that browser cannot register.**
`subscribeToPush` REUSES the browser's existing subscription while the VAPID key
is unchanged, so the endpoint — and the store id derived from it — is the same
for every account that signs in on that browser. Without the sign-out call, user
B's `register` hits user A's row and throws `FORBIDDEN`; since `register` is
usually fire-and-forget on sign-in, that surfaces as a failed mutation and B
silently never receives a push. Release the row where you clear the session:

```ts
// lunora/registerDevice.ts — the same file as above
export const unregisterDevice = mutation.input({ endpoint: v.string() }).mutation(async ({ args: { endpoint }, ctx }) => {
    await ctx.push.unregister(webPushId(endpoint), { userId: ctx.auth?.userId });
});
```

```ts
// wherever you sign out. `subscription.endpoint` is on the object subscribeToPush returned.
await client.mutation("unregisterDevice", { endpoint: subscription.endpoint });
await auth.signOut();
```

Keep the browser subscription itself (don't call `unsubscribeFromPush`) unless
the user is turning notifications off: dropping it re-prompts for permission on
the next sign-in. Note that only the owner can release a row — B cannot
`unregister` A's — so a sign-out that never runs (the tab was closed, the session
expired) leaves the next account refused until A signs in again on that browser
or the row is removed server-side. On a browser several people sign in on, treat
the sign-out unregister as required, not as cleanup.

## Send (from an action)

Notification sends are external I/O, so they belong in **actions** (the `notify_send_outside_action` advisor lint enforces this):

```ts
export const announce = action.input({ title: v.string(), body: v.string() }).action(async ({ ctx, args: { title, body } }) => {
    const result = await ctx.push.broadcast({ title, body });
    // result: { total, sent, pruned, failed, outcomes }
});
```

`broadcast` reuses the engine's retry + circuit-breaker middleware and prunes subscriptions the push service reports as gone (Web Push HTTP 404/410; for an FCM device, only FCM's `UNREGISTERED` code, so a bare `NOT_FOUND` or a message that merely says "not registered" never prunes). A single targeted send:

```ts
await ctx.push.send(subscriptionId, { title: "Hi", body: "…" });
```

`send` and `broadcast` take per-message delivery hints, overriding the channel's `urgency` / `ttl`. Web Push sends them as the `Urgency` / `TTL` headers; FCM maps them to `android.priority` / `android.ttl`:

```ts
await ctx.push.broadcast({ title: "Approval needed", body: "…", urgency: "high", ttl: 3600 }, { userId });
```

FCM-specific fields go in `fcmOverrides`, which is forwarded to the message as sent, per platform. It is merged over what the common fields produce, so it wins on a clash. Web Push ignores it:

```ts
await ctx.push.broadcast(
    {
        title: "Kickoff",
        body: "Match starts now",
        clickAction: "OPEN_MATCH", // android.notification.click_action
        sound: "goal.caf", // android and apns sound
        badge: 3, // apns badge
        fcmOverrides: {
            android: { notification: { channel_id: "live-scores" } },
            apns: { payload: { aps: { category: "MATCH" } } },
            webpush: { fcm_options: { link: "https://example.com/m/42" } },
        },
    },
    { userId },
);
```

Topics and conditions send one FCM message to every device subscribed to a topic, or matching a condition expression. Lunora does not add or remove devices from topics: subscribe them with the Firebase client SDK or the Admin API. These sends have no subscription rows, so there is no per-device receipt and nothing to prune. They resolve to a success receipt whose `messageId` is the FCM message name, and a failure throws. They need the `fcm` channel:

```ts
await ctx.push.sendToTopic("news", { title: "Breaking", body: "…" });
await ctx.push.sendToCondition("'sports' in topics && 'news' in topics", { body: "…" });
```

Multi-channel through `ctx.notify.send`:

```ts
await ctx.notify.send({
    push: { title: "New drop", body: "…", to: pushTarget },
    chat: { text: "New drop shipped" },
});
```

## Chat and webhook destinations

`chat` and `webhook` are config objects (or `(env) => config` functions), not provider instances. A send may name its own destination, so each tenant can use its own Slack channel or endpoint:

```ts
export default defineNotify({
    webPush: (env) => webPushFromEnv(env),
    chat: (env) => ({
        // `to` may be a channel id only when it is listed in `channels` (or is the configured `to`)
        slack: { token: env.SLACK_BOT_TOKEN as string, channels: [env.SLACK_OPS_CHANNEL as string] },
        msteams: {}, // `to` is always a webhook URL
        telegram: { botToken: env.TELEGRAM_BOT_TOKEN as string, to: env.TELEGRAM_DEFAULT_CHAT as string },
    }),
    webhook: { timeoutMs: 3000 },
});

// `provider` is required once more than one chat service is wired. `to` is the tenant's webhook URL
// (or a chat id); a service's configured `to` is only the default.
await ctx.notify.chat({ provider: "slack", to: tenant.slackWebhookUrl, text: "Build finished" });
await ctx.notify.webhook({ url: tenant.hookUrl, body: { event: "build.finished" }, secret: tenant.hookSecret });
```

A webhook `body` that is a string is sent as it is with `content-type: text/plain`; anything else is sent as JSON.

**Slack channel ids.** A Slack `to` that is not an `https://` webhook URL is a channel id, posted with the bot `token` to `chat.postMessage`. The bot can post into every channel it is a member of, so a channel id is sent only when it is listed in `slack.channels` or is the configured `to`; any other is refused as `rejected`. A tenant's `to` therefore reaches Slack only as a webhook URL, under `allowedHosts`.

**Default headers.** `webhook.headers` belong to the default `url`. They are sent only to a destination on that URL's origin (scheme, host and port), so a send to a tenant's `url` on another host never carries them, and they are never sent when no `url` is configured. A send's own `headers` win. Pass `omitDefaultHeaders: true` to leave them off a send that shares the default origin but not its owner, such as another account's path on the same hosted service.

Chat services: `slack`, `msteams`, `discord`, `telegram`, `googlechat`. A webhook URL is a credential, so it is never put in a log line, an error message or a circuit key.

**Destination guard.** Every chat and webhook send is checked before it leaves, because the destination can be tenant-supplied:

- the URL must be `https:`, carry no credentials, and name a host rather than an IP literal;
- the host is resolved over DNS-over-HTTPS, and a name is refused when any of its addresses is private, loopback, link-local or a metadata address. A name that does not resolve is refused; a lookup that fails is reported `unavailable`, so it is retried rather than refused for good;
- redirects are not followed, a request times out after `timeoutMs` (default 5000), and a response body is read only up to `maxResponseBytes` (default 64 KiB);
- `allowedHosts`, per chat service and on `webhook`, pins the exact hostnames a destination may use. When it is set it is the only host check, so it may name an internal service. An empty list allows no host.

The DNS check runs before the request, and `fetch` resolves the name again itself, so a name that answers differently the second time (DNS rebinding) is not caught by it: the check stops destinations that are private to begin with, not an attacker who controls the name's DNS. Where a tenant's host must be pinned hard, list it in `allowedHosts`.

**Circuit breaker.** The breaker is keyed per destination (origin plus path, hashed, query dropped), so one tenant's dead endpoint does not shed another's sends. Pass `breakerKey` to group or split destinations yourself. A destination that is `gone` or `rejected` is not counted as down.

**Why a send failed.** A failed receipt carries `reason`:

| `reason`      | Meaning                                                                     | What to do                           |
| ------------- | --------------------------------------------------------------------------- | ------------------------------------ |
| `gone`        | HTTP 404 or 410, or the service reports the chat or bot as gone             | stop sending to that destination     |
| `rejected`    | any other 4xx, a redirect, or a destination the guard or the config refused | fix the request or the configuration |
| `unavailable` | HTTP 5xx, 408 or 429, a timeout, a failed DNS lookup, or an open circuit    | retry later                          |

`gone` and `rejected` are not retried. `errorMessages` keeps the human text.

**Signing.** A webhook sent with a `secret` carries `x-lunora-signature: t=<unix seconds>,v1=<hex>`, where `v1` is HMAC-SHA256 of `<t>.<body>` under the secret. Rename the header with `webhook: { signature: { prefix: "acme" } }` (`x-acme-signature`) or `signature: { header: "x-acme-webhook-signature" }`. The receiver checks it against the raw body:

```ts
import { verifyWebhookSignature } from "@lunora/notify";

const ok = await verifyWebhookSignature(secret, await request.text(), request.headers.get("x-lunora-signature"));
```

A timestamp more than 300 seconds from now (`toleranceSeconds`) is refused, which stops a captured request being replayed. A header with several `v1` values (a secret being rotated) passes when any one matches.

## Queue-backed fan-out

Move a large broadcast off the request path with `@lunora/queue`:

```ts
// producer (mutation/action)
await enqueuePushBroadcast(ctx.queues.push, { payload: { title: "New drop", body: "…" } });

// lunora/notifyFanout.ts — an INTERNAL ACTION, because that is where
// `ctx.push` and `ctx.queues` exist.
export const deliverPage = internalAction.input({ job: v.any() }).action(async ({ args: { job }, ctx }) => {
    const { failedIds, nextFilter } = await runPushBroadcastPage(ctx.push, job);

    // One message = ONE bounded page. Discarding `nextFilter` delivers only the
    // first page (default 250 devices) and reports success for the whole audience.
    // Pass it verbatim — it carries the cursor AND the remaining `filter.limit`.
    if (nextFilter !== undefined) {
        await enqueuePushBroadcast(ctx.queues.push, { payload: job.payload, filter: nextFilter });
    }

    // Redeliver ONLY the recipients that failed — a retry of the whole page would
    // re-POST everyone it already reached.
    if (failedIds.length > 0) {
        await enqueuePushBroadcast(ctx.queues.push, { payload: job.payload, retryIds: failedIds });
    }
});

// lunora/queues.ts — a `QueueRunContext` is exactly `{ env, log, run }`: no
// `ctx.push`, no `ctx.queues`. The consumer hands each message to the action above.
// (Note the handler signature: `(context, batch)`, in that order.)
export const push = defineQueue<PushBroadcastJob>({
    handler: async (context, batch) => {
        for (const message of batch.messages) {
            await message.run(internal.notifyFanout.deliverPage, { job: message.body });
            message.ack();
        }
    },
});
```

`runPushBroadcastPage` rejects a job that does not have the `PushBroadcastJob` shape (for instance a message sent from the queue dashboard) with a `VALIDATION_ERROR` before sending anything. Through `message.run` that is a permanent failure: the message is acked and logged, so do not catch it and `retry()`.

## Subscription storage

`SubscriptionStore` implementations: `memorySubscriptionStore()` (non-durable, tests/dev) and `d1SubscriptionStore(db)` (durable, edge-safe, lazy table creation). With no `store` configured, development falls back to an in-memory store. Outside development there is no fallback: a store-backed call rejects on first use, and calls that need no store, such as topic sends, still work. Lifecycle: register (upsert), list/filter (by kind or user), status marking, and automatic prune of gone subscriptions on send/broadcast.

## Security

`ctx.push.register(...)` and the browser `subscribeToPush` helper both accept
client-supplied data, so the facade enforces two boundaries:

- **Endpoint validation (anti-SSRF).** Every later `send`/`broadcast` POSTs to a
  subscription's stored Web Push `endpoint`, so a hostile `endpoint` would turn the
  worker into an SSRF / amplification primitive. `register()` validates the endpoint
  **at storage time** (the durable boundary): it must be an absolute `https:` URL
  with a non-private / non-loopback / non-link-local / non-CGNAT host, written in
  canonical form: an upper-case host, an explicit default port, dot segments,
  credentials, a fragment, an empty `?` or a trailing-dot host is refused. Browsers
  hand out endpoints in that form, and a variant spelling of the same URL would get
  its own store id. To hard-pin
  the boundary to the push services you actually use, set `allowedPushOrigins` on
  `defineNotify` — when present, an endpoint's origin must match one of the listed
  origins **exactly** (no wildcards), which also closes DNS rebinding:

    ```ts
    export default defineNotify({
        webPush: (env) => webPushFromEnv(env),
        allowedPushOrigins: ["https://fcm.googleapis.com", "https://updates.push.services.mozilla.com"],
        store: (env) => d1SubscriptionStore(env.DB),
    });
    ```

    A push endpoint's redirect is never followed, with or without the list: a followed
    307/308 would re-send the POST and its VAPID token to a URL neither check saw. A
    3xx fails the send as `HTTP 3xx: the push endpoint answered with a redirect`, is not
    retried, and neither the redirect target nor its body is stored in `lastError`.

- **No secrets on the app facade.** `ctx.push.list()`
  returns the registered devices with the delivery **secrets stripped** — the Web
  Push `keys` (`auth`/`p256dh`) and the FCM `token`, which together with the
  endpoint are enough to deliver arbitrary push to a device. Every other facade
  read is projected the same way; the broadcast path uses the store directly. The
  one place a handler does see a raw row is the return of `ctx.push.register(...)`,
  which echoes back the record the caller just supplied — nothing it did not
  already hold, and never another device's.

## Delivery observability

Every send is counted onto `ctx.metrics` and failures onto `ctx.log` for you — codegen threads the request's logger/metrics into `ctx.notify` (`createNotify(notifyConfig, env, { log, metrics })`), so there is nothing to wire. Two low-cardinality metric series feed the durable metric history + trend charts:

- **`notify.send`** `{ channel, provider, status }` — attempted sends. `status` is `accepted` (the provider took it), `failed`, or `gone` (endpoint unregistered — Web Push 404/410, or FCM's `UNREGISTERED` for a dead token — and pruned). A single send counts 1; a **broadcast aggregates** into one count per `(provider, status)` bucket (value = the bucket's count), not one per recipient — each `ctx.metrics.count` is a durable write.
- **`notify.skipped`** `{ channel, reason }` — a send that reached nobody: `no-subscriptions-matched` (empty broadcast) or `channel-not-configured`.

Chat and webhook sends are labelled `provider: "lunora-chat"` / `"lunora-webhook"` whichever chat service or destination they went to, so the series stays low-cardinality; a destination URL never reaches a label, a log line or an error message.

A **failed** send also emits one `ctx.log.warn` line carrying the error and, for push, the subscription/user ids — trace-correlated to the enclosing action and durably archived. Successes and prunes stay off the log; failure logs stay per-recipient even in a broadcast (they have no durable write).

`accepted` means the provider **accepted** the message, not that it was delivered or opened: Web Push and FCM give no delivery/open receipts, so the status stops at the send attempt. See [Observability → Delivery metrics](/docs/concepts/observability#delivery-metrics-notify).

## Status

Shipped: Web Push + FCM channels, chat / in-app / webhook senders, device-subscription storage (memory + D1), queue-backed fan-out, the codegen ctx-splice that auto-wires `ctx.notify` / `ctx.push` from `lunora/notify.ts` (via `createNotify`, mirroring `defineFlags` → `ctx.flags`), the `notify_send_outside_action` advisor lint, the Studio **Notifications** page (registered-device inspector), and [delivery observability](#delivery-observability).

Deferred: a filterable per-delivery **activity feed** and per-device history. Web Push / FCM give no delivery/open receipts, so it would report only the send-attempt outcome; it needs a field-level predicate on the durable log reader (or a dedicated store) and is not planned until asked for.
