import type { InAppPayload, NotificationMessage as ChannelNotificationMessage, PushPayload, Receipt, SuccessReceipt } from "@visulima/notification";
import type { FcmConfig } from "@visulima/notification/providers/fcm";
import type { PushSubscriptionLike, WebPushConfig } from "@visulima/notification/providers/web-push";

import type { ChatConfig, LunoraChatPayload } from "./chat";
import type { DeliveryFailureReason } from "./destination";
import type { FcmPlatformConfig } from "./fcm-transport";
import type { LunoraWebhookPayload, WebhookConfig } from "./webhook";

/**
 * A Worker `env` projected as a plain record (vars, secrets and bindings are
 * `unknown`-valued). `defineNotify` factories receive this so a config can read
 * VAPID/FCM secrets and pick bindings (D1, Queues) at request/isolate time —
 * mirroring the `config.ai?.(env)` / flags `provider(env)` thunk pattern.
 */
export type NotifyEnv = Record<string, unknown>;

/** The delivery kind a stored device subscription targets. */
export type SubscriptionKind = "fcm" | "web-push";

/** The last-known delivery outcome recorded on a subscription. */
export type SubscriptionStatus = "expired" | "failed" | "ok";

/** The delivery outcomes of one broadcast page, grouped for {@link SubscriptionStore.applyOutcomes}. */
export interface SubscriptionOutcomes {
    failed: { error?: string; id: string }[];
    /** Gone subscriptions with the registration revision observed when they were sent to. */
    gone: { id: string; revision: number }[];
    ok: string[];
}

/**
 * A registered device/browser subscription. Web Push carries a W3C Push API
 * `endpoint` + `keys`; FCM carries a device registration `token`. `id` is a
 * stable, storage-safe identifier derived from the target (see `subscriptionId`).
 */
export interface StoredSubscription {
    /** Unix-ms creation time. */
    createdAt: number;
    /** Web Push service endpoint URL (web-push only). */
    endpoint?: string;
    /** Stable identifier (endpoint/token derived) used as the store key. */
    id: string;
    /** Web Push client keys (web-push only). */
    keys?: { auth: string; p256dh: string };
    /** The delivery channel this subscription targets. */
    kind: SubscriptionKind;
    /** Last delivery error message, when `lastStatus` is `failed`/`expired`. */
    lastError?: string;
    /** Unix-ms time of the most recent register/send touch. */
    lastSeenAt: number;
    /** Last-known delivery outcome. */
    lastStatus?: SubscriptionStatus;
    /** Arbitrary app metadata (device name, locale, topics, …). */
    metadata?: Record<string, unknown>;
    /** Monotonic per-row registration revision; advanced by every `put` and used to fence gone-pruning. */
    revision: number;
    /** FCM device registration token (fcm only). */
    token?: string;
    /** Owning user id, or `null` when anonymous. */
    userId?: string | null;
}

/**
 * The admin-facing projection of a {@link StoredSubscription} — a registered
 * device as surfaced by the gated `__lunora_admin__:listPushSubscriptions` RPC
 * (backing the Studio Notifications page). The delivery **secrets** are dropped:
 * the Web Push `keys` (the RFC 8291 `auth`/`p256dh` encryption material) and the
 * FCM `token` are never sent to the browser — only the endpoint / kind / owner /
 * timestamps and the last-send status + error the page renders.
 */
export type PushSubscriptionDevice = Omit<StoredSubscription, "keys" | "token">;

/** Payload of a `__lunora_admin__:listPushSubscriptions` call — the registered devices, secrets redacted. */
export interface PushSubscriptionsResult {
    /** The registered device subscriptions matching the request filter (secrets stripped). */
    subscriptions: PushSubscriptionDevice[];
}

/** Input accepted by `ctx.push.register(...)` — a web-push subscription or an FCM token. */
export type RegisterInput =
    | { kind?: "web-push"; metadata?: Record<string, unknown>; subscription: PushSubscriptionLike | string; userId?: string | null }
    | { kind: "fcm"; metadata?: Record<string, unknown>; token: string; userId?: string | null };

/** Filter narrowing which stored subscriptions a `list`/`broadcast` targets. */
export interface SubscriptionFilter {
    /**
     * Keyset pagination cursor: return only rows with `id` strictly GREATER
     * than this value, ordered ascending by `id`. `id` is a stable,
     * content-derived hash (see `webPushId`/`fcmId`), so ordering by it is
     * immune to concurrent inserts/deletes elsewhere in the table — a page
     * already walked never re-delivers or skips a row when another device
     * registers mid-broadcast (the reviewer-flagged "stable under concurrent
     * registers" property). `broadcastPage`/`broadcast` set this internally to
     * walk pages; a direct `list()` caller may also page through results with
     * it.
     *
     * OPTIONAL for a reason: `SubscriptionStore` is implementable outside this
     * package. An external store that does not support cursoring may ignore
     * `after` entirely and keep returning its (from-the-top) unpaged result —
     * `broadcastPage` defensively re-filters whatever the store returns down
     * to `id > after` itself, so a non-cursoring store can never cause a
     * double-send or an infinite page-walk (each page's result only ever
     * contains ids the previous page didn't already deliver), but it also
     * cannot deliver the FULL matched audience beyond whatever the store's own
     * (unpaged) response window happens to contain — implement `after`
     * (ordered ascending by `id`, exclusive) to get real, complete pagination
     * over a large audience.
     */
    after?: string;

    /** Restrict to a delivery kind. */
    kind?: SubscriptionKind;

    /**
     * Cap the number of rows returned (a `LIMIT`). Applied server-side by the
     * store, so a large audience never materializes wholesale in the isolate.
     * A non-positive/absent value means "no cap"; a fractional value is truncated.
     *
     * For `list`/admin reads this bounds the returned page as before. For
     * `broadcast`, this is now an OVERALL cap on the total number of
     * subscriptions reached across every internally-walked page (still
     * deliberately left unset by default — it must reach every matched
     * device); the PER-PAGE batch size is a separate, independent knob (see
     * `defineNotify`'s `broadcastPageSize`, default 250) so a caller
     * that sets `limit` to bound the audience doesn't also have to reason
     * about page sizing.
     *
     * The non-positive sentinel means something different at each layer: at
     * the STORE layer (`list`, and the `d1-store`/`memory-store` fetch-size
     * hint) a non-positive `limit` means "no cap" — fetch everything. At the
     * `broadcast`/`broadcastPage` layer, where `limit` is an AUDIENCE cap, a
     * non-positive value instead means "no deliveries" — `broadcast({ limit: 0
     * })` reaches nobody, not everybody. This asymmetry is deliberate: the two
     * layers answer different questions ("how many rows to fetch" vs. "how
     * many recipients to reach"), and unifying them would either break `list`
     * callers relying on "no cap" or reintroduce the over-delivery this
     * distinction fixes (see `broadcastPage`'s doc comment).
     */
    limit?: number;
    /** Restrict to a single owning user. */
    userId?: string | null;
}

/**
 * Persistence for device subscriptions. Implementations back `ctx.push`'s
 * lifecycle (register, list, prune). Ships with an in-memory store (tests/dev)
 * and a D1-backed store (durable, edge-safe).
 */
export interface SubscriptionStore {
    /**
     * Apply a whole broadcast page's delivery outcomes at once (best-effort):
     * `ok` ids are marked ok, `failed` ids marked failed with their error, `gone`
     * ids deleted when their registration revision is unchanged. Resolves the ids
     * actually removed. OPTIONAL — when absent, `broadcast` calls `markStatus` /
     * `deleteIfUnchanged` per id.
     */
    applyOutcomes?: (outcomes: SubscriptionOutcomes) => Promise<ReadonlyArray<string>>;

    /** Remove a subscription by id (idempotent). */
    delete: (id: string) => Promise<void>;

    /** Delete only while the stored row still has `revision`; false when a re-registration superseded it. */
    deleteIfUnchanged: (id: string, revision: number) => Promise<boolean>;

    /**
     * Remove a subscription by id ONLY if it is owned by `userId`, and report
     * whether it was.
     *
     * Separate from {@link SubscriptionStore.delete} because the caller-facing
     * `unregister` must not be a read followed by a write: between a `get` that
     * checks the owner and a `delete` that acts on it, a re-registration can
     * replace the row, so the check passes for one owner and the removal lands on
     * another's subscription.
     *
     * **The predicate and the removal must be ONE operation.** A store that
     * cannot do that atomically should say so in its own documentation rather
     * than implement this as a get-then-delete, which reintroduces the race this
     * method exists to remove. Both shipped stores manage it: the in-memory one
     * because a `Map` check-and-delete has no await between the two, and the D1
     * one with a single `DELETE … WHERE id = ? AND user_id = ? RETURNING id`.
     *
     * `userId` is `null` for an anonymous subscription, and matches only a row
     * that is itself unowned.
     * @param id The subscription id.
     * @param userId The owner the row must carry, or `null` for unowned.
     * @returns `true` when a row was removed.
     */
    deleteOwned: (id: string, userId: string | null) => Promise<boolean>;

    /** Read a subscription by id, or `undefined`. */
    get: (id: string) => Promise<StoredSubscription | undefined>;

    /**
     * List subscriptions, optionally filtered. When `filter.after` is set,
     * results are keyset-paginated: only rows with `id` strictly greater than
     * `filter.after` are returned, ordered ascending by `id`. Implementing
     * `after` is OPTIONAL (see {@link SubscriptionFilter.after}) — a store
     * that ignores it may keep returning its unpaged result.
     */
    list: (filter?: SubscriptionFilter) => Promise<StoredSubscription[]>;
    /** Record the latest delivery outcome for a subscription (best-effort). */
    markStatus: (id: string, status: SubscriptionStatus, error?: string) => Promise<void>;

    /**
     * Insert or update a subscription (upsert by id), refusing to move an
     * existing row to a DIFFERENT owner.
     *
     * The ownership predicate is the same one {@link SubscriptionStore.deleteOwned}
     * carries, and for the same reason: the id is derived from the endpoint or the
     * FCM token, so it is a **caller-controlled key**. An unguarded upsert let any
     * caller who could guess or observe another user's endpoint re-register it
     * under their own `userId` with keys of their choosing — the victim's device
     * then fails every send (an encryption failure is not a gone signal, so it is
     * never pruned either) and the attacker can `unregister` it as their own. The
     * `unregister` guard alone closed exactly half of that (CWE-639).
     *
     * A row with no owner is claimable (the device signed in), and a row the caller
     * already owns is theirs to refresh — that is the routine service-worker
     * re-registration. Anything else must REJECT (`FORBIDDEN`), not silently
     * no-op: unlike `unregister` there is nothing safe to return, since a caller
     * gets the stored record back and it would be someone else's delivery keys.
     * A shared device that legitimately changes hands is handled by its current
     * owner calling `unregister` first.
     *
     * **The predicate and the write must be ONE operation**, as for `deleteOwned`:
     * between a read that checks the owner and the write that acts on it, another
     * registration can replace the row. The D1 store puts the predicate in the
     * `ON CONFLICT … DO UPDATE`'s own `WHERE`; the in-memory one has no `await`
     * between the two.
     */
    put: (subscription: StoredSubscription) => Promise<StoredSubscription>;
}

/** Per-recipient status from a fan-out `broadcast`. */
export type BroadcastOutcomeStatus = SubscriptionStatus | "gone";

/** Per-recipient outcome from a fan-out `broadcast`. */
export interface BroadcastOutcome {
    /** Delivery error message when `status` is not `ok`. */
    error?: string;
    /** The subscription this outcome belongs to. */
    id: string;
    /** `expired` subscriptions were pruned from the store; `gone` hit a dead endpoint but a newer registration superseded it. */
    status: BroadcastOutcomeStatus;
}

/** Aggregate result of a `broadcast`. */
export interface BroadcastResult {
    /** Number of subscriptions that failed (non-gone). */
    failed: number;
    /** Per-subscription outcomes. */
    outcomes: BroadcastOutcome[];
    /** Number of pruned (gone/expired) subscriptions. */
    pruned: number;
    /** Number of subscriptions delivered successfully. */
    sent: number;
    /** Total subscriptions attempted. */
    total: number;
}

/**
 * Result of `broadcastPage` — one bounded page of a fan-out, plus the cursor
 * to fetch the next page. `nextCursor` is `undefined` when this was the last
 * page (or the store doesn't support cursoring — see
 * {@link SubscriptionFilter.after}'s documented unpaged fallback).
 */
export interface BroadcastPageResult {
    /** Cursor for the next page (pass as `filter.after`), or `undefined` when done. */
    nextCursor?: string;
    /** The delivery outcome for just this page. */
    result: BroadcastResult;
}

/**
 * The compact, stable delivery-status vocabulary emitted on notify observability
 * signals — the `status` dimension on the `notify.send` metric and the failure
 * log line. Modeled on Novu's execution status, but honest to edge push:
 *
 * - `accepted` — the provider took the message (a `Receipt.successful` send).
 * - `failed` — a provider error; the log line carries the `error` text.
 * - `gone` — the endpoint is unregistered (Web Push 404/410, FCM's `UNREGISTERED` for a dead token) and pruned; push-only.
 *
 * Web Push and FCM give no delivery/open receipts, so the vocabulary stops at the
 * send attempt: a `delivered`/`opened` status would be a lie for these channels.
 * The one place a later `seen`/`read` is real is the in-app inbox, where the
 * client posts a read receipt back — out of scope here.
 */
export type NotifyDeliveryStatus = "accepted" | "failed" | "gone";

/**
 * Why a send fanned out to nobody — the "sent 0 because…" signal (mirrors Novu's
 * pre-send `DetailEnum` reasons). Emitted as the `reason` dimension on a
 * `notify.skipped` metric so a no-op is visible in the Studio metric/trend view
 * instead of silent.
 *
 * - `no-subscriptions-matched` — the store held no device for the broadcast filter.
 * - `channel-not-configured` — the target channel was never wired in `defineNotify`.
 */
export type NotifySkipReason = "channel-not-configured" | "no-subscriptions-matched";

/**
 * The minimal structural slice of `ctx.log` the notify facade emits through — just
 * the `warn` severity it uses for a failed delivery. Structural (rather than a
 * dependency on `@lunora/server`'s `LunoraLogger`) so codegen passes the real
 * `ctx.log` and a test passes a spy — the D1-store `D1Like` pattern, applied to
 * observability.
 */
export interface NotifyLogger {
    warn: (message: string, fields?: Record<string, unknown>) => void;
}

/**
 * The minimal structural slice of `ctx.metrics` the notify facade emits through —
 * the `count` instrument backing the `notify.send` / `notify.skipped` series.
 * Structural for the same reason as {@link NotifyLogger}.
 */
export interface NotifyMetrics {
    count: (name: string, value?: number, attributes?: Record<string, unknown>) => void;
}

/**
 * The push sub-facade — spliced onto ctx as `ctx.push` (and reachable as
 * `ctx.notify.push`). Owns the device-subscription lifecycle plus targeted and
 * fan-out push delivery through the edge-safe Web Push / FCM providers.
 */
export interface LunoraPush {
    /**
     * Fan-out a push to every stored subscription matching `filter` (default: all).
     * Reuses the engine's retry/circuit-breaker middleware; prunes subscriptions
     * the push service reports as gone (Web Push 404/410, FCM's `UNREGISTERED` for a dead token). The `to`
     * target is derived from each subscription, so it is omitted from the payload.
     *
     * Internally walks the audience in bounded pages (via {@link LunoraPush.broadcastPage},
     * keyset-paginated on the subscription `id`) so the audience ROWS are never
     * materialized wholesale in the isolate — see `defineNotify`'s
     * `broadcastPageSize`. The returned `outcomes` ARE whole-audience, though: one
     * `{ id, status }` per recipient accumulates across every page, so this call is
     * bounded in rows held but not in outcomes reported. It also processes the WHOLE
     * matched audience in one request/queue message; use {@link LunoraPush.broadcastPage}
     * directly (as `runPushBroadcastPage` does) to bound a single queue message —
     * and its result — to one page.
     */
    broadcast: (payload: PushContent, filter?: SubscriptionFilter) => Promise<BroadcastResult>;

    /**
     * Fan-out a push to ONE bounded page of stored subscriptions matching
     * `filter` (page size: `defineNotify`'s `broadcastPageSize`, default
     * 250, capped by `filter.limit` when set). Same delivery semantics as
     * {@link LunoraPush.broadcast} (retry/circuit-breaker, gone-pruning) but
     * scoped to a single page; returns the page's own {@link BroadcastResult}
     * plus a `nextCursor` to fetch the next page (`undefined` when done).
     * Backs `runPushBroadcastPage` so one queue message does bounded work
     * regardless of audience size — most app code should call
     * {@link LunoraPush.broadcast} instead.
     */
    broadcastPage: (payload: PushContent, filter?: SubscriptionFilter) => Promise<BroadcastPageResult>;

    /**
     * List stored subscriptions (optionally filtered), with the delivery
     * **secrets** stripped — the Web Push `keys` (RFC 8291 `auth`/`p256dh`) and the
     * FCM `token`. Those, plus the endpoint, are enough to deliver arbitrary push to
     * a device, so no READ on this facade returns them; the raw rows are otherwise
     * reachable only through the internal `SubscriptionStore`.
     *
     * {@link LunoraPush.register} is the one exception, and deliberately so: it
     * echoes back the record the caller just supplied, so it discloses nothing
     * the caller did not already hold and never another device's row.
     */
    list: (filter?: SubscriptionFilter) => Promise<PushSubscriptionDevice[]>;

    /**
     * Register (upsert) a device subscription and return the stored record (the
     * caller's own row, secrets included).
     *
     * Owner-scoped, exactly as {@link LunoraPush.unregister} is: registering an
     * endpoint that is already another user's row is REFUSED (`FORBIDDEN`) rather
     * than re-owning it. Pass `ctx.auth?.userId` so the check has something to
     * separate; an app that registers every device anonymously gets no separation
     * from it (every row is unowned, and unowned rows stay claimable). A device
     * that legitimately changes hands — one browser profile, two accounts —
     * unregisters as its current owner first.
     */
    register: (input: RegisterInput) => Promise<StoredSubscription>;

    /** Send a push to a single stored subscription (by id or record); `to` is derived from it. */
    send: (target: StoredSubscription | string, payload: PushContent) => Promise<Receipt>;

    /**
     * Send one message to every device whose topics match an FCM condition, such as
     * `"'sports' in topics && 'news' in topics"`. Same contract as
     * {@link LunoraPush.sendToTopic}.
     */
    sendToCondition: (condition: string, payload: PushContent) => Promise<SuccessReceipt>;

    /**
     * Send one message to every device subscribed to an FCM topic. Topics have no
     * subscription rows, so there is no per-recipient receipt and no gone-pruning:
     * the result is a success receipt whose `messageId` is the FCM message name, and a failure throws. Requires `fcm` in
     * `defineNotify`; web push has no topics.
     */
    sendToTopic: (topic: string, payload: PushContent) => Promise<SuccessReceipt>;

    /**
     * Remove ONE of `owner`'s subscriptions by id (idempotent).
     *
     * `owner` is not optional, and the removal happens only when the stored row
     * carries that same owner. A subscription id is derived from the endpoint
     * (`webPushId`) or the FCM token, so it is a **caller-controlled key**: the
     * intended call is a mutation forwarding `subscribeToPush`'s
     * `replacedEndpoint` after a VAPID rotation, and nothing about that argument
     * proves the browser sending it ever held the subscription it names.
     * Deleting by id alone let any caller that could guess or observe another
     * user's endpoint silence that device's notifications (CWE-639).
     *
     * A row belonging to someone else is left alone SILENTLY rather than
     * refused, so the call cannot be used to probe which endpoints exist — the
     * same answer, and the same absence of a write, as an id that was never
     * registered.
     *
     * `{ userId: null }` (or `undefined`, which normalises to it) addresses the
     * anonymous rows — those registered with no `userId`. An app that registers
     * every device anonymously therefore gets no separation from this check;
     * pass `ctx.auth?.userId` and register with it to get any.
     */
    unregister: (id: string, owner: PushOwner) => Promise<void>;
}

/** Who a {@link LunoraPush.unregister} call is acting as. */
export interface PushOwner {
    /**
     * The authenticated caller (`ctx.auth?.userId`), or `null`/`undefined` for
     * an anonymous registration. Required — see {@link LunoraPush.unregister}.
     */
    userId: string | null | undefined;
}

/**
 * A push payload without its `to` target — the facade derives `to` from the
 * stored subscription. Its `ttl` / `urgency` override the channel defaults per
 * message on every push transport (Web Push, FCM, APNs, Expo).
 */
export type PushContent = Omit<PushPayload, "to"> & {
    /**
     * FCM per-platform overrides (`android`, `apns`, `webpush`, `fcm_options`),
     * forwarded to the message as sent. Applied over the common fields, so an
     * `android.notification.channel_id` here wins over anything derived from them.
     */
    fcmOverrides?: FcmPlatformConfig;
};

/**
 * The multi-channel notification facade — spliced onto ctx as `ctx.notify`.
 * `send` delivers a fully-specified multi-channel message through the engine;
 * `push` is the device-push sub-facade; `chat` / `inApp` / `webhook` are
 * single-channel convenience senders for the edge-safe channels.
 */
export interface LunoraNotify {
    /**
     * Post to a chat service (Slack, Teams, Discord, Telegram, Google Chat). `to` is the destination: a webhook
     * URL, a Telegram chat id, or a Slack channel id listed in `slack.channels`. A webhook URL may be a tenant's
     * own, so the destination guard applies to it (see {@link ChatConfig}).
     */
    chat: (payload: LunoraChatPayload) => Promise<DeliveryReceipt>;
    /** Deliver an in-app inbox notification. */
    inApp: (payload: InAppPayload) => Promise<DeliveryReceipt>;
    /** The device-push sub-facade (identical object to `ctx.push`). */
    push: LunoraPush;
    /** Deliver a multi-channel message (one payload per channel). */
    send: (message: NotificationMessage) => Promise<DeliveryReceipt[]>;
    /** Send an outbound webhook, signed when the payload carries a `secret`. The destination guard applies. */
    webhook: (payload: LunoraWebhookPayload) => Promise<DeliveryReceipt>;
}

/**
 * A send receipt. A failed one says why in `reason` when the failure came from a chat or webhook
 * destination (or the circuit shedding it): `gone` (HTTP 404/410: stop sending there), `rejected` (any other
 * 4xx, a redirect, or a destination the guard refused: fix the request or the configuration), `unavailable`
 * (5xx, 408, 429, a timeout, an open circuit: retry later). `errorMessages` stays the human text.
 */
export type DeliveryReceipt = Receipt & { reason?: DeliveryFailureReason };

/**
 * Resolves a channel provider factory from the Worker `env`. Receiving `env`
 * (rather than a constructed provider) lets a config read VAPID/FCM secrets and
 * bindings at request time. Return `undefined` to leave the channel unwired.
 */
export type WebPushConfigFactory = (env: NotifyEnv) => WebPushConfig | undefined;
export type FcmConfigFactory = (env: NotifyEnv) => FcmConfig | undefined;
export type ChatConfigFactory = (env: NotifyEnv) => ChatConfig | undefined;
export type WebhookConfigFactory = (env: NotifyEnv) => WebhookConfig | undefined;

/** Options accepted by `defineNotify`. */
export interface NotifyConfig {
    /**
     * Exact origins (`https://host[:port]`) a client-supplied Web Push `endpoint`
     * may register from. When set (non-empty), `register()` requires the endpoint's
     * origin to be one of these — the strongest anti-SSRF posture, and the way to
     * close DNS rebinding for a facade that accepts client-controlled endpoints.
     *
     * When unset, the default posture applies: an endpoint must be `https:` with a
     * host a STRING classifier does not flag as private / loopback / link-local.
     * That classifier does NOT resolve DNS, so a public hostname resolving to a
     * private/internal IP (e.g. `https://127.0.0.1.nip.io/…`) is NOT blocked by it
     * — `register()` also emits a one-shot dev warning in this case. Set this to the
     * push services your app actually uses (e.g. `["https://fcm.googleapis.com",
     * "https://updates.push.services.mozilla.com"]` — exact origins only, no
     * wildcards) to hard-pin the boundary and close DNS rebinding.
     */
    allowedPushOrigins?: string[];

    /**
     * Page size for `push.broadcast`'s internal keyset pagination over the
     * subscription store (default 250, minimum 1). Each page is fetched,
     * delivered, and counted before the next page's store round trip, so a huge
     * audience is never materialized wholesale in the isolate. Also the
     * per-message bound `push.broadcastPage` (and `runPushBroadcastPage`) uses.
     *
     * Declared here, and not only on `createNotify`'s third argument, because
     * this file is the only handle an app has: the sole production constructor is
     * codegen's fixed `createNotify(definition, env, { log, metrics })`, so a knob
     * that lives only on those options is unsettable by every Lunora app —
     * while {@link SubscriptionFilter.limit}'s own docs point at it as the way to
     * size pages.
     */
    broadcastPageSize?: number;

    /**
     * The chat services `ctx.notify.chat` can post to (Slack, Teams, Discord, Telegram, Google Chat), as an
     * object or an `(env) => config` function. Several can be wired at once; a send names one with `provider`.
     * Each may carry a default destination, and a send's own `to` (a tenant's webhook URL, a Telegram chat id, or
     * a Slack channel id listed in `slack.channels`) wins.
     * Every request goes through the destination guard: https only, no IP literals, the host resolved over
     * DoH and refused if any address is private, redirects not followed, a timeout and a body cap.
     */
    chat?: ChatConfig | ChatConfigFactory;

    /**
     * Max concurrent sends during a `push.broadcast` (default 10, minimum 1).
     * Same reasoning as {@link NotifyConfig.broadcastPageSize}: this is where an
     * app can reach it.
     */
    concurrency?: number;
    /** FCM (Firebase Cloud Messaging HTTP v1) config. Edge-safe — supply an OAuth2 token. */
    fcm?: FcmConfig | FcmConfigFactory;
    /** Optional in-app inbox provider factory. Edge-safe. */
    inApp?: (env: NotifyEnv) => unknown;

    /**
     * Builds the subscription store from `env` (usually a D1-backed store from a
     * binding). Defaults to a non-durable in-memory store with a dev warning.
     */
    store?: (env: NotifyEnv) => SubscriptionStore;

    /**
     * Outbound webhooks for `ctx.notify.webhook`, as an object or an `(env) => config` function. The same
     * destination guard as `chat` applies, a send carrying a `secret` is signed, and each destination has its
     * own circuit breaker.
     */
    webhook?: WebhookConfig | WebhookConfigFactory;
    /** Web Push (VAPID + RFC 8291) config. Fully edge-safe (Web Crypto only). */
    webPush?: WebPushConfig | WebPushConfigFactory;
}

/**
 * A branded {@link NotifyConfig} produced by `defineNotify`. This is the default
 * export of `lunora/notify.ts`; codegen imports it into the generated worker and
 * wires `ctx.notify` / `ctx.push` from it (mirroring `defineFlags` → `ctx.flags`).
 */
export interface NotifyDefinition extends NotifyConfig {
    /** Runtime brand used by `isNotifyDefinition` and codegen discovery. */
    readonly isLunoraNotify: true;
}

// Re-export the engine payload/config types an app touches when authoring
// `defineNotify` or a send, so consumers don't need a direct dependency on
// `@visulima/notification` just for typing.
export type { ChatPayload, InAppPayload, PushPayload, Receipt, WebhookPayload } from "@visulima/notification";

/** A push payload that may carry FCM per-platform overrides. The overrides reach only FCM targets. */
export type PushMessage = PushPayload & { fcmOverrides?: FcmPlatformConfig };

/** A multi-channel message whose `push` entry accepts `fcmOverrides`. */
export type NotificationMessage = Omit<ChannelNotificationMessage, "chat" | "push" | "webhook"> & {
    chat?: LunoraChatPayload;
    push?: PushMessage;
    webhook?: LunoraWebhookPayload;
};
export type { FcmConfig } from "@visulima/notification/providers/fcm";
export type { PushSubscriptionLike, WebPushConfig } from "@visulima/notification/providers/web-push";
