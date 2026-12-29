import { afterEach, describe, expect, it, vi } from "vitest";

import Database from "#sqlite";

import type { SqliteDatabase, SqliteStatement } from "../src/drivers/sqlite-types";
import { createNodeShardKvStore } from "../src/node-kv-store";
import { createNodeShardRegistry } from "../src/node-shard-registry";
import { createNodeShardState } from "../src/node-shard-state";

/** UTF-8 byte order: what SQLite's BINARY collation compares and what Cloudflare lists in. */
const byUtf8 = (left: string, right: string): number => Buffer.compare(Buffer.from(left, "utf8"), Buffer.from(right, "utf8"));

/** A read the store made: its SQL and what it bound. */
interface TracedRead {
    parameters: unknown[];
    sql: string;
}

/** `database`, recording every `all` run on a statement prepared through it. */
const tracing = (database: SqliteDatabase, reads: TracedRead[]): SqliteDatabase => {
    const prepare = database.prepare.bind(database) as (sql: string) => SqliteStatement;

    vi.spyOn(database, "prepare").mockImplementation(((sql: string) => {
        const statement = prepare(sql);
        const all = statement.all.bind(statement);

        vi.spyOn(statement, "all").mockImplementation((...parameters) => {
            reads.push({ parameters, sql });

            return all(...parameters);
        });

        return statement;
    }) as typeof database.prepare);

    return database;
};

/** The query plan SQLite chooses for a read the store made. */
const queryPlan = (database: SqliteDatabase, { parameters, sql }: TracedRead): string[] =>
    database
        .prepare<unknown[], { detail: string }>(`EXPLAIN QUERY PLAN ${sql}`)
        .all(...parameters)
        .map((row) => row.detail);

const KEYS = [
    "",
    "a",
    "a%",
    "a%b",
    "a_",
    "a_b",
    "ab",
    "abc",
    "ab\uFFFF",
    "ab\uFFFFz",
    "ab\uD7FF",
    "ab\uD7FFz",
    "ab\uE000",
    "b",
    "é",
    "éa",
    "日本",
    "日本語",
    "😀",
    "😀x",
    "😁",
    "🦀",
    "\uDBFF\uDFFF",
    "\uDBFF\uDFFFz",
    "z",
];

describe("createNodeShardKvStore list", () => {
    const databases: SqliteDatabase[] = [];

    afterEach(() => {
        for (const database of databases.splice(0)) {
            database.close();
        }
    });

    const seeded = async (reads: TracedRead[] = []) => {
        const database = tracing(new Database(":memory:"), reads);

        databases.push(database);

        const kv = createNodeShardKvStore(database);

        for (const key of KEYS) {
            // eslint-disable-next-line no-await-in-loop -- seeding in order; each put is a synchronous SQLite write
            await kv.put(key, { key });
        }

        reads.splice(0);

        return { database, kv };
    };

    const expected = (prefix: string): string[] => KEYS.filter((key) => key.startsWith(prefix)).toSorted(byUtf8);

    it.each([
        ["the empty prefix", ""],
        ["a prefix that is itself a key", "ab"],
        ["a prefix holding LIKE wildcards %", "a%"],
        ["a prefix holding LIKE wildcards _", "a_"],
        ["a prefix ending in U+FFFF", "ab\uFFFF"],
        ["a prefix ending in U+D7FF", "ab\uD7FF"],
        ["a non-ASCII prefix", "é"],
        ["a CJK prefix", "日本"],
        ["a prefix ending in an astral character", "😀"],
        ["a prefix ending in a lone high surrogate", "\uD83D"],
        ["a prefix ending in the last high surrogate", "\uDBFF"],
        ["a prefix ending in U+10FFFF", "\uDBFF\uDFFF"],
        ["a prefix with a lone surrogate before its end", "\uD83Dx"],
        ["a prefix ending in a lone low surrogate", "\uDE00"],
        ["a prefix nothing starts with", "q"],
    ])("lists exactly the keys under %s, in key order", async (_name, prefix) => {
        expect.assertions(2);

        const { kv } = await seeded();
        const listed = await kv.list<{ key: string }>({ prefix });

        expect([...listed.keys()]).toStrictEqual(expected(prefix));
        expect([...listed.values()].map((value) => value.key)).toStrictEqual(expected(prefix));
    });

    it("lists every key in key order with no options", async () => {
        expect.assertions(1);

        const { kv } = await seeded();

        await expect(kv.list().then((listed) => [...listed.keys()])).resolves.toStrictEqual(expected(""));
    });

    it.each([
        ["", 3],
        ["ab", 2],
        ["ab\uFFFF", 1],
        ["😀", 1],
        ["ab", 100],
    ])("honours limit under prefix %j, taking the lowest keys", async (prefix, limit) => {
        expect.assertions(1);

        const { kv } = await seeded();

        await expect(kv.list({ limit, prefix }).then((listed) => [...listed.keys()])).resolves.toStrictEqual(expected(prefix).slice(0, limit));
    });

    it.each([0, -1, 1.5, Number.NaN])("refuses limit %s", async (limit) => {
        expect.assertions(1);

        const { kv } = await seeded();

        await expect(kv.list({ limit })).rejects.toThrow(RangeError);
    });

    it.each(["ab", "ab\uFFFF", "a%"])("reads prefix %j through the primary-key index, not a table scan", async (prefix) => {
        expect.assertions(2);

        const reads: TracedRead[] = [];
        const { database, kv } = await seeded(reads);

        await kv.list({ limit: 5, prefix });

        const selects = reads.filter(({ sql }) => sql.includes("FROM _lunora_kv"));
        const plans = selects.flatMap((read) => queryPlan(database, read));

        expect(selects).toHaveLength(1);
        expect(plans.every((detail) => detail.startsWith("SEARCH"))).toBe(true);
    });

    it("stores a lone surrogate as U+FFFD, so a prefix holding one matches no key through it", async () => {
        expect.assertions(3);

        const database = new Database(":memory:");

        databases.push(database);

        const kv = createNodeShardKvStore(database);

        await kv.put("a\uD800b", 1);
        await kv.put("a\uD83D", 2);

        await expect(kv.list().then((listed) => [...listed.keys()])).resolves.toStrictEqual(["a\uFFFD", "a\uFFFDb"]);
        await expect(kv.list({ prefix: "a\uD800" }).then((listed) => listed.size)).resolves.toBe(0);
        await expect(kv.list({ prefix: "a\uFFFD" }).then((listed) => listed.size)).resolves.toBe(2);
    });

    it("reads a lone-surrogate prefix through a bounded index range, however many keys share its lead", async () => {
        expect.assertions(5);

        const reads: TracedRead[] = [];
        const database = tracing(new Database(":memory:"), reads);

        databases.push(database);

        const kv = createNodeShardKvStore(database);
        const insert = database.prepare<[string, Buffer]>("INSERT INTO _lunora_kv (key, value) VALUES (?, ?)");

        database.transaction(() => {
            for (let index = 0; index < 2000; index += 1) {
                insert.run(`p${String(index).padStart(4, "0")}`, Buffer.from([0]));
            }
        })();
        await kv.put("p😀1", 1);
        await kv.put("p😀2", 2);
        reads.splice(0);

        await expect(kv.list({ limit: 1, prefix: "p\uD83D" }).then((listed) => [...listed.keys()])).resolves.toStrictEqual(["p😀1"]);

        const selects = reads.filter(({ sql }) => sql.includes("FROM _lunora_kv"));

        expect(selects).toHaveLength(1);
        expect(selects[0]?.sql).toMatch(/LIMIT \?$/u);
        expect(selects[0]?.parameters.at(-1)).toBe(1);

        const plans = selects.flatMap((read) => queryPlan(database, read));

        expect(plans.every((detail) => detail.startsWith("SEARCH"))).toBe(true);
    });

    it("forwards a storage caller's limit through the shard state bridge", async () => {
        expect.assertions(1);

        const registry = createNodeShardRegistry();

        try {
            const shard = registry.shardFor("kv-limit");
            const state = createNodeShardState(shard);

            for (const key of ["p:3", "p:1", "p:2", "q:1"]) {
                // eslint-disable-next-line no-await-in-loop -- seeding in order
                await state.storage.put(key, key);
            }

            await expect(state.storage.list({ limit: 2, prefix: "p:" }).then((listed) => [...listed.keys()])).resolves.toStrictEqual(["p:1", "p:2"]);
        } finally {
            registry.close();
        }
    });

    describe("paging options", () => {
        type Options = { end?: string; limit?: number; prefix?: string; reverse?: boolean; start?: string; startAfter?: string };

        /** Cloudflare's documented meanings, over the sorted key set: bounds first, then order, then limit. */
        const oracle = (options: Options): string[] => {
            const inRange = KEYS.toSorted(byUtf8).filter(
                (key) =>
                    key.startsWith(options.prefix ?? "") &&
                    (options.start === undefined || byUtf8(key, options.start) >= 0) &&
                    (options.startAfter === undefined || byUtf8(key, options.startAfter) > 0) &&
                    (options.end === undefined || byUtf8(key, options.end) < 0),
            );
            const ordered = options.reverse === true ? inRange.toReversed() : inRange;

            return options.limit === undefined ? ordered : ordered.slice(0, options.limit);
        };

        const shapes: [string, Options][] = [
            ["start", { start: "ab" }],
            ["startAfter", { startAfter: "ab" }],
            ["end", { end: "b" }],
            ["reverse", { reverse: true }],
            ["start and end", { end: "z", start: "a_" }],
            ["prefix with start", { prefix: "a", start: "a_" }],
            ["prefix with startAfter and limit", { limit: 2, prefix: "a", startAfter: "a%b" }],
            ["prefix with end", { end: "ab", prefix: "a" }],
            ["reverse with prefix and limit", { limit: 3, prefix: "a", reverse: true }],
            ["reverse with start, end and limit", { end: "b", limit: 2, reverse: true, start: "a_" }],
            ["reverse with startAfter", { reverse: true, startAfter: "日本" }],
            ["an astral prefix in reverse", { prefix: "😀", reverse: true }],
            ["an empty range", { end: "a", start: "b" }],
            ["a prefix outside the bounds", { end: "b", prefix: "z" }],
        ];

        it.each(shapes)("lists %s as documented, through the primary-key index", async (_name, options) => {
            expect.assertions(2);

            const reads: TracedRead[] = [];
            const { database, kv } = await seeded(reads);

            await expect(kv.list(options).then((listed) => [...listed.keys()])).resolves.toStrictEqual(oracle(options));

            const plans = reads.filter(({ sql }) => sql.includes("FROM _lunora_kv")).flatMap((read) => queryPlan(database, read));

            // An unbounded listing reads every key whichever way it walks; any bound makes it an index search.
            const bounded = [options.prefix, options.start, options.startAfter, options.end].some((bound) => bound !== undefined);

            expect(plans.length > 0 && plans.every((detail) => detail.startsWith(bounded ? "SEARCH" : "SCAN"))).toBe(true);
        });

        it.each([false, true])("pages through every key exactly once with startAfter or end (reverse %s)", async (reverse) => {
            expect.assertions(1);

            const { kv } = await seeded();
            const visited: string[] = [];
            let cursor: string | undefined;

            for (let page = 0; page < KEYS.length + 1; page += 1) {
                let bound: Options = {};

                if (cursor !== undefined) {
                    bound = reverse ? { end: cursor } : { startAfter: cursor };
                }

                // eslint-disable-next-line no-await-in-loop -- each page starts after the last key of the one before
                const listed = await kv.list({ limit: 3, reverse, ...bound });
                const keys = [...listed.keys()];

                if (keys.length === 0) {
                    break;
                }

                visited.push(...keys);
                cursor = keys.at(-1);
            }

            expect(visited).toStrictEqual(oracle({ reverse }));
        });

        it("refuses start with startAfter, and an option it does not know", async () => {
            expect.assertions(2);

            const { kv } = await seeded();

            await expect(kv.list({ start: "a", startAfter: "a" })).rejects.toThrow(/start or startAfter, not both/u);
            await expect(kv.list({ allowConcurrency: true } as Options)).rejects.toThrow(/allowConcurrency/u);
        });

        it("lists in UTF-8 byte order, as Cloudflare documents, so U+E000 sorts before an astral character", async () => {
            expect.assertions(1);

            const database = new Database(":memory:");

            databases.push(database);

            const kv = createNodeShardKvStore(database);

            await kv.put("a😀", 1);
            await kv.put("a\uE000", 2);

            // Cloudflare's `list()` returns keys "in ascending sorted order based on the keys' UTF-8 encodings";
            // UTF-16 code-unit order would put "a😀" (U+D83D…) first.
            await expect(kv.list({ limit: 1 }).then((listed) => [...listed.keys()])).resolves.toStrictEqual(["a\uE000"]);
        });

        it("forwards startAfter through the shard state bridge", async () => {
            expect.assertions(1);

            const registry = createNodeShardRegistry();

            try {
                const state = createNodeShardState(registry.shardFor("kv-page"));

                for (const key of ["p:1", "p:2", "p:3"]) {
                    // eslint-disable-next-line no-await-in-loop -- seeding in order
                    await state.storage.put(key, key);
                }

                await expect(state.storage.list({ limit: 1, prefix: "p:", startAfter: "p:1" }).then((listed) => [...listed.keys()])).resolves.toStrictEqual([
                    "p:2",
                ]);
            } finally {
                registry.close();
            }
        });
    });
});
