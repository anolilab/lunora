/**
 * A `.withIndex()` range on the second field of a compound index must hold on every branch of a pushed `OR`.
 *
 * The keyset scan splices `<range> AND <scope>`, where the scope carries the pushed filter. When that filter's top
 * node was an `OR`, the range bound only the first branch, so rows outside the range came back. The `single`, `in`
 * cases are controls that never produced an `OR`.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { DatabaseWriterLike, SchemaLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import { whereFilter } from "../src/reader-where-filter";
import createSqliteExec from "./_helpers/node-sqlite";

let harness: ReturnType<typeof createSqliteExec>;

const schema: SchemaLike = {
    tables: {
        items: {
            indexes: [{ fields: ["orgId", "priority"], name: "by_org_priority" }],
            shape: { isPublic: { kind: "boolean" }, orgId: { kind: "string" }, ownerId: { kind: "string" }, priority: { kind: "number" } },
        },
    },
};

const makeWriter = (): DatabaseWriterLike => {
    runShardMigrations(harness.sql, schema);

    let now = 1_700_000_000_000;

    return createShardContextDatabase({
        clock: () => {
            now += 1;

            return now;
        },
        schema,
        sql: harness.sql,
    });
};

const ids = (rows: ReadonlyArray<Record<string, unknown>>): string[] =>
    rows.map((row) => String(row["_id"])).toSorted((left, right) => left.localeCompare(right));

const seed = async (writer: DatabaseWriterLike): Promise<void> => {
    const rows = [
        { _id: "a_low_alice", isPublic: false, orgId: "orgA", ownerId: "alice", priority: 1 },
        { _id: "a_high_alice", isPublic: false, orgId: "orgA", ownerId: "alice", priority: 9 },
        { _id: "a_low_pub", isPublic: true, orgId: "orgA", ownerId: "bob", priority: 2 },
        { _id: "a_high_pub", isPublic: true, orgId: "orgA", ownerId: "bob", priority: 8 },
        { _id: "a_low_carol", isPublic: false, orgId: "orgA", ownerId: "carol", priority: 3 },
        { _id: "b_high_pub", isPublic: true, orgId: "orgB", ownerId: "bob", priority: 7 },
    ];

    for (const row of rows) {
        // eslint-disable-next-line no-await-in-loop -- seed order is irrelevant; sequential keeps creation times distinct
        await writer.insert("items", row, { allowExplicitId: true });
    }
};

const policies = {
    inTwo: {
        predicate: (row: Record<string, unknown>) => row["ownerId"] === "alice" || row["ownerId"] === "bob",
        where: { ownerId: { in: ["alice", "bob"] } },
    },
    or: {
        predicate: (row: Record<string, unknown>) => row["ownerId"] === "alice" || row["isPublic"] === true,
        where: { OR: [{ ownerId: "alice" }, { isPublic: true }] },
    },
    orgIn: {
        predicate: (row: Record<string, unknown>) => row["orgId"] === "orgA" || row["orgId"] === "orgB",
        where: { orgId: { in: ["orgA", "orgB"] } },
    },
    orgOne: { predicate: (row: Record<string, unknown>) => row["orgId"] === "orgA", where: { orgId: { in: ["orgA"] } } },
    single: { predicate: (row: Record<string, unknown>) => row["ownerId"] !== "carol", where: { ownerId: { ne: "carol" } } },
};

const expected = {
    inTwo: ["a_high_alice", "a_high_pub"],
    or: ["a_high_alice", "a_high_pub"],
    orgIn: ["a_high_alice", "a_high_pub"],
    orgOne: ["a_high_alice", "a_high_pub"],
    single: ["a_high_alice", "a_high_pub"],
};

const build = (writer: DatabaseWriterLike, policy: keyof typeof policies) =>
    writer
        .query("items")
        .filter(whereFilter(policies[policy].where, policies[policy].predicate))
        .withIndex("by_org_priority", (q) => q.eq("orgId", "orgA").gte("priority", 5));

describe("a range on the second index field under a pushed filter", () => {
    beforeEach(() => {
        harness = createSqliteExec();
    });

    afterEach(() => {
        harness.close();
    });

    describe.each(["single", "or", "inTwo", "orgOne", "orgIn"] as const)("%s", (policy) => {
        it("collect", async () => {
            expect.hasAssertions();

            const writer = makeWriter();

            await seed(writer);

            await expect(build(writer, policy).collect().then(ids)).resolves.toStrictEqual(expected[policy]);
        });

        it("take", async () => {
            expect.hasAssertions();

            const writer = makeWriter();

            await seed(writer);

            await expect(build(writer, policy).take(10).then(ids)).resolves.toStrictEqual(expected[policy]);
        });

        it("first", async () => {
            expect.hasAssertions();

            const writer = makeWriter();

            await seed(writer);

            const row = await build(writer, policy).first();

            expect(expected[policy]).toContain(row?.["_id"]);
        });

        it("paginate one by one", async () => {
            expect.hasAssertions();

            const writer = makeWriter();

            await seed(writer);

            const seen: string[] = [];
            let cursor: null | string = null;

            for (let step = 0; step < 10; step += 1) {
                // eslint-disable-next-line no-await-in-loop -- cursor chain
                const page = await build(writer, policy).paginate({ cursor, numItems: 1 });

                seen.push(...page.page.map((row) => String(row["_id"])));

                if (page.isDone) {
                    break;
                }

                cursor = page.continueCursor;
            }

            expect(seen.toSorted((left, right) => left.localeCompare(right))).toStrictEqual(expected[policy]);
        });

        it("iterator", async () => {
            expect.hasAssertions();

            const writer = makeWriter();

            await seed(writer);

            const seen: string[] = [];

            for await (const row of build(writer, policy)) {
                seen.push(String(row["_id"]));
            }

            expect(seen.toSorted((left, right) => left.localeCompare(right))).toStrictEqual(expected[policy]);
        });
    });
});
