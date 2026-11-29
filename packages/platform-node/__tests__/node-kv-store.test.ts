import Database from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";

import { createNodeShardKvStore } from "../src/node-kv-store";
import { createNodeShardRegistry } from "../src/node-shard-registry";
import { createNodeShardState } from "../src/node-shard-state";

/** UTF-8 byte order: what SQLite's BINARY collation compares and what Cloudflare lists in. */
const byUtf8 = (left: string, right: string): number => Buffer.compare(Buffer.from(left, "utf8"), Buffer.from(right, "utf8"));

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
    const databases: Database.Database[] = [];

    afterEach(() => {
        for (const database of databases.splice(0)) {
            database.close();
        }
    });

    const seeded = async (statements?: string[]) => {
        const database = new Database(
            ":memory:",
            statements === undefined
                ? {}
                : {
                      verbose: (sql) => {
                          statements.push(String(sql));
                      },
                  },
        );

        databases.push(database);

        const kv = createNodeShardKvStore(database);

        for (const key of KEYS) {
            // eslint-disable-next-line no-await-in-loop -- seeding in order; each put is a synchronous SQLite write
            await kv.put(key, { key });
        }

        statements?.splice(0);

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

        const statements: string[] = [];
        const { database, kv } = await seeded(statements);

        await kv.list({ limit: 5, prefix });

        const selects = statements.filter((sql) => sql.includes("FROM _lunora_kv"));
        const plans = selects.flatMap((sql) =>
            database
                .prepare<[], { detail: string }>(`EXPLAIN QUERY PLAN ${sql}`)
                .all()
                .map((row) => row.detail),
        );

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
        expect.assertions(4);

        const statements: string[] = [];
        const database = new Database(":memory:", {
            verbose: (sql) => {
                statements.push(String(sql));
            },
        });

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
        statements.splice(0);

        await expect(kv.list({ limit: 1, prefix: "p\uD83D" }).then((listed) => [...listed.keys()])).resolves.toStrictEqual(["p😀1"]);

        const selects = statements.filter((sql) => sql.includes("FROM _lunora_kv"));

        expect(selects).toHaveLength(1);
        expect(selects[0]).toMatch(/LIMIT 1(?:\.0)?$/u);
        expect(
            database
                .prepare<[], { detail: string }>(`EXPLAIN QUERY PLAN ${selects[0] ?? ""}`)
                .all()
                .every((row) => row.detail.startsWith("SEARCH")),
        ).toBe(true);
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
});
