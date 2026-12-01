import type { SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { CDC_LOG_TABLE, ConflictError } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { SqlCtxExec } from "../src/ctx-db";
import { createSqlCtxDb } from "../src/ctx-db";
import type { SqlDialect } from "../src/dialect-types";
import { createSqliteBatchHarness, makeSqliteDialect } from "./_helpers/sqlite";

/**
 * `insertMany` on a `.global()` table: an eligible table's rows go to D1 as multi-row INSERTs in one ordered,
 * atomic batch with their change records; anything with a per-row hook keeps the per-row `insert`.
 */

const col = (kind: string, extra: Record<string, unknown> = {}): ValidatorLike => {
    return { _meta: { column: { notNull: true, ...extra } }, kind };
};

const dialect = makeSqliteDialect();

const notes = (extra: Record<string, unknown> = {}): SchemaLike =>
    ({
        tables: {
            notes: {
                indexes: [],
                shape: { body: col("string"), n: col("number"), slug: col("string", { unique: true }) },
                shardMode: { kind: "global" },
                ...extra,
            },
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
        return { body: `b${String(index)}`, n: index, slug: `s${String(index)}` };
    });

const isRowInsert =
    (table: string) =>
    (statement: string): boolean =>
        statement.startsWith(`insert into "${table}"`) || statement.startsWith(`INSERT INTO "${table}"`);

/** `node:sqlite` rows have a null prototype; spread them so they compare as plain objects. */
const rowsOf = (database: ReturnType<typeof createSqliteBatchHarness>["database"], query: string): Record<string, unknown>[] =>
    database
        .prepare(query)
        .all()
        .map((row) => {
            return { ...row };
        });

let harness: ReturnType<typeof createSqliteBatchHarness>;

describe("createSqlCtxDb insertMany", () => {
    beforeEach(() => {
        harness = createSqliteBatchHarness();
    });

    afterEach(() => {
        harness.close();
    });

    it.each([false, true])("writes 50 rows of an eligible table in one batch (cdc %s)", async (cdc) => {
        expect.assertions(5);

        const { calls, exec, reset } = recording(harness.exec);
        const writer = createSqlCtxDb({ cdc, clock: () => 1, dialect, exec, schema: notes() });

        await writer.insert("notes", { body: "warm", n: -1, slug: "warm" });
        reset();

        const ids = (await writer.insertMany?.("notes", documents(50))) ?? [];

        expect(calls).toStrictEqual({ all: 0, batch: 1, run: 0 });

        const stored = harness.database.prepare(`SELECT "id", "slug" FROM "notes" WHERE "slug" != 'warm' ORDER BY "n"`).all() as { id: string; slug: string }[];

        expect(stored.map((row) => row.id)).toStrictEqual(ids);
        expect(stored.map((row) => row.slug)).toStrictEqual(documents(50).map((document) => document["slug"]));
        await expect(writer.get("notes", ids[29] as string)).resolves.toMatchObject({ _id: ids[29], body: "b29", n: 29 });

        // The warm-up row's record comes first.
        const logged = cdc ? rowsOf(harness.database, `SELECT "id" FROM "${CDC_LOG_TABLE}" ORDER BY "seq"`).slice(1) : [];

        expect(logged.map((row) => row["id"])).toStrictEqual(cdc ? ids : []);
    });

    it("splits rows that do not fit one statement into several INSERTs of the same batch", async () => {
        expect.assertions(2);

        const shape = Object.fromEntries(Array.from({ length: 10 }, (_, index) => [`f${String(index)}`, col("number")]));
        const wide = { tables: { wide: { indexes: [], shape, shardMode: { kind: "global" } } } } as never as SchemaLike;
        const { calls, exec, reset, statements } = recording(harness.exec);
        const writer = createSqlCtxDb({ clock: () => 1, dialect, exec, schema: wide });

        await writer.insert("wide", Object.fromEntries(Object.keys(shape).map((field) => [field, 0])));
        reset();

        await writer.insertMany?.(
            "wide",
            Array.from({ length: 50 }, (_, row) => Object.fromEntries(Object.keys(shape).map((field) => [field, row]))),
        );

        // 12 columns: 8 rows per statement under the 100-parameter bind limit, so 7 statements.
        expect(calls).toStrictEqual({ all: 0, batch: 1, run: 0 });
        expect(statements.filter((statement) => isRowInsert("wide")(statement))).toHaveLength(7);
    });

    it("splits a call past the statement cap into consecutive batches, each row with its change record", async () => {
        expect.assertions(4);

        const { calls, exec, reset } = recording(harness.exec);
        const writer = createSqlCtxDb({ cdc: true, clock: () => 1, dialect, exec, schema: notes() });

        await writer.insert("notes", { body: "warm", n: -1, slug: "warm" });
        reset();

        const stored: [ReadonlyArray<string>, number][] = [];
        // 5 columns: 20 rows per INSERT. 120 rows are 6 INSERTs and 120 records, past one batch of 100: the first
        // holds 4 INSERTs (84 statements), the second the other 2.
        const ids =
            (await writer.insertMany?.("notes", documents(120), {
                onStored: (batch, start) => {
                    stored.push([batch, start]);
                },
            })) ?? [];

        expect(calls).toStrictEqual({ all: 0, batch: 2, run: 0 });
        expect(stored).toStrictEqual([
            [ids.slice(0, 80), 0],
            [ids.slice(80), 80],
        ]);
        expect(rowsOf(harness.database, `SELECT "id" FROM "notes" WHERE "slug" != 'warm' ORDER BY "n"`).map((row) => row["id"])).toStrictEqual(ids);
        expect(
            rowsOf(harness.database, `SELECT "id" FROM "${CDC_LOG_TABLE}" ORDER BY "seq"`)
                .slice(1)
                .map((row) => row["id"]),
        ).toStrictEqual(ids);
    });

    it("reports the first batch as stored when the second one fails, and keeps its rows", async () => {
        expect.assertions(3);

        let batches = 0;
        const writer = createSqlCtxDb({
            cdc: true,
            clock: () => 1,
            dialect,
            exec: {
                ...harness.exec,
                batch: async (statements) => {
                    batches += 1;

                    if (batches === 3) {
                        throw new Error("second insert batch lost");
                    }

                    await (harness.exec.batch as NonNullable<SqlCtxExec["batch"]>)(statements);
                },
            },
            schema: notes(),
        });

        // Provisioning and the change record of this row take the first batch call.
        await writer.insert("notes", { body: "warm", n: -1, slug: "warm" });
        batches = 1;

        const stored: [ReadonlyArray<string>, number][] = [];

        await expect(
            writer.insertMany?.("notes", documents(120), {
                onStored: (batch, start) => {
                    stored.push([batch, start]);
                },
            }),
        ).rejects.toThrow("second insert batch lost");

        expect(stored.map(([batch, start]) => [batch.length, start])).toStrictEqual([[80, 0]]);
        expect(rowsOf(harness.database, `SELECT "id" FROM "notes" WHERE "slug" != 'warm' ORDER BY "n"`).map((row) => row["id"])).toStrictEqual(stored[0]?.[0]);
    });

    it("reports each row as stored on the per-row path, up to the row that fails", async () => {
        expect.assertions(3);

        const refusing = notes({
            triggerMap: {
                refuseFourth: {
                    handler: async (_context: unknown, event: { doc: Record<string, unknown> }) => {
                        if (event.doc["n"] === 3) {
                            throw new Error("row 3 refused");
                        }
                    },
                    op: "insert",
                    timing: "before",
                },
            },
        });
        const writer = createSqlCtxDb({ clock: () => 1, dialect, exec: harness.exec, schema: refusing });
        const stored: [ReadonlyArray<string>, number][] = [];

        await expect(
            writer.insertMany?.("notes", documents(5), {
                onStored: (batch, start) => {
                    stored.push([batch, start]);
                },
            }),
        ).rejects.toThrow("row 3 refused");

        const ids = rowsOf(harness.database, `SELECT "id" FROM "notes" ORDER BY "n"`).map((row) => row["id"]);

        expect(ids).toHaveLength(3);
        expect(stored).toStrictEqual(ids.map((id, index) => [[id], index]));
    });

    it("stores none of the batch when row 30 breaks a unique index", async () => {
        expect.assertions(2);

        const writer = createSqlCtxDb({ cdc: true, clock: () => 1, dialect, exec: harness.exec, schema: notes() });

        await writer.insert("notes", { body: "taken", n: -1, slug: "s29" });

        const error = await writer.insertMany?.("notes", documents(50)).catch((error_: unknown) => error_);

        expect(error instanceof ConflictError && error.kind === "unique").toBe(true);
        expect(rowsOf(harness.database, `SELECT COUNT(*) AS "count" FROM "notes"`)).toStrictEqual([{ count: 1 }]);
    });

    it("throws a validator failure on row 30 before sending anything", async () => {
        expect.assertions(2);

        const checked = notes();
        const { shape } = checked.tables["notes"] as { shape: Record<string, ValidatorLike> };

        shape["body"] = {
            ...col("string"),
            parse: (value: unknown) => {
                if (value === "b29") {
                    throw new Error("body b29 is refused");
                }

                return value;
            },
        };

        const { calls, exec, reset } = recording(harness.exec);
        const writer = createSqlCtxDb({ clock: () => 1, dialect, exec, schema: checked });

        await writer.insert("notes", { body: "warm", n: -1, slug: "warm" });
        reset();

        await expect(writer.insertMany?.("notes", documents(50))).rejects.toThrow("body b29 is refused");
        expect(calls).toStrictEqual({ all: 0, batch: 0, run: 0 });
    });

    it("keeps a supplied _id and _creationTime only under allowExplicitId", async () => {
        expect.assertions(2);

        let next = 0;
        const writer = createSqlCtxDb({
            clock: () => 5,
            dialect,
            exec: harness.exec,
            idGenerator: () => {
                next += 1;

                return `minted-${String(next)}`;
            },
            schema: notes(),
        });
        const supplied = documents(3).map((document, index) => {
            return { ...document, _creationTime: 100 + index, _id: `given-${String(index)}` };
        });

        await expect(writer.insertMany?.("notes", supplied, { allowExplicitId: true })).resolves.toStrictEqual(["given-0", "given-1", "given-2"]);

        harness.database.exec(`DELETE FROM "notes"`);

        await writer.insertMany?.("notes", supplied);

        expect(rowsOf(harness.database, `SELECT "id", "_creationTime" FROM "notes" ORDER BY "n"`)).toStrictEqual([
            { _creationTime: 5, id: "minted-1" },
            { _creationTime: 5, id: "minted-2" },
            { _creationTime: 5, id: "minted-3" },
        ]);
    });

    const ineligible: [string, SchemaLike, Partial<SqlCtxExec>, SqlDialect?][] = [
        ["a before-insert trigger", notes({ triggerMap: { t: { handler: async () => undefined, op: "insert", timing: "before" } } }), {}],
        ["an after-insert trigger", notes({ triggerMap: { t: { handler: async () => undefined, op: "insert", timing: "after" } } }), {}],
        ["an aggregate index", notes({ aggregateIndexes: [{ by: ["body"], name: "count_by_body", on: "notes", op: "count" }] }), {}],
        ["a rank index", notes({ rankIndexes: [{ name: "byN", on: "notes", sortBy: [{ direction: "desc", field: "n" }] }] }), {}],
        ["a search index", notes({ searchIndexes: [{ field: "body", name: "by_body" }] }), {}],
        ["an exec with a transaction", notes(), { transaction: async <R>(closure: (on: SqlCtxExec) => Promise<R>): Promise<R> => closure(harness.exec) }],
        ["an exec without batch", notes(), { batch: undefined }],
    ];

    it.each(ineligible)("writes row by row on a table with %s, storing what insert per row stores", async (_label, schema, extra) => {
        expect.assertions(2);

        const make = (exec: SqlCtxExec): ReturnType<typeof createSqlCtxDb> => {
            let next = 0;

            return createSqlCtxDb({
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
        const { exec, statements } = recording(harness.exec, extra);
        const ids = await make(exec).insertMany?.("notes", documents(5));
        const many = rowsOf(harness.database, `SELECT * FROM "notes" ORDER BY "n"`);
        const single = createSqliteBatchHarness();

        try {
            const writer = make({ ...single.exec, ...extra });
            const singleIds: string[] = [];

            for (const document of documents(5)) {
                // eslint-disable-next-line no-await-in-loop -- the per-row reference, in order
                singleIds.push(await writer.insert("notes", document));
            }

            expect({ ids, rows: many }).toStrictEqual({ ids: singleIds, rows: rowsOf(single.database, `SELECT * FROM "notes" ORDER BY "n"`) });
        } finally {
            single.close();
        }

        expect(statements.filter((statement) => isRowInsert("notes")(statement))).toHaveLength(5);
    });

    it("writes row by row on a non-sqlite dialect", async () => {
        expect.assertions(1);

        // Its `batch` is not one transaction (Postgres and MySQL dispatch it concurrently), so it is never handed the rows.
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

        await writer.insertMany?.("notes", documents(3));

        expect(sent.filter((statement) => isRowInsert("notes")(statement))).toHaveLength(3);
    });

    it("keeps a skipped duplicate's slot under skipDuplicates and stores its neighbours", async () => {
        expect.assertions(2);

        const writer = createSqlCtxDb({ clock: () => 1, dialect, exec: harness.exec, schema: notes() });

        await writer.insert("notes", { body: "taken", n: -1, slug: "s1" });

        const ids = (await writer.insertMany?.("notes", documents(3), { skipDuplicates: true })) ?? [];

        expect(ids[1]).toBeNull();
        expect(rowsOf(harness.database, `SELECT COUNT(*) AS "count" FROM "notes"`)).toStrictEqual([{ count: 3 }]);
    });
});
