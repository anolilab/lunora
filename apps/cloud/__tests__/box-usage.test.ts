import { afterEach, describe, expect, it, vi } from "vitest";

import { rollup, summary } from "../lunora/usage";
import { buildOverageReconcileData } from "../src/billing/reconcile";
import { periodStartOf } from "../src/billing/spend";
import { isBillableUsage, isBilledTarget } from "../src/billing/usage";
import { MAX_PENDING_REPORTS, MAX_REPORTS_PER_MINUTE } from "../src/boxes/session-do";
import { MAX_REPORT_AGE_MS, recordBoxReport } from "../src/boxes/usage";
import { fakeControlPlaneDb } from "./_helpers/fake-control-plane-db";
import { makeCtx, owner } from "./_helpers/fake-ctx";
import { boxKey, boxRow, fakeState, handshake, TestBoxSession } from "./support/box-session-fakes";
import type { MemoryStore } from "./support/memory-store";
import { memoryStore } from "./support/memory-store";

/**
 * `inner` behind a meter: counts every read, can hold reads until released,
 * and can fail the next `get`.
 */
const metered = (inner: MemoryStore) => {
    let reads = 0;
    let failures = 0;
    let gate: Promise<void> = Promise.resolve();
    const store: MemoryStore = {
        ...inner,
        findMany: async (...arguments_) => {
            reads += 1;
            await gate;

            return inner.findMany(...arguments_);
        },
        get: async (...arguments_) => {
            reads += 1;
            await gate;

            if (failures > 0) {
                failures -= 1;

                throw new Error("D1 hiccup");
            }

            return inner.get(...arguments_);
        },
    };

    return {
        failNextGet: () => {
            failures += 1;
        },
        /** Hold every read until the returned release is called. */
        hold: (): (() => void) => {
            let release: () => void = () => undefined;

            gate = new Promise<void>((resolve) => {
                release = resolve;
            });

            return release;
        },
        reads: () => reads,
        store,
    };
};

const MINUTE = 60_000;
const NOW = Date.UTC(2026, 9, 2, 12, 0, 0);
const BOX = { _id: "box_1", organizationId: "org_1" };

/** One project on box_1 with a live `web`, one on another box with a live `api`. */
const seeded = () =>
    memoryStore({
        aliasOwnership: [
            { _id: "own_web", alias: "web", projectId: "proj_web" },
            { _id: "own_api", alias: "api", projectId: "proj_api" },
        ],
        deployments: [
            { _id: "dep_web_old", alias: "web", projectId: "proj_web", status: "superseded" },
            { _id: "dep_web", alias: "web", projectId: "proj_web", status: "live" },
            { _id: "dep_api", alias: "api", projectId: "proj_api", status: "live" },
        ],
        platformUsage: [],
        projects: [
            { _id: "proj_web", organizationId: "org_1", placementRef: "box_1" },
            { _id: "proj_api", organizationId: "org_1", placementRef: "box_2" },
        ],
    });

const report = (windowStart: number, perAlias: { alias: string; errors?: number; requests: number }[]) => {
    return {
        perAlias: perAlias.map((entry) => {
            return { errors: 0, ...entry };
        }),
        type: "report" as const,
        windowEnd: windowStart + MINUTE,
        windowStart,
    };
};

describe("recording a box's usage report", () => {
    it("writes one requests row per alias of this box, on its live deployment, tagged with the box and window", async () => {
        const store = seeded();
        const windowStart = NOW - 2 * MINUTE;

        await expect(
            recordBoxReport(
                store,
                BOX,
                report(windowStart, [
                    { alias: "web", requests: 42 },
                    { alias: "api", requests: 7 },
                    { alias: "ghost", requests: 1 },
                    { alias: "web-idle", requests: 0 },
                ]),
                NOW,
            ),
        ).resolves.toStrictEqual({ recorded: 1 });
        expect(store.tables["platformUsage"]).toStrictEqual([
            {
                _id: "platformUsage_1",
                billable: false,
                createdAt: NOW,
                deploymentId: "dep_web",
                kind: "requests",
                organizationId: "org_1",
                periodStart: periodStartOf(windowStart),
                placementRef: "box_1",
                quantity: 42,
                usageKey: `box:box_1:${String(windowStart)}:dep_web:requests`,
                windowEnd: windowStart + MINUTE,
                windowStart,
            },
        ]);
    });

    it("never double-counts a replayed report", async () => {
        const store = seeded();
        const sent = report(NOW - MINUTE, [{ alias: "web", requests: 10 }]);

        await recordBoxReport(store, BOX, sent, NOW);

        await expect(recordBoxReport(store, BOX, sent, NOW + MINUTE)).resolves.toStrictEqual({ dropped: "duplicate" });
        await expect(recordBoxReport(store, BOX, { ...sent, perAlias: [{ alias: "web", errors: 0, requests: 99 }] }, NOW)).resolves.toStrictEqual({
            dropped: "duplicate",
        });
        expect(store.tables["platformUsage"]?.map((row) => row["quantity"])).toStrictEqual([10]);
    });

    it.each([
        ["a window over an hour long", { ...report(NOW - 2 * 60 * MINUTE, []), windowEnd: NOW }],
        ["a window older than a day", report(NOW - MAX_REPORT_AGE_MS - MINUTE, [])],
        ["a window ending in the future", report(NOW + 10 * MINUTE, [])],
    ])("drops %s", async (_name, sent) => {
        const store = seeded();

        await expect(recordBoxReport(store, BOX, { ...sent, perAlias: [{ alias: "web", errors: 0, requests: 5 }] }, NOW)).resolves.toStrictEqual({
            dropped: "out-of-range",
        });
        expect(store.tables["platformUsage"]).toStrictEqual([]);
    });

    it("reads the box's own aliases once, however many junk aliases a report names", async () => {
        const { reads, store } = metered(seeded());
        const junk = Array.from({ length: 499 }, (_, index) => {
            return { alias: `junk-${String(index)}`, requests: 1 };
        });

        await expect(recordBoxReport(store, BOX, report(NOW - MINUTE, [...junk, { alias: "web", requests: 5 }]), NOW)).resolves.toStrictEqual({
            recorded: 1,
        });
        // The duplicate check, the box's projects, that one project's live
        // deployments, and the per-alias usage-key dedupe lookup.
        expect(reads()).toBe(4);
    });

    it("counts nothing for an alias whose project is in another organization", async () => {
        const store = seeded();

        await expect(
            recordBoxReport(store, { _id: "box_1", organizationId: "org_2" }, report(NOW - MINUTE, [{ alias: "web", requests: 3 }]), NOW),
        ).resolves.toStrictEqual({
            recorded: 0,
        });
    });
});

describe("reports over the box's session", () => {
    it("records a minute-aligned report frame once, and ignores an unaligned one", async () => {
        const key = await boxKey();
        const store = seeded();

        store.tables["boxes"] = [boxRow(key)];
        store.tables["domains"] = [];

        const state = fakeState();
        const session = new TestBoxSession(state, store);
        const socket = await handshake(session, state, key, "box_1");
        const windowStart = Math.floor(Date.now() / MINUTE) * MINUTE - MINUTE;
        const frame = (start: number) => JSON.stringify(report(start, [{ alias: "web", requests: 4 }]));

        await session.webSocketMessage(socket, frame(windowStart));
        await session.webSocketMessage(socket, frame(windowStart));
        await session.webSocketMessage(socket, frame(windowStart + 1));

        expect(store.tables["platformUsage"]?.map((row) => [row["windowStart"], row["quantity"]])).toStrictEqual([[windowStart, 4]]);
        expect(socket.closedWith).toBeUndefined();
    });
});

describe("report cost over the box's session", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    const connected = async () => {
        const key = await boxKey();
        const meter = metered(seeded());

        meter.store.tables["boxes"] = [boxRow(key)];
        meter.store.tables["domains"] = [];

        const state = fakeState();
        const session = new TestBoxSession(state, meter.store);
        const socket = await handshake(session, state, key, "box_1");

        return { ...meter, session, socket, state };
    };

    const aligned = (): number => Math.floor(Date.now() / MINUTE) * MINUTE;
    const junkFrame = (windowStart: number) => JSON.stringify(report(windowStart, [{ alias: "junk", requests: 1 }]));
    const processed = (state: ReturnType<typeof fakeState>): string[] => [...state.values.keys()].filter((key) => key.startsWith("report:"));

    it("processes a window once even when it recorded nothing, so a replay costs no D1 read", async () => {
        const { reads, session, socket, store } = await connected();
        const windowStart = aligned() - MINUTE;
        const before = reads();

        await session.webSocketMessage(socket, junkFrame(windowStart));

        const afterFirst = reads();

        expect(afterFirst).toBeGreaterThan(before);

        await session.webSocketMessage(socket, junkFrame(windowStart));
        await session.webSocketMessage(socket, junkFrame(windowStart));

        expect(reads()).toBe(afterFirst);
        expect(store.tables["platformUsage"]).toStrictEqual([]);
    });

    it("caps the reports one socket may send in a minute, and logs what it drops", async () => {
        const warn = vi.spyOn(globalThis.console, "warn").mockImplementation(() => undefined);
        const { session, socket, state } = await connected();
        const base = aligned();

        // Pin the clock inside one minute: every report below lands in the same budget.
        vi.spyOn(Date, "now").mockReturnValue(base + 1000);

        for (let index = 1; index <= MAX_REPORTS_PER_MINUTE + 5; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- frames arrive in order
            await session.webSocketMessage(socket, junkFrame(base - index * MINUTE));
        }

        expect(processed(state)).toHaveLength(MAX_REPORTS_PER_MINUTE);
        expect(warn).toHaveBeenCalledTimes(5);
        expect(socket.closedWith).toBeUndefined();
    });

    it("drops reports beyond the pending bound instead of chaining them", async () => {
        const warn = vi.spyOn(globalThis.console, "warn").mockImplementation(() => undefined);
        const { hold, session, socket, state } = await connected();
        const release = hold();
        const base = aligned();
        const sent = Array.from({ length: MAX_PENDING_REPORTS + 3 }, (_, index) => session.webSocketMessage(socket, junkFrame(base - (index + 1) * MINUTE)));

        release();
        await Promise.all(sent);

        expect(processed(state)).toHaveLength(MAX_PENDING_REPORTS);
        expect(warn).toHaveBeenCalledTimes(3);
    });

    it("keeps recording after one report fails", async () => {
        const { failNextGet, session, socket, state } = await connected();
        const base = aligned();

        failNextGet();
        await session.webSocketMessage(socket, junkFrame(base - MINUTE));
        await session.webSocketMessage(socket, junkFrame(base - 2 * MINUTE));

        expect(processed(state)).toStrictEqual([`report:${String(base - 2 * MINUTE)}`]);
    });

    it("forgets processed windows once they are too old to be recorded anyway", async () => {
        const { session, state } = await connected();
        const now = Date.now();

        state.values.set("report:1", 1);
        state.values.set(`report:${String(now - MINUTE)}`, now - MINUTE);

        await session.alarm();

        expect(processed(state)).toStrictEqual([`report:${String(now - MINUTE)}`]);
    });
});

describe("box usage is never billed (plan 458 D12)", () => {
    const billable = { _id: "u_bill", createdAt: NOW, kind: "requests", organizationId: "org_1", periodStart: periodStartOf(NOW), quantity: 100 };
    const boxed = { ...billable, _id: "u_box", billable: false, placementRef: "box_1", quantity: 1_000_000_000, windowStart: NOW - MINUTE };

    it("reads the explicit billable flag, NULL included", () => {
        expect(isBillableUsage({})).toBe(true);
        expect(isBillableUsage({ billable: null })).toBe(true);
        expect(isBillableUsage({ billable: true })).toBe(true);
        expect(isBillableUsage({ billable: false })).toBe(false);
    });

    it("bills only a cell-placed target's requests: a box's and a connected account's are the customer's", () => {
        expect(isBilledTarget("cloudflare-wfp")).toBe(true);
        expect(isBilledTarget("celld-vps")).toBe(false);
        expect(isBilledTarget("cloudflare-workers")).toBe(false);
    });

    /**
     * A ctx whose `platformUsage` reads answer `rows` as one finished page, whatever
     * the filter — except the roll-up's read of unfinished roll-ups, which none of these rows are.
     */
    const usageCtx = (rows: Record<string, unknown>[]) => {
        const { ctx, ops } = makeCtx({ members: [owner("org_1")] });
        const database = ctx.db as unknown as Record<string, unknown>;

        database["platformUsage"] = {
            findMany: (args?: { where?: Record<string, unknown> }) =>
                Promise.resolve({ continueCursor: null, isDone: true, page: args?.where && "rollupTotal" in args.where ? [] : rows }),
        };

        return { ctx, ops };
    };

    it("leaves box rows out of the period summary", async () => {
        const { ctx } = usageCtx([billable, boxed]);

        await expect(summary.handler(ctx, { organizationId: "org_1" as never, periodStart: periodStartOf(NOW) })).resolves.toMatchObject({ requests: 100 });
    });

    it("leaves box rows out of the overage reconciliation", async () => {
        const data = await buildOverageReconcileData(
            fakeControlPlaneDb({ organizations: [{ _id: "org_1", plan: "free" }], overageDebits: [], platformUsage: [billable, boxed] }),
            periodStartOf(NOW),
        );

        expect(data.inputs[0]?.usage).toStrictEqual({ cpuMs: 0, requests: 100 });
    });

    it("compacts box rows apart from billable ones", async () => {
        const closed = periodStartOf(NOW) - 1;
        const rows = [
            { ...billable, _id: "a", periodStart: closed },
            { ...billable, _id: "b", periodStart: closed },
            { ...boxed, _id: "c", periodStart: closed },
            { ...boxed, _id: "d", periodStart: closed },
        ];
        const { ctx, ops } = usageCtx(rows);

        await rollup.handler(ctx, {});

        expect(ops.filter((op) => op.kind === "patch" && "quantity" in op.patch)).toStrictEqual([
            { id: "a", kind: "patch", patch: { quantity: 200, rollupOf: null, rollupTotal: null } },
            { id: "c", kind: "patch", patch: { quantity: 2_000_000_000, rollupOf: null, rollupTotal: null } },
        ]);
    });
});
