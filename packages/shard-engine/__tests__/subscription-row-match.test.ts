/**
 * A live query whose `where` names a value is re-run only for a write to a row that holds it, before the write or after.
 * A skip that should have been a re-run leaves a subscriber on stale rows for good, so the property below checks each skip
 * against what the query really answers, and the cases after it pin what has to be skipped and what may not be.
 */
import { isDeepStrictEqual } from "node:util";

import type { Arbitrary } from "fast-check";
import { array, assert as assertProperty, asyncProperty, boolean, constant, constantFrom, dictionary, nat, oneof, option, record } from "fast-check";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { DatabaseWriterLike, SchemaLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import { createReadFootprint } from "../src/read-footprint";
import { couldMatch, requiredMatch, withOwnPredicates } from "../src/row-match";
import type { ChangedKeys, SubscriptionReadFootprint } from "../src/subscription-range-gate";
import { recordChangedKeys, writeTouchesMemo } from "../src/subscription-range-gate";
import type { WhereInput } from "../src/where-types";
import createSqliteExec from "./_helpers/node-sqlite";

const string = { kind: "string" };
const optional = (inner: object) => {
    return { _meta: { inner }, kind: "optional" };
};

const schema = {
    tables: {
        tasks: {
            indexes: [{ fields: ["project"], name: "by_project" }],
            shape: {
                assignee: string,
                done: optional({ kind: "boolean" }),
                project: string,
                size: { kind: "number" },
                state: { _meta: { members: [{ _meta: { value: "open" }, kind: "literal" }, { kind: "null" }] }, kind: "union" },
                tags: { _meta: { inner: string }, kind: "array" },
            },
        },
        // SQL reads `id` as the row's own id, never this column.
        coded: { indexes: [], shape: { id: { _meta: { members: [string, { kind: "null" }] }, kind: "union" }, name: string } },
        trashed: { indexes: [], shape: { assignee: string, deletedAt: optional({ kind: "number" }) }, softDeleteMode: { field: "deletedAt" } },
    },
} as unknown as SchemaLike;

type Read = (database: DatabaseWriterLike) => Promise<unknown>;
type Write = (database: DatabaseWriterLike) => Promise<unknown>;

let harness: ReturnType<typeof createSqliteExec>;

const writer = (onDelta?: (table: string, keys: Parameters<typeof recordChangedKeys>[2]) => void): DatabaseWriterLike =>
    createShardContextDatabase({
        broadcast: (delta) => {
            onDelta?.(delta.table, delta.indexKeys);
        },
        schema,
        sql: harness.sql,
    });

const subscribe = async (read: Read): Promise<{ memo: SubscriptionReadFootprint; result: unknown }> => {
    const footprint = createReadFootprint();
    const result = await read(createShardContextDatabase({ onRead: footprint.onRead, onReadRange: footprint.onReadRange, schema, sql: harness.sql }));
    const ranges = footprint.ranges();

    return { memo: { ...(ranges === undefined ? {} : { ranges }), tables: footprint.tables }, result };
};

/** What one flush holds after `write`: the tables it changed and the keys it wrote. */
const flushOf = async (write: Write): Promise<{ changed: Set<string>; keys: ChangedKeys | undefined }> => {
    const changed = new Set<string>();
    let keys: ChangedKeys | undefined;

    await write(
        writer((table, indexKeys) => {
            changed.add(table);
            keys = recordChangedKeys(keys, table, indexKeys);
        }),
    );

    return { changed, keys };
};

const reruns = async (read: Read, write: Write): Promise<boolean> => {
    const { memo } = await subscribe(read);
    const { changed, keys } = await flushOf(write);

    return changed.size > 0 && writeTouchesMemo(memo, changed, keys);
};

const task = (fields: Record<string, unknown> = {}): Record<string, unknown> => {
    return { assignee: "ada", project: "p", size: 1, state: "open", tags: [], ...fields };
};

const mine = async (database: DatabaseWriterLike): Promise<unknown> => database.findMany("tasks", { where: { assignee: "ada", project: "p" } });

/** Turn every value a predicate compares with into another one that rows hold, in place. */
const rewrite = (value: unknown): void => {
    if (value === null || typeof value !== "object") {
        return;
    }

    for (const [key, member] of Object.entries(value)) {
        if (member !== null && typeof member === "object") {
            rewrite(member);
        } else {
            Object.assign(value, { [key]: typeof member === "number" ? 2 : "bob" });
        }
    }
};

describe("a live query whose where names a value", () => {
    beforeEach(() => {
        harness = createSqliteExec();
        runShardMigrations(harness.sql, schema);
    });

    afterEach(() => {
        harness.close();
    });

    it("never skips a write that changes what it answers", async () => {
        expect.assertions(2);

        // Text SQLite and JavaScript could disagree on, numbers past the exact ones, and values of the wrong type.
        const text = constantFrom("ada", "Ada", "bob", "", "1", "a\0b", "a", "\uD800", "\uFFFD", "é", "e\u0301", "true");
        const number = constantFrom(0, -0, 1, 2, 1.5, 0.1 + 0.2, 0.3, 2 ** 53, 2 ** 53 + 2, 1e21, -1);
        const row = record(
            {
                assignee: text,
                done: boolean(),
                project: constantFrom("p", "q"),
                size: number,
                state: constantFrom("open", null),
                tags: constantFrom([], ["ada"]),
            },
            { requiredKeys: ["assignee", "project", "size", "state", "tags"] },
        );
        const operand = oneof(text, number, boolean(), constant(null));
        const condition = oneof(
            operand,
            operand.map((eq) => {
                return { eq };
            }),
            array(oneof(text, number), { maxLength: 3 }).map((list) => {
                return { in: list };
            }),
            text.map((ne) => {
                return { ne };
            }),
            number.map((gt) => {
                return { gt };
            }),
        );
        const leaf = dictionary(constantFrom("assignee", "done", "project", "size", "state"), condition, {
            maxKeys: 2,
            minKeys: 1,
            noNullPrototype: true,
        });
        const where = oneof(
            { arbitrary: leaf, weight: 4 },
            record({ AND: array(leaf, { maxLength: 2, minLength: 1 }) }),
            record({ OR: array(leaf, { maxLength: 2, minLength: 1 }), assignee: text }),
            record({ NOT: leaf, project: constantFrom("p", "q") }),
        ) as Arbitrary<WhereInput>;
        const read = record({ base: option(where, { nil: undefined }), kind: constantFrom("count", "first", "group", "page", "sum"), where });
        const write = oneof(
            record({ kind: constant("insert" as const), row }),
            record({ at: nat(5), kind: constantFrom("patch" as const, "replace" as const), row }),
            record({ at: nat(5), kind: constant("delete" as const) }),
        );
        let skipped = 0;

        const outcome = assertProperty(
            asyncProperty(array(row, { maxLength: 6 }), read, write, async (rows, query, change) => {
                harness.raw("DELETE FROM tasks");

                const ids: string[] = [];

                for (const document of rows) {
                    // eslint-disable-next-line no-await-in-loop -- one after the other keeps the insertion order the ids name
                    ids.push(await writer().insert("tasks", document));
                }

                const ask = async (database: DatabaseWriterLike, predicate: { baseWhere?: WhereInput; where?: WhereInput }): Promise<unknown> => {
                    switch (query.kind) {
                        case "count": {
                            return database.count("tasks", predicate);
                        }
                        case "first": {
                            return database.findFirst("tasks", { ...predicate, orderBy: [{ size: "asc" }] });
                        }
                        case "group": {
                            return database.groupBy("tasks", { ...predicate, by: ["project"] });
                        }
                        case "sum": {
                            // `node:sqlite` refuses to return a sum past the safe integers. The refusal names it, so it compares as well.
                            return database.aggregate("tasks", { ...predicate, field: "size", op: "sum" }).catch(String);
                        }
                        default: {
                            return database.findMany("tasks", { ...predicate, limit: 2, orderBy: [{ size: "asc" }] });
                        }
                    }
                };
                const answer: Read = async (database) => {
                    const predicate = structuredClone({ baseWhere: query.base, where: query.where });
                    const found = ask(database, predicate);

                    // A handler may change the objects it asked with, even while the read is under way.
                    rewrite(predicate);

                    return found;
                };
                const { memo, result } = await subscribe(answer);
                const target = "at" in change ? ids[change.at] : undefined;
                const { changed, keys } = await flushOf(async (database) => {
                    if (change.kind === "insert") {
                        await database.insert("tasks", change.row);
                    } else if (target !== undefined) {
                        await (change.kind === "delete" ? database.delete("tasks", target) : database[change.kind]("tasks", target, change.row));
                    }
                });

                if (changed.size === 0 || writeTouchesMemo(memo, changed, keys)) {
                    return true;
                }

                skipped += 1;

                const again = await subscribe(answer);

                return isDeepStrictEqual(again.result, result);
            }),
            { numRuns: 3000 },
        );

        await expect(outcome).resolves.toBeUndefined();
        // Never skipping would pass the check above.
        expect(skipped).toBeGreaterThan(300);
    });

    it.each<[string, Read]>([
        ["findMany", mine],
        ["findFirst", async (database) => database.findFirst("tasks", { where: { assignee: "ada" } })],
        ["count", async (database) => database.count("tasks", { assignee: "ada" })],
        ["aggregate", async (database) => database.aggregate("tasks", { field: "size", op: "sum", where: { assignee: "ada" } })],
        ["groupBy", async (database) => database.groupBy("tasks", { by: ["project"], where: { assignee: "ada" } })],
        ["a row-level policy", async (database) => database.findMany("tasks", { baseWhere: { assignee: "ada" }, where: { size: { gt: 0 } } })],
        ["an in list", async (database) => database.findMany("tasks", { where: { assignee: { in: ["ada", "cyd"] } } })],
        [
            "a list the handler empties afterwards",
            async (database) => {
                const people = ["ada", "cyd"];
                const rows = await database.findMany("tasks", { where: { assignee: { in: people } } });

                people.length = 0;

                return rows;
            },
        ],
        ["a nested AND", async (database) => database.findMany("tasks", { where: { AND: [{ AND: [{ assignee: { eq: "ada" } }] }] } })],
    ])("runs %s again for a row it could read, and for no other", async (_name, read) => {
        expect.assertions(5);

        const hers = await writer().insert("tasks", task());
        const his = await writer().insert("tasks", task({ assignee: "bob" }));

        await expect(reruns(read, async (database) => database.insert("tasks", task({ assignee: "bob" })))).resolves.toBe(false);
        await expect(reruns(read, async (database) => database.patch("tasks", his, { size: 5 }))).resolves.toBe(false);
        await expect(reruns(read, async (database) => database.insert("tasks", task()))).resolves.toBe(true);
        await expect(reruns(read, async (database) => database.patch("tasks", his, { assignee: "ada" }))).resolves.toBe(true);
        await expect(reruns(read, async (database) => database.patch("tasks", hers, { assignee: "bob" }))).resolves.toBe(true);
    });

    it("runs again when a row it read is deleted, softly too", async () => {
        expect.assertions(2);

        const row = await writer().insert("tasks", task());
        const soft = await writer().insert("trashed", { assignee: "ada" });

        await expect(reruns(mine, async (database) => database.delete("tasks", row))).resolves.toBe(true);
        await expect(
            reruns(
                async (database) => database.findMany("trashed", { where: { assignee: "ada" } }),
                async (database) => database.delete("trashed", soft),
            ),
        ).resolves.toBe(true);
    });

    it("runs again for every write when its where names no value to compare", async () => {
        expect.assertions(4);

        const wheres: WhereInput[] = [{ assignee: { ne: "bob" } }, { OR: [{ assignee: "ada" }] }, { NOT: { assignee: "bob" } }, { tags: "ada" }];

        for (const where of wheres) {
            // eslint-disable-next-line no-await-in-loop -- one database, one case at a time
            await expect(
                reruns(
                    async (database) => database.findMany("tasks", { where }),
                    async (database) => database.insert("tasks", task({ assignee: "bob" })),
                ),
            ).resolves.toBe(true);
        }
    });

    it.each([
        ["findMany", async (database: DatabaseWriterLike, predicate: object) => database.findMany("tasks", predicate).then(({ page }) => page.length)],
        ["count", async (database: DatabaseWriterLike, predicate: object) => database.count("tasks", predicate)],
        ["aggregate", async (database: DatabaseWriterLike, predicate: object) => database.aggregate("tasks", { ...predicate, field: "size", op: "sum" })],
        [
            "groupBy",
            async (database: DatabaseWriterLike, predicate: object) =>
                database.groupBy("tasks", { ...predicate, by: ["project"] }).then(([group]) => group?.value),
        ],
    ])("answers %s by the predicate it was called with, whatever the handler makes of it meanwhile", async (_name, read) => {
        expect.assertions(2);

        await writer().insert("tasks", task());
        await writer().insert("tasks", task({ assignee: "bob" }));
        await writer().insert("tasks", task({ assignee: "bob" }));

        for (const slot of ["baseWhere", "where"]) {
            const predicate = { [slot]: { assignee: "ada" } };
            const reading = read(writer(), predicate);

            rewrite(predicate);

            // eslint-disable-next-line no-await-in-loop -- one database, one case at a time
            await expect(reading).resolves.toBe(1);
        }
    });

    it("runs again for text that spells out an object its where compares with", async () => {
        expect.assertions(2);

        const literal = { in: ["ada"], label: "x" };
        const read: Read = async (database) => database.count("tasks", { assignee: literal });

        await expect(reruns(read, async (database) => database.insert("tasks", task({ assignee: JSON.stringify(literal) })))).resolves.toBe(true);
        await expect(read(writer())).resolves.toBe(1);
    });

    it("judges a row by its own id, and never by a column named id", async () => {
        expect.assertions(4);

        const one = await writer().insert("coded", { id: "x", name: "one" });
        const other = await writer().insert("coded", { id: one, name: "other" });

        for (const where of [{ _id: one }, { id: one }]) {
            const read: Read = async (database) => database.findMany("coded", { where });

            // eslint-disable-next-line no-await-in-loop -- one database, one case at a time
            await expect(reruns(read, async (database) => database.patch("coded", one, { name: "changed" }))).resolves.toBe(true);
        }

        await expect(
            reruns(
                async (database) => database.findMany("coded", { where: { _id: one } }),
                async (database) => database.patch("coded", other, { name: "changed" }),
            ),
        ).resolves.toBe(false);
        expect(requiredMatch(schema.tables["coded"]!.shape, undefined, { id: one })).toStrictEqual([]);
    });

    it("runs again for either of two reads of the table", async () => {
        expect.assertions(3);

        const his = await writer().insert("tasks", task({ assignee: "bob" }));
        const both: Read = async (database) => [await mine(database), await database.get("tasks", his)];

        await expect(reruns(both, async (database) => database.insert("tasks", task()))).resolves.toBe(true);
        await expect(reruns(both, async (database) => database.patch("tasks", his, { size: 9 }))).resolves.toBe(true);
        await expect(reruns(both, async (database) => database.insert("tasks", task({ assignee: "bob" })))).resolves.toBe(false);
    });

    it("runs again when it also read the table in a way that names no value", async () => {
        expect.assertions(1);

        await expect(
            reruns(
                async (database) => [await mine(database), await database.count("tasks")],
                async (database) => database.insert("tasks", task({ assignee: "bob" })),
            ),
        ).resolves.toBe(true);
    });

    it("runs again for a write whose rows did not travel with it, as on a relay shard", async () => {
        expect.assertions(3);

        const { memo } = await subscribe(mine);
        const { changed, keys } = await flushOf(async (database) => database.insert("tasks", task({ assignee: "bob" })));
        const sent = structuredClone(keys);

        expect(writeTouchesMemo(memo, changed, sent)).toBe(true);
        // One such row among others, and a write that names no row at all.
        expect(writeTouchesMemo(memo, changed, new Map([["tasks", [...(keys?.get("tasks") ?? []), ...(sent?.get("tasks") ?? [])]]]))).toBe(true);
        expect(writeTouchesMemo(memo, changed, new Map([["tasks", [{ index: "by_project", key: "p" }]]]))).toBe(true);
    });

    it("judges the row as written, whatever is done to the object afterwards", async () => {
        expect.assertions(1);

        const { memo } = await subscribe(mine);
        const document = task();
        let keys: ChangedKeys | undefined;
        const triggered = createShardContextDatabase({
            broadcast: ({ indexKeys, row, table }) => {
                keys = recordChangedKeys(keys, table, indexKeys);
                Object.assign(row ?? {}, { assignee: "changed" });
            },
            schema,
            sql: harness.sql,
        });

        await triggered.insert("tasks", document);

        expect(writeTouchesMemo(memo, new Set(["tasks"]), keys)).toBe(true);
    });
});

describe("a predicate of a read's own", () => {
    it("carries over what is no plain value", () => {
        expect.assertions(4);

        const marker = Symbol("marker");
        const at = new Date(0);
        const where = { AND: [{ at }], [marker]: at, project: { in: ["p"] } } as unknown as WhereInput;
        const own = withOwnPredicates({ limit: 1, where });

        expect(own).toStrictEqual({ limit: 1, where });
        expect(own.where).not.toBe(where);
        expect((own.where as unknown as Record<symbol, unknown>)[marker]).toBe(at);
        expect((own.where?.AND?.[0] as Record<string, unknown>)["at"]).toBe(at);
    });
});

describe("what a written row can rule out", () => {
    const shape = { ...schema.tables["tasks"]!.shape, NOT: string, OR: string };

    // The drivers do not all agree on these, so none of them may decide that a row cannot match.
    it.each([
        ["text cut at a NUL", "a\0b", "a"],
        ["text with a lone surrogate", "\uD800", "x"],
        ["text with a replacement character", "\uFFFD", "x"],
        ["a fraction", 0.1 + 0.2, 0.3],
        ["a number past the exact ones", 2 ** 53 + 2, 2 ** 53 - 1],
        ["a value of another type", 1, "1"],
        ["a list", ["bob"], "ada"],
        ["a field the row does not carry", undefined, "ada"],
    ])("not by %s", (_name, held, wanted) => {
        expect.assertions(1);

        expect(couldMatch({ assignee: held }, [{ field: "assignee", values: [wanted] }])).toBe(true);
    });

    it.each([
        ["text the drivers read differently", { assignee: "\uFFFD" }],
        ["text with a NUL", { assignee: "a\0b" }],
        ["a fraction", { size: 1.5 }],
        ["null", { assignee: null }],
        ["a column stored as JSON", { tags: "ada" }],
        ["an object that is no operator", { assignee: { in: ["ada"], label: "x" } }],
        ["a negation, although a column has its name", { NOT: { eq: "ada" } }],
        ["alternatives, although a column has their name", { OR: { eq: "ada" } }],
        ["a field the table does not declare", { nope: 1 }],
        ["a list with a value it cannot compare", { assignee: { in: ["ada", null] } }],
        ["a very long list", { assignee: { in: Array.from({ length: 101 }, (_, index) => `u${String(index)}`) } }],
    ])("nothing is required of a row by %s", (_name, where) => {
        expect.assertions(1);

        expect(requiredMatch(shape, undefined, where as WhereInput)).toStrictEqual([]);
    });
});
