import { LunoraProvider } from "@lunora/react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import AlertsPanel from "../../../src/features/alerts/alerts-panel";
import type { AlertDelivery, AlertRule, AlertsResult, AlertState } from "../../../src/lib/admin";
import { ADMIN_FUNCTIONS } from "../../../src/lib/admin";
import type { MockClientHooks } from "../../mock-client";
import { createMockClient } from "../../mock-client";

const T0 = 1_700_000_000_000;

const errorRate: AlertRule = { kind: "errorRate", name: "error-spike", severity: "critical", threshold: 0.1, windowMs: 300_000 };
const issues: AlertRule = { channels: ["ops"], kind: "issue", name: "new-errors", severity: "high" };

const state = (overrides: Partial<AlertState> = {}): AlertState => {
    return { firedCount: 1, firstFiredAt: T0, lastNotifiedAt: T0, ruleName: "error-spike", status: "firing", subject: "*", updatedAt: T0, ...overrides };
};

const delivery = (overrides: Partial<AlertDelivery> = {}): AlertDelivery => {
    return {
        attempts: 1,
        deliveredAt: T0,
        firing: {
            detail: "12.0% of 40 calls to all functions failed in the last 5m",
            firedAt: T0,
            kind: "errorRate",
            reason: "breach",
            ruleName: "error-spike",
            severity: "critical",
            subject: "*",
            title: "Error rate alert: error-spike",
        },
        nextAttemptAt: T0,
        seq: 1,
        state: "delivered",
        ...overrides,
    };
};

/** A mock whose `getAlerts` returns `result`, and whose `setAlertState` resolves. */
const createClient = (result: AlertsResult): MockClientHooks =>
    createMockClient({
        query: (reference): unknown => (reference === ADMIN_FUNCTIONS.getAlerts ? result : { state: {} }),
    });

const renderPanel = (mock: MockClientHooks) => (
    <LunoraProvider client={mock.asClient}>
        <AlertsPanel />
    </LunoraProvider>
);

describe("alertsPanel", () => {
    it("lists the rules with what each watches and which channels carry it", async () => {
        expect.assertions(4);

        render(renderPanel(createClient({ deliveries: [], rules: [errorRate, issues], states: [] })));

        const rule = await screen.findByTestId("alerts-rule-error-spike");

        expect(rule.textContent).toContain("critical");
        expect(rule.textContent).toContain("≥ 10% errors in 5m");
        // A rule with no `channels` list uses every channel.
        expect(rule.textContent).toContain("all");
        expect(screen.getByTestId("alerts-rule-new-errors").textContent).toContain("ops");
    });

    it("renders the rules of a worker that answers without the other lists", async () => {
        expect.assertions(1);

        render(renderPanel(createClient({ rules: [errorRate] } as unknown as AlertsResult)));

        await expect(screen.findByTestId("alerts-rule-error-spike")).resolves.toBeDefined();
    });

    it("shows an empty state when the app declares no rules", async () => {
        expect.assertions(1);

        render(renderPanel(createClient({ deliveries: [], rules: [], states: [] })));

        const empty = await screen.findByTestId("alerts-empty");

        expect(empty.textContent).toContain("No alert rules declared");
    });

    it("keeps the history of removed rules in view when no rule is declared", async () => {
        expect.assertions(3);

        render(renderPanel(createClient({ deliveries: [delivery()], rules: [], states: [state()] })));

        const row = await screen.findByTestId("alerts-incident-error-spike-*");

        expect(row.textContent).toContain("Rule removed");
        expect(screen.queryByTestId("alerts-empty")).toBeNull();
        expect(screen.getByTestId("alerts-deliveries-table")).toBeInstanceOf(HTMLElement);
    });

    it("lists the incidents and the recent firings with their delivery state", async () => {
        expect.assertions(4);

        render(
            renderPanel(
                createClient({
                    deliveries: [
                        delivery({ seq: 3 }),
                        delivery({ attempts: 2, deliveredAt: undefined, lastError: "HTTP 503", seq: 2, state: "pending" }),
                        delivery({ attempts: 8, deliveredAt: undefined, seq: 1, state: "parked" }),
                    ],
                    rules: [errorRate],
                    states: [state()],
                }),
            ),
        );

        const status = await screen.findByTestId("alerts-status-error-spike-*");

        expect(status.textContent).toBe("firing");
        expect(screen.getByTestId("alerts-delivery-state-3").textContent).toBe("delivered");
        expect(screen.getByTestId("alerts-delivery-state-2").textContent).toBe("retrying");
        expect(screen.getByTestId("alerts-delivery-state-1").textContent).toBe("parked");
    });

    it("acknowledges a firing incident through setAlertState with its rule and subject", async () => {
        expect.hasAssertions();

        const mock = createClient({ deliveries: [], rules: [errorRate], states: [state()] });

        render(renderPanel(mock));
        fireEvent.click(await screen.findByTestId("alerts-ack-error-spike-*"));

        await waitFor(() => {
            expect(mock.query).toHaveBeenCalledWith(
                expect.objectContaining({ __lunoraRef: ADMIN_FUNCTIONS.setAlertState }),
                { revision: T0, rule: "error-spike", status: "acked", subject: "*" },
                expect.anything(),
            );
        });
    });

    it("resolves an incident, and reopens a resolved one", async () => {
        expect.assertions(2);

        const mock = createClient({
            deliveries: [],
            rules: [errorRate, issues],
            states: [state(), state({ ruleName: "new-errors", status: "resolved", subject: "deadbeefcafe0001" })],
        });

        render(renderPanel(mock));
        fireEvent.click(await screen.findByTestId("alerts-resolve-error-spike-*"));
        fireEvent.click(await screen.findByTestId("alerts-reopen-new-errors-deadbeefcafe0001"));

        await waitFor(() => {
            expect(mock.query).toHaveBeenCalledWith(
                expect.objectContaining({ __lunoraRef: ADMIN_FUNCTIONS.setAlertState }),
                { revision: T0, rule: "error-spike", status: "resolved", subject: "*" },
                expect.anything(),
            );
        });
        await waitFor(() => {
            expect(mock.query).toHaveBeenCalledWith(
                expect.objectContaining({ __lunoraRef: ADMIN_FUNCTIONS.setAlertState }),
                { revision: T0, rule: "new-errors", status: "firing", subject: "deadbeefcafe0001" },
                expect.anything(),
            );
        });
    });

    it("labels a firing that had no recipient undeliverable, never delivered", async () => {
        expect.assertions(2);

        render(
            renderPanel(
                createClient({
                    deliveries: [delivery({ deliveredAt: undefined, lastError: "no channel to send to", seq: 5, state: "undeliverable" })],
                    rules: [errorRate],
                    states: [],
                }),
            ),
        );

        const badge = await screen.findByTestId("alerts-delivery-state-5");

        expect(badge.textContent).toBe("undeliverable");
        expect(screen.getByTestId("alerts-delivery-5").textContent).toContain("no channel to send to");
    });

    it("offers a removed incident no action even when its rule is declared again", async () => {
        expect.assertions(4);

        render(renderPanel(createClient({ deliveries: [], rules: [errorRate], states: [state({ status: "removed" })] })));

        await screen.findByTestId("alerts-status-error-spike-*");

        expect(screen.queryByTestId("alerts-ack-error-spike-*")).toBeNull();
        expect(screen.queryByTestId("alerts-resolve-error-spike-*")).toBeNull();
        expect(screen.queryByTestId("alerts-reopen-error-spike-*")).toBeNull();
        expect(screen.getByTestId("alerts-incident-error-spike-*").textContent).not.toContain("Rule removed");
    });

    it("reads the alerts again after an action, so the next one names the revision the write produced", async () => {
        expect.hasAssertions();

        let revision = T0;
        const mock = createMockClient({
            query: (reference): unknown => {
                if (reference === ADMIN_FUNCTIONS.getAlerts) {
                    return { deliveries: [], rules: [errorRate], states: [state({ status: revision === T0 ? "firing" : "acked", updatedAt: revision })] };
                }

                // The write lands and moves the revision, as the shard does; no live push ever reaches this panel.
                revision += 1000;

                return { state: {} };
            },
        });

        render(renderPanel(mock));
        fireEvent.click(await screen.findByTestId("alerts-ack-error-spike-*"));
        // Only a re-read can turn the row into an acknowledged one, which offers Reopen.
        fireEvent.click(await screen.findByTestId("alerts-reopen-error-spike-*"));

        await waitFor(() => {
            expect(mock.query).toHaveBeenCalledWith(
                expect.objectContaining({ __lunoraRef: ADMIN_FUNCTIONS.setAlertState }),
                { revision: T0 + 1000, rule: "error-spike", status: "firing", subject: "*" },
                expect.anything(),
            );
        });
    });

    it("reads the alerts again when the shard refuses an action as stale", async () => {
        expect.assertions(2);

        const mock = createMockClient({
            query: (reference): unknown => {
                if (reference === ADMIN_FUNCTIONS.getAlerts) {
                    return { deliveries: [], rules: [errorRate], states: [state()] };
                }

                throw new Error("the incident changed since it was read; reload and decide again");
            },
        });

        render(renderPanel(mock));
        fireEvent.click(await screen.findByTestId("alerts-ack-error-spike-*"));

        const refusal = await screen.findByTestId("alerts-action-error-error-spike-*");

        expect(refusal.textContent).toContain("changed since");

        await waitFor(() => {
            expect(
                mock.query.mock.calls.filter(([reference]) => (reference as { __lunoraRef: string }).__lunoraRef === ADMIN_FUNCTIONS.getAlerts),
            ).toHaveLength(2);
        });
    });

    it("offers no action on an incident whose rule was removed, and says so", async () => {
        expect.assertions(3);

        render(renderPanel(createClient({ deliveries: [], rules: [issues], states: [state({ ruleName: "gone" })] })));

        const row = await screen.findByTestId("alerts-incident-gone-*");

        expect(row.textContent).toContain("Rule removed");
        expect(screen.queryByTestId("alerts-ack-gone-*")).toBeNull();
        expect(screen.queryByTestId("alerts-resolve-gone-*")).toBeNull();
    });

    it("requeues parked deliveries through requeueParkedAlerts and reports how many went back", async () => {
        expect.assertions(2);

        const mock = createMockClient({
            query: (reference): unknown => {
                if (reference === ADMIN_FUNCTIONS.getAlerts) {
                    return { deliveries: [], rules: [errorRate], states: [] };
                }

                return { requeued: 3 };
            },
        });

        render(renderPanel(mock));
        // Offered whether or not a parked row is in the short recent list: the list shows only the newest firings.
        fireEvent.click(await screen.findByTestId("alerts-requeue-parked"));

        const result = await screen.findByText("Requeued 3 parked deliveries");

        expect(result.textContent).toContain("3");
        expect(mock.query).toHaveBeenCalledWith(expect.objectContaining({ __lunoraRef: ADMIN_FUNCTIONS.requeueParkedAlerts }), {}, expect.anything());
    });

    it("names the signed-in named token as the person who requeued and who acknowledged", async () => {
        expect.hasAssertions();

        const mock = createMockClient({
            query: (reference): unknown =>
                reference === ADMIN_FUNCTIONS.getAlerts ? { deliveries: [], rules: [errorRate], states: [state()] } : { requeued: 1 },
        });

        const identity = vi.fn<() => Promise<{ kind: "named"; name: string; scopes: string[] }>>(async () => {
            return { kind: "named", name: "ops-lead", scopes: [] };
        });

        Object.assign(mock.asClient, { getAdminTokenIdentity: identity });
        render(renderPanel(mock));
        await screen.findByTestId("alerts-ack-error-spike-*");
        fireEvent.click(await screen.findByTestId("alerts-requeue-parked"));
        await screen.findByText("Requeued 1 parked deliveries");

        expect(mock.query).toHaveBeenCalledWith(
            expect.objectContaining({ __lunoraRef: ADMIN_FUNCTIONS.requeueParkedAlerts }),
            { updatedBy: "ops-lead" },
            expect.anything(),
        );

        fireEvent.click(await screen.findByTestId("alerts-ack-error-spike-*"));

        await waitFor(() => {
            expect(mock.query).toHaveBeenCalledWith(
                expect.objectContaining({ __lunoraRef: ADMIN_FUNCTIONS.setAlertState }),
                { revision: T0, rule: "error-spike", status: "acked", subject: "*", updatedBy: "ops-lead" },
                expect.anything(),
            );
        });
    });

    it("names the credential the action is made with when the client's token changes in place", async () => {
        expect.hasAssertions();

        const mock = createMockClient({
            query: (reference): unknown =>
                reference === ADMIN_FUNCTIONS.getAlerts ? { deliveries: [], rules: [errorRate], states: [state()] } : { requeued: 1 },
        });
        let name = "first-token";

        Object.assign(mock.asClient, {
            getAdminTokenIdentity: async () => {
                return { kind: "named", name, scopes: [] };
            },
        });
        render(renderPanel(mock));

        const requeueCall = (updatedBy: string): void => {
            expect(mock.query).toHaveBeenCalledWith(
                expect.objectContaining({ __lunoraRef: ADMIN_FUNCTIONS.requeueParkedAlerts }),
                { updatedBy },
                expect.anything(),
            );
        };

        fireEvent.click(await screen.findByTestId("alerts-requeue-parked"));
        await waitFor(() => {
            requeueCall("first-token");
        });

        // The same client, signed in with another token.
        name = "second-token";
        fireEvent.click(await screen.findByTestId("alerts-requeue-parked"));
        await waitFor(() => {
            requeueCall("second-token");
        });
    });

    it("still acts when the identity read fails, naming no one", async () => {
        expect.hasAssertions();

        const mock = createMockClient({
            query: (reference): unknown =>
                reference === ADMIN_FUNCTIONS.getAlerts ? { deliveries: [], rules: [errorRate], states: [state()] } : { requeued: 1 },
        });

        Object.assign(mock.asClient, {
            getAdminTokenIdentity: async () => {
                throw new Error("identity unavailable");
            },
        });
        render(renderPanel(mock));
        fireEvent.click(await screen.findByTestId("alerts-requeue-parked"));
        await screen.findByText("Requeued 1 parked deliveries");

        expect(mock.query).toHaveBeenCalledWith(expect.objectContaining({ __lunoraRef: ADMIN_FUNCTIONS.requeueParkedAlerts }), {}, expect.anything());
    });

    it("reads the alerts again after a requeue, so the requeued rows show as retrying", async () => {
        expect.assertions(1);

        const mock = createMockClient({
            query: (reference): unknown => (reference === ADMIN_FUNCTIONS.getAlerts ? { deliveries: [], rules: [errorRate], states: [] } : { requeued: 2 }),
        });

        render(renderPanel(mock));
        fireEvent.click(await screen.findByTestId("alerts-requeue-parked"));
        await screen.findByText("Requeued 2 parked deliveries");

        await waitFor(() => {
            expect(
                mock.query.mock.calls.filter(([reference]) => (reference as { __lunoraRef: string }).__lunoraRef === ADMIN_FUNCTIONS.getAlerts),
            ).toHaveLength(2);
        });
    });

    it("says nothing was parked when the requeue changed no row", async () => {
        expect.assertions(1);

        const mock = createMockClient({
            query: (reference): unknown => (reference === ADMIN_FUNCTIONS.getAlerts ? { deliveries: [], rules: [errorRate], states: [] } : { requeued: 0 }),
        });

        render(renderPanel(mock));
        fireEvent.click(await screen.findByTestId("alerts-requeue-parked"));

        const result = await screen.findByText("No parked deliveries");

        expect(result.textContent).toContain("No parked");
    });

    it("offers no requeue on an app with no rules", async () => {
        expect.assertions(1);

        render(renderPanel(createClient({ deliveries: [], rules: [], states: [] })));
        await screen.findByTestId("alerts-empty");

        expect(screen.queryByTestId("alerts-requeue-parked")).toBeNull();
    });

    it("shows a refused requeue inline", async () => {
        expect.assertions(1);

        const mock = createMockClient({
            query: (reference): unknown => {
                if (reference === ADMIN_FUNCTIONS.getAlerts) {
                    return { deliveries: [], rules: [errorRate], states: [] };
                }

                throw new Error("admin token required");
            },
        });

        render(renderPanel(mock));
        fireEvent.click(await screen.findByTestId("alerts-requeue-parked"));

        const failure = await screen.findByTestId("alerts-requeue-error");

        expect(failure.textContent).toContain("admin token required");
    });

    it("still lists the incidents and deliveries of rules that were removed when no rule is declared any more", async () => {
        expect.assertions(5);

        render(
            renderPanel(
                createClient({
                    deliveries: [delivery({ deliveredAt: undefined, seq: 4, state: "dropped" })],
                    rules: [],
                    states: [state({ ruleName: "gone", status: "removed" })],
                }),
            ),
        );

        const status = await screen.findByTestId("alerts-status-gone-*");

        expect(status.textContent).toBe("removed");
        expect(screen.getByTestId("alerts-incident-gone-*").textContent).toContain("Rule removed");
        expect(screen.getByTestId("alerts-delivery-state-4").textContent).toBe("dropped");
        // Nothing to act on: the rule is gone, so no write is offered.
        expect(screen.queryByTestId("alerts-resolve-gone-*")).toBeNull();
        expect(screen.queryByTestId("alerts-empty")).toBeNull();
    });

    it("shows a refused write inline on its row", async () => {
        expect.assertions(1);

        const mock = createMockClient({
            query: (reference): unknown => {
                if (reference === ADMIN_FUNCTIONS.getAlerts) {
                    return { deliveries: [], rules: [errorRate], states: [state()] };
                }

                throw new Error("admin token required");
            },
        });

        render(renderPanel(mock));
        fireEvent.click(await screen.findByTestId("alerts-ack-error-spike-*"));

        const failure = await screen.findByTestId("alerts-action-error-error-spike-*");

        expect(failure.textContent).toContain("admin token required");
    });

    it("names the revision the row showed, not the time it was last notified", async () => {
        expect.hasAssertions();

        const mock = createClient({ deliveries: [], rules: [errorRate], states: [state({ lastNotifiedAt: T0 + 9000, updatedAt: T0 + 5000 })] });

        render(renderPanel(mock));
        fireEvent.click(await screen.findByTestId("alerts-ack-error-spike-*"));

        await waitFor(() => {
            expect(mock.query).toHaveBeenCalledWith(
                expect.objectContaining({ __lunoraRef: ADMIN_FUNCTIONS.setAlertState }),
                { revision: T0 + 5000, rule: "error-spike", status: "acked", subject: "*" },
                expect.anything(),
            );
        });
    });

    it("shows the operator why an action on an incident that began again since it was read was refused", async () => {
        expect.assertions(3);

        const mock = createMockClient({
            query: (reference): unknown => {
                if (reference === ADMIN_FUNCTIONS.getAlerts) {
                    return { deliveries: [], rules: [errorRate], states: [state()] };
                }

                throw new Error('setAlertState: the incident of rule "error-spike" for "*" changed since it was read; reload and decide again');
            },
        });

        render(renderPanel(mock));
        fireEvent.click(await screen.findByTestId("alerts-resolve-error-spike-*"));

        const failure = await screen.findByTestId("alerts-action-error-error-spike-*");

        expect(failure.textContent).toContain("changed since it was read");
        expect(failure.getAttribute("role")).toBe("alert");

        // The row is usable again for a decision on what the live read shows now.
        await waitFor(() => {
            expect(screen.getByTestId("alerts-resolve-error-spike-*").hasAttribute("disabled")).toBe(false);
        });
    });

    describe("an incident of the same rule and subject on two shards", () => {
        const shardOf = (mock: MockClientHooks, reference: string): (string | undefined)[] =>
            mock.query.mock.calls
                .filter(([ref]) => (ref as { __lunoraRef?: string }).__lunoraRef === reference)
                .map((call) => (call[2] as { shardKey?: string } | undefined)?.shardKey);

        const switchShard = async (mock: MockClientHooks, shard: string): Promise<void> => {
            fireEvent.change(screen.getByTestId("alerts-shard-input"), { target: { value: shard } });
            // A thrown error, not an `expect`, so the retries of the wait are not counted as assertions.
            await waitFor(() => {
                if (!shardOf(mock, ADMIN_FUNCTIONS.getAlerts).includes(shard)) {
                    throw new Error(`the read of shard ${shard} has not started`);
                }
            });
        };

        it("does not show a refused write of one shard on the other", async () => {
            expect.assertions(2);

            const mock = createMockClient({
                query: (reference): unknown => {
                    if (reference === ADMIN_FUNCTIONS.getAlerts) {
                        return { deliveries: [], rules: [errorRate], states: [state()] };
                    }

                    throw new Error("admin token required");
                },
            });

            render(
                <LunoraProvider client={mock.asClient}>
                    <AlertsPanel initialShardKey="a" />
                </LunoraProvider>,
            );
            fireEvent.click(await screen.findByTestId("alerts-ack-error-spike-*"));

            const failure = await screen.findByTestId("alerts-action-error-error-spike-*");

            expect(failure.textContent).toContain("admin token required");

            await switchShard(mock, "b");

            expect(screen.queryByTestId("alerts-action-error-error-spike-*")).toBeNull();
        });

        it("does not disable the row of one shard while a write is pending on the other", async () => {
            expect.assertions(2);

            const mock = createMockClient({
                query: (reference): unknown =>
                    reference === ADMIN_FUNCTIONS.getAlerts
                        ? { deliveries: [], rules: [errorRate], states: [state()] }
                        : new Promise(() => {
                              // A write that never settles.
                          }),
            });

            render(
                <LunoraProvider client={mock.asClient}>
                    <AlertsPanel initialShardKey="a" />
                </LunoraProvider>,
            );
            fireEvent.click(await screen.findByTestId("alerts-ack-error-spike-*"));

            await waitFor(() => {
                if (!screen.getByTestId("alerts-ack-error-spike-*").hasAttribute("disabled")) {
                    throw new Error("the write has not started");
                }
            });

            expect(screen.getByTestId("alerts-ack-error-spike-*").hasAttribute("disabled")).toBe(true);

            await switchShard(mock, "b");

            expect(screen.getByTestId("alerts-ack-error-spike-*").hasAttribute("disabled")).toBe(false);
        });
    });
});
