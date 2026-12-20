/**
 * The alert-rules alarm tier of `ShardDO`: when rules are evaluated, what wakes the shard for it, and how
 * a firing reaches `ctx.notify`.
 *
 * `@lunora/observability` owns the rules, the evaluator and the delivery outbox; this module owns the
 * schedule. The tier is armed by activity: a metric flush marks the shard dirty and arms the shared poll
 * alarm one metric bucket out, and the tick that wakes evaluates and delivers. An idle shard (nothing
 * dirty, nothing queued) answers `undefined`, so it arms nothing and runs no SQL. A rule that is still
 * breached once traffic stops stays `firing` until the next tick that activity arms; that tick is also
 * what observes the clear.
 *
 * Reaches the shard only through {@link AlertsRunnerHost}, so it is exercised without a Durable Object.
 */
import type { AlertChannel, AlertChatProvider, AlertFiring, AlertRule, AlertsDefinition } from "@lunora/observability";
import { closeRemovedAlertRules, deliverPendingAlerts, evaluateAlerts, nextAlertDeliveryAt, registerAlertRules } from "@lunora/observability";
import type { SqlExec } from "@lunora/shard-engine";

/** How long after activity the tier evaluates: one metric bucket, so each tick sees a whole new minute of data. */
const ALERTS_TICK_INTERVAL_MS = 60_000;

/** The receipt shape of `ctx.notify.chat` / `.webhook`: a send that did not throw may still have failed. */
interface AlertNotifyReceipt {
    errorMessages?: string[];
    successful: boolean;
}

/** The slice of `ctx.notify` the tier sends through. */
interface AlertNotifyLike {
    chat: (payload: { provider?: AlertChatProvider; text: string; to?: string }) => Promise<AlertNotifyReceipt>;
    webhook: (payload: { body: unknown; headers?: Record<string, string>; url?: string }) => Promise<AlertNotifyReceipt>;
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
}

/** One send through a channel; a refused receipt becomes a thrown error so the outbox retries it. */
const sendThrough = async (notify: AlertNotifyLike, channel: AlertChannel, firing: AlertFiring, idempotencyKey: string, shard: string): Promise<void> => {
    const receipt =
        channel.kind === "chat"
            ? await notify.chat({
                  text: `[${firing.severity}] ${firing.title}\n${firing.detail}`,
                  ...(channel.provider === undefined ? {} : { provider: channel.provider }),
                  ...(channel.to === undefined ? {} : { to: channel.to }),
              })
            : await notify.webhook({
                  body: { ...firing, shard },
                  headers: { "idempotency-key": idempotencyKey },
                  ...(channel.url === undefined ? {} : { url: channel.url }),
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

    private polled = false;

    private ticking = false;

    public constructor(host: AlertsRunnerHost) {
        this.host = host;
    }

    /**
     * Close what belongs to rules the app no longer declares, then record when each `issue` rule came to
     * exist on this shard. Runs once at shard start, before the first dispatch is served: taken later, a
     * fresh shard's very first error would already be logged and be swallowed as backlog. The rules of
     * an instance never change, so closing here is closing before the next evaluation.
     */
    public register(): void {
        if (!this.host.active()) {
            return;
        }

        const rules = this.host.definition()?.rules ?? [];

        // Before the baselines below: a rule removed in a deploy is closed here, so no evaluation ever sees it. Runs with
        // no rules too (the last one was removed), where it reads once and writes nothing unless alert tables exist.
        if (closeRemovedAlertRules(this.host.sql(), rules, this.host.now()) > 0) {
            this.host.changed();
        }

        if (rules.length === 0) {
            return;
        }

        registerAlertRules(this.host.sql(), rules, this.host.now());

        // A cold start owes the retries an eviction interrupted: nothing else would wake the shard for them.
        this.outboxChanged();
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
     * A metric flush landed. Marks the shard dirty and arms one evaluation a bucket out; a no-op with no
     * rules, so a shard without alerts pays nothing. Never throws: it runs on the dispatch path.
     */
    public markActive(): void {
        if (this.rules().length === 0) {
            return;
        }

        this.dirty = true;

        const now = this.host.now();

        // A wake a full interval overdue was lost (the host swallows a failed arm and answers as if it had armed), so it no longer counts as armed.
        if (this.ticking || (this.armedAt !== undefined && this.armedAt + ALERTS_TICK_INTERVAL_MS > now)) {
            return;
        }

        const target = now + ALERTS_TICK_INTERVAL_MS;

        this.armedAt = target;
        this.host.armAt(target).catch(() => {
            // A host that reports a failed arm by rejecting. ShardDO's contains it, which the overdue rule above covers.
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
        const evaluationDue = !this.polled || (this.dirty && (this.armedAt === undefined || this.armedAt <= now));
        const deliveryDue = this.nextDeliveryAt !== undefined && this.nextDeliveryAt <= now;

        if (!evaluationDue && !deliveryDue) {
            return this.wakeAt();
        }

        this.ticking = true;

        try {
            const sql = this.host.sql();

            if (evaluationDue) {
                this.armedAt = undefined;
                // Flushing marks the shard active; this tick is the answer to that, so it is cleared after.
                this.host.flush();
                this.dirty = false;

                if (evaluateAlerts(sql, rules, now).length > 0) {
                    this.host.changed();
                }
            }

            const report = await deliverPendingAlerts(sql, async (firing) => this.send(firing), now);

            if (report.delivered + report.failed > 0) {
                this.host.changed();
            }

            this.nextDeliveryAt = nextAlertDeliveryAt(sql);
            this.polled = true;
        } finally {
            this.ticking = false;
        }

        // Activity that landed while this tick awaited its sends is owed its own evaluation.
        if (this.dirty && this.armedAt === undefined) {
            this.armedAt = this.host.now() + ALERTS_TICK_INTERVAL_MS;
        }

        return this.wakeAt();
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
     * Send one firing to its rule's channels. Throws when any channel did not take it, which is what makes
     * the outbox retry; the retry re-sends to every channel, so delivery is at-least-once and the webhook
     * carries an `idempotency-key`. A firing whose rule was removed since it was queued is dropped.
     */
    private async send(firing: AlertFiring): Promise<void> {
        const definition = this.host.definition();
        const rule = definition?.rules.find((candidate) => candidate.name === firing.ruleName);

        if (definition === undefined || rule === undefined) {
            return;
        }

        const notify = this.host.notify();

        if (notify === undefined) {
            throw new Error("no notification channel is available: declare lunora/notify.ts");
        }

        const channels = definition.channels ?? {};
        const shard = this.host.shardKey();
        const failures: string[] = [];

        for (const name of rule.channels ?? Object.keys(channels)) {
            const channel = channels[name];

            if (channel !== undefined) {
                try {
                    // eslint-disable-next-line no-await-in-loop -- one channel at a time, in order: a sink that is down is not hit by a burst
                    await sendThrough(notify, channel, firing, `${shard}:${firing.ruleName}:${firing.subject}:${String(firing.firedAt)}:${name}`, shard);
                } catch (error) {
                    failures.push(`channel "${name}": ${error instanceof Error ? error.message : String(error)}`);
                }
            }
        }

        if (failures.length > 0) {
            throw new Error(failures.join("; "));
        }
    }
}

export type { AlertNotifyLike, AlertNotifyReceipt, AlertsRunnerHost };
export { ALERTS_TICK_INTERVAL_MS, AlertsRunner };
