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
 * notify accepts, and the abandoned request would still land, so the retry would send the alert again. Its job is
 * to bound a sink when the app has raised that timeout.
 */
const ALERTS_SEND_TIMEOUT_MS = 5000;

/** The receipt shape of `ctx.notify.chat` / `.webhook`: a send that did not throw may still have failed. */
interface AlertNotifyReceipt {
    errorMessages?: string[];
    successful: boolean;
}

/** The slice of `ctx.notify` the tier sends through. */
interface AlertNotifyLike {
    chat: (payload: { plainText?: boolean; provider?: AlertChatProvider; text: string; to?: string }) => Promise<AlertNotifyReceipt>;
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
    /** Run `onTimeout` after `ms`; the returned function cancels it. The runner never sleeps, so tests drive this by hand. */
    startTimer: (ms: number, onTimeout: () => void) => () => void;
}

/** Settle with `work`, or reject once `ms` have passed. The abandoned work runs on; its late failure is no one's to report. */
const withTimeout = async <Result>(host: AlertsRunnerHost, work: Promise<Result>, ms: number, what: string): Promise<Result> => {
    let cancel: () => void = () => {};
    const timedOut = new Promise<never>((_resolve, reject) => {
        cancel = host.startTimer(ms, () => {
            reject(new Error(`${what} timed out after ${String(ms)} ms`));
        });
    });

    work.catch(() => {});

    try {
        return await Promise.race([work, timedOut]);
    } finally {
        cancel();
    }
};

/** One send through a channel; a refused receipt becomes a thrown error so the outbox retries it. */
const sendThrough = async (notify: AlertNotifyLike, channel: AlertChannel, firing: AlertFiring, idempotencyKey: string, shard: string): Promise<void> => {
    const receipt =
        channel.kind === "chat"
            ? await notify.chat({
                  // Alert text is written by the framework from error messages: never let a service parse it as markup.
                  plainText: true,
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

            // Counted from the start of the tick, so evaluation spends from the same budget as the sends.
            const deadline = now + ALERTS_DELIVERY_BUDGET_MS;
            const report = await deliverPendingAlerts(
                sql,
                async (firing) => this.send(firing),
                now,
                // A row starts only while a whole send timeout still fits, so no send is ever cut short by the tick's end.
                () => this.host.now() + ALERTS_SEND_TIMEOUT_MS <= deadline,
            );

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
     * Send one firing to its rule's channels, in parallel: each channel is a different sink, and the row then
     * ends within one {@link ALERTS_SEND_TIMEOUT_MS} however many channels it has, which is what keeps the tick
     * inside its budget. Throws when any channel did not take it, which is what makes the outbox retry; the retry
     * re-sends to every channel, so delivery is at-least-once and the webhook carries an `idempotency-key`. A
     * firing whose rule is gone is normally closed when the shard starts; one that gets here anyway is not
     * sent, and fails until the next start closes it.
     */
    private async send(firing: AlertFiring): Promise<void> {
        const definition = this.host.definition();
        const rule = definition?.rules.find((candidate) => candidate.name === firing.ruleName);

        if (definition === undefined || rule === undefined) {
            throw new Error("its rule is no longer declared");
        }

        const notify = this.host.notify();

        if (notify === undefined) {
            throw new Error("no notification channel is available: declare lunora/notify.ts");
        }

        const channels = definition.channels ?? {};
        const shard = this.host.shardKey();
        const targets = (rule.channels ?? Object.keys(channels)).flatMap((name) => {
            const channel = channels[name];

            return channel === undefined ? [] : [{ channel, name }];
        });
        const outcomes = await Promise.all(
            targets.map(async ({ channel, name }) => {
                try {
                    await withTimeout(
                        this.host,
                        sendThrough(notify, channel, firing, `${shard}:${firing.ruleName}:${firing.subject}:${String(firing.firedAt)}:${name}`, shard),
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
    }
}

export type { AlertNotifyLike, AlertNotifyReceipt, AlertsRunnerHost };
export { ALERTS_DELIVERY_BUDGET_MS, ALERTS_SEND_TIMEOUT_MS, ALERTS_TICK_INTERVAL_MS, AlertsRunner };
