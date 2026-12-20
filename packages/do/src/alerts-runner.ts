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
import type { AlertChannel, AlertChatProvider, AlertFiring, AlertFiringChannel, AlertRule, AlertsDefinition } from "@lunora/observability";
import { deliverPendingAlerts, evaluateAlerts, nextAlertDeliveryAt, readAlertStates, registerAlertRules } from "@lunora/observability";
import type { SqlExec } from "@lunora/shard-engine";

import { fnv1a64Hex } from "../../../shared/fnv1a";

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
    webhook: (payload: {
        body: unknown;
        headers?: Record<string, string>;
        method?: string;
        omitDefaultHeaders?: boolean;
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
}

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
const sendThrough = async (notify: AlertNotifyLike, channel: AlertChannel, firing: AlertFiring, channelName: string, shard: string): Promise<void> => {
    const receipt =
        channel.kind === "chat"
            ? await notify.chat({
                  text: `[${firing.severity}] ${firing.title}\n${firing.detail}`,
                  ...(channel.provider === undefined ? {} : { provider: channel.provider }),
                  ...(channel.to === undefined ? {} : { to: channel.to }),
              })
            : await notify.webhook({
                  body: { ...withoutRoute(firing), shard },
                  headers: { "idempotency-key": keyFor(shard, firing, channelName) },
                  // The firing is the body: a notify default of GET or HEAD would drop it and still answer success.
                  method: "POST",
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

    private polled = false;

    private ticking = false;

    public constructor(host: AlertsRunnerHost) {
        this.host = host;
    }

    /**
     * Record when each `issue` rule came to exist on this shard. Runs once at shard start, before the
     * first dispatch is served: taken later, a fresh shard's very first error would already be logged and
     * be swallowed as backlog.
     */
    public register(): void {
        const rules = this.rules();

        if (rules.length === 0) {
            return;
        }

        const sql = this.host.sql();
        const now = this.host.now();

        registerAlertRules(sql, rules, now);

        // A cold start owes the retries an eviction interrupted: nothing else would wake the shard for them.
        this.nextDeliveryAt = nextAlertDeliveryAt(sql);

        if (this.nextDeliveryAt !== undefined) {
            // Not `armedAt`: that is the evaluation wake, and a cold start owes only the retries.
            this.host.armAt(Math.max(this.nextDeliveryAt, now)).catch(() => {
                // The alarm that retries them is re-armed by the next activity.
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
                    // The host retries a throwing tier on its own schedule; that retry must still find the evaluation owed.
                    this.dirty = true;
                    // Held, not thrown: what the outbox already owes does not depend on a fresh evaluation succeeding.
                    evaluationFailure = { error };
                }
            }

            const report = await deliverPendingAlerts(sql, async (firing) => this.send(firing), now);

            if (report.delivered + report.failed > 0) {
                this.host.changed();
            }

            this.nextDeliveryAt = nextAlertDeliveryAt(sql);
            this.polled = evaluationFailure === undefined;
        } catch (error) {
            // A storage fault past the evaluation leaves `nextDeliveryAt` and `dirty` describing a world that no longer
            // holds: the firing the evaluation just queued is owed, yet neither says so. Forget the idle memo so the host's
            // retry wake evaluates and reads the outbox again instead of finding nothing due.
            this.polled = false;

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

    /** Evaluate every rule, and tell a live reader when that changed an incident, a firing being only one way it can. */
    private evaluate(sql: SqlExec, rules: ReadonlyArray<AlertRule>, now: number): void {
        const before = JSON.stringify(readAlertStates(sql));
        const fired = evaluateAlerts(sql, rules, now, (rule) => this.routeOf(rule)).length > 0;

        // An incident that cleared fires nothing, yet the Alerts view still shows it as firing.
        if (fired || JSON.stringify(readAlertStates(sql)) !== before) {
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

        // The channels the firing was queued for, not whatever the declaration lists now: a channel added since must not
        // receive an incident it was never configured for. One removed or repointed since (same name, other destination)
        // no longer is the recipient that was chosen, and is skipped, as a firing whose rule was removed is dropped.
        for (const { fingerprint, name } of firing.channels ?? this.routeOf(rule)) {
            const channel = channels[name];

            if (channel !== undefined && fingerprintOf(channel) === fingerprint) {
                try {
                    // eslint-disable-next-line no-await-in-loop -- one channel at a time, in order: a sink that is down is not hit by a burst
                    await sendThrough(notify, channel, firing, name, shard);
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
