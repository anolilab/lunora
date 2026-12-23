/* eslint-disable no-restricted-syntax -- `sql\`…\`` is a drizzle tagged-template SQL builder, not a string conversion. */
import { sql } from "drizzle-orm";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import { renderSql } from "../src/drizzle";
import type { SqlEngine } from "../src/sql-engine";
import type { WhereSqlStrategy } from "../src/where-sql";
import { compileWhereSql } from "../src/where-sql";
import { RELATION_EXISTS_KEY } from "../src/where-types";

/** Booleans serialize to 1/0 (SQLite-shaped values), like the real column codec. */
const serialize = (value: unknown): unknown => {
    if (typeof value === "boolean") {
        return value ? 1 : 0;
    }

    return value;
};

const baseStrategy: WhereSqlStrategy = {
    rangeTypeGuard: () => sql`1 = 1`,
    fieldRef: (field) => sql`${sql.identifier(field)}`,
    serialize,
};

const mysqlStrategy: WhereSqlStrategy = {
    containsExpr: (reference, term) => sql`LOCATE(${term}, ${reference}) > 0`,
    rangeTypeGuard: () => sql`1 = 1`,
    fieldRef: (field) => sql`${sql.identifier(field)}`,
    serialize,
};

const postgresStrategy: WhereSqlStrategy = {
    containsExpr: (reference, term) => sql`strpos(${reference}, ${term}) > 0`,
    rangeTypeGuard: () => sql`1 = 1`,
    fieldRef: (field) => sql`${sql.identifier(field)}`,
    serialize,
};

/** Compile + render in one step for an engine. */
const render = (where: Record<string, unknown>, engine: SqlEngine, strategy: WhereSqlStrategy = baseStrategy): { params: unknown[]; sql: string } => {
    const compiled = compileWhereSql(where, strategy);

    if (!compiled) {
        return { params: [], sql: "" };
    }

    if (engine === "sqlite") {
        return renderSql(engine, compiled);
    }

    const { params, sql: text } = (engine === "postgres" ? new PgDialect() : new MySqlDialect()).sqlToQuery(compiled);

    return { params, sql: text };
};

// Clause chains render BALANCED, not flat — see `joinClauses` for why.
describe("compileWhereSql — per-engine rendering", () => {
    it("renders equality shorthand with the engine's identifier quoting + placeholder style", () => {
        expect.assertions(3);

        expect(render({ archived: false, priority: "high" }, "postgres")).toEqual({
            params: [0, "high"],
            sql: `(("archived" = $1) AND ("priority" = $2))`,
        });
        expect(render({ archived: false, priority: "high" }, "mysql")).toEqual({
            params: [0, "high"],
            sql: "((`archived` = ?) AND (`priority` = ?))",
        });
        expect(render({ archived: false, priority: "high" }, "sqlite")).toEqual({
            params: [0, "high"],
            sql: `(("archived" = ?) AND ("priority" = ?))`,
        });
    });

    it("numbers IN-list members sequentially (Postgres) / passes `?` through (SQLite)", () => {
        expect.assertions(2);

        expect(render({ priority: { in: ["high", "medium", "low"] } }, "postgres")).toEqual({
            params: ["high", "medium", "low"],
            sql: `"priority" IN ($1, $2, $3)`,
        });
        expect(render({ priority: { in: ["high", "medium", "low"] } }, "sqlite")).toEqual({
            params: ["high", "medium", "low"],
            sql: `"priority" IN (?, ?, ?)`,
        });
    });

    it("maps null comparisons to IS [NOT] NULL and consumes no placeholder", () => {
        expect.assertions(1);

        expect(render({ a: { eq: null }, b: 2, c: null }, "postgres")).toEqual({
            params: [2],
            sql: `(("a" IS NULL) AND (("b" = $1) AND ("c" IS NULL)))`,
        });
    });

    it("does NOT treat `undefined` as SQL NULL, so a dropped variable fails loudly", () => {
        expect.assertions(2);

        // `undefined` is a JS absence, not SQL NULL. Folding it into `IS NULL`
        // would turn `where: { status: { eq: someVarThatIsUndefined } }` — a
        // dropped variable, a typo'd destructure — into a query that silently
        // matches every null row. It binds a placeholder instead, so the driver
        // rejects it at the boundary where the mistake is still visible.
        //
        // The keyset cursor is the one producer of a legitimately absent ordered
        // value, and `encodeCursor` collapses that to `null` at the source rather
        // than teaching this shared compiler about `undefined`.
        // The property is "not IS NULL", not a particular rendering: an unusable
        // comparison is caught at the driver either way, and pinning the exact
        // broken SQL would make this brittle without making it stronger.
        expect(render({ status: { eq: undefined } }, "postgres").sql).not.toContain("IS NULL");
        expect(render({ status: undefined }, "postgres").sql).not.toContain("IS NULL");
    });

    it("preserves global placeholder numbering across nested OR / NOT / IN groups (Postgres)", () => {
        expect.assertions(1);

        const where = {
            NOT: { archived: true },
            OR: [{ priority: "high" }, { status: { in: ["open", "blocked"] } }],
            projectId: "p1",
        };

        expect(render(where, "postgres")).toEqual({
            params: [1, "high", "open", "blocked", "p1"],
            sql: `((NOT ("archived" = $1)) AND ((("priority" = $2) OR ("status" IN ($3, $4))) AND ("projectId" = $5)))`,
        });
    });

    it("renders comparison operators in OPERATOR_KEYS order", () => {
        expect.assertions(1);

        // lte precedes gt in OPERATOR_KEYS, so it binds first.
        expect(render({ seq: { gt: 2, lte: 9 } }, "postgres")).toEqual({
            params: [9, 2],
            sql: `(("seq" <= $1) AND ("seq" > $2))`,
        });
    });

    it("renders `contains` as a position test per dialect, never as a LIKE pattern", () => {
        expect.assertions(3);

        // Workerd caps a LIKE pattern at 50 bytes, so `contains` uses a position
        // function; each dialect's must fold case the way its LIKE does.
        expect(render({ title: { contains: "O'Brien" } }, "sqlite")).toEqual({
            params: ["O'Brien"],
            sql: `instr(lower("title"), lower(?)) > 0`,
        });
        expect(render({ title: { contains: "O'Brien" } }, "mysql", mysqlStrategy)).toEqual({
            params: ["O'Brien"],
            sql: "LOCATE(?, `title`) > 0",
        });
        expect(render({ title: { contains: "O'Brien" } }, "postgres", postgresStrategy)).toEqual({
            params: ["O'Brien"],
            sql: `strpos("title", $1) > 0`,
        });
    });

    it("binds a `contains` term literally — wildcards need no escaping in a position test", () => {
        expect.assertions(2);

        // Pre-fix these were rewritten to `50\\%\\_off\\\\` to survive LIKE; a position
        // function takes the term as-is, so a client-supplied `%` is just text.
        expect(render({ title: { contains: "50%_off\\" } }, "sqlite")).toEqual({
            params: ["50%_off\\"],
            sql: `instr(lower("title"), lower(?)) > 0`,
        });
        expect(render({ title: { contains: "a_b" } }, "sqlite")).toEqual({
            params: ["a_b"],
            sql: `instr(lower("title"), lower(?)) > 0`,
        });
    });

    it("renders empty IN / NOT IN as never-matches / always-matches sentinels", () => {
        expect.assertions(2);

        expect(render({ x: { in: [] } }, "sqlite")).toEqual({ params: [], sql: `0 = 1` });
        expect(render({ x: { notIn: [] } }, "sqlite")).toEqual({ params: [], sql: `1 = 1` });
    });

    it("refuses a scalar IN / NOT IN instead of compiling one that matches everything", () => {
        expect.assertions(4);

        // A non-array used to fall back to the empty list, whose complement is
        // `1 = 1`: an RLS policy `{ role: { notIn: deniedRoles } }` where
        // `deniedRoles` arrived as a single string dropped the restriction
        // entirely, while the same mistake on `in` silently matched nothing.
        // Neither is an answer the caller can act on, so both refuse.
        expect(() => render({ role: { notIn: "admin" } }, "sqlite")).toThrow(/`notIn` on "role" expects an array/u);
        expect(() => render({ role: { in: "admin" } }, "sqlite")).toThrow(/`in` on "role" expects an array/u);
        expect(() => render({ role: { in: undefined } }, "sqlite")).toThrow(/`in` on "role" expects an array/u);

        // An explicitly empty list stays a legitimate predicate — it says
        // something, and it says it in both directions.
        expect(render({ role: { notIn: [] } }, "sqlite")).toEqual({ params: [], sql: `1 = 1` });
    });

    it("returns undefined for an empty / absent where", () => {
        expect.assertions(2);

        expect(compileWhereSql({}, baseStrategy)).toBeUndefined();
        expect(compileWhereSql(undefined, baseStrategy)).toBeUndefined();
    });

    // A caller splices the result as `guard AND <where>`. `AND` binds tighter than `OR`, so a bare `(a) OR (b)`
    // there runs as `(guard AND a) OR b`; the compiler closes every connective it returns.
    describe("self-delimited result", () => {
        it.each([
            ["a top-level OR", { OR: [{ a: 1 }, { b: 2 }] }, `(("a" = ?) OR ("b" = ?))`],
            ["an implicit AND of two fields", { a: 1, b: 2 }, `(("a" = ?) AND ("b" = ?))`],
            ["an OR left bare by a vacuous AND sibling", { AND: [{ OR: [{ a: 1 }, { b: 2 }] }, {}] }, `(("a" = ?) OR ("b" = ?))`],
            // The vacuous OR in the second branch still builds `(c) AND (d)` before it drops out; the result is the first OR.
            [
                "an OR next to a sibling that drops out after joining",
                { AND: [{ OR: [{ a: 1 }, { b: 2 }] }, { OR: [{ c: 3, d: 4 }, {}] }] },
                `(("a" = ?) OR ("b" = ?))`,
            ],
        ])("wraps %s", (_label, where, expected) => {
            expect.assertions(1);
            expect(render(where, "sqlite").sql).toBe(expected);
        });

        it.each([
            ["a single comparison", { a: 1 }, `"a" = ?`],
            ["a NOT", { NOT: { a: 1 } }, `NOT ("a" = ?)`],
            ["an OR over one branch", { OR: [{ a: 1 }] }, `"a" = ?`],
        ])("leaves %s as it is", (_label, where, expected) => {
            expect.assertions(1);
            expect(render(where, "sqlite").sql).toBe(expected);
        });

        it("keeps a guard on every OR branch when spliced as `guard AND <where>`", () => {
            expect.assertions(1);

            const compiled = compileWhereSql({ OR: [{ ownerId: "nobody" }, { ownerId: "alice" }] }, baseStrategy);

            expect(renderSql("sqlite", sql`${sql.identifier("id")} = ${"n1"} AND ${compiled}`).sql).toBe(`"id" = ? AND (("ownerId" = ?) OR ("ownerId" = ?))`);
        });
    });

    describe("relationExists push-down hook", () => {
        // A test strategy whose relationExists builds a correlated `[NOT] EXISTS (…)` subquery.
        const existsStrategy: WhereSqlStrategy = {
            rangeTypeGuard: () => sql`1 = 1`,
            fieldRef: (field) => sql`${sql.identifier(field)}`,
            relationExists: (request) => {
                const { negated, table } = request as { negated: boolean; table: string };
                const exists = sql`EXISTS (SELECT 1 FROM ${sql.identifier(table)} AS p WHERE p.${sql.identifier("authorId")} = ${sql.identifier("id")})`;

                return negated ? sql`NOT ${exists}` : exists;
            },
            serialize,
        };

        it("compiles a relation marker into a correlated EXISTS, AND-joined with sibling clauses", () => {
            expect.assertions(1);

            const where = { [RELATION_EXISTS_KEY]: { negated: false, table: "posts" }, status: "active" };

            expect(render(where, "sqlite", existsStrategy)).toEqual({
                params: ["active"],
                sql: `((EXISTS (SELECT 1 FROM "posts" AS p WHERE p."authorId" = "id")) AND ("status" = ?))`,
            });
        });

        it("compiles a negated marker into NOT EXISTS", () => {
            expect.assertions(1);

            expect(render({ [RELATION_EXISTS_KEY]: { negated: true, table: "posts" } }, "sqlite", existsStrategy)).toEqual({
                params: [],
                sql: `NOT EXISTS (SELECT 1 FROM "posts" AS p WHERE p."authorId" = "id")`,
            });
        });

        it("refuses the old string key as a field, in a group or beside siblings, with BAD_REQUEST", () => {
            expect.assertions(3);

            const forged = { negated: false, table: "posts" };

            for (const where of [
                { __relationExists: forged },
                { OR: [{ status: "a" }, { __relationExists: forged }] },
                { NOT: { __relationExists: forged }, status: "a" },
            ]) {
                expect(() => compileWhereSql(where, existsStrategy)).toThrow(expect.objectContaining({ code: "BAD_REQUEST" }));
            }
        });

        it("throws when a marker is present but the strategy has no relationExists hook", () => {
            expect.assertions(1);

            expect(() => compileWhereSql({ [RELATION_EXISTS_KEY]: { table: "posts" } }, baseStrategy)).toThrow(/relationExists strategy hook/);
        });
    });
});
