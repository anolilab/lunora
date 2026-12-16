import type { SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { CDC_LOG_TABLE } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { SqlCtxExec } from "../src/ctx-db";
import { createSqlCtxDb } from "../src/ctx-db";
import { createSqliteBatchHarness, makeSqliteDialect } from "./_helpers/sqlite";

/**
 * `deleteMany` on a `.global()` table: an eligible table's rows go to D1 as `DELETE … IN` statements in one ordered,
 * atomic batch with their change records and no read; anything with a per-row hook keeps the per-row `delete`.
 */

const col = (kind: string, extra: Record<string, unknown> = {}): ValidatorLike => {
    return { _meta: { column: { notNull: true, ...extra } }, kind };
};

const optionalNumber: ValidatorLike = {
    _meta: { column: { notNull: true }, inner: { _meta: { column: { notNull: true } }, kind: "number" } },
    kind: "optional",
};

const dialect = makeSqliteDialect();

const notes = (extra: Record<string, unknown> = {}, shape: Record<string, ValidatorLike> = {}, tables: Record<string, unknown> = {}): SchemaLike =>
    ({
        tables: {
            notes: { indexes: [], shape: { body: col("string"), n: col("number"), ...shape }, shardMode: { kind: "global" }, ...extra },
            ...tables,
        },
    }) as never;

/** Every exec call, by kind, and the SQL each statement sent. */
const recording = (
    exec: SqlCtxExec,
    extra: Partial<SqlCtxExec> = {},
): { calls: { all: number; batch: number; run: number }; exec: SqlCtxExec; reset: () => void; statements: string[] } => {
    const calls = { all: 0, batch: 0, run: 0 };
    const statements: string[] = [];

    return {
        calls,
        exec: {
            all: async (query, parameters) => {
                calls.all += 1;
                statements.push(query);

                return exec.all(query, parameters);
            },
            batch: async (batch) => {
                calls.batch += 1;
                statements.push(...batch.map((statement) => statement.sql));

                await (exec.batch as NonNullable<SqlCtxExec["batch"]>)(batch);
            },
            run: async (query, parameters) => {
                calls.run += 1;
                statements.push(query);

                return exec.run(query, parameters);
            },
            ...extra,
        },
        reset: () => {
            calls.all = 0;
            calls.batch = 0;
            calls.run = 0;
            statements.length = 0;
        },
        statements,
    };
};

const documents = (count: number): Record<string, unknown>[] =>
    Array.from({ length: count }, (_, index) => {
        return { body: `b${String(index)}`, n: index };
    });

/** `node:sqlite` rows have a null prototype; spread them so they compare as plain objects. */
const rowsOf = (database: ReturnType<typeof createSqliteBatchHarness>["database"], query: string): Record<string, unknown>[] =>
    database
        .prepare(query)
        .all()
        .map((row) => {
            return { ...row };
        });

const isBatchedDelete = (statement: string): boolean => statement.startsWith(`DELETE FROM "notes" WHERE "id" IN`);

let harness: ReturnType<typeof createSqliteBatchHarness>;

describe("createSqlCtxDb deleteMany", () => {
    beforeEach(() => {
        harness = createSqliteBatchHarness();
    });

    afterEach(() => {
        harness.close();
    });

    it.each([false, true])("deletes 50 rows of an eligible table in one batch, recording them in input order (cdc %s)", async (cdc) => {
        expect.assertions(4);

        const { calls, exec, reset } = recording(harness.exec);
        const writer = createSqlCtxDb({ cdc, clock: () => 1, dialect, exec, schema: notes() });
        const ids = ((await writer.insertMany?.("notes", documents(60))) ?? []) as string[];
        // Not the stored order, so the records' order is the input's and not the table's.
        const doomed = ids.slice(0, 50).toReversed();

        reset();

        await expect(writer.deleteMany?.("notes", doomed)).resolves.toStrictEqual({ deleted: 50 });

        expect(calls).toStrictEqual({ all: 0, batch: 1, run: 0 });
        expect(rowsOf(harness.database, `SELECT "id" FROM "notes" ORDER BY "n"`).map((row) => row["id"])).toStrictEqual(ids.slice(50));

        const logged = cdc ? rowsOf(harness.database, `SELECT "id", "op", "doc" FROM "${CDC_LOG_TABLE}" WHERE "op" = 'delete' ORDER BY "seq"`) : [];

        expect(logged).toStrictEqual(
            cdc
                ? doomed.map((id) => {
                      return { doc: null, id, op: "delete" };
                  })
                : [],
        );
    });

    it("splits ids that do not fit one statement under the bind limit into several statements of the same batch", async () => {
        expect.assertions(3);

        const { calls, exec, reset, statements } = recording(harness.exec);
        const writer = createSqlCtxDb({ cdc: true, clock: () => 1, dialect, exec, schema: notes() });
        const ids = ((await writer.insertMany?.("notes", documents(200))) ?? []) as string[];

        reset();
        await writer.deleteMany?.("notes", ids);

        // 97 ids per statement (100 parameters less the record's timestamp, table and op): 97 + 97 + 6.
        expect(calls).toStrictEqual({ all: 0, batch: 1, run: 0 });
        expect(statements.filter((statement) => isBatchedDelete(statement))).toHaveLength(3);
        expect(rowsOf(harness.database, `SELECT COUNT(*) AS "count" FROM "${CDC_LOG_TABLE}" WHERE "op" = 'delete'`)).toStrictEqual([{ count: 200 }]);
    });

    it("splits a call past the statement cap into consecutive batches, reporting each as it commits", async () => {
        expect.assertions(4);

        const { calls, exec, reset } = recording(harness.exec);
        const writer = createSqlCtxDb({ cdc: true, clock: () => 1, dialect, exec, schema: notes() });
        const ids = ((await writer.insertMany?.("notes", documents(5000), { limit: 5000 })) ?? []) as string[];
        const stored: number[] = [];

        reset();

        // A chunk of 97 ids is a record statement and a DELETE: 50 chunks (4850 ids) fill one batch of 100.
        await writer.deleteMany?.("notes", ids, { limit: 5000, onStored: (batch) => stored.push(batch.length) });

        expect(calls).toStrictEqual({ all: 0, batch: 2, run: 0 });
        expect(stored).toStrictEqual([4850, 150]);
        expect(rowsOf(harness.database, `SELECT COUNT(*) AS "count" FROM "notes"`)).toStrictEqual([{ count: 0 }]);
        expect(rowsOf(harness.database, `SELECT COUNT(*) AS "count" FROM "${CDC_LOG_TABLE}" WHERE "op" = 'delete'`)).toStrictEqual([{ count: 5000 }]);
    });

    it("treats unknown and repeated ids as no-ops, with no change record", async () => {
        expect.assertions(3);

        const writer = createSqlCtxDb({ cdc: true, clock: () => 1, dialect, exec: harness.exec, schema: notes() });
        const ids = ((await writer.insertMany?.("notes", documents(3))) ?? []) as string[];
        const [first, second] = ids as [string, string];

        await expect(writer.deleteMany?.("notes", ["missing-1", first, first, "missing-2", second])).resolves.toStrictEqual({ deleted: 5 });

        expect(rowsOf(harness.database, `SELECT "id" FROM "notes"`).map((row) => row["id"])).toStrictEqual(ids.slice(2));
        expect(rowsOf(harness.database, `SELECT "id" FROM "${CDC_LOG_TABLE}" WHERE "op" = 'delete' ORDER BY "seq"`).map((row) => row["id"])).toStrictEqual([
            first,
            second,
        ]);
    });

    it("reports the first batch as stored when the second one fails, and keeps it deleted", async () => {
        expect.assertions(3);

        let failNext = false;
        const writer = createSqlCtxDb({
            cdc: true,
            clock: () => 1,
            dialect,
            exec: {
                ...harness.exec,
                batch: async (statements) => {
                    if (failNext && statements.some((statement) => isBatchedDelete(statement.sql))) {
                        throw new Error("second delete batch lost");
                    }

                    await (harness.exec.batch as NonNullable<SqlCtxExec["batch"]>)(statements);
                    failNext = statements.some((statement) => isBatchedDelete(statement.sql));
                },
            },
            schema: notes(),
        });
        const ids = ((await writer.insertMany?.("notes", documents(5000), { limit: 5000 })) ?? []) as string[];
        const stored: ReadonlyArray<string>[] = [];

        await expect(writer.deleteMany?.("notes", ids, { limit: 5000, onStored: (batch) => stored.push(batch) })).rejects.toThrow("second delete batch lost");

        expect(stored).toStrictEqual([ids.slice(0, 4850)]);
        expect(rowsOf(harness.database, `SELECT "id" FROM "notes" ORDER BY "n"`).map((row) => row["id"])).toStrictEqual(ids.slice(4850));
    });

    const deleteTrigger = (timing: string): Record<string, unknown> => {
        return { triggerMap: { t: { handler: async () => undefined, op: "delete", timing } } };
    };
    const ineligible: [string, SchemaLike, (base: SqlCtxExec) => Partial<SqlCtxExec>][] = [
        [
            "a before-delete trigger",
            notes(deleteTrigger("before")),
            () => {
                return {};
            },
        ],
        [
            "an after-delete trigger",
            notes(deleteTrigger("after")),
            () => {
                return {};
            },
        ],
        [
            "an aggregate index",
            notes({ aggregateIndexes: [{ by: ["body"], name: "count_by_body", on: "notes", op: "count" }] }),
            () => {
                return {};
            },
        ],
        [
            "a rank index",
            notes({ rankIndexes: [{ name: "byN", on: "notes", sortBy: [{ direction: "desc", field: "n" }] }] }),
            () => {
                return {};
            },
        ],
        [
            "a search index",
            notes({ searchIndexes: [{ field: "body", name: "by_body" }] }),
            () => {
                return {};
            },
        ],
        [
            "soft delete",
            notes({ softDeleteMode: { field: "deletedAt" } }, { deletedAt: optionalNumber }),
            () => {
                return {};
            },
        ],
        [
            "a relation with an onDelete action pointing at it",
            notes(
                {},
                {},
                {
                    comments: {
                        indexes: [],
                        relationMap: { note: { field: "noteId", kind: "one", onDelete: "restrict", references: "_id", table: "notes" } },
                        shape: { noteId: col("string") },
                        shardMode: { kind: "global" },
                    },
                },
            ),
            () => {
                return {};
            },
        ],
        [
            "an exec with a transaction",
            notes(),
            (base) => {
                return { transaction: async <R>(closure: (on: SqlCtxExec) => Promise<R>): Promise<R> => closure(base) };
            },
        ],
        [
            "an exec without batch",
            notes(),
            () => {
                return { batch: undefined };
            },
        ],
    ];

    it.each(ineligible)("deletes row by row on a table with %s, leaving what delete per row leaves", async (_label, schema, extra) => {
        expect.assertions(3);

        const make = (exec: SqlCtxExec): ReturnType<typeof createSqlCtxDb> => {
            let next = 0;

            return createSqlCtxDb({
                cdc: true,
                clock: () => 7,
                dialect,
                exec,
                idGenerator: () => {
                    next += 1;

                    return `id-${String(next)}`;
                },
                schema,
            });
        };
        const snapshot = (database: ReturnType<typeof createSqliteBatchHarness>["database"]): Record<string, unknown> => {
            return {
                log: rowsOf(database, `SELECT "ts", "table", "id", "op", "doc" FROM "${CDC_LOG_TABLE}" ORDER BY "seq"`),
                rows: rowsOf(database, `SELECT * FROM "notes" ORDER BY "n"`),
            };
        };
        const { exec, reset, statements } = recording(harness.exec, extra(harness.exec));
        const writer = make(exec);
        const ids: string[] = [];

        for (const document of documents(5)) {
            // eslint-disable-next-line no-await-in-loop -- in order, so both databases mint the same ids
            ids.push(await writer.insert("notes", document));
        }

        reset();
        await writer.deleteMany?.("notes", [...ids.slice(0, 4), "missing"]);

        const many = snapshot(harness.database);
        const single = createSqliteBatchHarness();

        try {
            const reference = make({ ...single.exec, ...extra(single.exec) });

            for (const document of documents(5)) {
                // eslint-disable-next-line no-await-in-loop -- the per-row reference, in order
                await reference.insert("notes", document);
            }

            for (const id of [...ids.slice(0, 4), "missing"]) {
                // eslint-disable-next-line no-await-in-loop -- the per-row reference, in order
                await reference.delete("notes", id);
            }

            expect(many).toStrictEqual(snapshot(single.database));
        } finally {
            single.close();
        }

        expect(statements.some((statement) => isBatchedDelete(statement))).toBe(false);
        // The per-row path reads each row before it deletes it.
        expect(statements.filter((statement) => statement === `SELECT * FROM "notes" WHERE "id" = ?`)).toHaveLength(5);
    });

    it("deletes row by row on a non-sqlite dialect", async () => {
        expect.assertions(1);

        const sent: string[] = [];
        const writer = createSqlCtxDb({
            clock: () => 1,
            dialect: makeSqliteDialect("postgres"),
            exec: {
                all: async () => [],
                batch: async (batch) => {
                    sent.push(...batch.map((statement) => statement.sql));
                },
                run: async (query) => {
                    sent.push(query);
                },
            },
            schema: notes(),
        });

        await writer.deleteMany?.("notes", ["a", "b"]);

        expect(sent.some((statement) => statement.includes(" IN ("))).toBe(false);
    });
});

describe("createSqlCtxDb deleteMany with a per-id verify", () => {
    let verifyHarness: ReturnType<typeof createSqliteBatchHarness>;

    beforeEach(() => {
        verifyHarness = createSqliteBatchHarness();
    });

    afterEach(() => {
        verifyHarness.close();
    });

    const owned = notes({}, { ownerId: col("string") });
    const ownedByU1 = (row: Record<string, unknown>): boolean => row["ownerId"] === "u1";
    const verifyAll = (ids: ReadonlyArray<string>): ReadonlyMap<string, (row: Record<string, unknown>) => boolean> => new Map(ids.map((id) => [id, ownedByU1]));
    const seed = async (writer: ReturnType<typeof createSqlCtxDb>, count: number): Promise<string[]> =>
        ((await writer.insertMany?.(
            "notes",
            documents(count).map((document) => {
                return { ...document, ownerId: "u1" };
            }),
        )) ?? []) as string[];
    const storedIds = (): unknown[] => rowsOf(verifyHarness.database, `SELECT "id" FROM "notes" ORDER BY "n"`).map((row) => row["id"]);
    const deleteRecords = (): unknown[] =>
        rowsOf(verifyHarness.database, `SELECT "id" FROM "${CDC_LOG_TABLE}" WHERE "op" = 'delete' ORDER BY "seq"`).map((row) => row["id"]);

    it("reads the checked rows once, takes each verify on its read row, and deletes them in one guarded batch", async () => {
        expect.assertions(4);

        const { calls, exec, reset, statements } = recording(verifyHarness.exec);
        const writer = createSqlCtxDb({ cdc: true, clock: () => 1, dialect, exec, schema: owned });
        const ids = await seed(writer, 50);
        const seen: unknown[] = [];

        reset();
        await writer.deleteMany?.("notes", ids, {
            verify: new Map(
                ids.map((id) => [
                    id,
                    (row: Record<string, unknown>) => {
                        seen.push(row["n"]);

                        return ownedByU1(row);
                    },
                ]),
            ),
        });

        expect(calls).toStrictEqual({ all: 1, batch: 1, run: 0 });
        expect(seen).toStrictEqual(documents(50).map((document) => document["n"]));
        expect(statements.filter((statement) => statement.startsWith(`DELETE FROM "notes" WHERE "id" IS ? AND "_version" IS ?`))).toHaveLength(50);
        expect({ left: storedIds(), records: deleteRecords() }).toStrictEqual({ left: [], records: ids });
    });

    it("refuses with delete's FORBIDDEN before deleting any row when one read row fails its verify", async () => {
        expect.assertions(3);

        const { calls, exec, reset } = recording(verifyHarness.exec);
        const writer = createSqlCtxDb({ clock: () => 1, dialect, exec, schema: owned });
        const ids = await seed(writer, 5);

        verifyHarness.database.prepare(`UPDATE "notes" SET "ownerId" = 'u2' WHERE "id" = ?`).run(ids[3] as string);
        reset();

        await expect(writer.deleteMany?.("notes", ids, { verify: verifyAll(ids) })).rejects.toMatchObject({
            code: "FORBIDDEN",
            message: "delete denied by policy",
        });
        expect(calls.batch).toBe(0);
        expect(storedIds()).toStrictEqual(ids);
    });

    it("does not delete a row handed to someone else after the read: its batch aborts and delete refuses it on its re-read", async () => {
        expect.assertions(3);

        let target = "";
        let moved = false;
        const writer = createSqlCtxDb({
            cdc: true,
            clock: () => 1,
            dialect,
            exec: {
                ...verifyHarness.exec,
                batch: async (statements) => {
                    if (!moved && target !== "" && statements.some((statement) => statement.params.includes(target))) {
                        moved = true;
                        // A concurrent write hands the row to u2 between the verdict and the batch.
                        verifyHarness.database
                            .prepare(`UPDATE "notes" SET "ownerId" = 'u2', "_version" = COALESCE("_version", 0) + 1 WHERE "id" = ?`)
                            .run(target);
                    }

                    await (verifyHarness.exec.batch as NonNullable<SqlCtxExec["batch"]>)(statements);
                },
            },
            schema: owned,
        });
        const ids = await seed(writer, 5);

        target = ids[2] as string;

        await expect(writer.deleteMany?.("notes", ids, { verify: verifyAll(ids) })).rejects.toMatchObject({
            code: "FORBIDDEN",
            message: "delete denied by policy",
        });
        // The rows ahead of it went one by one, as looped single deletes leave them; the moved row and the rest stay.
        expect(storedIds()).toStrictEqual(ids.slice(2));
        expect(deleteRecords()).toStrictEqual(ids.slice(0, 2));
    });

    it("keeps the unguarded IN delete for ids without a verify in the same call", async () => {
        expect.assertions(2);

        const { exec, reset, statements } = recording(verifyHarness.exec);
        const writer = createSqlCtxDb({ clock: () => 1, dialect, exec, schema: owned });
        const ids = await seed(writer, 4);

        reset();
        await writer.deleteMany?.("notes", ids, { verify: verifyAll(ids.slice(0, 1)) });

        expect(statements.filter((statement) => isBatchedDelete(statement))).toHaveLength(1);
        expect(storedIds()).toStrictEqual([]);
    });

    it("passes each verify to delete on the per-row path and to a single delete", async () => {
        expect.assertions(3);

        const triggered = notes({ triggerMap: { t: { handler: async () => undefined, op: "delete", timing: "after" } } }, { ownerId: col("string") });
        const writer = createSqlCtxDb({ clock: () => 1, dialect, exec: verifyHarness.exec, schema: triggered });
        const ids = await seed(writer, 3);

        verifyHarness.database.prepare(`UPDATE "notes" SET "ownerId" = 'u2' WHERE "id" = ?`).run(ids[1] as string);

        await expect(writer.deleteMany?.("notes", ids, { verify: verifyAll(ids) })).rejects.toMatchObject({ code: "FORBIDDEN" });
        await expect(writer.delete("notes", ids[1] as string, { verify: ownedByU1 })).rejects.toMatchObject({ code: "FORBIDDEN" });
        expect(storedIds()).toStrictEqual(ids.slice(1));
    });
});

describe("verify on a global delete that cascades", () => {
    it("judges only the targeted row, not the holder rows its cascade deletes", async () => {
        expect.assertions(2);

        const sqlite = createSqliteBatchHarness();
        const schema = notes(
            {},
            {},
            {
                comments: {
                    indexes: [],
                    relationMap: { note: { field: "noteId", kind: "one", onDelete: "cascade", references: "_id", table: "notes" } },
                    shape: { noteId: col("string") },
                    shardMode: { kind: "global" },
                },
            },
        );

        try {
            const writer = createSqlCtxDb({ clock: () => 7, dialect, exec: sqlite.exec, schema });
            const note = await writer.insert("notes", { body: "owned", n: 1 });
            const comment = await writer.insert("comments", { noteId: note });

            // A comment has no body, so the note's verdict would refuse it.
            await writer.delete("notes", note, { verify: (row) => row["body"] === "owned" });

            await expect(writer.get("notes", note)).resolves.toBeNull();
            await expect(writer.get("comments", comment)).resolves.toBeNull();
        } finally {
            sqlite.close();
        }
    });
});

describe("verifyCascade on a global delete that cascades", () => {
    const unpinned = (table: string, row: Record<string, unknown>): boolean => table !== "comments" || row["pinned"] !== true;

    it("asks it about each holder, by the holder's table, and a refusal deletes nothing", async () => {
        expect.assertions(5);

        const sqlite = createSqliteBatchHarness();
        const schema = notes(
            {},
            {},
            {
                comments: {
                    indexes: [],
                    relationMap: { note: { field: "noteId", kind: "one", onDelete: "cascade", references: "_id", table: "notes" } },
                    shape: { noteId: col("string"), pinned: col("boolean") },
                    shardMode: { kind: "global" },
                },
            },
        );

        try {
            const writer = createSqlCtxDb({ clock: () => 7, dialect, exec: sqlite.exec, schema });
            const pinnedNote = await writer.insert("notes", { body: "pinned", n: 1 });
            const pinned = await writer.insert("comments", { noteId: pinnedNote, pinned: true });
            const looseNote = await writer.insert("notes", { body: "loose", n: 2 });

            await writer.insert("comments", { noteId: looseNote, pinned: false });

            await expect(writer.delete("notes", pinnedNote, { verifyCascade: unpinned })).rejects.toMatchObject({ code: "FORBIDDEN" });
            await expect(writer.deleteMany?.("notes", [pinnedNote], { verifyCascade: unpinned })).rejects.toMatchObject({ code: "FORBIDDEN" });
            await expect(writer.get("notes", pinnedNote)).resolves.not.toBeNull();
            await expect(writer.get("comments", pinned)).resolves.not.toBeNull();

            await writer.delete("notes", looseNote, { verifyCascade: unpinned });

            await expect(writer.get("notes", looseNote)).resolves.toBeNull();
        } finally {
            sqlite.close();
        }
    });
});
