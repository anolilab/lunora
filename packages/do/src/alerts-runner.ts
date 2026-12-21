/**
 * The alert-rules alarm tier of `ShardDO`: when rules are evaluated, what wakes the shard for it, and how
 * a firing reaches `ctx.notify`.
 *
 * `@lunora/observability` owns the rules, the evaluator and the delivery outbox; this module owns the
 * schedule. The tier is armed by activity: a call entering the metric buffer, a metric flush or a persisted
 * container error marks the shard dirty and arms the shared poll alarm one metric bucket out (see
 * {@link AlertsRunner.markActive}), and the tick that wakes evaluates and delivers. An idle shard (nothing
 * dirty, nothing queued) answers `undefined`, so it arms nothing and runs no SQL. A rule that is still
 * breached once traffic stops stays `firing` until the next tick that activity arms; that tick is also
 * what observes the clear.
 *
 * Reaches the shard only through {@link AlertsRunnerHost}, so it is exercised without a Durable Object.
 */
import type { AlertChannel, AlertChatProvider, AlertFiring, AlertFiringChannel, AlertRule, AlertsDefinition, AlertSendOutcome } from "@lunora/observability";
import {
    ALERT_UNDELIVERABLE,
    closeRemovedAlertRules,
    deliverPendingAlerts,
    evaluateAlerts,
    nextAlertDeliveryAt,
    registerAlertRules,
} from "@lunora/observability";
import type { SqlExec } from "@lunora/shard-engine";

import { fnv1a64Hex } from "../../../shared/fnv1a";

/** How long after activity the tier evaluates: one metric bucket, so each tick sees a whole new minute of data. */
const ALERTS_TICK_INTERVAL_MS = 60_000;

/**
 * Longest the delivery step may hold one alarm tick. The tier runs last on the shared alarm, which is only
 * re-armed once it returns, so a slow sink delays every other tier (the 2 s global-shape poll, the TTL sweep,
 * the schedule outbox) by up to this: two sends that both hang, where the unbounded tick could take the alarm for
 * a minute and a half (20 rows, two channels, 5 s each). Rows not started when it runs out stay due and the alarm
 * is re-armed for them at once. A row starts only while a whole {@link ALERTS_SEND_TIMEOUT_MS} still fits, so
 * the budget is also the worst case.
 */
const ALERTS_DELIVERY_BUDGET_MS = 10_000;

/**
 * Longest one send may take before it counts as a failed attempt (retried with the outbox backoff). It matches
 * the notify layer's default request timeout: a shorter one would cut off a sink that answers in 3 to 5 s, which
 * notify accepts, and that alert would then be sent again by the retry. Its job is to bound a sink when the app
 * has raised that timeout. A send that runs out of it has its request aborted, so a sink still working on it
 * is not handed the alert a second time by the retry; one that had already received it can still deliver both.
 */
const ALERTS_SEND_TIMEOUT_MS = 5000;

/**
 * Longest chat message text, in UTF-16 units. Discord refuses a `content` over 2000 characters and Telegram a `text` over 4096; an
 * `issue` firing carries the error's whole sample message (stored up to 4096), so one long message would be refused on every
 * attempt, park, and never fire again. Under the smaller limit, with room for the headline's own markers.
 */
const ALERTS_CHAT_TEXT_MAX = 1900;

/** `text` cut to {@link ALERTS_CHAT_TEXT_MAX}, ending in an ellipsis, never between the halves of a surrogate pair. */
const clipChatText = (text: string): string => {
    if (text.length <= ALERTS_CHAT_TEXT_MAX) {
        return text;
    }

    const kept = text.slice(0, ALERTS_CHAT_TEXT_MAX - 1);
    const last = kept.codePointAt(kept.length - 1) ?? 0;

    return `${last >= 0xd8_00 && last <= 0xdb_ff ? kept.slice(0, -1) : kept}…`;
};

/** The receipt shape of `ctx.notify.chat` / `.webhook`: a send that did not throw may still have failed. */
interface AlertNotifyReceipt {
    errorMessages?: string[];
    successful: boolean;
}

/** The slice of `ctx.notify` the tier sends through. */
interface AlertNotifyLike {
    chat: (payload: { plainText?: boolean; provider?: AlertChatProvider; signal?: AbortSignal; text: string; to?: string }) => Promise<AlertNotifyReceipt>;
    webhook: (payload: {
        body: unknown;
        headers?: Record<string, string>;
        method?: string;
        omitDefaultHeaders?: boolean;
        signal?: AbortSignal;
        url?: string;
    }) => Promise<AlertNotifyReceipt>;
}

/** What the tier needs of the shard. Thunks, because the instance is built as a field initializer. */
interface AlertsRunnerHost {
    /** Whether this shard runs background tiers at all (a replica or a mirror does not). */
    active: () => boolean;
    /** Arm the shared poll alarm to wake at `atMs`. */
    armAt: (atMs: number) => Promise<void>;
    /** An evaluation or a delivery attempt changed what Studio shows, so a live subscription should re-read. */
    changed: () => void;
    /** The app's declared rules and channels, or `undefined` when it declares none. */
    definition: () => AlertsDefinition | undefined;
    /** Write the buffered metrics and request log, so the evaluator reads current rows. */
    flush: () => void;
    notify: () => AlertNotifyLike | undefined;
    now: () => number;
    shardKey: () => string;
    sql: () => SqlExec;
    /** Run `onTimeout` after `ms`; the returned function cancels it. The runner never sleeps, so tests drive this by hand. */
    startTimer: (ms: number, onTimeout: () => void) => () => void;
}

/**
 * Settle with the work `start` begins, or reject once `ms` have passed and abort the signal it was given: a request left
 * running could land after the retry has sent the alert again, and a chat sink has no idempotency key to tell the two
 * apart. Work that ignores the abort runs on; its late failure is no one's to report.
 */
const withTimeout = async <Result>(host: AlertsRunnerHost, start: (signal: AbortSignal) => Promise<Result>, ms: number, what: string): Promise<Result> => {
    // One per send: aborting it cancels only the request that ran out of time, never a sibling channel's.
    const cancel = new AbortController();
    const work = start(cancel.signal);
    let stopTimer: () => void = () => {};
    const timedOut = new Promise<never>((_resolve, reject) => {
        stopTimer = host.startTimer(ms, () => {
            cancel.abort();
            reject(new Error(`${what} timed out after ${String(ms)} ms`));
        });
    });

    work.catch(() => {});

    try {
        return await Promise.race([work, timedOut]);
    } finally {
        stopTimer();
    }
};

/** With the `u` flag a surrogate pair is one astral code point, so only an unpaired surrogate matches. */
const LONE_SURROGATE = /(\p{Surrogate})/u;

/**
 * A part, percent-encoded: a rule name or subject can hold characters a header value cannot (anything above U+00FF
 * throws), and `:` stays the separator. A lone surrogate is a valid string that `encodeURIComponent` refuses; it becomes
 * `%uXXXX` (its code unit) rather than U+FFFD, so it stays distinct from a name that really holds U+FFFD, and `%` itself
 * is always `%25`, so the escape cannot be forged.
 */
const encodePart = (part: string): string =>
    part
        .split(LONE_SURROGATE)
        .map((piece, index) => (index % 2 === 1 ? `%u${(piece.codePointAt(0) ?? 0).toString(16).toUpperCase()}` : encodeURIComponent(piece)))
        .join("");

const keyFor = (shard: string, firing: AlertFiring, channel: string): string =>
    [shard, firing.ruleName, firing.subject, String(firing.firedAt), channel].map((part) => encodePart(part)).join(":");

/** Where a channel points, as a digest: stored beside the firing it was chosen for without putting a url or a recipient in the outbox. */
const fingerprintOf = (channel: AlertChannel): string =>
    fnv1a64Hex(channel.kind === "chat" ? JSON.stringify([channel.provider, channel.to]) : JSON.stringify([channel.url]));

/** The firing as a recipient sees it: the route is this shard's bookkeeping, and names the channels beside the recipient's own. */
const withoutRoute = (firing: AlertFiring): Omit<AlertFiring, "channels"> =>
    Object.fromEntries(Object.entries(firing).filter(([key]) => key !== "channels")) as Omit<AlertFiring, "channels">;

/** One send through a channel; a refused receipt becomes a thrown error so the outbox retries it. Only a webhook carries the key, so only it computes one. */
const sendThrough = async (
    notify: AlertNotifyLike,
    channel: AlertChannel,
    firing: AlertFiring,
    channelName: string,
    shard: string,
    signal: AbortSignal,
): Promise<void> => {
    const receipt =
        channel.kind === "chat"
            ? await notify.chat({
                  // Alert text is written by the framework from error messages: never let a service parse it as markup.
                  plainText: true,
                  signal,
                  text: clipChatText(`[${firing.severity}] ${firing.title}\n${firing.detail}`),
                  ...(channel.provider === undefined ? {} : { provider: channel.provider }),
                  ...(channel.to === undefined ? {} : { to: channel.to }),
              })
            : await notify.webhook({
                  body: { ...withoutRoute(firing), shard },
                  headers: { "idempotency-key": keyFor(shard, firing, channelName) },
                  // The firing is the body: a notify default of GET or HEAD would drop it and still answer success.
                  method: "POST",
                  signal,
                  // The notify config's default headers are the credentials for its own default destination. A url the alert
                  // declares is a different recipient, so it gets only what the alert itself sets.
                  ...(channel.url === undefined ? {} : { omitDefaultHeaders: true, url: channel.url }),
              });

    if (!receipt.successful) {
        const reason = receipt.errorMessages?.join("; ");

        throw new Error(reason === undefined || reason === "" ? "the send was not accepted" : reason);
    }
};

class AlertsRunner {
    private readonly host: AlertsRunnerHost;

    /** Activity since the last tick. In memory: after an eviction the first tick evaluates once regardless. */
    private dirty = false;

    /** The evaluation wake this runner armed and has not yet been woken by, so a burst of flushes arms one alarm. */
    private armedAt: number | undefined;

    /** Earliest time an outbox row is due. `undefined` is idle. Read from storage once, then kept by this runner, the only writer. */
    private nextDeliveryAt: number | undefined;

    /**
     * An evaluation is owed whatever the activity: this instance has not ticked yet (the dirty flag does not survive an
     * eviction), or the last evaluation failed, or a storage fault left what it queued unread. Cleared by a successful
     * evaluation. `dirty` is only the record of activity, which waits for its armed wake.
     */
    private evaluationOwed = true;

    /** When the start-up registration was first attempted, while it has not succeeded. In memory: lost with an eviction, which registers afresh. */
    private registrationOwedFrom: number | undefined;

    private ticking = false;

    public constructor(host: AlertsRunnerHost) {
        this.host = host;
    }

    /**
     * Close what belongs to rules the app no longer declares, then record when each `issue` rule came to
     * exist on this shard. Runs at shard start, before the first dispatch is served: taken later, a
     * fresh shard's very first error would already be logged and be swallowed as backlog. A failed attempt
     * is owed again, and the next evaluation runs it first. The rules of an instance never change, so
     * closing here is closing before the next evaluation.
     */
    public register(): void {
        if (!this.host.active()) {
            return;
        }

        // A failed attempt is owed again by the next tick, which must record the start it was meant to: a baseline taken
        // at the retry would swallow, as backlog, every error logged in between.
        const startedAt = this.registrationOwedFrom ?? this.host.now();

        try {
            this.registerAt(startedAt);
        } catch (error) {
            this.registrationOwedFrom = startedAt;

            throw error;
        }

        this.registrationOwedFrom = undefined;
    }

    /**
     * Rows were put back in the outbox from outside a tick (an operator requeued parked ones). The next-due
     * time is kept in memory, so without this an idle shard would never wake for them. A no-op with no rules.
     */
    public outboxChanged(): void {
        if (this.rules().length === 0) {
            return;
        }

        this.nextDeliveryAt = nextAlertDeliveryAt(this.host.sql());

        if (this.nextDeliveryAt !== undefined) {
            // Not `armedAt`: that is the evaluation wake, and these rows owe only a retry.
            this.host.armAt(Math.max(this.nextDeliveryAt, this.host.now())).catch(() => {
                // The next activity re-arms the alarm.
            });
        }
    }

    /**
     * Activity landed (a metric flush, a persisted error). Marks the shard dirty and arms one evaluation
     * a bucket out, or half a latency window out when that is shorter; a no-op with no
     * rules, so a shard without alerts pays nothing. Never throws: it runs on the dispatch path.
     */
    public markActive(): void {
        if (this.rules().length === 0) {
            return;
        }

        this.dirty = true;

        const now = this.host.now();
        const delay = this.evaluationDelay();

        // A wake a full interval overdue was lost (the host swallows a failed arm and answers as if it had armed), so it no longer counts as armed.
        if (this.ticking || (this.armedAt !== undefined && this.armedAt + delay > now)) {
            return;
        }

        const target = now + delay;

        this.armedAt = target;
        this.host.armAt(target).catch(() => {
            // A host that reports a failed arm by rejecting, as ShardDO's does: forget the arm so the next activity tries again. A
            // host that swallows the failure instead is what the overdue rule above covers.
            this.armedAt = undefined;
        });
    }

    /**
     * One alarm tick. Evaluates when activity marked the shard dirty and its armed wake has come (or on
     * this instance's first tick, since the dirty flag does not survive an eviction), then delivers what
     * is due. The shared alarm also fires for other tiers, and those wakes do none of this.
     * @returns when the tier next needs a wake, or `undefined` when idle
     */
    public async poll(): Promise<number | undefined> {
        const rules = this.rules();

        if (rules.length === 0) {
            return undefined;
        }

        // A wake that lands while a tick still awaits its sends would select the same outbox rows and send them twice.
        // The tick in flight re-arms the alarm from its own answer when it ends.
        if (this.ticking) {
            return undefined;
        }

        const now = this.host.now();
        const evaluationDue = this.evaluationOwed || (this.dirty && (this.armedAt === undefined || this.armedAt <= now));
        const deliveryDue = this.nextDeliveryAt !== undefined && this.nextDeliveryAt <= now;

        if (!evaluationDue && !deliveryDue) {
            return this.wakeAt();
        }

        this.ticking = true;

        let evaluationFailure: { error: unknown } | undefined;

        try {
            const sql = this.host.sql();

            if (evaluationDue) {
                this.armedAt = undefined;
                // Flushing marks the shard active; this tick is the answer to that, so it is cleared after.
                this.host.flush();
                this.dirty = false;

                try {
                    this.evaluate(sql, rules, now);
                } catch (error) {
                    // Held, not thrown: what the outbox already owes does not depend on a fresh evaluation succeeding. The host
                    // retries a throwing tier on its own schedule, and that retry finds the evaluation owed below.
                    evaluationFailure = { error };
                }
            }

            // Counted from the start of the tick, so evaluation spends from the same budget as the sends.
            const deadline = now + ALERTS_DELIVERY_BUDGET_MS;
            const report = await deliverPendingAlerts(
                sql,
                async (firing) => this.send(firing),
                now,
                // A row starts only while a whole send timeout still fits, so no send is ever cut short by the tick's end.
                () => this.host.now() + ALERTS_SEND_TIMEOUT_MS <= deadline,
            );

            if (report.delivered + report.failed + report.undeliverable > 0) {
                this.host.changed();
            }

            this.nextDeliveryAt = nextAlertDeliveryAt(sql);
            this.evaluationOwed = evaluationFailure !== undefined;
        } catch (error) {
            // A storage fault past the evaluation leaves `nextDeliveryAt` and `dirty` describing a world that no longer
            // holds: the firing the evaluation just queued is owed, yet neither says so. Forget the idle memo so the host's
            // retry wake evaluates and reads the outbox again instead of finding nothing due.
            this.evaluationOwed = true;

            throw error;
        } finally {
            this.ticking = false;
        }

        if (evaluationFailure !== undefined) {
            throw evaluationFailure.error;
        }

        // Activity that landed while this tick awaited its sends is owed its own evaluation.
        if (this.dirty && this.armedAt === undefined) {
            this.armedAt = this.host.now() + this.evaluationDelay();
        }

        return this.wakeAt();
    }

    private registerAt(startedAt: number): void {
        const rules = this.host.definition()?.rules ?? [];

        // Before the baselines below: a rule removed in a deploy is closed here, so no evaluation ever sees it. Runs with
        // no rules too (the last one was removed), where it reads once and writes nothing unless alert tables exist.
        if (closeRemovedAlertRules(this.host.sql(), rules, startedAt) > 0) {
            this.host.changed();
        }

        if (rules.length === 0) {
            return;
        }

        registerAlertRules(this.host.sql(), rules, startedAt);

        // A cold start owes the retries an eviction interrupted: nothing else would wake the shard for them.
        this.outboxChanged();
    }

    /** Evaluate every rule, and tell a live reader when that changed an incident, a firing being only one way it can. */
    private evaluate(sql: SqlExec, rules: ReadonlyArray<AlertRule>, now: number): void {
        // Never with the registration owed: an `issue` rule unrecorded at evaluation is baselined at that moment, and a
        // later registration cannot move it back.
        if (this.registrationOwedFrom !== undefined) {
            this.register();
        }

        // An incident that cleared fires nothing, yet the Alerts view still shows it as firing: the evaluation says so itself.
        if (evaluateAlerts(sql, rules, now, (rule) => this.routeOf(rule)).changed) {
            this.host.changed();
        }
    }

    /**
     * How long after activity to evaluate. A bucket, so each tick sees a whole new minute; but never past
     * half of a latency window, which counts the call samples that arrived with the activity that armed
     * it and would otherwise age out of a minimum-length window before the tick ran.
     */
    private evaluationDelay(): number {
        let delay = ALERTS_TICK_INTERVAL_MS;

        for (const rule of this.rules()) {
            if (rule.kind === "latencyP95") {
                delay = Math.min(delay, rule.windowMs / 2);
            }
        }

        return delay;
    }

    /** The channels a rule's firing goes to under the declaration as it stands: the rule's own, or every declared one. */
    private routeOf(rule: AlertRule): AlertFiringChannel[] {
        const channels = this.host.definition()?.channels ?? {};

        return (rule.channels ?? Object.keys(channels)).flatMap((name) => {
            const channel = channels[name];

            return channel === undefined ? [] : [{ fingerprint: fingerprintOf(channel), kind: channel.kind, name }];
        });
    }

    private rules(): ReadonlyArray<AlertRule> {
        return this.host.active() ? (this.host.definition()?.rules ?? []) : [];
    }

    /** The earliest of the evaluation this runner armed and the next outbox row, or `undefined` when idle. */
    private wakeAt(): number | undefined {
        const evaluation = this.dirty ? this.armedAt : undefined;

        if (evaluation === undefined || this.nextDeliveryAt === undefined) {
            return evaluation ?? this.nextDeliveryAt;
        }

        return Math.min(evaluation, this.nextDeliveryAt);
    }

    /**
     * Send one firing to its rule's channels, in parallel: each channel is a different sink, and the row then
     * ends within one {@link ALERTS_SEND_TIMEOUT_MS} however many channels it has, which is what keeps the tick
     * inside its budget. Throws when any channel did not take it, which is what makes the outbox retry; the retry
     * re-sends to every channel of the firing's stored route, so delivery is at-least-once and the webhook carries an
     * `idempotency-key`. A firing with no channel left to send to (every stored one was removed or repointed, or the rule
     * routes to none) is answered {@link ALERT_UNDELIVERABLE}, which the outbox records as such rather than as delivered. A
     * firing whose rule is gone is normally closed when the shard starts; one that gets here anyway is not
     * sent, and fails until the next start closes it.
     */
    private async send(firing: AlertFiring): Promise<AlertSendOutcome> {
        const definition = this.host.definition();
        const rule = definition?.rules.find((candidate) => candidate.name === firing.ruleName);

        if (definition === undefined || rule === undefined) {
            throw new Error("its rule is no longer declared");
        }

        const channels = definition.channels ?? {};
        // The channels the firing was queued for, not whatever the declaration lists now: a channel added since must not
        // receive an incident it was never configured for. One removed or repointed since (same name, other destination)
        // no longer is the recipient that was chosen, and is skipped.
        const targets = (firing.channels ?? this.routeOf(rule)).flatMap(({ fingerprint, name }) => {
            const channel = channels[name];

            return channel !== undefined && fingerprintOf(channel) === fingerprint ? [{ channel, name }] : [];
        });

        // Before the notify module is needed: with nobody to send to, a missing module is not what stops this firing.
        if (targets.length === 0) {
            return ALERT_UNDELIVERABLE;
        }

        const notify = this.host.notify();

        if (notify === undefined) {
            throw new Error("no notification channel is available: declare lunora/notify.ts");
        }

        const shard = this.host.shardKey();

        const outcomes = await Promise.all(
            targets.map(async ({ channel, name }) => {
                try {
                    await withTimeout(
                        this.host,
                        async (signal) => sendThrough(notify, channel, firing, name, shard, signal),
                        ALERTS_SEND_TIMEOUT_MS,
                        "the send",
                    );

                    return undefined;
                } catch (error) {
                    return `channel "${name}": ${error instanceof Error ? error.message : String(error)}`;
                }
            }),
        );
        const failures = outcomes.filter((outcome) => outcome !== undefined);

        if (failures.length > 0) {
            throw new Error(failures.join("; "));
        }

        return undefined;
    }
}

export type { AlertNotifyLike, AlertNotifyReceipt, AlertsRunnerHost };
export { ALERTS_CHAT_TEXT_MAX, ALERTS_DELIVERY_BUDGET_MS, ALERTS_SEND_TIMEOUT_MS, ALERTS_TICK_INTERVAL_MS, AlertsRunner, clipChatText };
