/**
 * A live query filtered by comparisons of a row's own fields is re-run only for a write to a row the filters keep, before the
 * write or after. They are asked about the row the writer holds, not the one a read would hand out, so the property below
 * compares fields that hold every kind of value with every kind of literal.
 */
import { isDeepStrictEqual } from "node:util";

import { array, assert as assertProperty, asyncProperty, bigInt, constant, constantFrom, date, double, nat, oneof, record, uint8Array } from "fast-check";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { DatabaseWriterLike, SchemaLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import { createReadFootprint } from "../src/read-footprint";
import type { KeyRange } from "../src/read-write-set";
import type { RowPredicate } from "../src/reader-where-filter";
import { whereFilter } from "../src/reader-where-filter";
import type { ChangedKeys, SubscriptionReadFootprint } from "../src/subscription-range-gate";
import { recordChangedKeys, writeTouchesMemo } from "../src/subscription-range-gate";
import createSqliteExec from "./_helpers/node-sqlite";
import written from "./_helpers/written";

type Read = (database: DatabaseWriterLike) => Promise<unknown>;

const optional = (inner: object) => {
    return { _meta: { inner }, kind: "optional" };
};

const schema = {
    tables: {
        rows: {
            indexes: [{ fields: ["project"], name: "by_project" }],
            searchIndexes: [{ field: "text", name: "search_text" }],
            shape: {
                at: optional({ kind: "date" }),
                big: optional({ kind: "bigint" }),
                bytes: optional({ kind: "bytes" }),
                nested: optional({ kind: "any" }),
                project: { kind: "string" },
                size: optional({ kind: "number" }),
                text: { kind: "string" },
            },
        },
    },
} as unknown as SchemaLike;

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

const flushOf = async (write: (database: DatabaseWriterLike) => Promise<unknown>): Promise<{ changed: Set<string>; keys: ChangedKeys | undefined }> => {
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

const reruns = async (read: Read, write: (database: DatabaseWriterLike) => Promise<unknown>): Promise<boolean> => {
    const { memo } = await subscribe(read);
    const { changed, keys } = await flushOf(write);

    return changed.size > 0 && writeTouchesMemo(memo, changed, keys);
};

const predicateOf = (source: string): RowPredicate => written(`(row) => ${source}`);

const filtered =
    (source: string): Read =>
    async (database) =>
        database.query("rows").filter(predicateOf(source)).collect();

const row = (fields: Record<string, unknown> = {}): Record<string, unknown> => {
    return { project: "p", size: 1, text: "a", ...fields };
};

describe("a live query with a filter that only compares", () => {
    beforeEach(() => {
        harness = createSqliteExec();
        runShardMigrations(harness.sql, schema);
    });

    afterEach(() => {
        harness.close();
    });

    it("never skips a write that changes what it answers", async () => {
        expect.assertions(2);

        const leaf = oneof(
            constantFrom("ada", "\uD800", "a\0b", -0, Number.NaN, 1.5, null, undefined, true),
            bigInt({ max: 3n, min: -3n }),
            date({ noInvalidDate: true }),
        );
        const fields = record(
            {
                at: date({ noInvalidDate: true }),
                big: bigInt({ max: 2n ** 70n, min: -(2n ** 70n) }),
                bytes: uint8Array({ maxLength: 3 }).map((bytes) => new Uint8Array(bytes).buffer),
                nested: oneof(array(leaf, { maxLength: 3 }), record({ deep: array(leaf, { maxLength: 2 }), flag: leaf })),
                project: constantFrom("p", "q"),
                size: oneof(double({ noDefaultInfinity: true, noNaN: true }), constantFrom(0, -0, 1, 2 ** 53 + 2)),
                text: constantFrom("ada", "é", "\uD800", "a\0b", ""),
            },
            { requiredKeys: ["project", "text"] },
        );
        const field = constantFrom("_creationTime", "_id", "at", "big", "bytes", "missing", "nested", "project", "size", "text").map((name) => `row.${name}`);
        const literal = constantFrom('"ada"', '"é"', '""', "0", "-0", "1", "1.5", "-1", "true", "false", "null", "void 0");
        const comparison = record({
            left: field,
            operator: constantFrom("===", "!==", "==", "!=", "<", "<=", ">", ">="),
            right: oneof({ arbitrary: literal, weight: 4 }, field),
        }).map(({ left, operator, right }) => `${left} ${operator} ${right}`);
        const predicate = oneof(
            { arbitrary: comparison, weight: 4 },
            field,
            field.map((name) => `!${name}`),
            record({ left: comparison, operator: constantFrom("&&", "||"), right: comparison }).map(
                ({ left, operator, right }) => `!(${left}) ${operator} ${right}`,
            ),
        );
        const write = oneof(
            record({ kind: constant("insert" as const), rows: array(fields, { maxLength: 2, minLength: 1 }) }),
            record({ at: nat(4), kind: constantFrom("patch" as const, "replace" as const), row: fields }),
            record({ at: nat(4), kind: constant("delete" as const) }),
        );
        const kind = constantFrom("chained", "collect", "first", "indexed", "page", "take");
        let skipped = 0;

        const outcome = assertProperty(
            asyncProperty(array(fields, { maxLength: 5 }), kind, predicate, predicate, write, async (rows, reading, keeps, alsoKeeps, change) => {
                harness.raw("DELETE FROM rows");

                const ids: string[] = [];

                for (const document of rows) {
                    // eslint-disable-next-line no-await-in-loop -- one after the other keeps the insertion order the ids name
                    ids.push(await writer().insert("rows", document));
                }

                const answer: Read = async (database) => {
                    const reader = database.query("rows");
                    const slice = reading === "indexed" ? reader.withIndex("by_project", (range) => range.eq("project", "p")) : reader;
                    const found = slice.filter(predicateOf(keeps));

                    switch (reading) {
                        case "chained": {
                            return found.filter(predicateOf(alsoKeeps)).order("desc").collect();
                        }
                        case "first": {
                            return found.first();
                        }
                        case "page": {
                            return found.paginate({ cursor: null, numItems: 2 });
                        }
                        case "take": {
                            return found.take(2);
                        }
                        default: {
                            return found.collect();
                        }
                    }
                };
                const { memo, result } = await subscribe(answer);
                const target = "at" in change ? ids[change.at] : undefined;
                const { changed, keys } = await flushOf(async (database) => {
                    if (change.kind === "insert") {
                        await database.insertMany?.("rows", change.rows);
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
            { numRuns: 3000 },
        );

        await expect(outcome).resolves.toBeUndefined();
        // Never skipping would pass the check above.
        expect(skipped).toBeGreaterThan(300);
    });

    it("skips a row the filter drops before the write and after, and no other", async () => {
        expect.assertions(5);

        const big = filtered("row.size > 5");
        const id = await writer().insert("rows", row());

        await expect(reruns(big, async (database) => database.insert("rows", row({ size: 5 })))).resolves.toBe(false);
        await expect(reruns(big, async (database) => database.patch("rows", id, { text: "b" }))).resolves.toBe(false);
        await expect(reruns(big, async (database) => database.patch("rows", id, { size: 6 }))).resolves.toBe(true);
        await expect(reruns(big, async (database) => database.patch("rows", id, { size: 1 }))).resolves.toBe(true);
        await expect(reruns(big, async (database) => database.insert("rows", row({ size: 6 })))).resolves.toBe(true);
    });

    it("runs again for every write when the filter cannot be read", async () => {
        expect.assertions(1);

        const read: Read = async (database) =>
            database
                .query("rows")
                .filter(() => false)
                .collect();

        await expect(reruns(read, async (database) => database.insert("rows", row()))).resolves.toBe(true);
    });

    it("runs again for a row whose field it holds in another form than a read hands out", async () => {
        expect.assertions(2);

        const due = new Date(2000);

        await expect(reruns(filtered("row.nested > 5000"), async (database) => database.insert("rows", row({ nested: due })))).resolves.toBe(true);

        harness.raw("DELETE FROM rows");

        await expect(reruns(filtered("row.text === 'a'"), async (database) => database.insert("rows", row({ text: "\uD800" })))).resolves.toBe(true);
    });

    it("asks filters in the order the read does, so that none answers for one before it", async () => {
        expect.assertions(4);

        const fails = predicateOf("row.nested > 5");
        const dropsAll = predicateOf("row.size > 5");
        const unknown: RowPredicate = ({ nested }) => (nested as number) > 5;
        const chained =
            (...filters: RowPredicate[]): Read =>
            async (database) => {
                let reader = database.query("rows");

                for (const filter of filters) {
                    // eslint-disable-next-line unicorn/no-array-callback-reference -- a reader, which looks at the function itself
                    reader = reader.filter(filter);
                }

                return reader.collect();
            };
        // No primitive can be made of it, so that a comparison with a number throws.
        const dropped = async (database: DatabaseWriterLike): Promise<unknown> => database.insert("rows", row({ nested: { toString: 1, valueOf: 1 } }));
        const rerunsFor = async (...filters: RowPredicate[]): Promise<boolean> => {
            harness.raw("DELETE FROM rows");

            return reruns(chained(...filters), dropped);
        };

        // The read fails on a row the first filter throws on, whatever the second makes of it.
        await expect(rerunsFor(fails, dropsAll)).resolves.toBe(true);
        await expect(rerunsFor(unknown, dropsAll)).resolves.toBe(true);
        await expect(rerunsFor(dropsAll, fails)).resolves.toBe(false);
        // A policy that SQL does not apply as a whole is asked before them, and may fail the read as well.
        await expect(
            rerunsFor(
                whereFilter({ nested: { eq: undefined } }, () => {
                    throw new Error("a policy compares with nothing");
                }),
                dropsAll,
            ),
        ).resolves.toBe(true);
    });

    it("keeps what a filter reads from outside its row out of it", async () => {
        expect.assertions(1);

        let limit = 5;
        const read: Read = async (database) =>
            database
                .query("rows")
                .filter(({ size }) => (size as number) > limit)
                .collect();
        const { memo } = await subscribe(read);

        limit = 0;

        const { changed, keys } = await flushOf(async (database) => database.insert("rows", row()));

        expect(writeTouchesMemo(memo, changed, keys)).toBe(true);
    });

    it("runs a search again for every write, since a row it drops still ranks the others", async () => {
        expect.assertions(1);

        const search: Read = async (database) =>
            database
                .query("rows")
                .withSearchIndex("search_text", (q) => q.search("text", "a"))
                .filter(predicateOf("row.size > 5"))
                .collect();

        await expect(reruns(search, async (database) => database.insert("rows", row()))).resolves.toBe(true);
    });

    it("rules nothing out once the footprint travelled to another shard, where the filter did not come along", async () => {
        expect.assertions(1);

        const { memo } = await subscribe(filtered("row.size > 5"));
        const wire = JSON.stringify([...(memo.ranges ?? [])]);
        const ranges = JSON.parse(wire) as [string, KeyRange[]][];
        const { changed, keys } = await flushOf(async (database) => database.insert("rows", row()));

        expect(writeTouchesMemo({ ...memo, ranges: new Map(ranges) }, changed, keys)).toBe(true);
    });
});
