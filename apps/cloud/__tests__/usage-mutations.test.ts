import { describe, expect, it } from "vitest";

import type { MutationCtx } from "../lunora/_generated/server";
import { enforceSpendCaps, ingest, rollup, series, setSpendWarning } from "../lunora/usage";
import { DUNNING_GRACE_MS } from "../src/billing/dunning";
import { RATE_CARD } from "../src/billing/spend";
import { UNVERIFIED_METERS } from "../src/billing/usage";
import { hashDeployKey } from "../src/deploy/keys";

/**
 * The money mutations, which had no tests at all.
 *
 * `rollup` is the only place in the system that can DOUBLE-bill, and the D1
 * backend commits each of its writes alone. The survivor records the roll-up
 * before the extras are deleted and takes the total after, so a tick that stops
 * part-way under-counts until the next tick finishes it from that record.
 *
 * `enforceSpendCaps` is the runaway-bill brake. A regression that fails to
 * suspend costs the platform unbounded money; one that lifts a *dunning*
 * suspension restores service to an org that is not paying.
 *
 * `ingest` is called with a tenant-held deploy key, so its negative-quantity
 * guard is what stops a tenant deflating its own metered usage.
 */

type Row = Record<string, unknown>;

const matchesEntry = (actual: unknown, expected: unknown): boolean => {
    const comparison = expected as { gte?: number; lt?: number };

    if (typeof expected === "object" && expected !== null && ("lt" in expected || "gte" in expected)) {
        return (comparison.lt === undefined || (actual as number) < comparison.lt) && (comparison.gte === undefined || (actual as number) >= comparison.gte);
    }

    return actual === expected;
};

const matches = (row: Row, where: Row): boolean => Object.entries(where).every(([key, value]) => matchesEntry(row[key], value));

/** Every db call the mutation made, in order — which is the property under test for `rollup`. */
type Op = { id: string; kind: "delete" } | { id: string; kind: "patch"; patch: Row } | { document: Row; kind: "insert"; table: string };

const makeCtx = (tables: Record<string, Row[]>, now = 1_700_000_000_000, userId: null | string = null): { ctx: MutationCtx; ops: Op[] } => {
    const ops: Op[] = [];
    const select = (table: string, where: Row): Row[] => (tables[table] ?? []).filter((row) => matches(row, where));
    const facade = (table: string) => {
        return {
            findMany: (args?: { orderBy?: Record<string, string>[]; where?: Row }) =>
                Promise.resolve({ continueCursor: null, isDone: true, page: select(table, args?.where ?? {}) }),
        };
    };

    // `ingest` carries `.use(rateLimit("ingest"))`, and `.handler` runs the
    // middleware chain — so the double must also satisfy the limiter's store: a
    // `query(table).withIndex(...).first()` that finds no bucket, which is the
    // first-request path and always allows.
    const emptyQuery: { first: () => Promise<null>; withIndex: () => typeof emptyQuery } = { first: () => Promise.resolve(null), withIndex: () => emptyQuery };

    const ctx = {
        auth: { getIdentity: () => Promise.resolve(null), userId },
        db: {
            alertRules: facade("alertRules"),
            cells: facade("cells"),
            findFirst: () => Promise.resolve(null),
            get: (_table: string, id: string) =>
                Promise.resolve(
                    Object.values(tables)
                        .flat()
                        .find((row) => row["_id"] === id) ?? null,
                ),
            members: facade("members"),
            payment_subscriptions: facade("payment_subscriptions"),
            query: () => emptyQuery,
            delete: (_table: string, id: string) => {
                ops.push({ id, kind: "delete" });

                return Promise.resolve();
            },
            insert: (table: string, document: Row) => {
                ops.push({ document, kind: "insert", table });

                return Promise.resolve("row_1");
            },
            deployKeys: facade("deployKeys"),
            organizations: facade("organizations"),
            patch: (_table: string, id: string, patch: Row) => {
                ops.push({ id, kind: "patch", patch });

                return Promise.resolve();
            },
            platformUsage: facade("platformUsage"),
            usageSourceStatus: facade("usageSourceStatus"),
        },
        now,
        runMutation: () => Promise.resolve(undefined),
        runQuery: () => Promise.resolve(undefined),
    } as unknown as MutationCtx;

    return { ctx, ops };
};

/** A closed-period row (periodStart well below any plausible current period). */
const usageRow = (id: string, quantity: number, over: Row = {}): Row => {
    return { _id: id, kind: "requests", organizationId: "org_1", periodStart: 1000, quantity, ...over };
};

/** The quantity the survivor was patched to, for the convergence assertion. */
const patchedQuantity = (ops: Op[]): number => {
    const patch = ops.find((op) => op.kind === "patch" && "quantity" in op.patch);

    return patch?.kind === "patch" ? (patch.patch["quantity"] as number) : Number.NaN;
};

describe("usage.rollup", () => {
    it("collapses a group to one row carrying the group's total", async () => {
        const { ctx, ops } = makeCtx({ platformUsage: [usageRow("u1", 10), usageRow("u2", 5), usageRow("u3", 1)] });

        const result = await rollup.handler(ctx, {});

        expect(result).toStrictEqual({ compacted: 2 });
        expect(ops.filter((op) => op.kind === "delete").map((op) => op.id)).toStrictEqual(["u2", "u3"]);
        expect(ops.at(-1)).toStrictEqual({ id: "u1", kind: "patch", patch: { quantity: 16, rollupOf: null, rollupTotal: null } });
    });

    /**
     * The invariant the whole design rests on. There is no multi-statement
     * transaction here, so a stop between writes must leave the ledger
     * under-counted, never over-counted — an extra row surviving beside an
     * already-summed survivor is a customer billed twice — and the record of
     * the roll-up must be on the survivor before any row it absorbs is gone.
     */
    it("records the roll-up on the survivor before the first delete, and writes the total after the last", async () => {
        const { ctx, ops } = makeCtx({ platformUsage: [usageRow("u1", 10), usageRow("u2", 5)] });

        await rollup.handler(ctx, {});

        expect(ops).toStrictEqual([
            { id: "u1", kind: "patch", patch: { rollupOf: ["u2"], rollupTotal: 15 } },
            { id: "u2", kind: "delete" },
            { id: "u1", kind: "patch", patch: { quantity: 15, rollupOf: null, rollupTotal: null } },
        ]);
    });

    it("finishes a roll-up an earlier tick stopped after deleting some of its rows", async () => {
        // u2 was deleted before the tick stopped; u3 survived, and the survivor still holds its own 10.
        const { ctx, ops } = makeCtx({
            platformUsage: [usageRow("u1", 10, { rollupOf: ["u2", "u3"], rollupTotal: 16 }), usageRow("u3", 1)],
        });

        await rollup.handler(ctx, {});

        expect(ops.slice(0, 2)).toStrictEqual([
            { id: "u3", kind: "delete" },
            { id: "u1", kind: "patch", patch: { quantity: 16, rollupOf: null, rollupTotal: null } },
        ]);
    });

    it("leaves a single-row group untouched", async () => {
        const { ctx, ops } = makeCtx({ platformUsage: [usageRow("u1", 10)] });

        await expect(rollup.handler(ctx, {})).resolves.toStrictEqual({ compacted: 0 });
        expect(ops).toStrictEqual([]);
    });

    it("groups by org, period AND meter — never sums across them", async () => {
        const { ctx, ops } = makeCtx({
            platformUsage: [
                usageRow("a1", 10),
                usageRow("a2", 5),
                usageRow("b1", 100, { kind: "cpuMs" }),
                usageRow("c1", 7, { organizationId: "org_2" }),
                usageRow("d1", 3, { periodStart: 2000 }),
            ],
        });

        await rollup.handler(ctx, {});

        // Only the two `org_1 / 1000 / requests` rows may merge.
        expect(ops.filter((op) => op.kind === "delete").map((op) => op.id)).toStrictEqual(["a2"]);
        expect(ops.filter((op) => op.kind === "patch").map((op) => op.id)).toStrictEqual(["a1", "a1"]);
    });

    /**
     * Convergence across ticks: a group split by the page boundary collapses in
     * stages, and the total after the second tick must equal the true total.
     */
    it("converges when a group is compacted over two ticks", async () => {
        const first = makeCtx({ platformUsage: [usageRow("u1", 10), usageRow("u2", 5)] });

        await rollup.handler(first.ctx, {});

        const survivorTotal = patchedQuantity(first.ops);
        const second = makeCtx({ platformUsage: [usageRow("u1", survivorTotal), usageRow("u4", 4)] });

        await rollup.handler(second.ctx, {});

        expect(patchedQuantity(second.ops)).toBe(19);
    });
});

describe("usage.series", () => {
    it("charts every page of the period's rows, not only the first", async () => {
        const day = 1_700_000_000_000 - (1_700_000_000_000 % 86_400_000);
        const { ctx } = makeCtx({ members: [{ _id: "mem_1", organizationId: "org_1", role: "owner", userId: "usr_1" }] }, day, "usr_1");
        const pages: Record<string, { continueCursor: null | string; isDone: boolean; page: Row[] }> = {
            first: { continueCursor: "p2", isDone: false, page: [usageRow("u1", 10, { createdAt: day })] },
            p2: { continueCursor: null, isDone: true, page: [usageRow("u2", 5, { createdAt: day })] },
        };

        (ctx.db as unknown as Record<string, unknown>)["platformUsage"] = {
            findMany: (args?: { cursor?: null | string }) => Promise.resolve(pages[args?.cursor ?? "first"]),
        };

        await expect(series.handler(ctx, { organizationId: "org_1" as never, periodStart: 1000 })).resolves.toMatchObject([{ day, requests: 15 }]);
    });
});

/** The real sweep's period bucket — the latch compares against it. */
const thisPeriod = (): number => {
    const now = new Date();

    return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
};

const organization = (over: Row = {}): Row => {
    return { _id: "org_1", cellId: "cell_1", plan: "free", ...over };
};

/** A state-transition patch — not the sweep's rewrite of the admission fast path's accrual. */
const isTransition = (op: Op): boolean => op.kind === "patch" && !("spendNanoCents" in op.patch);

describe("usage.enforceSpendCaps", () => {
    it("caps an organization on the plan its subscriptions grant, not the column it was created with", async () => {
        // The column says enterprise (no cap); with no subscription the org is on free, which has one.
        const { ctx, ops } = makeCtx({
            organizations: [organization({ plan: "enterprise" })],
            platformUsage: [usageRow("u1", 10_000_000_000_000, { periodStart: thisPeriod() })],
        });

        await enforceSpendCaps.handler(ctx, {});

        expect(ops.find((op) => isTransition(op))).toMatchObject({ id: "org_1", patch: { suspendedReason: "spend-cap" } });
    });

    it("suspends an org over its cap and records why", async () => {
        const { ctx, ops } = makeCtx({
            organizations: [organization({ spendCapMinor: 1 })],
            platformUsage: [usageRow("u1", 10_000_000, { periodStart: thisPeriod() })],
        });

        await enforceSpendCaps.handler(ctx, {});

        expect(ops.find((op) => isTransition(op))).toMatchObject({ id: "org_1", patch: { suspendedReason: "spend-cap" } });
        expect(ops.find((op) => op.kind === "insert")).toMatchObject({ document: { action: "organization.suspend" }, table: "auditLog" });
    });

    it("never suspends for the alert-only meters the readback writes display-only", async () => {
        const { ctx, ops } = makeCtx({
            // $1.00: one billed request-hour of these quantities would pass it many times over.
            organizations: [organization({ spendCapMinor: 100 })],
            platformUsage: [...UNVERIFIED_METERS].map((kind, index) =>
                usageRow(`u${String(index)}`, 1e15, { billable: false, kind, periodStart: thisPeriod() }),
            ),
        });

        await enforceSpendCaps.handler(ctx, {});

        expect(ops.filter((op) => isTransition(op))).toStrictEqual([]);
        expect(ops.find((op) => op.kind === "patch")).toMatchObject({ patch: { spendNanoCents: 0 } });
    });

    it("does not re-suspend an org that is already suspended", async () => {
        const { ctx, ops } = makeCtx({
            organizations: [organization({ spendCapMinor: 1, suspendedAt: 1, suspendedReason: "spend-cap" })],
            platformUsage: [usageRow("u1", 10_000_000, { periodStart: thisPeriod() })],
        });

        await enforceSpendCaps.handler(ctx, {});

        expect(ops.filter((op) => op.kind === "patch" && "suspendedReason" in op.patch)).toStrictEqual([]);
    });

    /**
     * The gate that matters most on the recovery side: lifting a DUNNING
     * suspension would restore service to an org that has not paid.
     */
    it("lifts only its own suspensions, never a dunning one", async () => {
        const { ctx, ops } = makeCtx({
            organizations: [organization({ suspendedAt: 1, suspendedReason: "dunning" })],
            platformUsage: [],
        });

        await enforceSpendCaps.handler(ctx, {});

        expect(ops.filter((op) => isTransition(op))).toStrictEqual([]);
    });

    it("does not count a row filed under a future period toward this month's cap", async () => {
        const start = new Date(thisPeriod());
        const { ctx, ops } = makeCtx({
            organizations: [organization({ spendCapMinor: 1 })],
            platformUsage: [usageRow("u1", 10_000_000, { periodStart: Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1) })],
        });

        await enforceSpendCaps.handler(ctx, {});

        expect(ops.filter((op) => op.kind === "patch" && "suspendedReason" in op.patch)).toStrictEqual([]);
        expect(ops.find((op) => op.kind === "patch" && "spendNanoCents" in op.patch)).toMatchObject({ patch: { spendNanoCents: 0 } });
    });

    it("hands a lifted spend-cap suspension to dunning when the payment grace has run out", async () => {
        const now = 1_700_000_000_000;
        const { ctx, ops } = makeCtx(
            { organizations: [organization({ paymentFailedAt: now - DUNNING_GRACE_MS, suspendedAt: 1, suspendedReason: "spend-cap" })], platformUsage: [] },
            now,
        );

        await expect(enforceSpendCaps.handler(ctx, {})).resolves.toMatchObject({ unsuspended: 0 });
        expect(ops.filter((op) => isTransition(op))).toStrictEqual([expect.objectContaining({ id: "org_1", patch: { suspendedReason: "dunning" } })]);
    });

    it("still lifts a spend-cap suspension while a payment failure is inside its grace", async () => {
        const now = 1_700_000_000_000;
        const { ctx, ops } = makeCtx(
            { organizations: [organization({ paymentFailedAt: now - 1000, suspendedAt: 1, suspendedReason: "spend-cap" })], platformUsage: [] },
            now,
        );

        await enforceSpendCaps.handler(ctx, {});

        expect(ops.find((op) => isTransition(op))).toMatchObject({ id: "org_1", patch: { suspendedAt: null, suspendedReason: null } });
    });

    it("lifts a spend-cap suspension once usage is back under the cap", async () => {
        const { ctx, ops } = makeCtx({ organizations: [organization({ suspendedAt: 1, suspendedReason: "spend-cap" })], platformUsage: [] });

        await enforceSpendCaps.handler(ctx, {});

        expect(ops.find((op) => isTransition(op))).toMatchObject({ id: "org_1", patch: { suspendedAt: null, suspendedReason: null } });
    });

    describe("while the cell's billed metering cannot read", () => {
        const cells = [
            { _id: "cell_1", name: "cell-a" },
            { _id: "cell_2", name: "cell-b" },
        ];
        const outage = (over: Row): Row[] => [{ _id: "s1", scopeKey: "cell-a#d1", target: "cloudflare-wfp", ...over }];

        it.each([
            ["is unavailable", { unavailableReason: "storage metering unavailable: no dataset" }],
            ["last failed", { failingSince: 1, lastError: "HTTP 503" }],
        ])("keeps a spend-cap suspension while a billed source %s", async (_case, status) => {
            const { ctx, ops } = makeCtx({
                cells,
                organizations: [organization({ suspendedAt: 1, suspendedReason: "spend-cap" })],
                platformUsage: [],
                usageSourceStatus: outage(status),
            });

            await expect(enforceSpendCaps.handler(ctx, {})).resolves.toMatchObject({ unsuspended: 0 });
            expect(ops.filter((op) => isTransition(op))).toStrictEqual([]);
        });

        it("still suspends on the rows it has when they already exceed the cap", async () => {
            const { ctx, ops } = makeCtx({
                cells,
                organizations: [organization({ spendCapMinor: 1 })],
                platformUsage: [usageRow("u1", 10_000_000, { periodStart: thisPeriod() })],
                usageSourceStatus: outage({ failingSince: 1 }),
            });

            await expect(enforceSpendCaps.handler(ctx, {})).resolves.toMatchObject({ suspended: 1 });
            expect(ops.find((op) => isTransition(op))).toMatchObject({ id: "org_1", patch: { suspendedReason: "spend-cap" } });
        });

        it.each([
            ["another cell's billed source", outage({ failingSince: 1 })[0]],
            // `workersCpu` writes only the alert-only `cpuMs`.
            ["a source of meters it does not bill", { _id: "s2", failingSince: 1, scopeKey: "cell-b#workersCpu", target: "cloudflare-wfp" }],
            // A connected account is on the customer's own Cloudflare bill.
            ["a connected account's source", { _id: "s3", failingSince: 1, scopeKey: "cell-b", target: "cloudflare-workers" }],
        ])("still lifts during an outage of %s", async (_case, status) => {
            const { ctx, ops } = makeCtx({
                cells,
                organizations: [organization({ cellId: "cell_2", suspendedAt: 1, suspendedReason: "spend-cap" })],
                platformUsage: [],
                usageSourceStatus: [status],
            });

            await enforceSpendCaps.handler(ctx, {});

            expect(ops.find((op) => isTransition(op))).toMatchObject({ id: "org_1", patch: { suspendedAt: null, suspendedReason: null } });
        });
    });
});

/** The month before {@link thisPeriod}. */
const lastPeriod = (): number => {
    const start = new Date(thisPeriod());

    return Date.UTC(start.getUTCFullYear(), start.getUTCMonth() - 1, 1);
};

/** About $3 of requests in the current period: over a 1-cent warn, under the default cap. */
const currentSpend = (): Row[] => [usageRow("u1", 10_000_000, { periodStart: thisPeriod() })];

const spendRule = (over: Row = {}): Row => {
    return {
        _id: "rule_1",
        channel: "email",
        destination: "ops@example.com",
        enabled: true,
        name: "Budget",
        organizationId: "org_1",
        target: "spend",
        ...over,
    };
};

const inserted = (ops: Op[], table: string): Row[] => ops.flatMap((op) => (op.kind === "insert" && op.table === table ? [op.document] : []));

describe("usage.enforceSpendCaps soft cap (plan 365 W2)", () => {
    it("fires the org's spend rules once when spend reaches the warn threshold, and latches the period", async () => {
        const { ctx, ops } = makeCtx({
            alertRules: [spendRule(), spendRule({ _id: "rule_off", enabled: false })],
            organizations: [organization({ name: "Acme", spendCapMinor: 1_000_000, spendWarnMinor: 1 })],
            platformUsage: currentSpend(),
        });

        await expect(enforceSpendCaps.handler(ctx, {})).resolves.toStrictEqual({ suspended: 0, unsuspended: 0, warned: 1 });

        expect(ops.find((op) => isTransition(op))).toMatchObject({ id: "org_1", patch: { spendWarnedPeriod: thisPeriod() } });
        expect(inserted(ops, "auditLog")).toMatchObject([{ action: "organization.spend_warn", actorUserId: "system:spend-cap" }]);

        // The disabled rule stays quiet; the enabled one is queued for the drain.
        const alerts = inserted(ops, "alerts");

        expect(alerts).toHaveLength(1);
        expect(alerts[0]).toMatchObject({ organizationId: "org_1", ruleId: "rule_1", status: "firing", target: "spend" });
        expect(String(alerts[0]?.["subject"])).toContain("spend warning");
    });

    it("tells an organization with no spend rule anyway: it gets the default rule, to its owners and admins", async () => {
        const { ctx, ops } = makeCtx({
            organizations: [organization({ name: "Acme", spendCapMinor: 1_000_000, spendWarnMinor: 1 })],
            platformUsage: currentSpend(),
        });

        await expect(enforceSpendCaps.handler(ctx, {})).resolves.toMatchObject({ warned: 1 });

        expect(inserted(ops, "alertRules")).toMatchObject([
            { channel: "email", destination: "org:admins", enabled: true, name: "Spend warnings (default)", organizationId: "org_1", target: "spend" },
        ]);
        expect(inserted(ops, "auditLog")).toContainEqual(expect.objectContaining({ action: "alert_rule.default_created", actorUserId: "system:spend-cap" }));
        expect(inserted(ops, "alerts")).toMatchObject([
            { channel: "email", destination: "org:admins", organizationId: "org_1", status: "firing", target: "spend" },
        ]);
    });

    it("respects a spend rule that was turned off: no default rule, nothing sent", async () => {
        const { ctx, ops } = makeCtx({
            alertRules: [spendRule({ enabled: false })],
            organizations: [organization({ spendCapMinor: 1_000_000, spendWarnMinor: 1 })],
            platformUsage: currentSpend(),
        });

        await enforceSpendCaps.handler(ctx, {});

        expect(inserted(ops, "alertRules")).toStrictEqual([]);
        expect(inserted(ops, "alerts")).toStrictEqual([]);
    });

    it("does not warn again in a period it already warned in", async () => {
        const { ctx, ops } = makeCtx({
            alertRules: [spendRule()],
            organizations: [organization({ spendCapMinor: 1_000_000, spendWarnedPeriod: thisPeriod(), spendWarnMinor: 1 })],
            platformUsage: currentSpend(),
        });

        await expect(enforceSpendCaps.handler(ctx, {})).resolves.toMatchObject({ warned: 0 });
        expect(ops.filter((op) => op.kind === "insert" || isTransition(op))).toStrictEqual([]);
    });

    it("fires a breach alert with the suspension and latches the warning with it", async () => {
        const { ctx, ops } = makeCtx({
            alertRules: [spendRule()],
            organizations: [organization({ name: "Acme", spendCapMinor: 1 })],
            platformUsage: currentSpend(),
        });

        await expect(enforceSpendCaps.handler(ctx, {})).resolves.toStrictEqual({ suspended: 1, unsuspended: 0, warned: 0 });
        expect(ops.find((op) => isTransition(op))).toMatchObject({ patch: { spendWarnedPeriod: thisPeriod(), suspendedReason: "spend-cap" } });
        expect(String(inserted(ops, "alerts")[0]?.["subject"])).toContain("suspended");
    });

    /**
     * A `.global()` row answers NULL for an unset override. Read as an explicit
     * override, that NULL made every org without one uncapped.
     */
    it("caps an org whose override columns are NULL at its plan default", async () => {
        const { ctx } = makeCtx({
            organizations: [organization({ spendCapMinor: null, spendWarnMinor: null })],
            platformUsage: [usageRow("u1", 20_000_000, { periodStart: thisPeriod() })],
        });

        await expect(enforceSpendCaps.handler(ctx, {})).resolves.toMatchObject({ suspended: 1 });
    });

    /** The ledger is the authority: whatever a racing writer left in the accrual, the sweep rewrites it. */
    it("rewrites the admission fast path's accrual from the ledger", async () => {
        const { ctx, ops } = makeCtx({
            organizations: [organization({ spendNanoCents: 1, spendPeriod: 0 })],
            platformUsage: currentSpend(),
        });

        await enforceSpendCaps.handler(ctx, {});

        expect(ops.find((op) => op.kind === "patch" && "spendNanoCents" in op.patch)).toMatchObject({
            id: "org_1",
            patch: { spendNanoCents: 10_000_000 * RATE_CARD.requests.nanoCentsPerUnit, spendPeriod: thisPeriod() },
        });
    });
});

const ingestArgs = (over: Row = {}): Row => {
    return { deployKey: "production:org_1|secret", kind: "requests", organizationId: "org_1", periodStart: 0, quantity: 5, ...over };
};

describe("usage.ingest accrual (plan 365 W3)", () => {
    const keyed = async (organizations: Row[]): Promise<ReturnType<typeof makeCtx>> =>
        makeCtx(
            {
                deployKeys: [{ _id: "dk1", capability: "deploy", hashedKey: await hashDeployKey("production:org_1|secret"), organizationId: "org_1" }],
                organizations,
            },
            Date.now(),
        );

    it("adds a current-period row's cost to the key's org running spend", async () => {
        const { ctx, ops } = await keyed([organization({ spendNanoCents: 100, spendPeriod: thisPeriod() })]);

        await ingest.handler(ctx, ingestArgs({ periodStart: thisPeriod(), quantity: 2 }) as never);

        expect(ops.find((op) => op.kind === "patch")).toMatchObject({
            id: "org_1",
            patch: {
                spendNanoCents: { increment: 2 * RATE_CARD.requests.nanoCentsPerUnit },
                spendPeriod: thisPeriod(),
            },
        });
    });

    /** A tenant-chosen periodStart must not be able to reset its own running spend. */
    it("ignores a row for an earlier period", async () => {
        const { ctx, ops } = await keyed([organization({ spendNanoCents: 100, spendPeriod: thisPeriod() })]);

        await ingest.handler(ctx, ingestArgs({ periodStart: lastPeriod() }) as never);

        expect(ops.filter((op) => op.kind === "patch")).toStrictEqual([]);
    });

    it("refuses a future period", async () => {
        const { ctx, ops } = await keyed([organization()]);
        const nextPeriod = Date.UTC(new Date(thisPeriod()).getUTCFullYear(), new Date(thisPeriod()).getUTCMonth() + 1, 1);

        await expect(ingest.handler(ctx, ingestArgs({ periodStart: nextPeriod }) as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
        expect(ops.filter((op) => op.kind === "insert" && op.table === "platformUsage")).toStrictEqual([]);
    });

    it("refuses a periodStart that is not the first instant of a month", async () => {
        const { ctx, ops } = await keyed([organization()]);

        await expect(ingest.handler(ctx, ingestArgs({ periodStart: thisPeriod() + 1 }) as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
        expect(ops.filter((op) => op.kind === "insert" && op.table === "platformUsage")).toStrictEqual([]);
    });
});

describe("usage.ingest idempotency", () => {
    const statefulCtx = async (): Promise<{ ctx: MutationCtx; state: Record<string, Row[]> }> => {
        const state: Record<string, Row[]> = {
            deployKeys: [{ _id: "dk1", capability: "deploy", hashedKey: await hashDeployKey("production:org_1|secret"), organizationId: "org_1" }],
            organizations: [],
            platformUsage: [],
            usageReceipts: [],
        };
        const facade = (table: string): { findMany: (args?: { where?: Row }) => Promise<{ continueCursor: null; isDone: true; page: Row[] }> } => {
            return {
                findMany: (args?: { where?: Row }) =>
                    Promise.resolve({ continueCursor: null, isDone: true, page: (state[table] ?? []).filter((row) => matches(row, args?.where ?? {})) }),
            };
        };
        const emptyQuery: { first: () => Promise<null>; withIndex: () => typeof emptyQuery } = {
            first: () => Promise.resolve(null),
            withIndex: () => emptyQuery,
        };
        let nextId = 0;
        const ctx = {
            auth: { getIdentity: () => Promise.resolve(null), userId: null },
            db: {
                delete: (table: string, id: string) => {
                    state[table] = (state[table] ?? []).filter((row) => row["_id"] !== id);

                    return Promise.resolve();
                },
                deployKeys: facade("deployKeys"),
                findFirst: () => Promise.resolve(null),
                get: () => Promise.resolve(null),
                insert: (table: string, document: Row) => {
                    if (
                        ((table === "platformUsage" && document["usageKey"] !== undefined) || table === "usageReceipts") &&
                        (state[table] ?? []).some((row) => row["organizationId"] === document["organizationId"] && row["usageKey"] === document["usageKey"])
                    ) {
                        return Promise.reject(new Error(table === "platformUsage" ? "unique usageKey" : "unique receipt"));
                    }

                    nextId += 1;
                    const id = `${table}_${String(nextId)}`;

                    state[table]?.push({ _id: id, ...document });

                    return Promise.resolve(id);
                },
                patch: (_table: string, _id: string, _patch: Row) => Promise.resolve(),
                platformUsage: facade("platformUsage"),
                query: () => emptyQuery,
                usageReceipts: facade("usageReceipts"),
            },
            now: Date.now(),
            runMutation: () => Promise.resolve(undefined),
            runQuery: () => Promise.resolve(undefined),
        } as unknown as MutationCtx;

        return { ctx, state };
    };

    it("keeps keyless reports additive even when two carry the same quantity", async () => {
        const { ctx, state } = await statefulCtx();

        const first = await ingest.handler(ctx, ingestArgs({ periodStart: thisPeriod(), quantity: 100 }) as never);
        const second = await ingest.handler(ctx, ingestArgs({ periodStart: thisPeriod(), quantity: 100 }) as never);

        expect(second).not.toBe(first);
        expect(state.platformUsage).toHaveLength(2);
    });

    it("dedupes a supplied idempotency key, including after roll-up removed the usage row", async () => {
        const { ctx, state } = await statefulCtx();
        const args = ingestArgs({ idempotencyKey: "event-1", periodStart: thisPeriod(), quantity: 100 }) as never;

        const first = await ingest.handler(ctx, args);
        const replay = await ingest.handler(ctx, args);

        expect(replay).toBe(first);
        expect(state.platformUsage).toHaveLength(1);
        expect(state.usageReceipts).toHaveLength(1);

        // Simulate roll-up absorbing/deleting the original row; the receipt must
        // keep the event from being recorded a second time.
        state.platformUsage = [];
        await expect(ingest.handler(ctx, args)).resolves.toBe(first);
        expect(state.platformUsage).toHaveLength(0);
    });
});

describe("usage.setSpendWarning", () => {
    const memberCtx = (role: string): ReturnType<typeof makeCtx> =>
        makeCtx({ members: [{ _id: "m1", organizationId: "org_1", role, userId: "user_1" }], organizations: [organization()] }, undefined, "user_1");

    it("stores the threshold on the verified org, re-arms the latch and audits who set it", async () => {
        const { ctx, ops } = memberCtx("admin");

        await setSpendWarning.handler(ctx, { organizationId: "org_1", warnMinor: 2500 } as never);

        expect(ops.find((op) => op.kind === "patch")).toMatchObject({ id: "org_1", patch: { spendWarnedPeriod: null, spendWarnMinor: 2500 } });
        expect(inserted(ops, "auditLog")).toMatchObject([{ action: "organization.spend_warn_set", actorUserId: "user_1", target: "2500" }]);
    });

    it.each([[-1], [1.5], [1e12]])("rejects %s", async (warnMinor) => {
        const { ctx } = memberCtx("owner");

        await expect(setSpendWarning.handler(ctx, { organizationId: "org_1", warnMinor } as never)).rejects.toThrow("whole number of cents");
    });

    it("refuses a plain member", async () => {
        const { ctx } = memberCtx("member");

        await expect(setSpendWarning.handler(ctx, { organizationId: "org_1", warnMinor: 100 } as never)).rejects.toThrow("requires one of");
    });
});

describe("usage.ingest", () => {
    /**
     * A real, authorized key — otherwise `authorizeDeployKey` throws first and the
     * quantity guard below is never reached. An earlier version of these tests
     * asserted only "it rejects", which passed against the WRONG rejection; the
     * message assertion is what exposed that.
     */
    const authorizedCtx = async (): Promise<MutationCtx> => {
        const key = "production:org_1|secret";
        const hashedKey = await hashDeployKey(key);

        return makeCtx({ deployKeys: [{ _id: "dk1", capability: "deploy", hashedKey, organizationId: "org_1" }] }).ctx;
    };

    /**
     * The deploy key is tenant-held, so this guard is what stops a tenant
     * deflating its own metered usage — and with it the spend-cap suspension and
     * the prepaid-overage debit, both of which sum this column directly.
     */
    it("rejects a negative quantity at the handler guard", async () => {
        const ctx = await authorizedCtx();

        await expect(ingest.handler(ctx, ingestArgs({ quantity: -1 }) as never)).rejects.toThrow("non-negative");
    });

    /**
     * `NaN` and `Infinity` never reach the guard — `v.number()` refuses them at the
     * input boundary. Asserted separately rather than lumped in with the negative
     * case, because "some layer rejected it" is exactly the vague assertion that
     * let an earlier version of this test pass against the wrong rejection.
     */
    it.each([
        [Number.NaN, "NaN"],
        [Number.POSITIVE_INFINITY, "Infinity"],
    ])("rejects %s at the input validator", async (quantity) => {
        const ctx = await authorizedCtx();

        await expect(ingest.handler(ctx, ingestArgs({ quantity }) as never)).rejects.toThrow("Expected number");
    });

    it("rejects a non-finite periodStart", async () => {
        const ctx = await authorizedCtx();

        await expect(ingest.handler(ctx, ingestArgs({ periodStart: Number.NaN }) as never)).rejects.toThrow("Expected number");
    });

    it("accepts an ordinary metered event", async () => {
        const ctx = await authorizedCtx();

        await expect(ingest.handler(ctx, ingestArgs() as never)).resolves.toBeDefined();
    });

    describe("with a project-scoped key", () => {
        /** Key `dk_a` is scoped to project A; `dep_a` belongs to A and `dep_b` to B, both in org_1. */
        const projectCtx = async (): Promise<MutationCtx> => {
            const hashedKey = await hashDeployKey("production:org_1|secret");

            return makeCtx({
                deployKeys: [{ _id: "dk_a", capability: "deploy", hashedKey, organizationId: "org_1", projectId: "proj_a" }],
                deployments: [
                    { _id: "dep_a", organizationId: "org_1", projectId: "proj_a" },
                    { _id: "dep_b", organizationId: "org_1", projectId: "proj_b" },
                ],
            }).ctx;
        };

        it("refuses usage with no deployment, which would bill the whole org", async () => {
            const ctx = await projectCtx();

            await expect(ingest.handler(ctx, ingestArgs() as never)).rejects.toMatchObject({ code: "FORBIDDEN" });
        });

        it("refuses usage for another project's deployment", async () => {
            const ctx = await projectCtx();

            await expect(ingest.handler(ctx, ingestArgs({ deploymentId: "dep_b" }) as never)).rejects.toMatchObject({ code: "FORBIDDEN" });
        });

        it("accepts usage for its own project's deployment", async () => {
            const ctx = await projectCtx();

            await expect(ingest.handler(ctx, ingestArgs({ deploymentId: "dep_a" }) as never)).resolves.toBeDefined();
        });
    });
});
