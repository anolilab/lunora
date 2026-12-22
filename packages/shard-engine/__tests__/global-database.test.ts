import { describe, expect, it } from "vitest";

import type { DatabaseWriterLike, SchemaLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import type { GlobalDatabaseRouter } from "../src/global-database";
import { createGlobalDatabaseRouter, DEFAULT_GLOBAL_DATABASE, globalDatabaseOf, holdsGlobalRows } from "../src/global-database";
import createSqliteExec from "./_helpers/node-sqlite";

const column = { _meta: { column: { notNull: true } }, kind: "string" } as const;

const schema: SchemaLike = {
    tables: {
        audit: { indexes: [], shape: { note: column }, shardMode: { database: "audit", kind: "global" } },
        legacy: { indexes: [], shape: { note: column } },
        local: { indexes: [], shape: { note: column }, shardMode: { kind: "shardBy" } },
        users: { indexes: [], shape: { note: column }, shardMode: { kind: "global" } },
    },
};

/** A writer that records the operations it is asked for and answers every read with nothing. */
const recordingWriter = (name: string, calls: string[]): DatabaseWriterLike =>
    ({
        async findMany(table: string) {
            calls.push(`${name}:findMany:${table}`);

            return { continueCursor: null, isDone: true, page: [] };
        },
        async get(...args: unknown[]) {
            calls.push(`${name}:get:${args.map(String).join(",")}`);

            return null;
        },
        async insert(table: string) {
            calls.push(`${name}:insert:${table}`);

            return "id";
        },
    }) as unknown as DatabaseWriterLike;

describe("which database holds a table", () => {
    it("names the default database for a table that declares none", () => {
        expect.assertions(2);

        expect(globalDatabaseOf(schema.tables["users"])).toBe(DEFAULT_GLOBAL_DATABASE);
        expect(globalDatabaseOf(schema.tables["audit"])).toBe("audit");
    });

    it("counts a table only in the database it names", () => {
        expect.assertions(4);

        expect(holdsGlobalRows(schema.tables["audit"], "audit")).toBe(true);
        expect(holdsGlobalRows(schema.tables["audit"], DEFAULT_GLOBAL_DATABASE)).toBe(false);
        expect(holdsGlobalRows(schema.tables["users"], "audit")).toBe(false);
        expect(holdsGlobalRows(schema.tables["users"], DEFAULT_GLOBAL_DATABASE)).toBe(true);
    });

    it("never counts a shard-local table, and counts a table with no shard mode only when lenient and in the default database", () => {
        expect.assertions(5);

        expect(holdsGlobalRows(schema.tables["local"], DEFAULT_GLOBAL_DATABASE, true)).toBe(false);
        expect(holdsGlobalRows(schema.tables["legacy"], DEFAULT_GLOBAL_DATABASE)).toBe(false);
        expect(holdsGlobalRows(schema.tables["legacy"], DEFAULT_GLOBAL_DATABASE, true)).toBe(true);
        expect(holdsGlobalRows(schema.tables["legacy"], "audit", true)).toBe(false);
        expect(holdsGlobalRows(undefined, DEFAULT_GLOBAL_DATABASE, true)).toBe(false);
    });
});

describe("createGlobalDatabaseRouter", () => {
    it("hands each table the writer of its database", () => {
        expect.assertions(3);

        const writers = { audit: recordingWriter("audit", []), default: recordingWriter("default", []) };
        const router = createGlobalDatabaseRouter(schema, writers);

        expect(router.writerFor("audit")).toBe(writers.audit);
        expect(router.writerFor("users")).toBe(writers.default);
        expect(router.writerFor("nowhere")).toBe(writers.default);
    });

    it("does not resolve a database named like an Object.prototype member to the inherited value", () => {
        expect.assertions(2);

        const odd: SchemaLike = { tables: { odd: { indexes: [], shape: { note: column }, shardMode: { database: "constructor", kind: "global" } } } };
        const router = createGlobalDatabaseRouter(odd, { default: recordingWriter("default", []) });

        expect(router.writerFor("odd")).toBeUndefined();
        expect(createGlobalDatabaseRouter(odd, { constructor: recordingWriter("constructor", []) }).writerFor("odd")).toBeDefined();
    });

    it("answers undefined for a table whose database has no writer", () => {
        expect.assertions(1);

        expect(createGlobalDatabaseRouter(schema, { default: recordingWriter("default", []) }).writerFor("audit")).toBeUndefined();
    });
});

describe("the engine's routing of a global table", () => {
    const setup = (router: GlobalDatabaseRouter): DatabaseWriterLike => {
        const { sql } = createSqliteExec();

        runShardMigrations(sql, schema);

        return createShardContextDatabase({ clock: () => 1_700_000_000_000, globalDb: router, schema, sql });
    };

    it("sends a table-addressed op to the writer the router names for that table", async () => {
        expect.assertions(1);

        const calls: string[] = [];
        const writers = { audit: recordingWriter("audit", calls), default: recordingWriter("default", calls) };
        const writer = setup(createGlobalDatabaseRouter(schema, writers));

        await writer.findMany("audit");
        await writer.findMany("users");
        await writer.insert("audit", { note: "n" });

        expect(calls).toStrictEqual(["audit:findMany:audit", "default:findMany:users", "audit:insert:audit"]);
    });

    it("refuses a by-id delete of a global table whose database has no writer, instead of doing nothing", async () => {
        expect.assertions(1);

        const writer = setup(createGlobalDatabaseRouter(schema, { default: recordingWriter("default", []) }));

        await expect(writer.delete("audit", "row-1")).rejects.toMatchObject({ code: "INTERNAL" });
    });

    it("sends a by-id op that is pinned to a table to the writer of that table's database", async () => {
        expect.assertions(1);

        const calls: string[] = [];
        const writers = { audit: recordingWriter("audit", calls), default: recordingWriter("default", calls) };
        const writer = setup(createGlobalDatabaseRouter(schema, writers));

        await writer.get("audit", "row-1");

        expect(calls).toStrictEqual(["audit:get:audit,row-1"]);
    });
});
