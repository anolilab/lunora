import { DatabaseSync } from "node:sqlite";

import type { WhereSqlStrategy } from "@lunora/shard-engine/sql";
import { compileWhereSql, renderSql } from "@lunora/shard-engine/sql";
import { WIRE_TAG } from "@lunora/wire";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { WhereInput } from "../src/index";
import { definePermission, definePolicies, definePolicy, defineRole, explainAccess, forbid } from "../src/index";
import { computeReadBaseWhere } from "../src/rls/middleware";
import { expectPolicy } from "../src/rls/testing";
import { keepsWhere, matchesWhere } from "../src/rls/where-match";

const ownerRead = definePolicy({
    on: "read",
    table: "docs",
    when: ({ auth }) => {
        return { ownerId: auth.userId };
    },
});
const noArchivedRead = forbid({
    on: "read",
    table: "docs",
    when: () => {
        return { archived: true };
    },
});
const anyUpdate = definePolicy({ on: "update", table: "docs", when: () => true });
const noArchivedUpdate = forbid({
    on: "update",
    table: "docs",
    when: () => {
        return { archived: true };
    },
});

describe("forbid", () => {
    it("excludes the rows it matches from a read filter instead of denying the whole read", () => {
        expect.assertions(1);

        const explanation = explainAccess({ identity: { userId: "ada" }, operation: "read", policies: [ownerRead, noArchivedRead], table: "docs" });

        expect(explanation).toMatchObject({
            decision: "filter",
            filter: { AND: [{ ownerId: "ada" }, { NOT: { archived: true } }] },
        });
    });

    it("names the forbid that hides a row the grants reveal, and reports it first", () => {
        expect.assertions(1);

        const explanation = explainAccess({
            identity: { userId: "ada" },
            operation: "read",
            policies: [ownerRead, noArchivedRead],
            row: { archived: true, ownerId: "ada" },
            table: "docs",
        });

        expect(explanation).toStrictEqual({
            allowed: false,
            decision: "deny",
            denied: [1],
            evaluated: [
                { decision: { archived: true }, effect: "forbid", index: 1, reason: "the row matches the forbid predicate", verdict: "deny" },
                { decision: { ownerId: "ada" }, index: 0, reason: "row matches the predicate", verdict: "allow" },
            ],
            matched: [0],
            reason: "forbidden by policy #1: the row matches the forbid predicate",
        });
    });

    it("explains a row a grant's exact comparison admits as allowed, as the query() reader keeps it", () => {
        expect.assertions(1);

        const notAdminPanel = definePolicy({
            on: "read",
            table: "docs",
            when: () => {
                return { name: { ne: "Admin panel" } };
            },
        });

        expect(
            explainAccess({ identity: { userId: "ada" }, operation: "read", policies: [notAdminPanel], row: { name: "ADMIN panel" }, table: "docs" }),
        ).toMatchObject({
            allowed: true,
            decision: "allow",
        });
    });

    it("refuses an insert a forbid on the id would refuse once stored, as the candidate has no id yet", () => {
        expect.assertions(1);

        const anyInsert = definePolicy({ on: "insert", table: "docs", when: () => true });
        const noStoredRows = forbid({
            on: "insert",
            table: "docs",
            when: () => {
                return { _id: { isNull: false } };
            },
        });

        expect(expectPolicy([anyInsert, noStoredRows]).as({ userId: "ada" }).cannot("insert", "docs", { ownerId: "ada" })).toBe(true);
    });

    it("refuses a write a forbid on a path cannot prove outside, when its column is stored wire-encoded", () => {
        expect.assertions(2);

        const noPlan = forbid({
            on: "update",
            table: "docs",
            when: () => {
                return { "profile.plan": { isNull: true } };
            },
        });
        const ada = expectPolicy([anyUpdate, noPlan]).as({ userId: "ada" });

        // The bigint sibling has the global store keep `profile` wire-encoded, where SQL reads `profile.plan` as NULL.
        expect(ada.cannot("update", "docs", { profile: { plan: "pro", quota: 10n } })).toBe(true);
        expect(ada.can("update", "docs", { profile: { plan: "pro", quota: 10 } })).toBe(true);
    });

    it.each([
        ["an expansion a legacy MySQL collation equates", { name: "strasse" }, "Straße"],
        ["an accent a legacy MySQL collation folds in a search", { name: { contains: "cafe" } }, "Café"],
        ["punctuation collations order apart from code units", { name: { lt: "a" } }, "~x"],
    ])("refuses a write it cannot prove outside text compared under %s", (_label, where, name) => {
        expect.assertions(2);

        const refuse = forbid({ on: "update", table: "docs", when: () => where });
        const ada = expectPolicy([anyUpdate, refuse]).as({ userId: "ada" });

        expect(ada.cannot("update", "docs", { name })).toBe(true);
        expect(ada.can("update", "docs", { name: "zed" })).toBe(true);
    });

    it.each([
        ["in an equality", { enabled: { eq: "0" } }],
        ["in a list", { enabled: { in: ["0"] } }],
    ])("refuses a write a boolean against a string cannot prove outside, as the column converts the string %s", (_label, where) => {
        expect.assertions(1);

        const refuse = forbid({ on: "update", table: "docs", when: () => where });

        // Stored as 0, the boolean equals "0" once the integer column converts the bound text.
        expect(expectPolicy([anyUpdate, refuse]).as({ userId: "ada" }).cannot("update", "docs", { enabled: false })).toBe(true);
    });

    it("keeps a grant on a path exact in the query() reader beside an unreadable sibling, and proves only under NOT", () => {
        expect.assertions(2);

        const row = { data: { count: 1n, tenant: "a" } };

        expect(keepsWhere(row, { "data.tenant": { eq: "a" } })).toBe(true);
        expect(keepsWhere(row, { NOT: { "data.tenant": { eq: "b" } } })).toBe(false);
    });

    it("refuses a write a byte range cannot prove outside when one side is a view the stores keep as text", () => {
        expect.assertions(2);

        const fromSixteen = forbid({
            on: "update",
            table: "docs",
            when: () => {
                return { data: { gte: new Uint16Array([0x10]) } };
            },
        });
        const ada = expectPolicy([anyUpdate, fromSixteen]).as({ userId: "ada" });

        // Byte and base64 order both put [0x05] below [0x10, 0x00], but a Uint16Array is stored as text, not bytes.
        expect(ada.cannot("update", "docs", { data: new Uint8Array([0x05]) })).toBe(true);
        expect(ada.cannot("update", "docs", { data: new Uint8Array([0x20]) })).toBe(true);
    });

    it("refuses a write a path list cannot prove outside when a member cannot be bound as JSON", () => {
        expect.assertions(2);

        const levels = (list: unknown[]) =>
            forbid({
                on: "update",
                table: "docs",
                when: () => {
                    return { "meta.level": { in: list } };
                },
            });

        // Postgres and MySQL bind a bigint path operand as NULL, so a miss against the rest of the list is unknown there.
        expect(
            expectPolicy([anyUpdate, levels([7, 10n])])
                .as({ userId: "ada" })
                .cannot("update", "docs", { meta: { level: 3 } }),
        ).toBe(true);
        expect(
            expectPolicy([anyUpdate, levels([7, 10])])
                .as({ userId: "ada" })
                .can("update", "docs", { meta: { level: 3 } }),
        ).toBe(true);
    });

    it.each([
        ["an equality", { score: { eq: 1 } }],
        ["a range", { score: { gt: 5 } }],
        ["a list", { score: { in: [1, 2] } }],
    ])("refuses a write %s cannot prove outside when a number is NaN", (_label, where) => {
        expect.assertions(2);

        const refuse = forbid({ on: "update", table: "docs", when: () => where });
        const ada = expectPolicy([anyUpdate, refuse]).as({ userId: "ada" });

        // An untyped column stores NaN under an ordered key and a REAL column as NULL; neither compares as JS does.
        expect(ada.cannot("update", "docs", { score: Number.NaN })).toBe(true);
        expect(ada.can("update", "docs", { score: 3 })).toBe(true);
    });

    it("refuses a write a contains cannot prove outside when the stored text carries the wire marker", () => {
        expect.assertions(3);

        // An untyped column stores a string that starts with the marker with the marker doubled, which SQL searches.
        const name = `${WIRE_TAG}x`;
        const needle = `${WIRE_TAG.slice(-1)}$`;
        const refuse = forbid({
            on: "update",
            table: "docs",
            when: () => {
                return { name: { contains: needle } };
            },
        });
        const ada = expectPolicy([anyUpdate, refuse]).as({ userId: "ada" });

        expect(name).not.toContain(needle);
        expect(ada.cannot("update", "docs", { name })).toBe(true);
        expect(ada.can("update", "docs", { name: "plain" })).toBe(true);
    });

    it("leaves a row outside the forbid visible", () => {
        expect.assertions(2);

        const ada = expectPolicy([ownerRead, noArchivedRead]).as({ userId: "ada" });

        expect(ada.can("read", "docs", { archived: false, ownerId: "ada" })).toBe(true);
        expect(ada.cannot("read", "docs", { archived: true, ownerId: "ada" })).toBe(true);
    });

    it("denies the whole read when it returns true, whatever the grants say", () => {
        expect.assertions(2);

        const suspended = forbid({ on: "read", table: "docs", when: ({ auth }) => auth.identity?.["suspended"] === true });
        const everything = definePolicy({ on: "read", table: "docs", when: () => true });
        const explanation = explainAccess({
            identity: { identity: { suspended: true }, userId: "ada" },
            operation: "read",
            policies: [everything, suspended],
            table: "docs",
        });

        expect(explanation.reason).toBe("forbidden by policy #1: returned true: every row is forbidden");
        expect(explainAccess({ identity: { userId: "ada" }, operation: "read", policies: [everything, suspended], table: "docs" }).decision).toBe("allow");
    });

    it("refuses an update of a forbidden row though another update policy allows it", () => {
        expect.assertions(1);

        const explanation = explainAccess({ operation: "update", policies: [anyUpdate, noArchivedUpdate], row: { archived: true }, table: "docs" });

        expect(explanation).toMatchObject({ allowed: false, denied: [1], reason: "forbidden by policy #1: the row matches the forbid predicate" });
    });

    it("refuses a patch that moves a row into what it forbids (WITH CHECK)", () => {
        expect.assertions(2);

        const explanation = explainAccess({
            nextRow: { archived: true },
            operation: "update",
            policies: [anyUpdate, noArchivedUpdate],
            row: { archived: false },
            table: "docs",
        });

        expect(explanation.reason).toBe("forbidden by policy #1: the post-image is forbidden (WITH CHECK): the row matches the forbid predicate");
        expect(expectPolicy([anyUpdate, noArchivedUpdate]).as(null).can("update", "docs", { archived: false }, { archived: false })).toBe(true);
    });

    it("never allows on its own: an operation with only forbids is default-denied", () => {
        expect.assertions(1);

        const explanation = explainAccess({ operation: "update", policies: [ownerRead, noArchivedUpdate], row: { archived: false }, table: "docs" });

        expect(explanation.reason).toBe('default-deny: no "update" policy allows it, and a forbid never does');
    });

    it("composes with roles by branching on auth", () => {
        expect.assertions(2);

        const moderate = definePermission("docs:moderate");
        const moderator = defineRole("moderator", { permissions: [moderate] });
        const policies = [anyUpdate, forbid({ on: "update", table: "docs", when: ({ auth }) => (auth.can(moderate) ? undefined : { archived: true }) })];
        const harness = expectPolicy(policies, { roles: [moderator] });

        expect(harness.as({ identity: { roles: ["moderator"] }, userId: "mod" }).can("update", "docs", { archived: true })).toBe(true);
        expect(harness.as({ userId: "ada" }).cannot("update", "docs", { archived: true })).toBe(true);
    });

    it("refuses a row whose compared column is NULL, as the SQL read hides it", () => {
        expect.assertions(2);

        const ada = expectPolicy([
            ownerRead,
            noArchivedRead,
            definePolicy({ on: "insert", table: "docs", when: () => true }),
            forbid({
                on: "insert",
                table: "docs",
                when: () => {
                    return { archived: true };
                },
            }),
        ]).as({ userId: "ada" });

        expect(ada.cannot("read", "docs", { archived: null, ownerId: "ada" })).toBe(true);
        expect(ada.cannot("insert", "docs", { archived: null })).toBe(true);
    });

    it("may share a when with a grant without tripping the duplicate check", () => {
        expect.assertions(1);

        const archived = () => {
            return { archived: true };
        };

        expect(
            definePolicies([definePolicy({ on: "read", table: "docs", when: archived }), forbid({ on: "read", table: "docs", when: archived })]),
        ).toHaveLength(2);
    });
});

/** The read filter a forbid produces must hide the same rows in SQL as in the matcher that gates writes and explains reads. */
describe("forbid read filter: SQL compiler vs JS matcher", () => {
    const database = new DatabaseSync(":memory:");
    const rows = [
        { archived: null, id: "n" },
        { archived: 0, id: "f" },
        { archived: 1, id: "t" },
    ];
    const strategy: WhereSqlStrategy = {
        fieldRef: (field) => sql`"docs".${sql.identifier(field)}`,
        rangeTypeGuard: () => sql`1 = 1`,
        serialize: (value) => value,
    };

    beforeAll(() => {
        database.exec(`CREATE TABLE "docs" ("id" TEXT PRIMARY KEY, "archived" INTEGER)`);
        database.exec(`INSERT INTO "docs" VALUES ('n', NULL), ('f', 0), ('t', 1)`);
    });

    afterAll(() => {
        database.close();
    });

    it("hides the forbidden and the undecided rows in both", () => {
        expect.assertions(2);

        const everything = definePolicy({ on: "read", table: "docs", when: () => true });
        const where = computeReadBaseWhere(
            [
                everything,
                forbid({
                    on: "read",
                    table: "docs",
                    when: () => {
                        return { archived: 1 };
                    },
                }),
            ],
            {
                auth: { can: () => false, roles: [], userId: null },
                ctx: {},
            },
        ) as WhereInput;
        const condition = compileWhereSql(where as never, strategy);
        const { params, sql: text } = renderSql("sqlite", sql`SELECT "docs"."id" FROM "docs" WHERE ${condition} ORDER BY "docs"."id"`);
        const viaSql = database
            .prepare(text)
            .all(...(params as never[]))
            .map((row) => (row as { id: string }).id);

        expect(viaSql).toStrictEqual(["f"]);
        expect(rows.filter((row) => matchesWhere(row, where)).map((row) => row.id)).toStrictEqual(["f"]);
    });

    it("ands every exclusion when two forbids stand over an unrestricted grant", () => {
        expect.assertions(2);

        const noFlag = (column: string) =>
            forbid({
                on: "read",
                table: "docs",
                when: () => {
                    return { [column]: 1 };
                },
            });
        const everything = definePolicy({ on: "read", table: "docs", when: () => true });
        const where = computeReadBaseWhere([everything, noFlag("archived"), noFlag("hidden")], {
            auth: { can: () => false, roles: [], userId: null },
            ctx: {},
        }) as WhereInput;

        expect(where).toStrictEqual({ AND: [{ NOT: { archived: 1 } }, { NOT: { hidden: 1 } }] });
        expect(
            [
                { archived: 0, hidden: 0 },
                { archived: 1, hidden: 0 },
                { archived: 0, hidden: 1 },
            ].map((row) => matchesWhere(row, where)),
        ).toStrictEqual([true, false, false]);
    });
});

/**
 * A table the step does not authorize goes to the `.rls("required")` guard at request
 * time, which refuses it. An explanation that is not told about the schema cannot know
 * that and answers "allowed", so a test asserting a protected table is closed passed
 * against a table every request is refused on, and one asserting it is open passed
 * against a table no request can reach.
 */
describe('explainAccess under .rls("required")', () => {
    const schema = { rlsMode: "required" as const, tables: { audit: {}, docs: {}, lookups: { isPublic: true } } };
    const insertAudit = definePolicy({ on: "insert", table: "audit", when: () => true });

    it("refuses a protected table the step has no policy for", () => {
        expect.assertions(2);

        const explanation = explainAccess({ operation: "read", policies: [ownerRead], schema, table: "audit" });

        expect(explanation.decision).toBe("deny");
        expect(explanation.reason).toBe(
            'table "audit" is protected by .rls("required") and this rls() step has no policy for it, so the schema guard refuses it',
        );
    });

    it("refuses a read of a protected table that has only write policies", () => {
        expect.assertions(2);

        expect(explainAccess({ operation: "read", policies: [insertAudit], row: {}, schema, table: "audit" }).allowed).toBe(false);
        expect(expectPolicy([insertAudit], { schema }).as(null).cannot("read", "audit")).toBe(true);
    });

    it("still lets a .public() table and an unknown table through, and allows without a schema as before", () => {
        expect.assertions(3);

        expect(explainAccess({ operation: "read", policies: [ownerRead], schema, table: "lookups" }).allowed).toBe(true);
        expect(explainAccess({ operation: "insert", policies: [ownerRead], schema, table: "unknown" }).allowed).toBe(true);
        expect(explainAccess({ operation: "read", policies: [insertAudit], row: {}, table: "audit" }).allowed).toBe(true);
    });

    it("leaves the decision to the policies once the step names the table and the operation", () => {
        expect.assertions(1);

        expect(expectPolicy([insertAudit], { schema }).as(null).can("insert", "audit", {})).toBe(true);
    });
});
