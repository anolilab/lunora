import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { DatabaseWriterLike, SchemaLike, SqlExec } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import { resolveWith } from "../src/relations";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * Exercises `with`-loading, `_count`, and `onDelete` against a real SQLite
 * engine (workerd can't run in the sandbox). The relation machinery is
 * dialect-agnostic, so proving it here proves the same code path D1 takes.
 */

let harness: ReturnType<typeof createSqliteExec>;

const makeWriter = (schema: SchemaLike): DatabaseWriterLike => {
    runShardMigrations(harness.sql, schema);

    return createShardContextDatabase({ clock: () => 1_700_000_000_000, schema, sql: harness.sql });
};

const ids = (docs: Record<string, unknown>[]): unknown[] => docs.map((document_) => document_["_id"]);

describe("ctx-db relations", () => {
    beforeEach(() => {
        harness = createSqliteExec();
    });

    afterEach(() => {
        harness.close();
    });

    describe("with — loading relations", () => {
        const schema: SchemaLike = {
            tables: {
                messages: {
                    indexes: [{ fields: ["authorId"], name: "by_author" }],
                    relationMap: {
                        author: { field: "authorId", kind: "one", references: "_id", table: "users" },
                        reactions: { field: "messageId", kind: "many", references: "_id", table: "reactions" },
                    },
                    shape: { authorId: { kind: "string" }, body: { kind: "string" } },
                },
                reactions: {
                    indexes: [{ fields: ["messageId"], name: "by_message" }],
                    shape: { emoji: { kind: "string" }, messageId: { kind: "string" } },
                },
                users: {
                    indexes: [],
                    relationMap: {
                        messages: { field: "authorId", kind: "many", references: "_id", table: "messages" },
                    },
                    shape: { name: { kind: "string" } },
                },
            },
        };

        const seed = async (writer: DatabaseWriterLike): Promise<void> => {
            await writer.insert("users", { _id: "u1", name: "Ada" }, { allowExplicitId: true });
            await writer.insert("users", { _id: "u2", name: "Linus" }, { allowExplicitId: true });
            await writer.insert("messages", { _id: "m1", authorId: "u1", body: "hi" }, { allowExplicitId: true });
            await writer.insert("messages", { _id: "m2", authorId: "u1", body: "yo" }, { allowExplicitId: true });
            await writer.insert("messages", { _id: "m3", authorId: "u2", body: "hey" }, { allowExplicitId: true });
            await writer.insert("reactions", { _id: "r1", emoji: "👍", messageId: "m1" }, { allowExplicitId: true });
            await writer.insert("reactions", { _id: "r2", emoji: "🎉", messageId: "m1" }, { allowExplicitId: true });
            await writer.insert("reactions", { _id: "r3", emoji: "🔥", messageId: "m2" }, { allowExplicitId: true });
        };

        it("loads a one relation as Doc | null", async () => {
            expect.assertions(3);

            const writer = makeWriter(schema);

            await seed(writer);

            const { page } = await writer.findMany("messages", { where: { authorId: "u1" }, with: { author: true } });

            expect(page).toHaveLength(2);
            expect((page[0]!["author"] as Record<string, unknown>)["name"]).toBe("Ada");
            expect((page[1]!["author"] as Record<string, unknown>)["_id"]).toBe("u1");
        });

        it("one relation with no match attaches null", async () => {
            expect.assertions(1);

            const writer = makeWriter(schema);

            await writer.insert("messages", { _id: "m9", authorId: "ghost", body: "?" }, { allowExplicitId: true });

            const { page } = await writer.findMany("messages", { with: { author: true } });

            expect(page[0]!["author"]).toBeNull();
        });

        it("loads a many relation as Doc[] grouped per parent", async () => {
            expect.assertions(2);

            const writer = makeWriter(schema);

            await seed(writer);

            const { page } = await writer.findMany("users", { with: { messages: true } });
            const ada = page.find((row) => row["_id"] === "u1")!;
            const linus = page.find((row) => row["_id"] === "u2")!;

            expect(ids(ada["messages"] as Record<string, unknown>[])).toEqual(["m1", "m2"]);
            expect(ids(linus["messages"] as Record<string, unknown>[])).toEqual(["m3"]);
        });

        it("applies relationBaseWhere to a many relation (RLS filter on the hop)", async () => {
            expect.assertions(2);

            const writer = makeWriter(schema);

            await seed(writer);

            // The child read policy: only messages with body "hi" are visible.
            const { page } = await writer.findMany("users", {
                relationBaseWhere: (table) => (table === "messages" ? { body: "hi" } : undefined),
                with: { messages: true },
            });
            const ada = page.find((row) => row["_id"] === "u1")!;
            const linus = page.find((row) => row["_id"] === "u2")!;

            // m1 (body "hi") survives; m2 ("yo") and m3 ("hey") are filtered out.
            expect(ids(ada["messages"] as Record<string, unknown>[])).toEqual(["m1"]);
            expect(linus["messages"]).toEqual([]);
        });

        it("threads relationBaseWhere into nested with + _count", async () => {
            expect.assertions(2);

            const writer = makeWriter(schema);

            await seed(writer);

            // Filter reactions to "👍" (only r1, on m1). messages aren't filtered.
            const { page } = await writer.findMany("users", {
                relationBaseWhere: (table) => (table === "reactions" ? { emoji: "👍" } : undefined),
                where: { _id: "u1" },
                with: { messages: { with: { _count: { reactions: true }, reactions: true } } },
            });
            const messages = page[0]!["messages"] as Record<string, unknown>[];
            const m1 = messages.find((row) => row["_id"] === "m1")!;

            // Nested relation load + the _count both honour the reactions filter.
            expect(ids(m1["reactions"] as Record<string, unknown>[])).toEqual(["r1"]);
            expect((m1["_count"] as Record<string, number>)["reactions"]).toBe(1);
        });

        it("applies relationMask to hydrated children at every nesting depth", async () => {
            expect.assertions(2);

            const writer = makeWriter(schema);

            await seed(writer);

            // The column-level twin of `relationBaseWhere`: masking is a middleware
            // ABOVE ctx.db, so without this hook a `with` hop returns the child's
            // masked columns in the clear — and a chained `with` reaches tables the
            // caller could not read directly.
            const { page } = await writer.findMany("users", {
                relationMask: (table, rows) =>
                    table === "reactions"
                        ? rows.map((row) => {
                              return { ...row, emoji: null };
                          })
                        : rows,
                where: { _id: "u1" },
                with: { messages: { with: { reactions: true } } },
            });
            const messages = page[0]!["messages"] as Record<string, unknown>[];
            const m1 = messages.find((row) => row["_id"] === "m1")!;
            const reactions = m1["reactions"] as Record<string, unknown>[];

            expect(reactions.length).toBeGreaterThan(0);
            expect(reactions.every((row) => row["emoji"] === null)).toBe(true);
        });

        it("many relation with no children attaches []", async () => {
            expect.assertions(1);

            const writer = makeWriter(schema);

            await writer.insert("users", { _id: "u3", name: "Loner" }, { allowExplicitId: true });

            const { page } = await writer.findMany("users", { where: { _id: "u3" }, with: { messages: true } });

            expect(page[0]!["messages"]).toEqual([]);
        });

        it("nested with recurses (users → messages → reactions)", async () => {
            expect.assertions(1);

            const writer = makeWriter(schema);

            await seed(writer);

            const { page } = await writer.findMany("users", { where: { _id: "u1" }, with: { messages: { with: { reactions: true } } } });
            const messages = page[0]!["messages"] as Record<string, unknown>[];
            const m1 = messages.find((row) => row["_id"] === "m1")!;

            expect(ids(m1["reactions"] as Record<string, unknown>[])).toEqual(["r1", "r2"]);
        });

        it("nested where + orderBy + limit apply to a many relation", async () => {
            expect.assertions(1);

            const writer = makeWriter(schema);

            await seed(writer);

            const { page } = await writer.findMany("messages", {
                where: { _id: "m1" },
                with: { reactions: { limit: 1, orderBy: [{ emoji: "desc" }] } },
            });
            const reactions = page[0]!["reactions"] as Record<string, unknown>[];

            expect(reactions).toHaveLength(1);
        });

        it("bounds the FETCH by a nested limit, and still gives every parent its own n", async () => {
            expect.assertions(3);

            // `nested.limit` used to be a post-fetch `slice`: a page of parents
            // asking for n children each read EVERY child of ALL of them and threw
            // the rest away — unbounded in exactly the way a `limit` reads as
            // preventing. It is now one bounded read per parent key.
            //
            // Fanning out is what makes the bound possible at all: a single
            // batched `IN (...)` read has no per-parent `LIMIT`, so one parent's
            // children would eat the budget and the rest would come back empty.
            const seen: string[] = [];
            const recording: SqlExec = {
                exec: (query: string, ...parameters: unknown[]) => {
                    seen.push(query);

                    return harness.sql.exec(query, ...parameters);
                },
            };

            runShardMigrations(recording, schema);

            const writer = createShardContextDatabase({ clock: () => 1_700_000_000_000, schema, sql: recording });

            await seed(writer);
            seen.length = 0;

            const { page } = await writer.findMany("messages", {
                orderBy: [{ _id: "asc" }],
                with: { reactions: { limit: 1, orderBy: [{ emoji: "asc" }] } },
            });

            // m1 has two reactions and m2 one: both get exactly their own 1,
            // and each is the first under the nested `orderBy` (🎉 sorts before
            // 👍), which a global `LIMIT 1` over the batch could not have given.
            expect(ids(page[0]!["reactions"] as Record<string, unknown>[])).toEqual(["r2"]);
            expect(ids(page[1]!["reactions"] as Record<string, unknown>[])).toEqual(["r3"]);

            // The bound in the emitted SQL. Every read of the child table is
            // limited; before, the one child read had no LIMIT at all.
            const childReads = seen.filter((query) => query.includes(`FROM "reactions"`) && query.includes("ORDER BY"));

            expect(childReads.every((query) => /\bLIMIT\b/u.test(query))).toBe(true);
        });

        it("stops fanning out past the read budget and falls back to one batched read", async () => {
            expect.assertions(3);

            // The fan-out costs one read per parent key, and on a `fetcher`
            // backed by D1 or Hyperdrive each of those is a Workers SUBREQUEST
            // against a hard per-request cap. Past `MAX_FANOUT_READS` parents the
            // loader goes back to one batched read plus the post-fetch slice, so
            // a wide page runs at all rather than failing on the budget.
            const seen: string[] = [];
            const recording: SqlExec = {
                exec: (query: string, ...parameters: unknown[]) => {
                    seen.push(query);

                    return harness.sql.exec(query, ...parameters);
                },
            };

            runShardMigrations(recording, schema);

            const writer = createShardContextDatabase({ clock: () => 1_700_000_000_000, schema, sql: recording });

            // 40 parents — comfortably over the 32-read budget — each with two
            // children, so the cap is doing real work in both branches.
            const parentCount = 40;

            for (let index = 0; index < parentCount; index += 1) {
                const messageId = `w${String(index)}`;

                // eslint-disable-next-line no-await-in-loop -- sequential seeding: one SQLite handle, and the row order is the fixture
                await writer.insert("messages", { _id: messageId, authorId: "u1", body: "wide" }, { allowExplicitId: true });
                // eslint-disable-next-line no-await-in-loop -- same handle
                await writer.insert("reactions", { _id: `${messageId}-a`, emoji: "🎉", messageId }, { allowExplicitId: true });
                // eslint-disable-next-line no-await-in-loop -- same handle
                await writer.insert("reactions", { _id: `${messageId}-b`, emoji: "👍", messageId }, { allowExplicitId: true });
            }

            seen.length = 0;

            const { page } = await writer.findMany("messages", {
                limit: parentCount,
                orderBy: [{ _id: "asc" }],
                with: { reactions: { limit: 1, orderBy: [{ emoji: "asc" }] } },
            });

            const childReads = seen.filter((query) => query.includes(`FROM "reactions"`));

            // One read for all 40 parents, not 40. Without the budget this is
            // `parentCount`, which is the subrequest spend the cap exists to stop.
            expect(childReads).toHaveLength(1);

            // The fallback still answers correctly: every parent gets its own n,
            // sliced from the batched read rather than bounded by it.
            expect(page).toHaveLength(parentCount);
            expect(page.every((row) => (row["reactions"] as Record<string, unknown>[]).length === 1)).toBe(true);
        });

        it("spends the fan-out budget across nested levels, not per level", async () => {
            expect.assertions(3);

            // A per-LEVEL cap bounds nothing. Each level-1 fan-out read resolves
            // its own nested `with` inside its own fetcher call, seeing only its
            // own `cap` parents — under any per-level threshold — so the levels
            // multiply instead of falling back. The budget is therefore a total,
            // shared by reference across every level of one read.
            const seen: string[] = [];
            const recording: SqlExec = {
                exec: (query: string, ...parameters: unknown[]) => {
                    seen.push(query);

                    return harness.sql.exec(query, ...parameters);
                },
            };

            runShardMigrations(recording, schema);

            const writer = createShardContextDatabase({ clock: () => 1_700_000_000_000, schema, sql: recording });

            // 20 users, each with 3 messages, each message with 3 reactions.
            // Level 1 spends 20 of the 32, leaving 12 — far fewer than the 60
            // distinct messages level 2 would need, so level 2 goes batched.
            for (let user = 0; user < 20; user += 1) {
                const userId = `u${String(user)}`;

                // eslint-disable-next-line no-await-in-loop -- sequential seeding on one SQLite handle
                await writer.insert("users", { _id: userId, name: "n" }, { allowExplicitId: true });

                for (let message = 0; message < 3; message += 1) {
                    const messageId = `${userId}-m${String(message)}`;

                    // eslint-disable-next-line no-await-in-loop -- same handle
                    await writer.insert("messages", { _id: messageId, authorId: userId, body: "b" }, { allowExplicitId: true });

                    for (let reaction = 0; reaction < 3; reaction += 1) {
                        // eslint-disable-next-line no-await-in-loop -- same handle
                        await writer.insert("reactions", { _id: `${messageId}-r${String(reaction)}`, emoji: "🎉", messageId }, { allowExplicitId: true });
                    }
                }
            }

            seen.length = 0;

            const { page } = await writer.findMany("users", {
                limit: 20,
                orderBy: [{ _id: "asc" }],
                with: { messages: { limit: 2, orderBy: [{ _id: "asc" }], with: { reactions: { limit: 2, orderBy: [{ _id: "asc" }] } } } },
            });

            // A fan-out read pins one parent key with `=`; the batched fallback
            // asks for them all with `IN (...)`. That is what separates budgeted
            // reads from the unbudgeted fallback in the recorded SQL.
            const childReads = seen.filter((query) => query.includes(`FROM "messages"`) || query.includes(`FROM "reactions"`));
            const fannedOut = childReads.filter((query) => !query.includes("IN (")).length;

            // The invariant: fan-out spend is a TOTAL across levels. 20 goes at
            // level 1 and the remaining 12 at level 2, after which level 2 falls
            // back. Bounded per level instead, level 2 alone would fan out 40
            // more (2 per level-1 read) and nothing would stop a third level.
            expect(fannedOut).toBe(32);
            expect(fannedOut).toBeLessThanOrEqual(32);

            // And the caps still hold in the batched branch.
            const messages = page[0]!["messages"] as Record<string, unknown>[];

            expect(messages.every((row) => (row["reactions"] as Record<string, unknown>[]).length === 2)).toBe(true);
        });

        it("does not spend fan-out budget on a relation that reads nothing", async () => {
            expect.assertions(2);

            // `limit: 0` is answered without a single read, so charging the
            // shared budget for it lets a zero-limit relation exhaust the
            // allowance and push a LATER capped relation onto the unbounded
            // batched path — the exact over-fetch the budget exists to prevent.
            const seen: string[] = [];
            const recording: SqlExec = {
                exec: (query: string, ...parameters: unknown[]) => {
                    seen.push(query);

                    return harness.sql.exec(query, ...parameters);
                },
            };

            runShardMigrations(recording, schema);

            const writer = createShardContextDatabase({ clock: () => 1_700_000_000_000, schema, sql: recording });

            await seed(writer);
            seen.length = 0;

            const { page } = await writer.findMany("messages", {
                orderBy: [{ _id: "asc" }],
                with: { reactions: { limit: 0 } },
            });

            // Nothing is read for the relation at all...
            expect(seen.filter((query) => query.includes(`FROM "reactions"`))).toHaveLength(0);

            // ...and every parent still gets its (empty) array.
            expect(page.every((row) => (row["reactions"] as Record<string, unknown>[]).length === 0)).toBe(true);
        });

        it("_count attaches per-parent aggregate without loading rows", async () => {
            expect.assertions(4);

            const writer = makeWriter(schema);

            await seed(writer);

            const { page } = await writer.findMany("messages", { orderBy: [{ _id: "asc" }], with: { _count: { reactions: true } } });

            expect((page[0]!["_count"] as Record<string, number>)["reactions"]).toBe(2);
            expect((page[1]!["_count"] as Record<string, number>)["reactions"]).toBe(1);
            expect((page[2]!["_count"] as Record<string, number>)["reactions"]).toBe(0);
            expect(page[0]!["reactions"]).toBeUndefined();
        });

        it("_count excludes rows hidden by a flat-column read policy (grouped WHERE ANDs the policy)", async () => {
            // The grouped-count WHERE must AND policyWhere so a _count can never reveal
            // child rows the caller couldn't read.
            expect.assertions(2);

            const writer = makeWriter(schema);

            await seed(writer);

            // Policy: only "👍" reactions are visible.
            const { page } = await writer.findMany("messages", {
                orderBy: [{ _id: "asc" }],
                relationBaseWhere: (table) => (table === "reactions" ? { emoji: "👍" } : undefined),
                with: { _count: { reactions: true } },
            });

            // m1 has r1 (👍) + r2 (🎉); policy hides r2 → count is 1.
            // m2 has r3 (🔥); policy hides it → count is 0.
            expect((page[0]!["_count"] as Record<string, number>)["reactions"]).toBe(1);
            expect((page[1]!["_count"] as Record<string, number>)["reactions"]).toBe(0);
        });

        it("_count with a relation-predicate read policy returns correct counts (not zeroed)", async () => {
            // CORRECTNESS FIX: policyWhere from relationBaseWhere may be a relation
            // predicate (e.g. {author:{is:{name:"Ada"}}}). Without resolveAggregateRelations
            // the predicate is compiled as scalar equality → always false → every _count = 0.
            // This test FAILS without the fix and passes with it.
            expect.assertions(2);

            // Extend the schema: reactions gain a userId FK + relation to users.
            const extSchema: SchemaLike = {
                tables: {
                    messages: {
                        indexes: [{ fields: ["authorId"], name: "by_author" }],
                        relationMap: {
                            reactions: { field: "messageId", kind: "many", references: "_id", table: "reactions" },
                        },
                        shape: { authorId: { kind: "string" }, body: { kind: "string" } },
                    },
                    reactions: {
                        indexes: [
                            { fields: ["messageId"], name: "by_message" },
                            { fields: ["userId"], name: "by_user" },
                        ],
                        relationMap: {
                            author: { field: "userId", kind: "one", references: "_id", table: "users" },
                        },
                        shape: { emoji: { kind: "string" }, messageId: { kind: "string" }, userId: { kind: "string" } },
                    },
                    users: { indexes: [], shape: { name: { kind: "string" } } },
                },
            };

            const writer = makeWriter(extSchema);

            await writer.insert("users", { _id: "u1", name: "Ada" }, { allowExplicitId: true });
            await writer.insert("users", { _id: "u2", name: "Bot" }, { allowExplicitId: true });
            await writer.insert("messages", { _id: "m1", authorId: "u1", body: "hi" }, { allowExplicitId: true });
            await writer.insert("messages", { _id: "m2", authorId: "u2", body: "hey" }, { allowExplicitId: true });
            // m1: r1 by Ada (✓), r2 by Bot (✗ under policy)
            // m2: r3 by Ada (✓)
            await writer.insert("reactions", { _id: "r1", emoji: "👍", messageId: "m1", userId: "u1" }, { allowExplicitId: true });
            await writer.insert("reactions", { _id: "r2", emoji: "🎉", messageId: "m1", userId: "u2" }, { allowExplicitId: true });
            await writer.insert("reactions", { _id: "r3", emoji: "🔥", messageId: "m2", userId: "u1" }, { allowExplicitId: true });

            // RLS: only reactions whose author is "Ada" are visible.
            // This is a RELATION predicate on reactions: {author:{is:{name:"Ada"}}}.
            const { page } = await writer.findMany("messages", {
                orderBy: [{ _id: "asc" }],
                relationBaseWhere: (table) => (table === "reactions" ? { author: { is: { name: "Ada" } } } : undefined),
                with: { _count: { reactions: true } },
            });

            // Without the fix, both would be 0 (relation predicate compiled as scalar → no match).
            // With the fix: m1 → 1 (r1 by Ada), m2 → 1 (r3 by Ada).
            expect((page[0]!["_count"] as Record<string, number>)["reactions"]).toBe(1);
            expect((page[1]!["_count"] as Record<string, number>)["reactions"]).toBe(1);
        });

        it("_count resolves a relation predicate in the child policy under that relation's own policy", async () => {
            expect.assertions(2);

            const policedSchema: SchemaLike = {
                tables: {
                    messages: {
                        indexes: [],
                        relationMap: { reactions: { field: "messageId", kind: "many", references: "_id", table: "reactions" } },
                        shape: { body: { kind: "string" } },
                    },
                    reactions: {
                        indexes: [{ fields: ["messageId"], name: "by_message" }],
                        relationMap: { author: { field: "userId", kind: "one", references: "_id", table: "users" } },
                        shape: { messageId: { kind: "string" }, userId: { kind: "string" } },
                    },
                    users: { indexes: [], shape: { name: { kind: "string" } } },
                },
            };

            const writer = makeWriter(policedSchema);

            await writer.insert("users", { _id: "u1", name: "Ada" }, { allowExplicitId: true });
            await writer.insert("messages", { _id: "m1", body: "hi" }, { allowExplicitId: true });
            await writer.insert("reactions", { _id: "r1", messageId: "m1", userId: "u1" }, { allowExplicitId: true });

            // The reactions policy filters by its author; the users policy hides Ada. Counting r1
            // would confirm that a user named "Ada" exists, which the caller cannot read.
            const policies: Record<string, Record<string, unknown>> = { reactions: { author: { is: { name: "Ada" } } }, users: { name: "nobody" } };
            const { page } = await writer.findMany("messages", {
                relationBaseWhere: (table) => policies[table],
                with: { _count: { reactions: true } },
            });

            expect(page).toHaveLength(1);
            expect((page[0]!["_count"] as Record<string, number>)["reactions"]).toBe(0);
        });

        it("_count works with numeric FK values (SQL→JS key-equality invariant)", async () => {
            // The grouped path reads the FK back from SQL and uses Map.get (JS SameValueZero).
            // Numeric FKs stored in the JSON blob are returned as JS numbers by json_extract;
            // as long as the parent field is also a number, the lookup succeeds.
            expect.assertions(2);

            const numSchema: SchemaLike = {
                tables: {
                    ratings: {
                        indexes: [{ fields: ["score"], name: "by_score" }],
                        relationMap: {
                            reviews: { field: "ratingScore", kind: "many", references: "score", table: "reviews" },
                        },
                        shape: { score: { kind: "number" } },
                    },
                    reviews: {
                        indexes: [{ fields: ["ratingScore"], name: "by_rating" }],
                        shape: { ratingScore: { kind: "number" }, text: { kind: "string" } },
                    },
                },
            };

            const writer = makeWriter(numSchema);

            // Insert parents with a numeric `score` field (not _id).
            await writer.insert("ratings", { _id: "rat1", score: 5 }, { allowExplicitId: true });
            await writer.insert("ratings", { _id: "rat2", score: 3 }, { allowExplicitId: true });
            // Insert children with a numeric FK `ratingScore`.
            await writer.insert("reviews", { _id: "rev1", ratingScore: 5, text: "great" }, { allowExplicitId: true });
            await writer.insert("reviews", { _id: "rev2", ratingScore: 5, text: "also great" }, { allowExplicitId: true });
            await writer.insert("reviews", { _id: "rev3", ratingScore: 3, text: "ok" }, { allowExplicitId: true });

            const { page } = await writer.findMany("ratings", {
                orderBy: [{ score: "desc" }],
                with: { _count: { reviews: true } },
            });

            // score=5 → 2 reviews, score=3 → 1 review.
            // If the SQL→JS type invariant is broken (e.g. Map.get("5") on a number key),
            // both would return 0.
            expect((page[0]!["_count"] as Record<string, number>)["reviews"]).toBe(2);
            expect((page[1]!["_count"] as Record<string, number>)["reviews"]).toBe(1);
        });

        it.each([
            ["bigint", 10n],
            ["union", 10n],
            ["boolean", true],
        ])("_count matches children over a reference stored in a %s column", async (kind, reference) => {
            expect.assertions(1);

            const writer = makeWriter({
                tables: {
                    accounts: {
                        indexes: [],
                        relationMap: { orders: { field: "accountNo", kind: "many", references: "externalId", table: "orders" } },
                        shape: { externalId: { kind } },
                    },
                    orders: { indexes: [], shape: { accountNo: { kind } } },
                },
            });

            await writer.insert("accounts", { externalId: reference });
            await writer.insert("orders", { accountNo: reference });
            await writer.insert("orders", { accountNo: reference });

            const { page } = await writer.findMany("accounts", { with: { _count: { orders: true } } });

            expect(page[0]!["_count"]).toStrictEqual({ orders: 2 });
        });

        it("_count is 0 when the parent FK is null (one relation)", async () => {
            // For a `one` relation the FK is ON the parent. When it is null/absent,
            // _count must return 0 without issuing any query.
            expect.assertions(1);

            const writer = makeWriter(schema);

            // Insert a message with no authorId (the FK for the `author` one-relation).
            await writer.insert("messages", { _id: "m_null", body: "orphan" }, { allowExplicitId: true });

            // `author` is a `one` relation: parentField = messages.authorId.
            // authorId is null/absent → parentValue is null → _count.author must be 0.
            const { page } = await writer.findMany("messages", { where: { _id: "m_null" }, with: { _count: { author: true } } });

            expect((page[0]!["_count"] as Record<string, number>)["author"]).toBe(0);
        });

        it("throws on an unknown relation name", async () => {
            expect.assertions(1);

            const writer = makeWriter(schema);

            await writer.insert("messages", { _id: "m1", authorId: "u1", body: "hi" }, { allowExplicitId: true });

            await expect(writer.findMany("messages", { with: { nope: true } })).rejects.toThrow(/unknown relation "nope"/);
        });
    });

    describe("onDelete", () => {
        const buildSchema = (action: "cascade" | "restrict" | "set null"): SchemaLike => {
            return {
                tables: {
                    messages: {
                        indexes: [{ fields: ["authorId"], name: "by_author" }],
                        relationMap: {
                            author: { field: "authorId", kind: "one", onDelete: action, references: "_id", table: "users" },
                            reactions: { field: "messageId", kind: "many", references: "_id", table: "reactions" },
                        },
                        shape: { authorId: { kind: "string" }, body: { kind: "string" } },
                    },
                    reactions: {
                        indexes: [{ fields: ["messageId"], name: "by_message" }],
                        relationMap: {
                            message: { field: "messageId", kind: "one", onDelete: "cascade", references: "_id", table: "messages" },
                        },
                        shape: { emoji: { kind: "string" }, messageId: { kind: "string" } },
                    },
                    users: { indexes: [], shape: { name: { kind: "string" } } },
                },
            };
        };

        it("cascade deletes holder rows (and chains recursively)", async () => {
            expect.assertions(2);

            const writer = makeWriter(buildSchema("cascade"));

            await writer.insert("users", { _id: "u1", name: "Ada" }, { allowExplicitId: true });
            await writer.insert("messages", { _id: "m1", authorId: "u1", body: "hi" }, { allowExplicitId: true });
            await writer.insert("reactions", { _id: "r1", emoji: "👍", messageId: "m1" }, { allowExplicitId: true });

            await writer.delete("users", "u1");

            await expect(writer.get("messages", "m1")).resolves.toBeNull();
            await expect(writer.get("reactions", "r1")).resolves.toBeNull();
        });

        it("set null clears the FK on holder rows", async () => {
            expect.assertions(2);

            const writer = makeWriter(buildSchema("set null"));

            await writer.insert("users", { _id: "u1", name: "Ada" }, { allowExplicitId: true });
            await writer.insert("messages", { _id: "m1", authorId: "u1", body: "hi" }, { allowExplicitId: true });

            await writer.delete("users", "u1");

            const message = await writer.get("messages", "m1");

            expect(message).not.toBeNull();
            expect(message!["authorId"]).toBeNull();
        });

        it("restrict throws when a holder still references the parent", async () => {
            expect.assertions(2);

            const writer = makeWriter(buildSchema("restrict"));

            await writer.insert("users", { _id: "u1", name: "Ada" }, { allowExplicitId: true });
            await writer.insert("messages", { _id: "m1", authorId: "u1", body: "hi" }, { allowExplicitId: true });

            await expect(writer.delete("users", "u1")).rejects.toThrow(/still references it/);
            await expect(writer.get("users", "u1")).resolves.not.toBeNull();
        });

        it("restrict allows deletion once no holders remain", async () => {
            expect.assertions(1);

            const writer = makeWriter(buildSchema("restrict"));

            await writer.insert("users", { _id: "u1", name: "Ada" }, { allowExplicitId: true });

            await writer.delete("users", "u1");

            await expect(writer.get("users", "u1")).resolves.toBeNull();
        });

        const seedMessages = async (writer: DatabaseWriterLike, authorId: string, count: number): Promise<void> => {
            const documents = Array.from({ length: count }, (_, index) => {
                return { authorId, body: `m${String(index)}` };
            });

            await writer.insertMany!("messages", documents, { limit: count });
        };

        it("cascade walks more holders than one page", async () => {
            expect.assertions(2);

            const writer = makeWriter(buildSchema("cascade"));

            await writer.insert("users", { _id: "u1", name: "Ada" }, { allowExplicitId: true });
            await writer.insert("users", { _id: "u2", name: "Linus" }, { allowExplicitId: true });
            await seedMessages(writer, "u1", 1200);
            await seedMessages(writer, "u2", 3);

            await writer.delete("users", "u1");

            await expect(writer.count("messages", { authorId: "u1" })).resolves.toBe(0);
            await expect(writer.count("messages", { authorId: "u2" })).resolves.toBe(3);
        });

        it("refuses a cascade over CASCADE_MAX_ROWS holders before deleting anything", { timeout: 60_000 }, async () => {
            expect.assertions(3);

            const writer = makeWriter(buildSchema("cascade"));

            await writer.insert("users", { _id: "u1", name: "Ada" }, { allowExplicitId: true });
            await seedMessages(writer, "u1", 10_001);

            await expect(writer.delete("users", "u1")).rejects.toMatchObject({ code: "CASCADE_LIMIT" });
            await expect(writer.get("users", "u1")).resolves.not.toBeNull();
            await expect(writer.count("messages", { authorId: "u1" })).resolves.toBe(10_001);
        });

        it("sets null on the holders still present after an earlier relation's cascade removed some", async () => {
            expect.assertions(3);

            // `posts` is declared first, so its cascade runs first and takes `c1` with `p1`; the
            // `comments.authorId` set-null that follows must not patch `c1`, which is gone by then.
            const writer = makeWriter({
                tables: {
                    posts: {
                        indexes: [{ fields: ["authorId"], name: "by_author" }],
                        relationMap: { author: { field: "authorId", kind: "one", onDelete: "cascade", references: "_id", table: "users" } },
                        shape: { authorId: { kind: "string" } },
                    },
                    comments: {
                        indexes: [
                            { fields: ["authorId"], name: "by_author" },
                            { fields: ["postId"], name: "by_post" },
                        ],
                        relationMap: {
                            author: { field: "authorId", kind: "one", onDelete: "set null", references: "_id", table: "users" },
                            post: { field: "postId", kind: "one", onDelete: "cascade", references: "_id", table: "posts" },
                        },
                        shape: { authorId: { kind: "string", optional: true }, postId: { kind: "string" } },
                    },
                    users: { indexes: [], shape: { name: { kind: "string" } } },
                },
            } as SchemaLike);

            await writer.insert("users", { _id: "u1", name: "Ada" }, { allowExplicitId: true });
            await writer.insert("users", { _id: "u2", name: "Linus" }, { allowExplicitId: true });
            await writer.insert("posts", { _id: "p1", authorId: "u1" }, { allowExplicitId: true });
            await writer.insert("posts", { _id: "p2", authorId: "u2" }, { allowExplicitId: true });
            await writer.insert("comments", { _id: "c1", authorId: "u1", postId: "p1" }, { allowExplicitId: true });
            await writer.insert("comments", { _id: "c2", authorId: "u1", postId: "p2" }, { allowExplicitId: true });

            await writer.delete("users", "u1");

            await expect(writer.get("comments", "c1")).resolves.toBeNull();
            await expect(writer.get("comments", "c2")).resolves.toMatchObject({ authorId: null, postId: "p2" });
            await expect(writer.get("users", "u1")).resolves.toBeNull();
        });
    });

    describe("cross-backend relation load (DO parent → D1 child)", () => {
        const schema: SchemaLike = {
            tables: {
                globals: { indexes: [], shape: { value: { kind: "string" } }, shardMode: { kind: "global" } },
                local: {
                    indexes: [],
                    relationMap: { remote: { field: "ref", kind: "one", references: "_id", table: "globals" } },
                    shape: { ref: { kind: "string" } },
                    shardMode: { kind: "root" },
                },
            },
        };

        /** Minimal in-memory "D1" reader: answers `findMany` with `where._id in [...]`. */
        const buildFakeGlobalDatabase = (rows: Record<string, unknown>[]) => {
            const byId = new Map(rows.map((row) => [row["_id"] as string, row] as const));

            return {
                async count(_table: string, where?: { _id?: { in?: unknown[] } }) {
                    const inList = where?._id?.in;

                    return Array.isArray(inList) ? inList.filter((id) => byId.has(id as string)).length : byId.size;
                },
                async findMany(_table: string, query?: { where?: { _id?: { in?: unknown[] } } }) {
                    const inList = query?.where?._id?.in;
                    const page = Array.isArray(inList)
                        ? (inList.map((id) => byId.get(id as string)).filter(Boolean) as Record<string, unknown>[])
                        : [...byId.values()];

                    return { continueCursor: null, isDone: true, page };
                },
            };
        };

        it("loads a shard-local parent's global child through the supplied globalDb", async () => {
            expect.assertions(2);

            runShardMigrations(harness.sql, schema);

            const fake = buildFakeGlobalDatabase([
                { _id: "g1", value: "alpha" },
                { _id: "g2", value: "beta" },
            ]);
            const writer = createShardContextDatabase({
                clock: () => 1_700_000_000_000,
                globalDb: { writerFor: () => fake as unknown as DatabaseWriterLike },
                schema,
                sql: harness.sql,
            });

            await writer.insert("local", { _id: "l1", ref: "g1" }, { allowExplicitId: true });

            const { page } = await writer.findMany("local", { with: { remote: true } });

            expect(page).toHaveLength(1);
            expect(page[0]?.["remote"]).toMatchObject({ _id: "g1", value: "alpha" });
        });

        it("forwards consistency: primary on a direct .global() read to the global writer", async () => {
            expect.assertions(2);

            const received: unknown[] = [];
            const fake = {
                async findMany(_table: string, query?: unknown) {
                    received.push(query);

                    return { continueCursor: null, isDone: true, page: [{ _id: "g1", value: "alpha" }] };
                },
            };
            const writer = createShardContextDatabase({
                clock: () => 1_700_000_000_000,
                globalDb: { writerFor: () => fake as unknown as DatabaseWriterLike },
                schema,
                sql: harness.sql,
            });

            const { page } = await writer.findMany("globals", { consistency: "primary" });

            expect(page).toHaveLength(1);
            expect(received).toStrictEqual([expect.objectContaining({ consistency: "primary" })]);
        });

        it("throws a wiring error when the global child has no globalDb to route to", async () => {
            expect.assertions(1);

            const writer = makeWriter(schema);

            await writer.insert("local", { _id: "l1", ref: "g1" }, { allowExplicitId: true });

            await expect(writer.findMany("local", { with: { remote: true } })).rejects.toThrow(/requires a globalDb writer/u);
        });

        it("delegates the reverse direction (global parent → shard-local child) to the injected fetcher", async () => {
            expect.assertions(2);

            // `globals` (global, D1) declares a relation to `local` (shard-local).
            // The loader no longer pre-rejects this direction — routing is the
            // injected fetcher's job (in production the D1 ctx-db's cross-shard
            // reader, or a clear throw when that capability is unwired).
            const reverseSchema: SchemaLike = {
                tables: {
                    globals: {
                        indexes: [],
                        relationMap: { owner: { field: "ownerId", kind: "one", references: "_id", table: "local" } },
                        shape: { ownerId: { kind: "string" } },
                        shardMode: { kind: "global" },
                    },
                    local: { indexes: [], shape: { name: { kind: "string" } }, shardMode: { kind: "root" } },
                },
            };

            const fetchedTables: string[] = [];
            const parents = [{ _id: "g1", ownerId: "l1" }];

            await resolveWith({
                fetcher: async (table) => {
                    fetchedTables.push(table);

                    return { continueCursor: null, isDone: true, page: [{ _id: "l1", name: "Local One" }] };
                },
                groupedCounter: async () => new Map(),
                parents,
                schema: reverseSchema,
                tableName: "globals",
                with: { owner: true },
            });

            // The loader delegated to the fetcher for the shard-local child …
            expect(fetchedTables).toEqual(["local"]);
            // … and attached the loaded child onto the global parent.
            expect(parents[0]).toMatchObject({ owner: { _id: "l1", name: "Local One" } });
        });
    });

    describe("generic global-table routing (ctx.db.insert/findMany/get → D1)", () => {
        const schema: SchemaLike = {
            tables: {
                globals: { indexes: [], shape: { value: { kind: "string" } }, shardMode: { kind: "global" } },
                local: { indexes: [], shape: { value: { kind: "string" } }, shardMode: { kind: "root" } },
            },
        };

        /** In-memory "D1" writer that records every call so the test can prove routing. */
        const buildRecordingGlobalDatabase = () => {
            const rows = new Map<string, Record<string, unknown>>();
            const calls: string[] = [];

            return {
                calls,
                async findMany(table: string) {
                    calls.push(`findMany:${table}`);

                    return { continueCursor: null, isDone: true, page: [...rows.values()] };
                },
                async get(_table: string, id: string) {
                    calls.push(`get:${id}`);

                    return rows.get(id) ?? null;
                },
                async insert(table: string, document: Record<string, unknown>) {
                    calls.push(`insert:${table}`);
                    const id = (document["_id"] as string) ?? `g-${rows.size.toString()}`;

                    rows.set(id, { _id: id, ...document });

                    return id;
                },
                async rank(table: string) {
                    calls.push(`rank:${table}`);

                    return null;
                },
                async rankPage(table: string) {
                    calls.push(`rankPage:${table}`);

                    return { entries: [], hasMore: false };
                },
                rows,
            };
        };

        it("routes a generic insert + findMany on a global table to the globalDb", async () => {
            expect.assertions(4);

            runShardMigrations(harness.sql, schema);

            const fake = buildRecordingGlobalDatabase();
            const writer = createShardContextDatabase({
                clock: () => 1_700_000_000_000,
                globalDb: { writerFor: () => fake as unknown as DatabaseWriterLike },
                schema,
                sql: harness.sql,
            });

            await writer.insert("globals", { _id: "g1", value: "alpha" }, { allowExplicitId: true });

            // The global write landed in the D1 writer, not the DO's local SQLite.
            expect(fake.calls).toContain("insert:globals");
            expect(fake.rows.get("g1")).toMatchObject({ value: "alpha" });

            const { page } = await writer.findMany("globals");

            expect(fake.calls).toContain("findMany:globals");
            expect(page).toHaveLength(1);
        });

        it("falls back to the globalDb for an id-addressed get when the row isn't local", async () => {
            expect.assertions(2);

            runShardMigrations(harness.sql, schema);

            const fake = buildRecordingGlobalDatabase();
            fake.rows.set("g1", { _id: "g1", value: "alpha" });
            const writer = createShardContextDatabase({
                clock: () => 1_700_000_000_000,
                globalDb: { writerFor: () => fake as unknown as DatabaseWriterLike },
                schema,
                sql: harness.sql,
            });

            const row = await writer.get("globals", "g1");

            expect(fake.calls).toContain("get:g1");
            expect(row).toMatchObject({ value: "alpha" });
        });

        it("routes rank/rankPage on a global table to globalDb, and rejects rankBefore", async () => {
            expect.assertions(3);

            runShardMigrations(harness.sql, schema);

            const fake = buildRecordingGlobalDatabase();
            const writer = createShardContextDatabase({
                clock: () => 1_700_000_000_000,
                globalDb: { writerFor: () => fake as unknown as DatabaseWriterLike },
                schema,
                sql: harness.sql,
            });

            await writer.rank("globals", "byValue", { row: "g1" });
            await writer.rankPage("globals", "byValue", {});

            expect(fake.calls).toContain("rank:globals");
            expect(fake.calls).toContain("rankPage:globals");

            // `rankBefore` has no D1 twin — global tables must fail clearly, not
            // route into a non-existent `globalDb.rankBefore`.
            await expect(writer.rankBefore!("globals", "byValue", { partitionKey: "", rowId: "g1", sortValues: [] })).rejects.toThrow(
                /not supported on the global/u,
            );
        });

        it("throws a wiring error for a generic global insert when no globalDb is supplied", async () => {
            expect.assertions(1);

            const writer = makeWriter(schema);

            await expect(writer.insert("globals", { value: "alpha" })).rejects.toThrow(/requires a globalDb writer/u);
        });
    });

    describe("cross-backend onDelete cascade (DO parent → D1 holder)", () => {
        /**
         * Schema: `groups` lives on the DO (root); `memberships` lives on D1
         * (global) and holds an FK back to a group with `onDelete: cascade`. When
         * a group is deleted, the cascade has to reach across into D1 and remove
         * any membership pointing at it — that's what the new `globalDb` option
         * to `createShardCtxDb` enables.
         */
        const schema: SchemaLike = {
            tables: {
                groups: {
                    indexes: [],
                    shape: { name: { kind: "string" } },
                    shardMode: { kind: "root" },
                },
                memberships: {
                    indexes: [{ fields: ["groupId"], name: "by_group" }],
                    relationMap: {
                        group: { field: "groupId", kind: "one", onDelete: "cascade", references: "_id", table: "groups" },
                    },
                    shape: { groupId: { kind: "string" }, userId: { kind: "string" } },
                    shardMode: { kind: "global" },
                },
            },
        };

        /**
         * In-memory fake "D1" writer that captures the rows it sees so the test
         * can assert the cascade actually ran through it (not silently swallowed
         * by the DO writer's lookup-by-id miss). Only the surface the cascade
         * touches is implemented; everything else throws to surface accidental use.
         */
        const buildFakeGlobalDatabase = () => {
            const rows = new Map<string, Record<string, unknown>>();

            const writer = {
                async delete(_table: string, id: string) {
                    rows.delete(id);
                },
                async findMany(_table: string, query?: { where?: Record<string, unknown> }) {
                    const where = query?.where ?? {};
                    const page = [...rows.values()].filter((row) => Object.entries(where).every(([key, value]) => row[key] === value));

                    return { continueCursor: null, isDone: true, page };
                },
                async insert(_table: string, document_: Record<string, unknown>) {
                    const id = typeof document_["_id"] === "string" ? document_["_id"] : `m_${String(rows.size + 1)}`;

                    rows.set(id, { ...document_, _id: id });

                    return id;
                },
                async patch(_table: string, id: string, patch: Record<string, unknown>) {
                    const existing = rows.get(id);

                    if (existing) {
                        rows.set(id, { ...existing, ...patch });
                    }
                },
            };

            return { rows, writer };
        };

        it("cascade reaches into the supplied globalDb when the holder is global", async () => {
            expect.assertions(1);

            runShardMigrations(harness.sql, schema);

            const { rows, writer: fake } = buildFakeGlobalDatabase();
            const writer = createShardContextDatabase({
                clock: () => 1_700_000_000_000,
                globalDb: { writerFor: () => fake as unknown as DatabaseWriterLike },
                schema,
                sql: harness.sql,
            });

            await writer.insert("groups", { _id: "g1", name: "Engineering" }, { allowExplicitId: true });
            await fake.insert("memberships", { _id: "m1", groupId: "g1", userId: "u1" });
            await fake.insert("memberships", { _id: "m2", groupId: "g1", userId: "u2" });
            await fake.insert("memberships", { _id: "m3", groupId: "g2", userId: "u3" });

            await writer.delete("groups", "g1");

            // The cascade should have removed every membership pointing at g1
            // and left the one pointing at g2 alone.
            expect([...rows.keys()].toSorted((a, b) => a.localeCompare(b))).toEqual(["m3"]);
        });

        it("missing globalDb throws a helpful error rather than silently dropping the cascade", async () => {
            expect.assertions(1);

            runShardMigrations(harness.sql, schema);

            // No `globalDb` passed in — the cascade should refuse rather than
            // delete the parent while leaving the global holders dangling.
            const writer = createShardContextDatabase({ clock: () => 1_700_000_000_000, schema, sql: harness.sql });

            await writer.insert("groups", { _id: "g1", name: "Engineering" }, { allowExplicitId: true });

            await expect(writer.delete("groups", "g1")).rejects.toThrow(/cross-backend cascade.*globalDb/u);
        });
    });

    describe("cross-backend onDelete rejected (D1 parent → shardBy holder)", () => {
        /**
         * The reverse direction (global → shardBy) genuinely can't be supported
         * without Query Coordinator fan-out across DOs. The D1 writer's cascade
         * pre-flights and throws when it would have to reach into a shardBy
         * table. Tested in `@lunora/d1`; this comment-only stub documents the
         * symmetry from the DO side so a future Coordinator implementation
         * has a clear home.
         */
        it.todo("global → shardBy cascade is documented as unsupported; covered in @lunora/d1 tests");
    });
});
