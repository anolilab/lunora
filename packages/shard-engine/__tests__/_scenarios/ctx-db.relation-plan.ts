import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { SchemaLike, SqlExec } from "../../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../../src/ctx-db";
import type { WhereInput } from "../../src/where-types";
import type { SqlHarness } from "../_helpers/sql-harness";

/** The harness factory of the project running this scenario. */
let createHarness: () => SqlHarness;

/**
 * What a pushed-down relation predicate COSTS, asserted on the plan the engine's own SQLite builds for the
 * statement the store emits.
 *
 * The correlation `json_extract(child.__doc__, '$.fk') = parent.id` compared an expression index with a TEXT-affinity
 * column, which SQLite will not do through the index: every parent row scanned the whole child table, so `some` and
 * `none` over 3000 users and 3000 messages took seconds. At a few rows it is invisible, so the plan is what is pinned.
 */
const schema = {
    tables: {
        messages: {
            indexes: [{ fields: ["authorId"], name: "by_author" }],
            relationMap: { reactions: { field: "messageId", kind: "many", references: "_id", table: "reactions" } },
            shape: { authorId: { kind: "string" }, body: { kind: "string" } },
        },
        reactions: {
            indexes: [{ fields: ["messageId"], name: "by_message" }],
            shape: { emoji: { kind: "string" }, messageId: { kind: "string" } },
        },
        users: {
            indexes: [],
            relationMap: { messages: { field: "authorId", kind: "many", references: "_id", table: "messages" } },
            shape: { name: { kind: "string" } },
        },
    },
} as unknown as SchemaLike;

const ROWS = 1000;

const planFor = async (harness: SqlHarness, where: WhereInput, analyze: boolean): Promise<string[]> => {
    runShardMigrations(harness.sql, schema);

    const statements: { params: unknown[]; sql: string }[] = [];
    const capturing: SqlExec = {
        exec: <Row = Record<string, unknown>>(query: string, ...params: unknown[]) => {
            statements.push({ params, sql: query });

            return harness.sql.exec<Row>(query, ...params);
        },
    };
    const writer = createShardContextDatabase({ clock: () => 1_700_000_000_000, relationExistsPushDown: "always", schema, sql: capturing });

    const seed: [string, Record<string, unknown>][] = [];

    for (let index = 0; index < ROWS; index += 1) {
        seed.push(
            ["users", { _id: `u${String(index)}`, name: "n" }],
            ["messages", { _id: `m${String(index)}`, authorId: `u${String(index % 100)}`, body: index % 7 === 0 ? "hey" : "yo" }],
            ["reactions", { _id: `r${String(index)}`, emoji: "x", messageId: `m${String(index)}` }],
        );
    }

    for (const [table, document] of seed) {
        // eslint-disable-next-line no-await-in-loop -- a seed loop: each insert must land before the next.
        await writer.insert(table, document, { allowExplicitId: true });
    }

    if (analyze) {
        harness.sql.exec("ANALYZE");
    }

    statements.length = 0;
    await writer.findMany("users", { where });

    const select = statements.find((statement) => statement.sql.includes("EXISTS"));

    return harness.sql
        .exec(`EXPLAIN QUERY PLAN ${select?.sql ?? ""}`, ...(select?.params ?? []))
        .toArray()
        .map((step) => String(step["detail"]));
};

const runRelationPlanScenarios = (factory: () => SqlHarness): void => {
    createHarness = factory;

    describe("relation push-down plans", () => {
        let harness: SqlHarness;

        beforeEach(() => {
            harness = createHarness();
        });

        afterEach(() => {
            harness.close();
        });

        it.each([
            ["some", false, { messages: { some: { body: "hey" } } }],
            ["none", false, { messages: { none: { body: "hey" } } }],
            ["a nested hop", false, { messages: { some: { reactions: { some: { emoji: "x" } } } } }],
            ["some, after ANALYZE", true, { messages: { some: { body: "hey" } } }],
            ["none, after ANALYZE", true, { messages: { none: { body: "hey" } } }],
        ] as [string, boolean, WhereInput][])(
            "%s looks the children up by the foreign-key index, not by scanning them",
            async (_name, analyze, where) => {
                expect.assertions(2);

                const plan = await planFor(harness, where, analyze);

                expect(plan.some((step) => /^SEARCH __rel_0 (?:EXISTS )?USING (?:COVERING )?INDEX messages_by_author \(<expr>=\?\)$/u.test(step))).toBe(true);
                expect(plan.filter((step) => step.startsWith("SCAN __rel_"))).toStrictEqual([]);
            },
            60_000,
        );
    });
};

export default runRelationPlanScenarios;
