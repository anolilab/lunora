/**
 * The durable sync store seam.
 *
 * `PaymentStore` is the single interface the engine writes through. The in-memory implementation
 * here backs tests and local dev; a Durable-Object-backed implementation (SQLite + OCC) drops in
 * behind the same interface for production without touching call sites.
 */
import type { Customer, PaymentSession, ProviderId, Subscription, UsageEvent } from "./types";
import { usageFirstDueAt } from "./usage-due";

const customerKey = (provider: ProviderId, referenceId: string): string => `${provider}:${referenceId}`;

const recordKey = (provider: ProviderId, id: string): string => `${provider}:${id}`;

/** Applies a write to a revisioned row, returning whether it applied. An unguarded write always applies. */
const applyRevisioned = <T extends { readonly appliedEventIds?: ReadonlyArray<string>; readonly revision?: number }>(
    rows: Map<string, T>,
    key: string,
    record: T,
    guard: RevisionGuard | undefined,
    eventId?: string,
): boolean => {
    const currentRow = rows.get(key);
    const current = currentRow?.revision;

    if (guard !== undefined && current !== guard.ifRevision) {
        return false;
    }

    const appliedEventIds =
        eventId === undefined
            ? (record.appliedEventIds ?? currentRow?.appliedEventIds)
            : [...new Set([...(record.appliedEventIds ?? currentRow?.appliedEventIds ?? []), eventId])];

    rows.set(key, {
        ...record,
        ...(appliedEventIds === undefined ? {} : { appliedEventIds }),
        revision: (current ?? 0) + 1,
    });

    return true;
};

export type WebhookClaim = { status: "claimed"; token: string } | { status: "completed" } | { status: "processing" };

export interface PaymentStore {
    /**
     * Moves `referenceId`'s counter from `ifRevision` to the next value, in one atomic step, and says whether it did.
     * `false` means another writer moved it first, and nothing changed. A reference with no counter yet is at `0`.
     */
    bumpReferenceRevision: (referenceId: string, ifRevision: number) => Promise<boolean>;

    /** Claim a provider webhook event for processing, with a lease that survives a crashed handler. */
    claimWebhookEvent: (provider: ProviderId, eventId: string, type: string, now: number) => Promise<WebhookClaim>;
    /** Mark a previously claimed webhook event complete, only while the claim token still matches. */
    completeWebhookEvent: (provider: ProviderId, eventId: string, token: string) => Promise<void>;

    /**
     * Push a usage event's next forward retry out to `retryAt` (epoch ms), after a retry failed.
     * See `UsageEvent.reportRetryAt`.
     */
    deferUsageReport: (provider: ProviderId, idempotencyKey: string, retryAt: number) => Promise<void>;
    getCustomerByReference: (provider: ProviderId, referenceId: string) => Promise<Customer | undefined>;

    /** The `type` a claimed event id was recorded with (see {@link PaymentStore.markEventProcessed}), or `undefined` when unclaimed. */
    getEventClaim: (provider: ProviderId, eventId: string) => Promise<string | undefined>;

    getPaymentSession: (provider: ProviderId, id: string) => Promise<PaymentSession | undefined>;

    /** A payment session for `subscriptionId` that names an owner (non-blank `referenceId`), if any. */
    getPaymentSessionBySubscription: (provider: ProviderId, subscriptionId: string) => Promise<PaymentSession | undefined>;

    /**
     * The counter that orders access-granting writes for `referenceId`, `0` before the first. It exists because the store
     * has no write that spans two subscription rows: `singleSubscriptionPerReference` has to read a reference's other
     * rows and then write one, and two writers can both pass that read. See {@link PaymentStore.bumpReferenceRevision}.
     */
    getReferenceRevision: (referenceId: string) => Promise<number>;

    getSubscription: (provider: ProviderId, id: string) => Promise<Subscription | undefined>;

    listSubscriptionsByReference: (referenceId: string) => Promise<Subscription[]>;

    /**
     * Usage events that still owe an upstream forward and are due at `now`, earliest-due first (then oldest), at most `limit`.
     *
     * "Owes a forward" is narrower than `reportedToProvider === false`: only an
     * ADDITIVE event with a positive `quantity` qualifies. A `"set"` event's
     * upstream delta was measured against the period total at the moment it was
     * recorded and is not recoverable afterwards, and a non-positive quantity was
     * never sent, so neither is a retry candidate — returning them would make the
     * sweep re-send the same rows forever (or double-count on an additive meter).
     * An event whose `reportRetryAt` is later than `now` is skipped, so failing rows
     * cannot fill every batch, and a store with an index on that column should not
     * read them at all: the backlog of deferred rows grows while a reference has no
     * provider customer, and the sweep runs on every reconcile tick.
     *
     * Read by `reconcile` to retry a forward the provider rejected transiently;
     * without it a single 5xx loses that metered unit upstream for good, which for
     * a provider that owns entitlements under-bills and over-entitles the customer.
     */
    listUnreportedUsage: (provider: ProviderId, limit: number, now: number) => Promise<UsageEvent[]>;

    /**
     * Claims a provider event id for processing. Resolves `true` the first time an event is seen
     * and `false` for a duplicate — the inbound-idempotency primitive.
     *
     * `type` is recorded on the claim row so the `events` table is a readable audit log rather than
     * bare ids and timestamps: a real delivery passes its `WebhookActionType`, and the
     * internal claim markers (`sync.ts`'s orphan-retry bound, the refund holds) pass a
     * `marker.*` label so they are distinguishable from provider traffic in the studio.
     *
     * Two markers carry data in `type` and must outlive the checkout they belong to: the
     * checkout token `createCheckout` records for a request, and the reference that token was
     * minted for (see `./attribution`). A token is reused for 30 days, so a store that prunes
     * this table must keep a row for at least 30 days plus the longest a checkout stays open.
     */
    markEventProcessed: (provider: ProviderId, eventId: string, type: string) => Promise<boolean>;
    /** Flag a recorded usage event as forwarded to the provider's metering API. */
    markUsageReported: (provider: ProviderId, idempotencyKey: string) => Promise<void>;

    /**
     * Append a usage event. Resolves `true` when newly recorded and `false` when its
     * `idempotencyKey` was already seen — the exactly-once primitive behind `track`.
     */
    recordUsage: (event: UsageEvent) => Promise<boolean>;

    /**
     * Release a previously-claimed event id (see {@link PaymentStore.markEventProcessed}) so a
     * provider retry can re-process it. Called only when applying the claimed event *throws* (a
     * genuine store-write failure): the atomic insert-claim guards concurrent duplicates, but a
     * claim that outlives a failed apply would dedupe the retry and lose the effect — so the claim
     * is rolled back on failure. A no-op if the id was never claimed.
     *
     * With `ifType`, the claim is released only while it still carries that `type`: a marker whose
     * claim encodes its owner can then be released by that owner alone, never after someone else
     * re-claimed it.
     */
    releaseEvent: (provider: ProviderId, eventId: string, ifType?: string) => Promise<void>;

    /** Release a webhook claim after a failed apply, only while the claim token still matches. */
    releaseWebhookEvent: (provider: ProviderId, eventId: string, token: string) => Promise<void>;

    /**
     * The period total for a `(referenceId, featureId)` pair since `since` (epoch ms).
     *
     * NOT a plain sum: events are folded in `createdAt` order (ties broken by
     * `idempotencyKey`, so every store agrees on the same order for events stamped
     * in the same millisecond). An `"add"` event increments the running total; a
     * `"set"` event RESETS it to that event's `quantity`, discarding everything
     * earlier in the period. Use {@link foldUsage} so the two implementations
     * cannot drift.
     *
     * This fold is what lets `track({ mode: "set" })` be append-only. Reconciling by
     * writing `target - current` instead would be a read-modify-write across two
     * un-transacted store calls: two interleaved `set`s would both read the same
     * total, both append a delta, and leave the period over- or under-counted —
     * inflating `balance = limit - used`. Here a concurrent pair simply resolves
     * last-writer-wins, and a replayed `set` is idempotent by construction.
     */
    sumUsage: (referenceId: string, featureId: string, since: number) => Promise<number>;

    /** Period usage totals for many features in one read — the batch form of {@link PaymentStore.sumUsage}. */
    sumUsageByFeature: (referenceId: string, featureIds: ReadonlyArray<string>, since: number) => Promise<ReadonlyMap<string, number>>;
    upsertCustomer: (customer: Customer) => Promise<void>;

    /**
     * Writes a session. With a `guard` the write applies only while the stored revision still equals
     * `guard.ifRevision`; the result says whether it did. Without one it always applies.
     */
    upsertPaymentSession: (session: PaymentSession, guard?: RevisionGuard, eventId?: string) => Promise<boolean>;
    upsertSubscription: (subscription: Subscription, guard?: RevisionGuard, eventId?: string) => Promise<boolean>;
}

/** The revision a guarded write expects to find. `undefined` matches a row with no revision yet, which includes a row that does not exist. */
export interface RevisionGuard {
    readonly ifRevision: number | undefined;
}

/**
 * Fold usage events into a period total: `"add"` increments, `"set"` resets to its
 * own `quantity` and discards everything before it.
 *
 * Sorting is part of the contract, not an optimisation — `createdAt` first, then
 * `idempotencyKey` as a deterministic tiebreak so two events stamped in the same
 * millisecond fold identically in every store and on every replay. Callers pass
 * only the events already filtered to the `(referenceId, featureId, >= since)`
 * window.
 *
 * Exported so {@link MemoryPaymentStore} and the database-backed store share ONE
 * definition: a divergence between them would show up as a metered limit that
 * enforces differently in tests than in production.
 */
export const foldUsage = (events: ReadonlyArray<Pick<UsageEvent, "createdAt" | "idempotencyKey" | "mode" | "quantity">>): number => {
    const ordered = events.toSorted((a, b) => a.createdAt - b.createdAt || a.idempotencyKey.localeCompare(b.idempotencyKey));
    let total = 0;

    for (const event of ordered) {
        total = event.mode === "set" ? event.quantity : total + event.quantity;
    }

    return total;
};

/**
 * The owner a row keeps: the stored `referenceId` wins unless it is blank. Owner attribution comes
 * from checkout metadata the provider does not always echo, so an incoming value only fills a gap.
 */
export const ownerOf = (stored: string | undefined, incoming: string | undefined): string => (stored?.trim() ? stored : (incoming ?? ""));

/**
 * Overlay the provider's view of a subscription on the stored row: provider truth for the
 * lifecycle, the store for owner, `createdAt` and `lastEventAt` (a status read is not an event).
 * A status read never names an owner, not even for a blank row: its metadata may be one a buyer
 * wrote on a hosted link, and only a webhook carrying the checkout's token can show otherwise
 * (see `./attribution`).
 */
export const overlayProviderSubscription = (existing: Subscription | undefined, current: Subscription): Subscription => {
    return {
        ...current,
        createdAt: existing?.createdAt ?? current.createdAt,
        lastEventAt: existing?.lastEventAt,
        referenceId: existing?.referenceId ?? "",
    };
};

/**
 * In-memory {@link PaymentStore} for tests and local development. Not durable.
 */
export class MemoryPaymentStore implements PaymentStore {
    private readonly customers = new Map<string, Customer>();

    private readonly webhookClaims = new Map<string, { completedAt?: number; processedAt: number; token?: string; type: string }>();

    private readonly referenceRevisions = new Map<string, number>();

    private readonly sessions = new Map<string, PaymentSession>();

    private readonly subscriptions = new Map<string, Subscription>();

    private readonly usageEvents = new Map<string, UsageEvent>();

    public getCustomerByReference(provider: ProviderId, referenceId: string): Promise<Customer | undefined> {
        return Promise.resolve(this.customers.get(customerKey(provider, referenceId)));
    }

    public getPaymentSession(provider: ProviderId, id: string): Promise<PaymentSession | undefined> {
        return Promise.resolve(this.sessions.get(recordKey(provider, id)));
    }

    public getPaymentSessionBySubscription(provider: ProviderId, subscriptionId: string): Promise<PaymentSession | undefined> {
        return Promise.resolve(
            [...this.sessions.values()].find(
                (session) => session.provider === provider && session.subscriptionId === subscriptionId && session.referenceId.trim() !== "",
            ),
        );
    }

    public getSubscription(provider: ProviderId, id: string): Promise<Subscription | undefined> {
        return Promise.resolve(this.subscriptions.get(recordKey(provider, id)));
    }

    public listSubscriptionsByReference(referenceId: string): Promise<Subscription[]> {
        return Promise.resolve([...this.subscriptions.values()].filter((subscription) => subscription.referenceId === referenceId));
    }

    public listUnreportedUsage(provider: ProviderId, limit: number, now: number): Promise<UsageEvent[]> {
        const dueAt = (event: UsageEvent): number => event.reportRetryAt ?? usageFirstDueAt(event);
        const pending = [...this.usageEvents.values()]
            .filter((event) => event.provider === provider && !event.reportedToProvider && event.mode !== "set" && event.quantity > 0 && dueAt(event) <= now)
            .toSorted((a, b) => dueAt(a) - dueAt(b) || a.createdAt - b.createdAt || a.idempotencyKey.localeCompare(b.idempotencyKey));

        return Promise.resolve(pending.slice(0, Math.max(0, limit)));
    }

    public getReferenceRevision(referenceId: string): Promise<number> {
        return Promise.resolve(this.referenceRevisions.get(referenceId) ?? 0);
    }

    public bumpReferenceRevision(referenceId: string, ifRevision: number): Promise<boolean> {
        const current = this.referenceRevisions.get(referenceId) ?? 0;

        if (current !== ifRevision) {
            return Promise.resolve(false);
        }

        this.referenceRevisions.set(referenceId, current + 1);

        return Promise.resolve(true);
    }

    public claimWebhookEvent(provider: ProviderId, eventId: string, type: string, now: number, leaseMs: number = 5 * 60 * 1000): Promise<WebhookClaim> {
        const key = recordKey(provider, eventId);
        const existing = this.webhookClaims.get(key);

        if (existing?.completedAt !== undefined) {
            return Promise.resolve({ status: "completed" as const });
        }

        if (existing?.token !== undefined && existing.processedAt + leaseMs > now) {
            return Promise.resolve({ status: "processing" as const });
        }

        const token = crypto.randomUUID();

        this.webhookClaims.set(key, { processedAt: now, token, type });

        return Promise.resolve({ status: "claimed" as const, token });
    }

    public completeWebhookEvent(provider: ProviderId, eventId: string, token: string): Promise<void> {
        const key = recordKey(provider, eventId);
        const existing = this.webhookClaims.get(key);

        if (existing?.token === token) {
            existing.completedAt = Date.now();
        }

        return Promise.resolve();
    }

    public releaseWebhookEvent(provider: ProviderId, eventId: string, token: string): Promise<void> {
        const key = recordKey(provider, eventId);
        const existing = this.webhookClaims.get(key);

        if (existing?.token === token) {
            this.webhookClaims.delete(key);
        }

        return Promise.resolve();
    }

    public markEventProcessed(provider: ProviderId, eventId: string, type: string): Promise<boolean> {
        const key = recordKey(provider, eventId);

        if (this.webhookClaims.has(key)) {
            return Promise.resolve(false);
        }

        this.webhookClaims.set(key, { completedAt: 0, processedAt: 0, type });

        return Promise.resolve(true);
    }

    public releaseEvent(provider: ProviderId, eventId: string, ifType?: string): Promise<void> {
        const key = recordKey(provider, eventId);
        const existing = this.webhookClaims.get(key);

        if (ifType === undefined || existing?.type === ifType) {
            this.webhookClaims.delete(key);
        }

        return Promise.resolve();
    }

    public getEventClaim(provider: ProviderId, eventId: string): Promise<string | undefined> {
        return Promise.resolve(this.webhookClaims.get(recordKey(provider, eventId))?.type);
    }

    public deferUsageReport(provider: ProviderId, idempotencyKey: string, retryAt: number): Promise<void> {
        const key = recordKey(provider, idempotencyKey);
        const existing = this.usageEvents.get(key);

        if (existing) {
            this.usageEvents.set(key, { ...existing, reportRetryAt: retryAt });
        }

        return Promise.resolve();
    }

    public markUsageReported(provider: ProviderId, idempotencyKey: string): Promise<void> {
        const key = recordKey(provider, idempotencyKey);
        const existing = this.usageEvents.get(key);

        if (existing) {
            this.usageEvents.set(key, { ...existing, reportedToProvider: true });
        }

        return Promise.resolve();
    }

    public recordUsage(event: UsageEvent): Promise<boolean> {
        const key = recordKey(event.provider, event.idempotencyKey);

        if (this.usageEvents.has(key)) {
            return Promise.resolve(false);
        }

        this.usageEvents.set(key, event);

        return Promise.resolve(true);
    }

    public sumUsage(referenceId: string, featureId: string, since: number): Promise<number> {
        const window: UsageEvent[] = [];

        for (const event of this.usageEvents.values()) {
            if (event.referenceId === referenceId && event.featureId === featureId && event.createdAt >= since) {
                window.push(event);
            }
        }

        return Promise.resolve(foldUsage(window));
    }

    public sumUsageByFeature(referenceId: string, featureIds: ReadonlyArray<string>, since: number): Promise<ReadonlyMap<string, number>> {
        const buckets = new Map<string, UsageEvent[]>(featureIds.map((featureId) => [featureId, []]));

        for (const event of this.usageEvents.values()) {
            if (event.referenceId === referenceId && event.createdAt >= since) {
                buckets.get(event.featureId)?.push(event);
            }
        }

        return Promise.resolve(new Map([...buckets].map(([featureId, window]) => [featureId, foldUsage(window)])));
    }

    public upsertCustomer(customer: Customer): Promise<void> {
        this.customers.set(customerKey(customer.provider, customer.referenceId), customer);

        return Promise.resolve();
    }

    public upsertPaymentSession(session: PaymentSession, guard?: RevisionGuard, eventId?: string): Promise<boolean> {
        const key = recordKey(session.provider, session.id);
        // As the database store patches (it omits an empty list): a write that omits the list, or carries an empty one,
        // keeps the stored one, so it cannot clear it.
        const bookedRefunds = session.bookedRefunds?.length ? session.bookedRefunds : this.sessions.get(key)?.bookedRefunds;

        return Promise.resolve(applyRevisioned(this.sessions, key, bookedRefunds === undefined ? session : { ...session, bookedRefunds }, guard, eventId));
    }

    public upsertSubscription(subscription: Subscription, guard?: RevisionGuard, eventId?: string): Promise<boolean> {
        return Promise.resolve(applyRevisioned(this.subscriptions, recordKey(subscription.provider, subscription.id), subscription, guard, eventId));
    }
}
