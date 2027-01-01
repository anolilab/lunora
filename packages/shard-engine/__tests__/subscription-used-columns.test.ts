/** A count or a sum depends on the columns it selects and reduces by: a write that leaves those as they were changes no answer. */
import { isDeepStrictEqual } from "node:util";

import { array, assert as assertProperty, asyncProperty, constant, constantFrom, nat, oneof, record } from "fast-check";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { DatabaseWriterLike, SchemaLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import { createReadFootprint } from "../src/read-footprint";
import type { ChangedKeys, SubscriptionReadFootprint } from "../src/subscription-range-gate";
import { mergeChangedKeys, recordChangedKeys, writeTouchesMemo } from "../src/subscription-range-gate";
import type { WhereInput } from "../src/where-types";
import createSqliteExec from "./_helpers/node-sqlite";

type Read = (database: DatabaseWriterLike) => Promise<unknown>;

const optional = (kind: string) => {
    return { _meta: { inner: { kind } }, kind: "optional" };
};

const schema = {
    tables: {
        tasks: {
            indexes: [],
            shape: { place: optional("object"), points: optional("number"), status: { kind: "string" }, title: { kind: "string" } },
            softDeleteMode: { field: "deletedAt" },
        },
        tallied: {
            aggregateIndexes: [
                { field: "points", name: "total", on: "tallied", op: "sum" },
                { by: ["status"], field: "points", name: "least", on: "tallied", op: "min" },
            ],
            indexes: [],
            shape: { points: { kind: "number" }, status: { kind: "string" }, title: { kind: "string" } },
        },
    },
} as unknown as SchemaLike;

let harness: ReturnType<typeof createSqliteExec>;

const open = (hooks: object = {}): DatabaseWriterLike => createShardContextDatabase({ ...hooks, schema, sql: harness.sql });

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

describe("a live count or sum", () => {
    beforeEach(() => {
        harness = createSqliteExec();
        runShardMigrations(harness.sql, schema);
    });

    afterEach(() => {
        harness.close();
    });

    it("never skips a write that changes its answer", async () => {
        expect.assertions(2);

        const row = record(
            {
                place: record({ city: constantFrom("x", "y") }),
                points: constantFrom(0, 1, 2.5),
                status: constantFrom("open", "done"),
                title: constantFrom("a", "b", "c", "d"),
            },
            { requiredKeys: ["status", "title"] },
        );
        const where = constantFrom<(undefined | WhereInput)[]>(
            undefined,
            { status: "open" },
            { points: null },
            { NOT: { status: "open" } },
            { OR: [{ points: { gt: 1 } }, { status: "done" }] },
            { AND: [{ status: "open" }, { NOT: { OR: [{ points: 0 }, { title: "a" }] } }] },
            { "place.city": "x" },
        );
        const write = oneof(
            record({ kind: constant("insert" as const), row }),
            { arbitrary: record({ at: nat(5), kind: constantFrom("patch" as const, "replace" as const), row }), weight: 4 },
            record({ at: nat(5), kind: constant("delete" as const) }),
        );
        let skipped = 0;

        const outcome = assertProperty(
            asyncProperty(
                array(row, { maxLength: 6, minLength: 1 }),
                record({ kind: constantFrom("avg", "count", "group", "groupSum", "max", "sum"), where }),
                array(write, { maxLength: 2, minLength: 1 }),
                async (rows, query, changes) => {
                    harness.raw("DELETE FROM tasks");

                    const ids: string[] = [];

                    for (const document of rows) {
                        // eslint-disable-next-line no-await-in-loop -- one after the other keeps the insertion order the ids name
                        ids.push(await open().insert("tasks", document));
                    }

                    const selecting = query.where === undefined ? {} : { where: query.where };
                    const answer: Read = async (database) => {
                        switch (query.kind) {
                            case "count": {
                                return database.count("tasks", query.where);
                            }
                            case "group": {
                                return database.groupBy("tasks", { ...selecting, by: ["status"] });
                            }
                            case "groupSum": {
                                return database.groupBy("tasks", { ...selecting, agg: { field: "points", op: "sum" }, by: ["place.city"] });
                            }
                            default: {
                                return database.aggregate("tasks", { ...selecting, field: "points", op: query.kind });
                            }
                        }
                    };
                    const { memo, result } = await subscribe(answer);
                    const { changed, keys } = await flushOf(async (database) => {
                        for (const change of changes) {
                            const target = "at" in change ? ids[change.at] : undefined;

                            if (change.kind === "insert") {
                                // eslint-disable-next-line no-await-in-loop -- one write after the other
                                await database.insert("tasks", change.row);
                            } else if (target !== undefined && change.kind !== "delete") {
                                // eslint-disable-next-line no-await-in-loop -- one write after the other
                                await database[change.kind]("tasks", target, change.row);
                            } else if (target !== undefined) {
                                // eslint-disable-next-line no-await-in-loop -- one write after the other
                                await database.delete("tasks", target);
                            }
                        }
                    });

                    if (changed.size === 0 || writeTouchesMemo(memo, changed, keys)) {
                        return true;
                    }

                    skipped += 1;

                    const again = await subscribe(answer);

                    return isDeepStrictEqual(again.result, result);
                },
            ),
            { numRuns: 2000 },
        );

        await expect(outcome).resolves.toBeUndefined();
        // Never skipping would pass the check above.
        expect(skipped).toBeGreaterThan(300);
    });

    it.each<[string, Read]>([
        ["count of everything", async (database) => database.count("tasks")],
        ["count", async (database) => database.count("tasks", { status: "open" })],
        ["sum", async (database) => database.aggregate("tasks", { field: "points", op: "sum", where: { status: "open" } })],
        ["groupBy", async (database) => database.groupBy("tasks", { agg: { field: "points", op: "sum" }, by: ["status"] })],
    ])("runs a %s again for a new row, and not for a new title", async (_name, read) => {
        expect.assertions(2);

        const id = await open().insert("tasks", { points: 1, status: "open", title: "a" });

        await expect(reruns(read, async (database) => database.patch("tasks", id, { title: "b" }))).resolves.toBe(false);
        await expect(reruns(read, async (database) => database.insert("tasks", { points: 1, status: "open", title: "c" }))).resolves.toBe(true);
    });

    it("leaves what an aggregate index answers alone in a write that is skipped for it", async () => {
        expect.assertions(4);

        const ids: string[] = [];

        // Fractions whose sum depends on the order they are added in.
        for (const [status, points] of [
            ["a", 59],
            ["b", 69.24],
            ["c", 87.35],
        ] as const) {
            // eslint-disable-next-line no-await-in-loop -- one after the other
            ids.push(await open().insert("tallied", { points, status, title: "a" }));
        }

        for (const read of [
            async (database: DatabaseWriterLike) => database.aggregate("tallied", { field: "points", op: "sum" }),
            async (database: DatabaseWriterLike) => database.groupBy("tallied", { agg: { field: "points", op: "min" }, by: ["status"] }),
        ]) {
            // eslint-disable-next-line no-await-in-loop -- one database, one read at a time
            const { memo, result } = await subscribe(read);
            // eslint-disable-next-line no-await-in-loop -- one database, one read at a time
            const { changed, keys } = await flushOf(async (database) => {
                await database.patch("tallied", ids[0] as string, { title: "b" });
                await database.patch("tallied", ids[1] as string, { title: "c" });
            });
            // eslint-disable-next-line no-await-in-loop -- one database, one read at a time
            const again = await subscribe(read);

            expect(writeTouchesMemo(memo, changed, keys)).toBe(false);
            expect(again.result).toStrictEqual(result);
        }
    });

    it("runs a list again for a new title, since it shows the rows", async () => {
        expect.assertions(1);

        const id = await open().insert("tasks", { points: 1, status: "open", title: "a" });

        await expect(
            reruns(
                async (database) => database.findMany("tasks", { where: { status: "open" } }),
                async (database) => database.patch("tasks", id, { title: "b" }),
            ),
        ).resolves.toBe(true);
    });
});

describe("a write that stores a row as it was", () => {
    beforeEach(() => {
        harness = createSqliteExec();
        runShardMigrations(harness.sql, schema);
    });

    afterEach(() => {
        harness.close();
    });

    const reads: [string, (id: string) => Read][] = [
        ["a list", () => async (database) => database.findMany("tasks", { where: { status: "open" } })],
        ["a list of everything", () => async (database) => database.findMany("tasks")],
        ["a fluent read", () => async (database) => database.query("tasks").collect()],
        ["a row by its id", (id) => async (database) => database.get("tasks", id)],
        ["a count", () => async (database) => database.count("tasks")],
    ];

    it.each(reads)("runs %s again for a change, and not for none", async (_name, readOf) => {
        expect.assertions(4);

        const document = { place: { city: "x" }, status: "open", title: "a" };
        const id = await open().insert("tasks", document);
        const other = await open().insert("tasks", { ...document, title: "b" });
        const read = readOf(id);

        await expect(reruns(read, async (database) => database.patch("tasks", id, { place: { city: "x" }, title: "a" }))).resolves.toBe(false);
        await expect(reruns(read, async (database) => database.replace("tasks", id, document))).resolves.toBe(false);
        // One row that changed among others that did not.
        await expect(
            reruns(read, async (database) => {
                await database.patch("tasks", other, { title: "b" });
                await database.delete("tasks", id);
            }),
        ).resolves.toBe(true);
        await expect(
            reruns(read, async (database) => {
                await database.insert("tasks", document);
                await database.patch("tasks", other, { title: "b" });
            }),
        ).resolves.toBe(!_name.includes("by its id"));
    });

    it("runs nothing again for more of them than a batch keeps track of, and does for one change among them", async () => {
        expect.assertions(4);

        const id = await open().insert("tasks", { status: "open", title: "a" });
        const { memo } = await subscribe(async (database) => database.findMany("tasks"));
        const { changed, keys: unchanged } = await flushOf(async (database) => database.patch("tasks", id, { title: "a" }));
        const { keys: edited } = await flushOf(async (database) => database.patch("tasks", id, { title: "b" }));
        let recorded: ChangedKeys | undefined;
        let merged: ChangedKeys | undefined;

        for (let count = 0; count < 1100; count += 1) {
            recorded = recordChangedKeys(recorded, "tasks", unchanged?.get("tasks"));
            merged = mergeChangedKeys(merged, unchanged, changed);
        }

        expect(writeTouchesMemo(memo, changed, recorded)).toBe(false);
        expect(writeTouchesMemo(memo, changed, merged)).toBe(false);
        expect(writeTouchesMemo(memo, changed, recordChangedKeys(recorded, "tasks", edited?.get("tasks")))).toBe(true);
        expect(writeTouchesMemo(memo, changed, mergeChangedKeys(merged, edited, changed))).toBe(true);
    });

    it("still tells whoever keeps a copy of the rows elsewhere", async () => {
        expect.assertions(1);

        const id = await open().insert("tasks", { status: "open", title: "a" });
        const told: string[] = [];

        await open({
            broadcast: () => told.push("broadcast"),
            onRowStored: () => told.push("stored"),
            onWrite: () => {
                told.push("written");
            },
        }).patch("tasks", id, { title: "a" });

        expect(told).toStrictEqual(["stored", "broadcast", "written"]);
    });
});
