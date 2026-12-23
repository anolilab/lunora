import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { SchemaLike } from "../src/ctx-db";
import { createShardCtxDb, runShardMigrations } from "../src/ctx-db";
import {
    failVectorSync,
    forgetVectorSync,
    readDueVectorSync,
    readVectorSync,
    readVectorSyncQueue,
    recordVectorSync,
    requeueVectorSync,
} from "../src/ctx-db-vector-sync";
import createSqliteExec from "./_helpers/node-sqlite";

const schema = {
    tables: {
        posts: { indexes: [], shape: { body: { kind: "string" } }, softDeleteMode: { field: "deletedAt" } },
        tags: { indexes: [], shape: { name: { kind: "string" } } },
    },
} as never as SchemaLike;

let database: ReturnType<typeof createSqliteExec>;

const record = (table: string, id: string, token = "t1"): void => {
    recordVectorSync(database.sql, { id, table, token }, 100, 200);
};

describe("vector sync custody", () => {
    beforeEach(() => {
        database = createSqliteExec();
        runShardMigrations(database.sql, schema);
    });

    afterEach(() => {
        database.close();
    });

    describe("onRowStored", () => {
        it("reports every kind of row write once, before `onWrite`", async () => {
            expect.assertions(1);

            const calls: string[] = [];
            let next = 0;
            const db = createShardCtxDb({
                idGenerator: () => {
                    next += 1;

                    return `r${String(next)}`;
                },
                onRowStored: (table, id) => {
                    calls.push(`stored ${table} ${id}`);
                },
                onWrite: ({ id, op }) => {
                    calls.push(`${op} ${id}`);
                },
                schema,
                sql: database.sql,
            });

            await db.insert("posts", { body: "a" });
            await db.patch("posts", "r1", { body: "b" });
            await db.replace("posts", "r1", { body: "c" });
            await db.delete("posts", "r1");
            await db.insertManyUnsafe!("tags", [{ name: "x" }, { name: "y" }]);
            await db.delete("tags", "r2");

            expect(calls).toStrictEqual([
                "stored posts r1",
                "insert r1",
                "stored posts r1",
                "update r1",
                "stored posts r1",
                "update r1",
                // A soft delete: the row stays, its vectors go.
                "stored posts r1",
                "delete r1",
                "stored tags r2",
                "stored tags r3",
                "insert r2",
                "insert r3",
                "stored tags r2",
                "delete r2",
            ]);
        });
    });

    it("reports a row straight after its own statement, before an index of it can fail", async () => {
        expect.assertions(1);

        const indexed = {
            tables: { docs: { indexes: [], searchIndexes: [{ field: "body", name: "by_body" }], shape: { body: { kind: "string" } } } },
        } as never as SchemaLike;

        runShardMigrations(database.sql, indexed);

        let last = "";
        const before: string[] = [];
        const db = createShardCtxDb({
            onRowStored: () => {
                before.push(last);
            },
            schema: indexed,
            sql: {
                exec: (query, ...parameters) => {
                    last = query;

                    return database.sql.exec(query, ...parameters);
                },
            },
        });

        const id = await db.insert("docs", { body: "a" });

        await db.patch("docs", id, { body: "b" });
        await db.replace("docs", id, { body: "c" });
        await db.delete("docs", id);

        expect(before.map((query) => /^\s*(?:INSERT INTO|UPDATE|DELETE FROM) "docs"/u.test(query) || query.includes("changes()"))).toStrictEqual([
            true,
            true,
            true,
            true,
        ]);
    });

    it("follows its table through a declared rename", () => {
        expect.assertions(2);

        record("tags", "t1");
        runShardMigrations(database.sql, {
            tables: { labels: { indexes: [], renamedFromTable: "tags", shape: { name: { kind: "string" } } }, posts: schema.tables["posts"] },
        } as never);

        expect(readVectorSync(database.sql, "labels", "t1")).toMatchObject({ id: "t1", table: "labels" });
        expect(readVectorSync(database.sql, "tags", "t1")).toBeUndefined();
    });

    describe("vector sync records", () => {
        it("settles only the write a sync was made for", () => {
            expect.assertions(3);

            record("posts", "p1", "old");
            record("posts", "p1", "new");
            forgetVectorSync(database.sql, { id: "p1", table: "posts", token: "old" });
            failVectorSync(database.sql, { id: "p1", table: "posts", token: "old" }, { at: 900, error: "late", parked: true });

            expect(readVectorSync(database.sql, "posts", "p1")).toStrictEqual({ attempts: 1, id: "p1", table: "posts", token: "new" });
            expect(readVectorSyncQueue(database.sql, 10).entries[0]).toMatchObject({ error: undefined, parked: false });

            forgetVectorSync(database.sql, { id: "p1", table: "posts", token: "new" });

            expect(readVectorSync(database.sql, "posts", "p1")).toBeUndefined();
        });

        it("keeps a sync that was already running from undoing an operator's retry", () => {
            expect.assertions(2);

            record("posts", "p1");

            expect(requeueVectorSync(database.sql, 500)).toBe(1);

            failVectorSync(database.sql, { id: "p1", table: "posts", token: "t1" }, { at: 900, error: "late", parked: true });

            expect(readDueVectorSync(database.sql, 500, 10)).toMatchObject([{ attempts: 0, id: "p1" }]);
        });

        it("pages by table and row id, whatever characters an id holds", () => {
            expect.assertions(3);

            record("posts", 'a","b');
            record("posts", "z");
            record("tags", "a");

            const first = readVectorSyncQueue(database.sql, 1);
            const second = readVectorSyncQueue(database.sql, 1, first.nextCursor);
            const third = readVectorSyncQueue(database.sql, 1, second.nextCursor);

            expect([first, second, third].map(({ entries }) => entries[0]?.id)).toStrictEqual(['a","b', "z", "a"]);
            expect(third.nextCursor).toBeUndefined();
            expect(() => readVectorSyncQueue(database.sql, 1, "nope")).toThrow("malformed cursor");
        });
    });
});
