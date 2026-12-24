import { describe, expect, it } from "vitest";

import { snapshot } from "../lunora/traffic";
import { heldSpans, mergeSpans, rowTenure } from "../src/deploy/tenure";
import type { Row } from "./_helpers/fake-ctx";
import { makeCtx, owner } from "./_helpers/fake-ctx";

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_700_000_000_000;
const A_DESTROYED_AT = NOW - 10 * DAY;
const B_CLAIMED_AT = NOW - 9 * DAY;

/** The second-precision ISO string the reader binds for an epoch-ms bound. */
const iso = (ms: number): string => new Date(Math.floor(ms / 1000) * 1000).toISOString().replace(/\.\d{3}Z$/u, "Z");

/**
 * Org A deleted project `shop` ten days ago; its release rows stay `destroyed`.
 * Org B claimed the released alias a day later. Both read the metering dataset,
 * which is keyed by script name only.
 */
const deployments: Row[] = [
    {
        _id: "dep_a_shop",
        alias: "shop",
        createdAt: NOW - 20 * DAY,
        destroyedAt: A_DESTROYED_AT,
        organizationId: "org_a",
        scriptName: "shop",
        status: "destroyed",
        updatedAt: A_DESTROYED_AT,
    },
    { _id: "dep_a_web", alias: "web", createdAt: NOW - 30 * DAY, organizationId: "org_a", scriptName: "web", status: "live", updatedAt: NOW - 30 * DAY },
    { _id: "dep_b_shop", alias: "shop", createdAt: B_CLAIMED_AT, organizationId: "org_b", scriptName: "shop", status: "live", updatedAt: B_CLAIMED_AT },
];

/** Run `traffic.snapshot` as a member of `organizationId` and return the Analytics SQL requests it sent. */
const read = async (organizationId: string, window: { from: number; to: number }, tables: Record<string, Row[]> = {}) => {
    const { ctx } = makeCtx(
        {
            aliasOwnership: [{ _id: "own_shop", alias: "shop", organizationId: "org_b", projectId: "proj_b" }],
            deployments,
            members: [owner(organizationId)],
            ...tables,
        },
        { now: NOW },
    );
    const requests: { params: Record<string, string>; query: string }[] = [];

    Object.assign(ctx, {
        env: { CLOUDFLARE_ACCOUNT_ID: "acct", CLOUDFLARE_API_TOKEN: "tok" },
        fetch: async (_input: RequestInfo | URL, init?: RequestInit) => {
            requests.push(JSON.parse(typeof init?.body === "string" ? init.body : "{}") as { params: Record<string, string>; query: string });

            return Response.json({ data: [], meta: [], rows: 0 });
        },
    });

    await snapshot.handler(ctx, { organizationId, ...window } as never);

    // The five reads share one WHERE; the country breakdown stands for all of them.
    return requests.find((request) => request.query.includes("blob5 AS key"));
};

describe("traffic.snapshot over an alias that changed hands", () => {
    it("reads a script the org held over the whole window as before, in the IN list", async () => {
        const request = await read("org_a", { from: NOW - 7 * DAY, to: NOW });

        const index = Object.entries(request?.params ?? {})
            .find(([name, value]) => name.startsWith("script") && value === "web")?.[0]
            .slice("script".length);

        expect(request?.query).toMatch(new RegExp(String.raw`index1 IN \([^)]*\$script${String(index)}\b`, "u"));
        expect(request?.params).toMatchObject({ since: iso(NOW - 7 * DAY), to: iso(NOW) });
    });

    it("reads the former holder's released alias only up to its own destroy", async () => {
        const request = await read("org_a", { from: NOW - 15 * DAY, to: NOW });
        const index = Object.entries(request?.params ?? {})
            .find(([name, value]) => name.startsWith("script") && value === "shop")?.[0]
            .slice("script".length);

        expect(index).toBeDefined();
        expect(request?.query).toContain(
            `(index1 = $script${String(index)} AND timestamp > $windowSince${String(index)} AND timestamp <= $windowTo${String(index)})`,
        );
        expect(request?.params[`windowSince${String(index)}`]).toBe(iso(NOW - 15 * DAY));
        expect(request?.params[`windowTo${String(index)}`]).toBe(iso(A_DESTROYED_AT));
    });

    it("does not read the released alias at all once the window starts after the destroy", async () => {
        const request = await read("org_a", { from: NOW - 7 * DAY, to: NOW });

        expect(Object.values(request?.params ?? {})).not.toContain("shop");
    });

    it("reads the new holder's alias only from its own first release", async () => {
        const request = await read("org_b", { from: NOW - 30 * DAY, to: NOW });

        expect(request?.query).toContain("index1 IN ($script0)");
        expect(request?.params).toMatchObject({ script0: "shop", since: iso(B_CLAIMED_AT), to: iso(NOW) });
    });

    it("reads the current holder from its claim, where its earliest releases were purged", async () => {
        const claimedAt = NOW - 25 * DAY;
        const request = await read(
            "org_b",
            { from: NOW - 30 * DAY, to: NOW },
            {
                aliasOwnership: [{ _id: "own_shop", alias: "shop", createdAt: claimedAt, organizationId: "org_b", projectId: "proj_b" }],
                deployments: deployments.slice(2),
            },
        );

        expect(request?.params).toMatchObject({ script0: "shop", since: iso(claimedAt) });
    });

    it("sends nothing for an org whose scripts it held outside the window", async () => {
        await expect(read("org_a", { from: NOW - 40 * DAY, to: NOW - 35 * DAY })).resolves.toBeUndefined();
    });
});

describe("deployment tenure", () => {
    it("holds a row from its creation until its destroy, and while it stands", () => {
        expect(rowTenure({ createdAt: 10, destroyedAt: 20, status: "destroyed", updatedAt: 30 })).toStrictEqual({ sinceMs: 10, untilMs: 20 });
        expect(rowTenure({ createdAt: 10, status: "superseded", updatedAt: 30 })).toStrictEqual({ sinceMs: 10, untilMs: Number.POSITIVE_INFINITY });
    });

    it("ends a destroyed row without a destroy stamp at its last update", () => {
        expect(rowTenure({ createdAt: 10, destroyedAt: null, status: "destroyed", updatedAt: 30 })).toStrictEqual({ sinceMs: 10, untilMs: 30 });
    });

    it("keeps the gap of an alias released and claimed again", () => {
        const spans = heldSpans([
            { createdAt: 10, destroyedAt: 20, status: "destroyed" },
            { createdAt: 15, destroyedAt: 25, status: "destroyed" },
            { createdAt: 40, status: "live" },
        ]);

        expect(spans).toStrictEqual([
            { sinceMs: 10, untilMs: 25 },
            { sinceMs: 40, untilMs: Number.POSITIVE_INFINITY },
        ]);
    });

    it("opens the current tenure at the claim", () => {
        expect(heldSpans([{ createdAt: 40, status: "live" }], 30)).toStrictEqual([{ sinceMs: 30, untilMs: Number.POSITIVE_INFINITY }]);
        expect(mergeSpans([{ sinceMs: 5, untilMs: 5 }])).toStrictEqual([]);
    });
});
