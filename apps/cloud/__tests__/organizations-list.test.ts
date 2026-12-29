import { describe, expect, it } from "vitest";

import type { QueryCtx } from "../lunora/_generated/server";
import { getBySlug, list } from "../lunora/organizations";

type Row = Record<string, unknown>;

// An unfiltered `organizations` read throws: one bounded page would drop a member's own org once
// the platform has enough tenants.
const makeCtx = (userId: null | string, tables: Record<string, Row[]>): QueryCtx => {
    const matches = (row: Row, where: Row): boolean => Object.entries(where).every(([key, value]) => row[key] === value);

    const findMany = (table: string) => (args?: { where?: Row }) => {
        if (table === "organizations" && !args?.where) {
            throw new Error("unfiltered read of every organization");
        }

        return Promise.resolve({ page: (tables[table] ?? []).filter((row) => matches(row, args?.where ?? {})) });
    };

    return {
        auth: { getIdentity: () => Promise.resolve(userId ? { subject: userId } : null), userId },
        db: {
            get: (_table: string, id: string) => Promise.resolve((tables["organizations"] ?? []).find((row) => row["_id"] === id) ?? null),
            members: { findMany: findMany("members") },
            organizations: { findMany: findMany("organizations") },
            payment_subscriptions: { findMany: findMany("payment_subscriptions") },
        },
    } as unknown as QueryCtx;
};

const orgs: Row[] = [
    { _id: "org_1", createdAt: 1, name: "Acme", plan: "pro", slug: "acme" },
    { _id: "org_2", createdAt: 2, name: "Globex", plan: "free", slug: "globex" },
    { _id: "org_3", createdAt: 3, name: "Initech", plan: "free", slug: "initech" },
];

describe("organizations.list", () => {
    it("returns exactly the caller's organizations, fetched by id", async () => {
        const ctx = makeCtx("usr_1", {
            members: [
                { organizationId: "org_1", userId: "usr_1" },
                { organizationId: "org_3", userId: "usr_1" },
                { organizationId: "org_2", userId: "usr_other" },
            ],
            organizations: orgs,
        });

        const result = await list.handler(ctx, {});

        expect(result.map((organization) => organization._id).toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["org_1", "org_3"]);
    });

    it("shows the plan the subscriptions grant, not the column the organization was created with", async () => {
        const ctx = makeCtx("usr_1", {
            members: [
                { organizationId: "org_1", userId: "usr_1" },
                { organizationId: "org_3", userId: "usr_1" },
            ],
            organizations: orgs,
            payment_subscriptions: [
                { priceId: "price_pro_monthly", provider: "creem", providerSubscriptionId: "sub_1", referenceId: "org_1", state: "active" },
            ],
        });

        const result = await list.handler(ctx, {});

        expect(result.map((organization) => [organization._id, organization.plan])).toStrictEqual([
            ["org_1", "pro"],
            ["org_3", "free"],
        ]);
    });

    it("returns nothing for a member of nothing, without reading the table", async () => {
        const ctx = makeCtx("usr_lonely", { members: [], organizations: orgs });

        await expect(list.handler(ctx, {})).resolves.toStrictEqual([]);
    });

    it("skips a membership whose organization no longer exists rather than yielding a null row", async () => {
        const ctx = makeCtx("usr_1", { members: [{ organizationId: "org_gone", userId: "usr_1" }], organizations: orgs });

        await expect(list.handler(ctx, {})).resolves.toStrictEqual([]);
    });

    it("refuses an unauthenticated caller", async () => {
        const ctx = makeCtx(null, { members: [], organizations: orgs });

        await expect(list.handler(ctx, {})).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    });
});

describe("organizations.getBySlug", () => {
    it("resolves through the slug index rather than scanning", async () => {
        const ctx = makeCtx("usr_1", { members: [{ organizationId: "org_2", userId: "usr_1" }], organizations: orgs });

        await expect(getBySlug.handler(ctx, { slug: "globex" })).resolves.toMatchObject({ _id: "org_2" });
    });

    it("answers null for an unknown slug", async () => {
        const ctx = makeCtx("usr_1", { members: [], organizations: orgs });

        await expect(getBySlug.handler(ctx, { slug: "nope" })).resolves.toBeNull();
    });
});
