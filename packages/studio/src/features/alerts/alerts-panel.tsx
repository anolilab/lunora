import type { ReactElement } from "react";
import { useState } from "react";

import { LiveError } from "../../components/live-status";
import { ShardInput } from "../../components/shard-input";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { EmptyState } from "../../components/ui/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../components/ui/table";
import { useAdminQuery, useInvalidateAdmin } from "../../hooks/use-admin-query";
import { useShardKey } from "../../hooks/use-shard-key";
import useStudioClient from "../../hooks/use-studio-client";
import { useT } from "../../i18n/i18n-context";
import type { AlertDelivery, AlertRule, AlertsResult, AlertState, AlertStatus, SettableAlertStatus } from "../../lib/admin";
import { ADMIN_FUNCTIONS } from "../../lib/admin";
import { adminRef, callOptions, errorMessage, fireAndForget, formatTimestamp } from "../../lib/internal";
import { severityVariant } from "../../lib/severity";

interface AlertsPanelProps {
    /** Shard key the panel reads from. Defaults to the root shard. */
    readonly initialShardKey?: string;
}

/** Pre-resolved admin ref for the one write (module-level so it is stable across renders). */
const SET_ALERT_STATE = adminRef(ADMIN_FUNCTIONS.setAlertState);

const REQUEUE_PARKED_ALERTS = adminRef(ADMIN_FUNCTIONS.requeueParkedAlerts);

/**
 * What a person may do to an incident in each status, as the server accepts it: `cleared` and `removed` are the
 * evaluator's own, and a removed incident answers NOT_FOUND to every write (its rule is gone, or was re-declared and
 * the incident is about to be forgotten), so it offers nothing.
 */
const NEXT_STATUSES: Record<AlertStatus, ReadonlyArray<SettableAlertStatus>> = {
    acked: ["resolved", "firing"],
    cleared: ["resolved"],
    firing: ["acked", "resolved"],
    removed: [],
    resolved: ["firing"],
};

/** The key one incident is busy under: its shard too, since several shards can hold an incident of the same rule and subject. */
const incidentKey = (shard: string, ruleName: string, subject: string): string => `${shard}\u0000${ruleName}\u0000${subject}`;

/** Coerce a (possibly partial) `getAlerts` result: a payload that predates a field yields empty lists, not `undefined` rows. */
const alertsOf = (result: AlertsResult | undefined): AlertsResult => {
    return {
        deliveries: Array.isArray(result?.deliveries) ? result.deliveries : [],
        rules: Array.isArray(result?.rules) ? result.rules : [],
        states: Array.isArray(result?.states) ? result.states : [],
    };
};

/** Badge variant per incident state: firing is urgent, acknowledged is being handled, a removed rule's is only history, resolved and cleared are calm. */
const statusVariant = (status: AlertStatus): "secondary" | "success" | "warning" => {
    if (status === "firing") {
        return "warning";
    }

    return status === "acked" || status === "removed" ? "secondary" : "success";
};

/** One line saying what a rule watches and when it fires. */
const ruleSummary = (rule: AlertRule): string => {
    if (rule.kind === "issue") {
        return "new or regressed error";
    }

    const minutes = Math.round((rule.windowMs ?? 0) / 60_000);
    const scope = rule.path ?? "*";

    return rule.kind === "errorRate"
        ? `${scope}: ≥ ${String(Math.round((rule.threshold ?? 0) * 1000) / 10)}% errors in ${String(minutes)}m`
        : `${scope}: p95 ≥ ${String(rule.thresholdMs ?? 0)} ms in ${String(minutes)}m`;
};

/** Badge variant per delivery state: parked and undeliverable need a person, retrying is in progress, dropped is only history, delivered is done. */
const deliveryVariant = (state: DeliveryState): "destructive" | "secondary" | "success" | "warning" => {
    if (state === "parked" || state === "undeliverable") {
        return "destructive";
    }

    if (state === "dropped") {
        return "secondary";
    }

    return state === "retrying" ? "warning" : "success";
};

type DeliveryState = "delivered" | "dropped" | "parked" | "retrying" | "undeliverable";

/** Where a firing is in its delivery: sent, waiting for a retry, given up, or closed unsent (its rule was removed, or no channel it was queued for is left). */
const deliveryState = (delivery: AlertDelivery): DeliveryState => {
    if (delivery.deliveredAt !== undefined) {
        return "delivered";
    }

    if (delivery.dropped === true) {
        return "dropped";
    }

    if (delivery.undeliverable === true) {
        return "undeliverable";
    }

    return delivery.parked ? "parked" : "retrying";
};

/**
 * The Alerts observability page — the alert rules an app declares in `lunora/alerts.ts`, the incidents
 * they notified, and the recent firings with their delivery state.
 *
 * Reads via `__lunora_admin__:getAlerts`, live over the same admin WS the Issues panel uses, so a new
 * firing or an acknowledge from another tab re-reads without a refresh. Acknowledge, resolve and
 * reopen go through `__lunora_admin__:setAlertState`, and `Requeue parked` through
 * `__lunora_admin__:requeueParkedAlerts` (a batch of deliveries whose retries ran out). Resolving an incident from an `issue` rule also
 * resolves that Issue in its triage state, so the Issues panel agrees and a later error regresses it.
 *
 * Everything is per shard: each shard evaluates its own data, so an incident several shards saw is listed
 * once on each of them.
 */
const AlertsPanel = ({ initialShardKey }: AlertsPanelProps): ReactElement => {
    const t = useT();
    const client = useStudioClient();

    const { queryShardKey, setShardKey, shardKey } = useShardKey(initialShardKey);
    // Busy and error state are keyed by shard and incident, not global, so two overlapping writes disable only their own row.
    const [busyKeys, setBusyKeys] = useState<ReadonlySet<string>>(() => new Set<string>());
    const [actionErrors, setActionErrors] = useState<ReadonlyMap<string, string>>(() => new Map<string, string>());
    const [requeue, setRequeue] = useState<{ busy: boolean; error?: string; requeued?: number }>({ busy: false });

    const { data, error, liveError } = useAdminQuery<AlertsResult>(ADMIN_FUNCTIONS.getAlerts, {}, { live: true, shardKey: queryShardKey });
    const invalidateAdmin = useInvalidateAdmin();

    const { deliveries, rules, states } = alertsOf(data);
    const loaded = data !== undefined;
    const declared = new Set(rules.map((rule) => rule.name));

    /** Read the shard's alerts again. The live subscription normally does it, but one that was refused leaves the rows, and the revision a write names, as they were. */
    const reread = (shard: string): void => {
        invalidateAdmin(ADMIN_FUNCTIONS.getAlerts, {}, shard);
    };

    /** Put one incident in a new state. The busy flag clears when the write settles, and the rows are read again whatever the answer: a refusal means the revision on screen is stale. */
    const setState = async (state: AlertState, status: SettableAlertStatus): Promise<void> => {
        // The shard the write goes to, fixed now: the input may move on before it settles.
        const shard = queryShardKey;
        const key = incidentKey(shard, state.ruleName, state.subject);

        setActionErrors((previous) => {
            if (!previous.has(key)) {
                return previous;
            }

            const next = new Map(previous);

            next.delete(key);

            return next;
        });
        setBusyKeys((previous) => new Set(previous).add(key));

        try {
            // The revision on screen: if the incident changed since this read, the shard refuses rather than act on the newer state.
            await client.query(SET_ALERT_STATE, { revision: state.updatedAt, rule: state.ruleName, status, subject: state.subject }, callOptions(shard));
        } catch (error_) {
            setActionErrors((previous) => new Map(previous).set(key, errorMessage(error_)));
        }

        reread(shard);
        setBusyKeys((previous) => {
            const next = new Set(previous);

            next.delete(key);

            return next;
        });
    };

    /** Put parked deliveries back in the outbox, one bounded batch per click, and read them again as retrying. */
    const requeueParked = async (): Promise<void> => {
        const shard = queryShardKey;

        setRequeue({ busy: true });

        try {
            const { requeued } = (await client.query(REQUEUE_PARKED_ALERTS, {}, callOptions(shard))) as { requeued: number };

            setRequeue({ busy: false, requeued });
        } catch (error_) {
            setRequeue({ busy: false, error: errorMessage(error_) });
        }

        reread(shard);
    };

    return (
        <div className="flex flex-col gap-6" data-testid="lunora-alerts-panel">
            {error !== null && (
                <p className="text-sm text-destructive" data-testid="alerts-error" role="alert">
                    {error}
                </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
                <ShardInput onChange={setShardKey} testId="alerts-shard-input" value={shardKey} />
                <LiveError message={liveError} prefix="alerts" />
            </div>

            <p className="text-sm text-muted-foreground">
                {t(
                    "A rule notifies when its breach starts and again only after its cooldown while nobody has acknowledged it. Each shard evaluates its own data, so an incident seen by several shards is listed once per shard.",
                )}
            </p>

            {/* A shard whose last rule was removed still lists that rule's incidents and firings, so it is empty only when nothing is left to show. */}
            {loaded && rules.length === 0 && states.length === 0 && deliveries.length === 0 ? (
                <EmptyState
                    description={t("Declare rules with defineAlerts in lunora/alerts.ts to be told about new errors, error-rate spikes and slow functions.")}
                    testId="alerts-empty"
                    title={t("No alert rules declared")}
                />
            ) : (
                <>
                    <section className="flex flex-col gap-2">
                        <h3 className="text-sm font-medium">{t("Rules")}</h3>
                        <Card className="overflow-hidden py-0">
                            <CardContent className="px-0">
                                <Table data-testid="alerts-rules-table">
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>{t("Rule")}</TableHead>
                                            <TableHead>{t("Severity")}</TableHead>
                                            <TableHead>{t("Watches")}</TableHead>
                                            <TableHead>{t("Channels")}</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {rules.map((rule) => (
                                            <TableRow data-testid={`alerts-rule-${rule.name}`} key={rule.name}>
                                                <TableCell className="font-mono text-xs">{rule.name}</TableCell>
                                                <TableCell>
                                                    <Badge variant={severityVariant(rule.severity)}>{rule.severity}</Badge>
                                                </TableCell>
                                                <TableCell className="text-xs text-muted-foreground">{ruleSummary(rule)}</TableCell>
                                                <TableCell className="font-mono text-xs text-muted-foreground">
                                                    {rule.channels === undefined ? t("all") : rule.channels.join(", ")}
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                    </section>

                    <section className="flex flex-col gap-2">
                        <h3 className="text-sm font-medium">{t("Incidents")}</h3>
                        {loaded && states.length === 0 ? (
                            <p className="text-sm text-muted-foreground" data-testid="alerts-no-incidents">
                                {t("No incident has been notified yet.")}
                            </p>
                        ) : (
                            <Card className="overflow-hidden py-0">
                                <CardContent className="px-0">
                                    <Table data-testid="alerts-incidents-table">
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>{t("Rule")}</TableHead>
                                                <TableHead>{t("Subject")}</TableHead>
                                                <TableHead>{t("Status")}</TableHead>
                                                <TableHead className="text-right">{t("Fired")}</TableHead>
                                                <TableHead>{t("Last notified")}</TableHead>
                                                <TableHead className="text-right">{t("Actions")}</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {states.map((state) => {
                                                const key = incidentKey(queryShardKey, state.ruleName, state.subject);
                                                const busy = busyKeys.has(key);
                                                const rowError = actionErrors.get(key);
                                                // An incident of a rule that is no longer declared can only be read: the write needs the rule.
                                                const actionable = declared.has(state.ruleName);

                                                return (
                                                    <TableRow data-testid={`alerts-incident-${state.ruleName}-${state.subject}`} key={key}>
                                                        <TableCell className="font-mono text-xs">
                                                            {state.ruleName}
                                                            {!actionable && <span className="ms-2 text-muted-foreground">({t("Rule removed")})</span>}
                                                            {/* Outside the subject cell: that one truncates, and a refused write's reason must stay readable. */}
                                                            {rowError !== undefined && (
                                                                <span
                                                                    className="block font-sans text-destructive"
                                                                    data-testid={`alerts-action-error-${state.ruleName}-${state.subject}`}
                                                                    role="alert"
                                                                >
                                                                    {rowError}
                                                                </span>
                                                            )}
                                                        </TableCell>
                                                        <TableCell className="max-w-64 truncate font-mono text-xs text-muted-foreground" title={state.subject}>
                                                            {state.subject}
                                                        </TableCell>
                                                        <TableCell>
                                                            <Badge
                                                                data-testid={`alerts-status-${state.ruleName}-${state.subject}`}
                                                                variant={statusVariant(state.status)}
                                                            >
                                                                {state.status}
                                                            </Badge>
                                                        </TableCell>
                                                        <TableCell className="text-right">
                                                            <Badge variant="secondary">{state.firedCount}</Badge>
                                                        </TableCell>
                                                        <TableCell className="text-xs tabular-nums text-muted-foreground">
                                                            {formatTimestamp(state.lastNotifiedAt)}
                                                        </TableCell>
                                                        <TableCell className="text-right">
                                                            <div className="flex justify-end gap-1">
                                                                {actionable && NEXT_STATUSES[state.status].includes("acked") && (
                                                                    <Button
                                                                        data-testid={`alerts-ack-${state.ruleName}-${state.subject}`}
                                                                        disabled={busy}
                                                                        onClick={(): void => {
                                                                            fireAndForget(setState(state, "acked"));
                                                                        }}
                                                                        size="xs"
                                                                        variant="outline"
                                                                    >
                                                                        {t("Acknowledge")}
                                                                    </Button>
                                                                )}
                                                                {actionable && NEXT_STATUSES[state.status].includes("resolved") && (
                                                                    <Button
                                                                        data-testid={`alerts-resolve-${state.ruleName}-${state.subject}`}
                                                                        disabled={busy}
                                                                        onClick={(): void => {
                                                                            fireAndForget(setState(state, "resolved"));
                                                                        }}
                                                                        size="xs"
                                                                        variant="outline"
                                                                    >
                                                                        {t("Resolve")}
                                                                    </Button>
                                                                )}
                                                                {actionable && NEXT_STATUSES[state.status].includes("firing") && (
                                                                    <Button
                                                                        data-testid={`alerts-reopen-${state.ruleName}-${state.subject}`}
                                                                        disabled={busy}
                                                                        onClick={(): void => {
                                                                            fireAndForget(setState(state, "firing"));
                                                                        }}
                                                                        size="xs"
                                                                        variant="ghost"
                                                                    >
                                                                        {t("Reopen")}
                                                                    </Button>
                                                                )}
                                                            </div>
                                                        </TableCell>
                                                    </TableRow>
                                                );
                                            })}
                                        </TableBody>
                                    </Table>
                                </CardContent>
                            </Card>
                        )}
                    </section>

                    <section className="flex flex-col gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-medium">{t("Recent deliveries")}</h3>
                            {/* Not gated on a parked row being listed: only the newest firings are, and the park may be older. */}
                            <Button
                                data-testid="alerts-requeue-parked"
                                disabled={requeue.busy}
                                onClick={(): void => {
                                    fireAndForget(requeueParked());
                                }}
                                size="xs"
                                variant="outline"
                            >
                                {t("Requeue parked")}
                            </Button>
                            {requeue.requeued !== undefined && (
                                <span className="text-xs text-muted-foreground" data-testid="alerts-requeue-result" role="status">
                                    {requeue.requeued === 0 ? t("No parked deliveries") : t("Requeued {count} parked deliveries", { count: requeue.requeued })}
                                </span>
                            )}
                            {requeue.error !== undefined && (
                                <span className="text-xs text-destructive" data-testid="alerts-requeue-error" role="alert">
                                    {requeue.error}
                                </span>
                            )}
                        </div>
                        {loaded && deliveries.length === 0 ? (
                            <p className="text-sm text-muted-foreground" data-testid="alerts-no-deliveries">
                                {t("No alert has been sent yet.")}
                            </p>
                        ) : (
                            <Card className="overflow-hidden py-0">
                                <CardContent className="px-0">
                                    <Table data-testid="alerts-deliveries-table">
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>{t("Alert")}</TableHead>
                                                <TableHead>{t("Reason")}</TableHead>
                                                <TableHead>{t("Severity")}</TableHead>
                                                <TableHead>{t("Delivery")}</TableHead>
                                                <TableHead className="text-right">{t("Attempts")}</TableHead>
                                                <TableHead>{t("Fired")}</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {deliveries.map((delivery) => {
                                                const state = deliveryState(delivery);

                                                return (
                                                    <TableRow data-testid={`alerts-delivery-${String(delivery.seq)}`} key={delivery.seq}>
                                                        <TableCell className="max-w-96">
                                                            <span className="block truncate font-medium" title={delivery.firing.title}>
                                                                {delivery.firing.title}
                                                            </span>
                                                            <span className="block truncate text-xs text-muted-foreground" title={delivery.firing.detail}>
                                                                {delivery.firing.detail}
                                                            </span>
                                                            {delivery.lastError !== undefined && state !== "delivered" && (
                                                                <span className="block truncate text-xs text-destructive" title={delivery.lastError}>
                                                                    {t("Last error")}: {delivery.lastError}
                                                                </span>
                                                            )}
                                                        </TableCell>
                                                        <TableCell className="text-xs text-muted-foreground">{delivery.firing.reason}</TableCell>
                                                        <TableCell>
                                                            <Badge variant={severityVariant(delivery.firing.severity)}>{delivery.firing.severity}</Badge>
                                                        </TableCell>
                                                        <TableCell>
                                                            <Badge
                                                                data-testid={`alerts-delivery-state-${String(delivery.seq)}`}
                                                                variant={deliveryVariant(state)}
                                                            >
                                                                {t(state)}
                                                            </Badge>
                                                        </TableCell>
                                                        <TableCell className="text-right font-mono text-xs">{delivery.attempts}</TableCell>
                                                        <TableCell className="text-xs tabular-nums text-muted-foreground">
                                                            {formatTimestamp(delivery.firing.firedAt)}
                                                        </TableCell>
                                                    </TableRow>
                                                );
                                            })}
                                        </TableBody>
                                    </Table>
                                </CardContent>
                            </Card>
                        )}
                    </section>
                </>
            )}
        </div>
    );
};

export default AlertsPanel;
