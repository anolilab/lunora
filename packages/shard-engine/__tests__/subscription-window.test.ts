/**
 * A list that came back full depends on the stretch of its order it read, and a page on what lies after its cursor: a write
 * outside leaves both alone. The property below holds every skip against what the read answers afterwards.
 */
import { isDeepStrictEqual } from "node:util";

import { array, assert as assertProperty, asyncProperty, boolean, constant, constantFrom, nat, oneof, record } from "fast-check";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import type { DatabaseWriterLike, SchemaLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import { createReadFootprint } from "../src/read-footprint";
import type { PaginationOptions, QueryPage } from "../src/schema-types";
import type { ChangedKeys, SubscriptionReadFootprint } from "../src/subscription-range-gate";
import { recordChangedKeys, writeTouchesMemo } from "../src/subscription-range-gate";
import createSqliteExec from "./_helpers/node-sqlite";

type Read = (database: DatabaseWriterLike) => Promise<unknown>;

const optional = (kind: string) => {
    return { _meta: { inner: { kind } }, kind: "optional" };
};

const schema = {
    tables: {
        rows: {
            indexes: [
                { fields: ["room", "at"], name: "by_room" },
                { fields: ["room", "rank", "name"], name: "by_rank" },
                { fields: ["name"], name: "by_name" },
            ],
            shape: { at: { kind: "number" }, name: { kind: "string" }, rank: optional("number"), room: { kind: "string" } },
        },
        // SQL reads `id` as the row's own id, never this column.
        coded: { indexes: [{ fields: ["id"], name: "by_id" }], shape: { id: { kind: "number" }, name: { kind: "string" } } },
    },
} as unknown as SchemaLike;

let harness: ReturnType<typeof createSqliteExec>;
/** Moves with every write. */
let now: number;

const open = (hooks: object = {}): DatabaseWriterLike =>
    createShardContextDatabase({
        // Several rows to a moment, so that creation order has ties.
        clock: () => {
            now += 1;

            return 1_700_000_000_000 + Math.floor(now / 3);
        },
        ...hooks,
        schema,
        sql: harness.sql,
    });

const subscribe = async (read: Read): Promise<{ memo: SubscriptionReadFootprint; result: unknown }> => {
    const { onRead, onReadRange, ranges, tables } = createReadFootprint();
    const result = await read(open({ onRead, onReadRange }));

    return { memo: { ranges: ranges(), tables }, result };
};

const flushOf = async (write: (database: DatabaseWriterLike) => Promise<unknown>): Promise<{ changed: Set<string>; keys: ChangedKeys | undefined }> => {
    const changed = new Set<string>();
    let keys: ChangedKeys | undefined;

    await write(
        open({
            broadcast: ({ indexKeys, table }: { indexKeys?: Parameters<typeof recordChangedKeys>[2]; table: string }) => {
                changed.add(table);
                keys = recordChangedKeys(keys, table, indexKeys);
            },
        }),
    );

    return { changed, keys };
};

const reruns = async (read: Read, write: (database: DatabaseWriterLike) => Promise<unknown>): Promise<boolean> => {
    const { memo } = await subscribe(read);
    const { changed, keys } = await flushOf(write);

    return changed.size > 0 && writeTouchesMemo(memo, changed, keys);
};

describe("a live list", () => {
    beforeEach(() => {
        now = 0;
        harness = createSqliteExec();
        runShardMigrations(harness.sql, schema);
    });

    afterEach(() => {
        harness.close();
    });

    it("never skips a write that changes what it shows", async () => {
        expect.assertions(2);

        // Few values, so that rows often tie with an end of the window.
        const row = record(
            { at: nat(6), name: constantFrom("a", "b", "B", "é", "\u{1F600}"), rank: constantFrom(-1, 0, 1.5, 2), room: constantFrom("r", "s") },
            { requiredKeys: ["at", "name", "room"] },
        );
        const write = oneof(
            record({ kind: constant("insert" as const), row }),
            record({ at: nat(11), kind: constantFrom("patch" as const, "replace" as const), row }),
            record({ at: nat(11), kind: constant("delete" as const) }),
        );
        const reading = record({
            field: constantFrom("_creationTime", "at", "name", "rank"),
            index: constantFrom("by_name", "by_rank", "by_room", "none"),
            isBounded: boolean(),
            isDescending: boolean(),
            kind: constantFrom("bounded", "find", "findNext", "first", "firstOf", "next", "page", "take", "walk"),
            limit: constantFrom(0, 1, 2, 3),
            nulls: constantFrom("first" as const, "last" as const, undefined),
            where: constantFrom({ room: "r" }, { name: { ne: "a" } }, undefined),
        });
        let skipped = 0;

        const outcome = assertProperty(
            asyncProperty(array(row, { maxLength: 12 }), reading, write, async (rows, query, change) => {
                harness.raw("DELETE FROM rows");

                const ids: string[] = [];

                for (const document of rows) {
                    // eslint-disable-next-line no-await-in-loop -- one after the other keeps the insertion order the ids name
                    ids.push(await open().insert("rows", document));
                }

                const direction = query.isDescending ? ("desc" as const) : ("asc" as const);
                const reader = (database: DatabaseWriterLike) => {
                    const all = database.query("rows");

                    switch (query.index) {
                        case "by_name": {
                            return all.withIndex("by_name", (range) => (query.isBounded ? range.gte("name", "a") : range)).order(direction);
                        }
                        case "by_rank": {
                            return all.withIndex("by_rank", (range) => range.eq("room", "r")).order(direction);
                        }
                        case "by_room": {
                            return all
                                .withIndex("by_room", (range) => (query.isBounded ? range.eq("room", "r").lt("at", 5) : range.eq("room", "r")))
                                .order(direction);
                        }
                        default: {
                            return all.order(direction);
                        }
                    }
                };
                const find = async (database: DatabaseWriterLike, options: object = {}): Promise<QueryPage> =>
                    database.findMany("rows", {
                        limit: query.limit,
                        orderBy: [{ [query.field]: query.nulls === undefined ? direction : { nulls: query.nulls, sort: direction } }] as never,
                        ...(query.where === undefined ? {} : { where: query.where }),
                        ...options,
                    });
                const pageAfter = async (options: Partial<PaginationOptions> = {}): Promise<QueryPage> =>
                    reader(open()).paginate({ cursor: null, numItems: query.limit, ...options });
                const first = await pageAfter();
                const second = await pageAfter({ cursor: first.continueCursor });
                const found = await find(open());

                const answer: Read = async (database) => {
                    switch (query.kind) {
                        case "bounded": {
                            return reader(database).paginate({ cursor: first.continueCursor, endCursor: second.continueCursor, numItems: query.limit });
                        }
                        case "find": {
                            return find(database);
                        }
                        case "findNext": {
                            return find(database, { cursor: found.continueCursor });
                        }
                        case "first": {
                            return reader(database).first();
                        }
                        case "firstOf": {
                            return database.findFirst("rows", { orderBy: [{ [query.field]: direction }] as never, where: query.where ?? {} });
                        }
                        case "next": {
                            return reader(database).paginate({ cursor: first.continueCursor, numItems: query.limit });
                        }
                        case "page": {
                            return reader(database).paginate({ cursor: null, numItems: query.limit });
                        }
                        case "take": {
                            return reader(database)
                                .filter((document) => document["at"] !== 3)
                                .take(query.limit);
                        }
                        default: {
                            const seen: unknown[] = [];

                            for await (const document of reader(database)) {
                                if (seen.push(document) > query.limit) {
                                    break;
                                }
                            }

                            return seen;
                        }
                    }
                };
                const { memo, result } = await subscribe(answer);
                const target = "at" in change ? ids[change.at] : undefined;
                const { changed, keys } = await flushOf(async (database) => {
                    if (change.kind === "insert") {
                        await database.insert("rows", change.row);
                    } else if (target !== undefined) {
                        await (change.kind === "delete" ? database.delete("rows", target) : database[change.kind]("rows", target, change.row));
                    }
                });

                if (changed.size === 0 || writeTouchesMemo(memo, changed, keys)) {
                    return true;
                }

                skipped += 1;

                const again = await subscribe(answer);

                return isDeepStrictEqual(again.result, result);
            }),
            { numRuns: 2000 },
        );

        await expect(outcome).resolves.toBeUndefined();
        // Never skipping would pass the check above.
        expect(skipped).toBeGreaterThan(300);
    });

    it.each<[string, (database: DatabaseWriterLike, cursor: null | string) => Promise<unknown>]>([
        [
            "paginate over an index",
            async (database, cursor) =>
                database
                    .query("rows")
                    .withIndex("by_room", (range) => range.eq("room", "r"))
                    .order("desc")
                    .paginate({ cursor, numItems: 3 }),
        ],
        ["paginate in creation order", async (database, cursor) => database.query("rows").order("desc").paginate({ cursor, numItems: 3 })],
        ["findMany", async (database, cursor) => database.findMany("rows", { cursor, limit: 3, orderBy: [{ at: "desc" }], where: { room: "r" } })],
        ["findMany without a where", async (database, cursor) => database.findMany("rows", { cursor, limit: 3, orderBy: [{ at: "desc" }] })],
    ])("runs a page of %s again for a write to it, and not for one before or behind it", async (_name, page) => {
        expect.assertions(6);

        now = 0;

        const ids: string[] = [];

        for (let at = 0; at < 20; at += 1) {
            now += 3;
            // eslint-disable-next-line no-await-in-loop -- one after the other, a moment apart
            ids.push(await open().insert("rows", { at, name: "a", room: "r" }));
        }

        now += 3;

        const { continueCursor } = (await page(open(), null)) as QueryPage;
        const newest: Read = async (database) => page(database, null);
        const second: Read = async (database) => page(database, continueCursor);
        const rename = (index: number) => async (database: DatabaseWriterLike) => database.patch("rows", ids[index] as string, { name: "b" });

        await expect(reruns(newest, rename(2))).resolves.toBe(false);
        await expect(reruns(newest, rename(18))).resolves.toBe(true);
        await expect(reruns(second, rename(15))).resolves.toBe(true);
        await expect(reruns(second, rename(2))).resolves.toBe(false);
        await expect(reruns(second, async (database) => database.insert("rows", { at: 30, name: "a", room: "r" }))).resolves.toBe(false);
        await expect(reruns(newest, async (database) => database.insert("rows", { at: 31, name: "a", room: "r" }))).resolves.toBe(true);
    });

    it("depends on the whole range when the read fails before it knows where it ended", async () => {
        expect.assertions(2);

        await open().insert("rows", { at: 1, name: "a", room: "r" });

        const { onRead, onReadRange, ranges, tables } = createReadFootprint();
        const failing = open({ onRead, onReadRange })
            .query("rows")
            .withIndex("by_room", (range) => range.eq("room", "r"))
            .filter(() => {
                throw new Error("no answer");
            })
            .take(1);

        await expect(failing).rejects.toThrow("no answer");

        const { changed, keys } = await flushOf(async (database) => database.insert("rows", { at: 9, name: "a", room: "r" }));

        expect(writeTouchesMemo({ ranges: ranges(), tables }, changed, keys)).toBe(true);
    });

    const START = Date.UTC(2026, 0, 1);

    it.each<[string, Read]>([
        [
            "an index range",
            async (database) =>
                database
                    .query("rows")
                    .withIndex("by_room", (range) => range.eq("room", "r").gte("at", Date.now()))
                    .take(2),
        ],
        [
            "a filter",
            async (database) => {
                const from = Date.now();

                return database
                    .query("rows")
                    .withIndex("by_room", (range) => range.eq("room", "r"))
                    .filter((row) => (row["at"] as number) >= from)
                    .take(2);
            },
        ],
        ["a where", async (database) => database.findMany("rows", { limit: 2, orderBy: [{ at: "asc" }], where: { at: { gte: Date.now() } } })],
        ["a negated where", async (database) => database.findMany("rows", { limit: 2, orderBy: [{ at: "asc" }], where: { NOT: { at: { lt: Date.now() } } } })],
        [
            "a policy",
            async (database) => database.findMany("rows", { baseWhere: { OR: [{ at: { gt: Date.now() } }] }, limit: 2, orderBy: [{ at: "asc" }], where: {} }),
        ],
    ])("does not end where it was full when %s starts it now, since it loses its first rows by itself", async (_name, read) => {
        expect.assertions(2);

        vi.useFakeTimers({ now: START, toFake: ["Date"] });
        onTestFinished(() => {
            vi.useRealTimers();
        });

        for (const seconds of [10, 20, 30, 40]) {
            // eslint-disable-next-line no-await-in-loop -- one after the other
            await open().insert("rows", { at: START + seconds * 1000, name: "a", room: "r" });
        }

        const { memo, result } = await subscribe(read);

        vi.setSystemTime(START + 25_000);

        const { changed, keys } = await flushOf(async (database) => database.insert("rows", { at: START + 35_000, name: "new", room: "r" }));
        const again = await subscribe(read);

        expect(again.result).not.toStrictEqual(result);
        expect(writeTouchesMemo(memo, changed, keys)).toBe(true);
    });

    it("runs again for any write when it shows what is due by now", async () => {
        expect.assertions(3);

        const ids: string[] = [];

        for (const at of [1, 2, 3, 4]) {
            // eslint-disable-next-line no-await-in-loop -- one after the other
            ids.push(await open().insert("rows", { at, name: "a", room: "r" }));
        }

        const due = { at: { lte: Date.now() } };
        const rename = (name: string) => async (database: DatabaseWriterLike) => database.patch("rows", ids[0] as string, { name });

        await expect(reruns(async (database) => database.findMany("rows", { limit: 1, orderBy: [{ at: "desc" }], where: due }), rename("b"))).resolves.toBe(
            true,
        );
        await expect(
            reruns(
                async (database) =>
                    database
                        .query("rows")
                        .withIndex("by_room", (range) => range.eq("room", "r").lte("at", Date.now()))
                        .order("desc")
                        .take(1),
                rename("c"),
            ),
        ).resolves.toBe(true);
        await expect(reruns(async (database) => database.count("rows", due), rename("d"))).resolves.toBe(true);
    });

    it.each<[string, () => number | string, keyof { at: number; name: string }]>([
        ["a number of days", () => Math.floor(Date.now() / 86_400_000), "at"],
        ["a calendar date", () => new Date().toISOString().slice(0, 10), "name"],
    ])("of today, by %s, runs again for the rows of the next day, and for any write to the old ones", async (_name, today, field) => {
        expect.assertions(6);

        vi.useFakeTimers({ now: START, toFake: ["Date"] });
        onTestFinished(() => {
            vi.useRealTimers();
        });

        const row = (): Record<string, unknown> => {
            return { at: 1, name: "a", room: "r", [field]: today() };
        };
        const id = await open().insert("rows", row());
        const reads: Read[] = [
            async (database) => database.findMany("rows", { where: { [field]: today() } }),
            async (database) => database.findMany("rows", { where: { [field]: { in: [today()] } } }),
            async (database) => database.count("rows", { [field]: { eq: today() } }),
        ];

        for (const [index, read] of reads.entries()) {
            vi.setSystemTime(START);

            // eslint-disable-next-line no-await-in-loop -- one database, one read at a time
            const { memo } = await subscribe(read);

            vi.setSystemTime(START + 86_400_000);

            // eslint-disable-next-line no-await-in-loop -- one database, one write at a time
            const edit = await flushOf(async (database) => database.patch("rows", id, { rank: index + 1 }));
            // eslint-disable-next-line no-await-in-loop -- one database, one write at a time
            const next = await flushOf(async (database) => database.insert("rows", row()));

            expect(writeTouchesMemo(memo, edit.changed, edit.keys)).toBe(true);
            expect(writeTouchesMemo(memo, next.changed, next.keys)).toBe(true);
        }
    });

    it("ends where it was full when its start is a value that stays", async () => {
        expect.assertions(2);

        for (const at of [1, 2, 3, 4]) {
            // eslint-disable-next-line no-await-in-loop -- one after the other
            await open().insert("rows", { at, name: "a", room: "r" });
        }

        const behind = async (database: DatabaseWriterLike): Promise<unknown> => database.insert("rows", { at: 9, name: "a", room: "r" });

        await expect(
            reruns(async (database) => database.findMany("rows", { limit: 2, orderBy: [{ at: "asc" }], where: { at: { gte: 1 } } }), behind),
        ).resolves.toBe(false);
        await expect(
            reruns(
                async (database) =>
                    database
                        .query("rows")
                        .withIndex("by_room", (range) => range.eq("room", "r").gte("at", 1))
                        .take(2),
                behind,
            ),
        ).resolves.toBe(false);
    });

    it("goes by the row's own id where a column is named id as well", async () => {
        expect.assertions(2);

        const ids: string[] = [];

        for (const id of [9, 1, 5, 3]) {
            // eslint-disable-next-line no-await-in-loop -- one after the other
            ids.push(await open().insert("coded", { _id: `row-${String(ids.length)}`, id, name: "a" }, { allowExplicitId: true }));
        }

        const rename = async (database: DatabaseWriterLike): Promise<unknown> => database.patch("coded", ids[0] as string, { name: "b" });

        await expect(reruns(async (database) => database.findMany("coded", { limit: 2, orderBy: [{ id: "asc" }] }), rename)).resolves.toBe(true);

        await open().patch("coded", ids[0] as string, { name: "a" });

        await expect(reruns(async (database) => database.query("coded").withIndex("by_id").take(2), rename)).resolves.toBe(true);
    });

    it("counts a row without the column it is ordered by as first, even when the schema requires one by now", async () => {
        expect.assertions(1);

        const id = await open().insert("rows", { at: 1, name: "a", room: "r" });

        await open().insert("rows", { at: 2, name: "a", room: "r" });
        harness.raw(`UPDATE rows SET __doc__ = json_remove(__doc__, '$.at') WHERE id = '${id}'`);

        await expect(
            reruns(
                async (database) => database.findMany("rows", { limit: 1, orderBy: [{ at: "asc" }] }),
                async (database) => database.patch("rows", id, { name: "b" }),
            ),
        ).resolves.toBe(true);
    });

    it("does not place text that SQLite and JavaScript order differently", async () => {
        expect.assertions(1);

        const [id] = [
            await open().insert("rows", { at: 1, name: "\uD800", room: "r" }),
            await open().insert("rows", { at: 1, name: "\uE000", room: "r" }),
            await open().insert("rows", { at: 1, name: "\uFFFF", room: "r" }),
        ];

        await expect(
            reruns(
                async (database) => database.query("rows").withIndex("by_name").take(2),
                async (database) => database.patch("rows", id, { at: 2 }),
            ),
        ).resolves.toBe(true);
    });
});
