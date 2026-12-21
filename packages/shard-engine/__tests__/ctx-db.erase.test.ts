import { isLunoraError } from "@lunora/errors";
import { describe, expect, it } from "vitest";

import type { DatabaseWriterLike, SchemaLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import { TransactionHeadroomTracker } from "../src/transaction-headroom";
import messagesSchema from "./_helpers/messages-schema";
import createSqliteExec from "./_helpers/node-sqlite";

/** The error code from awaiting `act`, or undefined when it resolved. */
const codeOf = async (act: () => Promise<unknown>): Promise<string | undefined> => {
    try {
        await act();
    } catch (error) {
        return isLunoraError(error) ? error.code : "NOT_A_LUNORA_ERROR";
    }

    return undefined;
};

const fixedTime = 1_700_000_000_000;

/**
 * The erase primitives are declared optional on `DatabaseWriterLike` (the
 * `.global()` twins omit them), but the concrete DO writer always implements them.
 */
type EraseWriter = DatabaseWriterLike & Required<Pick<DatabaseWriterLike, "asId" | "deleteAll" | "insertMany" | "wipeShard">>;

const setupWriter = (): EraseWriter => {
    const { sql } = createSqliteExec();

    runShardMigrations(sql, messagesSchema);

    return createShardContextDatabase({
        broadcast: () => undefined,
        clock: () => fixedTime,
        schema: messagesSchema,
        sql,
    }) as EraseWriter;
};

const message = (n: number): Record<string, unknown> => {
    const suffix = String(n);

    return { authorId: `a${suffix}`, channelId: "c1", text: `t${suffix}` };
};

describe("ctx-db.deleteAll", () => {
    it("erases every row past the batch cap that deleteWhere would reject", async () => {
        expect.assertions(2);

        const writer = setupWriter();

        // The default batch cap is 500. `deleteWhere(table, {})` throws
        // BATCH_LIMIT_EXCEEDED here — which is the whole reason `deleteAll` exists:
        // an erasure that stops at row 500 is a bug, not a safety rail.
        const documents = Array.from({ length: 620 }, (_unused, index) => message(index));

        for (let offset = 0; offset < documents.length; offset += 200) {
            // eslint-disable-next-line no-await-in-loop -- seeding within the insertMany cap
            await writer.insertMany("messages", documents.slice(offset, offset + 200));
        }

        const result = await writer.deleteAll("messages");

        expect(result).toStrictEqual({ deleted: 620 });

        const remaining = await writer.count("messages");

        expect(remaining).toBe(0);
    });

    it("honors a custom chunk size", async () => {
        expect.assertions(2);

        const writer = setupWriter();

        await writer.insertMany("messages", [message(1), message(2), message(3), message(4), message(5)]);

        const result = await writer.deleteAll("messages", { chunkSize: 2 });

        expect(result).toStrictEqual({ deleted: 5 });
        await expect(writer.count("messages")).resolves.toBe(0);
    });

    it("is a no-op on an already-empty table", async () => {
        expect.assertions(1);

        const writer = setupWriter();

        await expect(writer.deleteAll("messages")).resolves.toStrictEqual({ deleted: 0 });
    });

    it("actually erases a .global() table instead of no-op'ing", async () => {
        expect.assertions(3);

        // A `.global()` row lives in D1, so a delete that never reaches the D1 writer
        // is a silent no-op: an inflated count, surviving rows, and an infinite loop
        // once the table held >= chunkSize rows.
        const rows = new Map<string, Record<string, unknown>>([
            ["p1", { _id: "p1", userId: "u1" }],
            ["p2", { _id: "p2", userId: "u2" }],
        ]);
        const globalDb = {
            delete: async (_table: string, id: string) => {
                rows.delete(id);
            },
            findMany: async () => {
                return { continueCursor: null, isDone: true, page: [...rows.values()] };
            },
        } as unknown as DatabaseWriterLike;

        const { sql } = createSqliteExec();

        runShardMigrations(sql, messagesSchema);

        const writer = createShardContextDatabase({
            broadcast: () => undefined,
            clock: () => fixedTime,
            globalDb: { writerFor: () => globalDb },
            schema: messagesSchema,
            sql,
        }) as EraseWriter;

        // `profiles` is declared `.global()` in messagesSchema.
        const result = await writer.deleteAll("profiles");

        expect(result).toStrictEqual({ deleted: 2 });
        // The rows are really gone — the count isn't just optimistic.
        expect([...rows.keys()]).toStrictEqual([]);

        // And the loop terminated (it would spin forever on a no-op delete).
        await expect(writer.deleteAll("profiles")).resolves.toStrictEqual({ deleted: 0 });
    });

    it("a hard deleteAll on a .global() table asks the global writer for soft-deleted rows too", async () => {
        expect.assertions(2);

        const rows = new Map<string, Record<string, unknown>>([["p1", { _id: "p1", userId: "u1" }]]);
        const listOptions: (Record<string, unknown> | undefined)[] = [];
        const globalDb = {
            delete: async (_table: string, id: string) => {
                rows.delete(id);
            },
            findMany: async (_table: string, options?: Record<string, unknown>) => {
                listOptions.push(options);

                return { continueCursor: null, isDone: true, page: [...rows.values()] };
            },
        } as unknown as DatabaseWriterLike;

        const { sql } = createSqliteExec();

        runShardMigrations(sql, messagesSchema);

        const writer = createShardContextDatabase({
            broadcast: () => undefined,
            clock: () => fixedTime,
            globalDb: { writerFor: () => globalDb },
            schema: messagesSchema,
            sql,
        }) as EraseWriter;

        await expect(writer.deleteAll("profiles", { hard: true })).resolves.toStrictEqual({ deleted: 1 });
        expect(listOptions.some((options) => options?.["includeDeleted"] === true)).toBe(true);
    });

    it("never runs the shard-local row probe for a .global() deleteAll / deleteWhere", async () => {
        expect.assertions(4);

        const rows = new Map<string, Record<string, unknown>>([
            ["p1", { _id: "p1", userId: "u1" }],
            ["p2", { _id: "p2", userId: "u2" }],
        ]);
        const globalDb = {
            delete: async (_table: string, id: string) => {
                rows.delete(id);
            },
            deleteMany: async (_table: string, ids: ReadonlyArray<string>) => {
                for (const id of ids) {
                    rows.delete(id);
                }

                return { deleted: ids.length };
            },
            findMany: async () => {
                return { continueCursor: null, isDone: true, page: [...rows.values()] };
            },
        } as unknown as DatabaseWriterLike;

        const { sql } = createSqliteExec();

        runShardMigrations(sql, messagesSchema);

        const statements: string[] = [];
        const spied: typeof sql = {
            exec: (query: string, ...bindings: unknown[]) => {
                statements.push(query);

                return sql.exec(query, ...bindings);
            },
        };

        const writer = createShardContextDatabase({
            broadcast: () => undefined,
            clock: () => fixedTime,
            globalDb: { writerFor: () => globalDb },
            schema: messagesSchema,
            sql: spied,
        }) as EraseWriter & Required<Pick<DatabaseWriterLike, "deleteWhere">>;
        // The row probe tags each UNION branch with its source table.
        const probes = (): number => statements.filter((query) => query.includes("__t__")).length;

        await expect(writer.deleteWhere("profiles", { userId: "u1" })).resolves.toStrictEqual({ deleted: 2 });
        expect(probes()).toBe(0);

        rows.set("p3", { _id: "p3", userId: "u3" });

        await expect(writer.deleteAll("profiles")).resolves.toStrictEqual({ deleted: 1 });
        expect(probes()).toBe(0);
    });

    it("pins every id of a .global() deleteAll to the table being erased", async () => {
        expect.assertions(1);

        const rows = new Map<string, Record<string, unknown>>([
            ["p1", { _id: "p1", userId: "u1" }],
            ["p2", { _id: "p2", userId: "u2" }],
        ]);
        const pinned: (string | undefined)[] = [];
        const globalDb = {
            delete: async (table: string, id: string) => {
                pinned.push(table);
                rows.delete(id);
            },
            findMany: async () => {
                return { continueCursor: null, isDone: true, page: [...rows.values()] };
            },
        } as unknown as DatabaseWriterLike;
        const { sql } = createSqliteExec();

        runShardMigrations(sql, messagesSchema);

        const writer = createShardContextDatabase({
            broadcast: () => undefined,
            clock: () => fixedTime,
            globalDb: { writerFor: () => globalDb },
            schema: messagesSchema,
            sql,
        }) as EraseWriter;

        await writer.deleteAll("profiles");

        expect(pinned).toStrictEqual(["profiles", "profiles"]);
    });

    it("scopes a .global() deleteWhere to the requested table on both delete paths", async () => {
        expect.assertions(2);

        const batchTables: (string | undefined)[] = [];
        const batchDb = {
            deleteMany: async (table: string, ids: ReadonlyArray<string>) => {
                batchTables.push(table);

                return { deleted: ids.length };
            },
            findMany: async () => {
                return { continueCursor: null, isDone: true, page: [{ _id: "p1", userId: "u1" }] };
            },
        } as unknown as DatabaseWriterLike;
        const perIdTables: (string | undefined)[] = [];
        const perIdDb = {
            delete: async (table: string, _id: string) => {
                perIdTables.push(table);
            },
            findMany: async () => {
                return { continueCursor: null, isDone: true, page: [{ _id: "p1", userId: "u1" }] };
            },
        } as unknown as DatabaseWriterLike;

        const deleteWhereThrough = async (globalDb: DatabaseWriterLike): Promise<void> => {
            const { sql } = createSqliteExec();

            runShardMigrations(sql, messagesSchema);

            const writer = createShardContextDatabase({
                broadcast: () => undefined,
                clock: () => fixedTime,
                globalDb: { writerFor: () => globalDb },
                schema: messagesSchema,
                sql,
            }) as EraseWriter & Required<Pick<DatabaseWriterLike, "deleteWhere">>;

            await writer.deleteWhere("profiles", { userId: "u1" });
        };

        await deleteWhereThrough(batchDb);
        await deleteWhereThrough(perIdDb);

        expect(batchTables).toStrictEqual(["profiles"]);
        expect(perIdTables).toStrictEqual(["profiles"]);
    });

    it("rejects an unknown table", async () => {
        expect.assertions(1);

        const writer = setupWriter();

        await expect(writer.deleteAll("nope")).rejects.toThrow("unknown table: nope");
    });

    it("ignores a tiny transaction meter — the erasure primitive stays uncapped and meter-exempt (plan 207)", async () => {
        expect.assertions(2);

        const { sql } = createSqliteExec();

        runShardMigrations(sql, messagesSchema);

        // Seed UNMETERED (no headroom) so setup itself can't trip the tiny
        // limits the deleteAll writer below is built with.
        const seedWriter = createShardContextDatabase({
            broadcast: () => undefined,
            clock: () => fixedTime,
            schema: messagesSchema,
            sql,
        }) as EraseWriter;

        const documents = Array.from({ length: 25 }, (_unused, index) => message(index));

        await seedWriter.insertMany("messages", documents);

        // A ceiling far below the 25 rows deleteAll must erase: both the
        // paging `findMany` reads (maxReadRows) and the per-row deletes
        // (maxWrittenRows) would trip it if deleteAll were metered like every
        // other write path.
        const meteredWriter = createShardContextDatabase({
            broadcast: () => undefined,
            clock: () => fixedTime,
            headroom: new TransactionHeadroomTracker({ maxReadRows: 50, maxWrittenBytes: 1024 * 1024, maxWrittenRows: 10 }),
            schema: messagesSchema,
            sql,
        }) as EraseWriter;

        await expect(meteredWriter.deleteAll("messages")).resolves.toStrictEqual({ deleted: 25 });

        const remaining = await seedWriter.count("messages");

        expect(remaining).toBe(0);
    });

    it("the same tiny limits DO stop an ordinary metered write loop — the meter itself still works (plan 207)", async () => {
        expect.assertions(1);

        const { sql } = createSqliteExec();

        runShardMigrations(sql, messagesSchema);

        const writer = createShardContextDatabase({
            broadcast: () => undefined,
            clock: () => fixedTime,
            headroom: new TransactionHeadroomTracker({ maxReadRows: 50, maxWrittenBytes: 1024 * 1024, maxWrittenRows: 10 }),
            schema: messagesSchema,
            sql,
        }) as EraseWriter;

        const code = await codeOf(async () => {
            for (let index = 0; index < 25; index += 1) {
                // eslint-disable-next-line no-await-in-loop -- the point is a sequential runaway loop
                await writer.insert("messages", message(index));
            }
        });

        expect(code).toBe("TRANSACTION_LIMIT_EXCEEDED");
    });
});

describe("ctx-db.wipeShard", () => {
    it("erases every shard-local table and reports per-table counts", async () => {
        expect.assertions(3);

        const writer = setupWriter();

        await writer.insertMany("messages", [message(1), message(2)]);
        await writer.insertMany("roomMembers", [
            { roomId: "r1", userId: "u1" },
            { roomId: "r1", userId: "u2" },
            { roomId: "r2", userId: "u1" },
        ]);

        const result = await writer.wipeShard();

        expect(result.deleted).toBe(5);
        expect(result.tables).toStrictEqual({ messages: 2, roomMembers: 3 });
        // `profiles` is `.global()` — its rows live in D1 and are shared across
        // shards, so a shard wipe must not even attempt them.
        expect(Object.keys(result.tables)).not.toContain("profiles");
    });

    it("restricts the sweep to the named tables", async () => {
        expect.assertions(2);

        const writer = setupWriter();

        await writer.insertMany("messages", [message(1)]);
        await writer.insertMany("roomMembers", [{ roomId: "r1", userId: "u1" }]);

        const result = await writer.wipeShard({ tables: ["messages"] });

        expect(result.tables).toStrictEqual({ messages: 1 });
        // The unnamed table is untouched.
        await expect(writer.count("roomMembers")).resolves.toBe(1);
    });

    it("spares an excluded table", async () => {
        expect.assertions(2);

        const writer = setupWriter();

        await writer.insertMany("messages", [message(1)]);
        await writer.insertMany("roomMembers", [{ roomId: "r1", userId: "u1" }]);

        const result = await writer.wipeShard({ exclude: ["roomMembers"] });

        expect(result.tables).toStrictEqual({ messages: 1 });
        await expect(writer.count("roomMembers")).resolves.toBe(1);
    });

    it("rejects an unknown table in `tables`", async () => {
        expect.assertions(1);

        const writer = setupWriter();

        await expect(writer.wipeShard({ tables: ["nope"] })).rejects.toThrow("wipeShard: unknown table: nope");
    });
});

describe("ctx-db.asId", () => {
    it("brands a well-formed id string", async () => {
        expect.assertions(1);

        const writer = setupWriter();
        const [id] = await writer.insertMany("messages", [message(1)]);

        expect(writer.asId("messages", String(id))).toBe(id);
    });

    it("throws on a malformed id instead of asserting it through", () => {
        expect.assertions(3);

        const writer = setupWriter();

        // Same structural check as `normalizeId` (ids are opaque strings — empty,
        // whitespace-bearing, or NUL-bearing values are not ids), but throwing, so a
        // call site gets the brand without writing `as Id<"messages">`. That cast
        // would let these reach the query layer.
        expect(() => writer.asId("messages", "")).toThrow('is not a valid id for table "messages"');
        expect(() => writer.asId("messages", "has space")).toThrow('is not a valid id for table "messages"');
        expect(() => writer.asId("messages", "\tid")).toThrow('is not a valid id for table "messages"');
    });
});

describe("ctx-db.deleteAll on a .softDelete() table", () => {
    const notesSchema: SchemaLike = {
        tables: {
            notes: {
                indexes: [],
                relationMap: {},
                shape: { body: { kind: "string" }, deletedAt: { kind: "number" } },
                softDeleteMode: { field: "deletedAt" },
            },
        },
    };

    const setupNotes = (): EraseWriter => {
        const { sql } = createSqliteExec();

        runShardMigrations(sql, notesSchema);

        return createShardContextDatabase({
            broadcast: () => undefined,
            clock: () => fixedTime,
            schema: notesSchema,
            sql,
        }) as EraseWriter;
    };

    const seedNotes = async (writer: EraseWriter): Promise<string[]> => {
        const ids = await writer.insertMany("notes", [{ body: "a" }, { body: "b" }, { body: "c" }, { body: "d" }, { body: "e" }]);

        // A row soft-deleted before the erasure is the case under test.
        await writer.delete("notes", String(ids[0]));
        await writer.delete("notes", String(ids[1]));

        return ids.map(String);
    };

    it("hard deleteAll erases rows that were soft-deleted beforehand", async () => {
        expect.assertions(2);

        const writer = setupNotes();

        await seedNotes(writer);

        await expect(writer.deleteAll("notes", { hard: true, chunkSize: 2 })).resolves.toStrictEqual({ deleted: 5 });
        await expect(writer.findMany("notes", { includeDeleted: true, limit: 100 })).resolves.toMatchObject({ page: [] });
    });

    it("wipeShard leaves no soft-deleted row behind", async () => {
        expect.assertions(1);

        const writer = setupNotes();

        await seedNotes(writer);

        await writer.wipeShard();

        await expect(writer.findMany("notes", { includeDeleted: true, limit: 100 })).resolves.toMatchObject({ page: [] });
    });

    it("a non-hard deleteAll still soft-deletes and terminates past one chunk", async () => {
        expect.assertions(4);

        const writer = setupNotes();

        await writer.insertMany("notes", [{ body: "a" }, { body: "b" }, { body: "c" }, { body: "d" }, { body: "e" }]);

        await expect(writer.deleteAll("notes", { chunkSize: 2 })).resolves.toStrictEqual({ deleted: 5 });

        // The default read hides every marked row.
        const visible = await writer.findMany("notes", { limit: 100 });

        expect(visible.page).toHaveLength(0);

        // Marked, not removed: all five remain, each with its marker set.
        const marked = await writer.findMany("notes", { includeDeleted: true, limit: 100 });

        expect(marked.page).toHaveLength(5);
        expect(marked.page.every((row) => row["deletedAt"] !== null && row["deletedAt"] !== undefined)).toBe(true);
    });
});
