import type { SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { CDC_LOG_TABLE, ConflictError } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { SqlCtxExec } from "../src/ctx-db";
import { createSqlCtxDb } from "../src/ctx-db";
import { createSqliteBatchHarness, makeSqliteDialect } from "./_helpers/sqlite";

/**
 * `patchMany` on a `.global()` table: an eligible call reads every row once and writes guarded UPDATEs with their
 * change records in one ordered, atomic D1 batch; a row that moved since the read aborts its batch, whose rows then
 * take the per-row `patch`. Anything with a per-row hook keeps the per-row `patch`.
 */

const col = (kind: string, extra: Record<string, unknown> = {}): ValidatorLike => {
    return { _meta: { column: { notNull: true, ...extra } }, kind };
};

const optionalNumber: ValidatorLike = {
    _meta: { column: { notNull: true }, inner: { _meta: { column: { notNull: true } }, kind: "number" } },
    kind: "optional",
};

const dialect = makeSqliteDialect();

type Harness = ReturnType<typeof createSqliteBatchHarness>;

const notes = (extra: Record<string, unknown> = {}, shape: Record<string, ValidatorLike> = {}): SchemaLike =>
    ({
        tables: {
            notes: { indexes: [], shape: { body: col("string"), n: col("number"), ...shape }, shardMode: { kind: "global" }, ...extra },
        },
    }) as never;

/** Every exec call, by kind, and the SQL each statement sent. `before` runs ahead of each call with its statements. */
const recording = (
    exec: SqlCtxExec,
    extra: Partial<SqlCtxExec> = {},
    before: (statements: { params: ReadonlyArray<unknown>; sql: string }[]) => void = () => undefined,
): { calls: { all: number; batch: number; run: number }; exec: SqlCtxExec; reset: () => void; statements: string[] } => {
    const calls = { all: 0, batch: 0, run: 0 };
    const statements: string[] = [];

    return {
        calls,
        exec: {
            all: async (query, parameters) => {
                calls.all += 1;
                before([{ params: parameters, sql: query }]);
                statements.push(query);

                return exec.all(query, parameters);
            },
            batch: async (batch) => {
                calls.batch += 1;
                before([...batch]);
                statements.push(...batch.map((statement) => statement.sql));

                await (exec.batch as NonNullable<SqlCtxExec["batch"]>)(batch);
            },
            run: async (query, parameters) => {
                calls.run += 1;
                before([{ params: parameters, sql: query }]);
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

const edits = (ids: ReadonlyArray<string>): { id: string; patch: Record<string, unknown> }[] =>
    ids.map((id, index) => {
        return { id, patch: { body: `edited-${String(index)}` } };
    });

/** `node:sqlite` rows have a null prototype; spread them so they compare as plain objects. */
const rowsOf = (database: Harness["database"], query: string): Record<string, unknown>[] =>
    database
        .prepare(query)
        .all()
        .map((row) => {
            return { ...row };
        });

const bodies = (database: Harness["database"]): unknown[] => rowsOf(database, `SELECT "body" FROM "notes" ORDER BY "n"`).map((row) => row["body"]);

const updateRecords = (database: Harness["database"]): unknown[] =>
    rowsOf(database, `SELECT "id" FROM "${CDC_LOG_TABLE}" WHERE "op" = 'update' ORDER BY "seq"`).map((row) => row["id"]);

/** The rows and the change log, to compare a batched call with the per-row reference. */
const snapshot = (database: Harness["database"]): Record<string, unknown> => {
    return {
        log: rowsOf(database, `SELECT "ts", "table", "id", "op", "doc" FROM "${CDC_LOG_TABLE}" ORDER BY "seq"`),
        rows: rowsOf(database, `SELECT * FROM "notes" ORDER BY "n"`),
    };
};

const isPerRowRead = (statement: string): boolean => statement === `SELECT * FROM "notes" WHERE "id" = ?`;

const isGuard = (statement: string): boolean => statement.includes("changes() = 1");

/** Bumps the stored version of `id`, as a concurrent writer's committed UPDATE would. */
const moveRow = (database: Harness["database"], id: string): void => {
    database.prepare(`UPDATE "notes" SET "body" = 'concurrent', "_version" = COALESCE("_version", 0) + 1 WHERE "id" = ?`).run(id);
};

const touches = (statements: { params: ReadonlyArray<unknown>; sql: string }[], id: string): boolean =>
    statements.some((statement) => statement.sql.startsWith(`UPDATE "notes"`) && statement.params.includes(id));

let harness: Harness;

const make = (exec: SqlCtxExec, schema: SchemaLike = notes(), cdc = true): ReturnType<typeof createSqlCtxDb> => {
    let next = 0;

    return createSqlCtxDb({
        cdc,
        clock: () => 7,
        dialect,
        exec,
        idGenerator: () => {
            next += 1;

            return `id-${String(next).padStart(3, "0")}`;
        },
        schema,
    });
};

describe("createSqlCtxDb patchMany", () => {
    beforeEach(() => {
        harness = createSqliteBatchHarness();
    });

    afterEach(() => {
        harness.close();
    });

    it.each([false, true])("patches 50 rows of an eligible table with one read and one batch (cdc %s)", async (cdc) => {
        expect.assertions(4);

        const { calls, exec, reset, statements } = recording(harness.exec);
        const writer = make(exec, notes(), cdc);
        const ids = ((await writer.insertMany?.("notes", documents(50))) ?? []) as string[];

        reset();

        await expect(writer.patchMany?.("notes", edits(ids))).resolves.toStrictEqual({ patched: 50 });

        expect({ calls, perRowReads: statements.filter((statement) => isPerRowRead(statement)).length }).toStrictEqual({
            calls: { all: 1, batch: 1, run: 0 },
            perRowReads: 0,
        });
        expect(bodies(harness.database)).toStrictEqual(edits(ids).map((entry) => entry.patch["body"]));
        expect(cdc ? updateRecords(harness.database) : []).toStrictEqual(cdc ? ids : []);
    });

    it("writes the same rows and records as patch per row", async () => {
        expect.assertions(1);

        const writer = make(harness.exec);
        const ids = ((await writer.insertMany?.("notes", documents(5))) ?? []) as string[];

        await writer.patchMany?.("notes", edits(ids));

        const single = createSqliteBatchHarness();

        try {
            const reference = make(single.exec);

            await reference.insertMany?.("notes", documents(5));

            for (const entry of edits(ids)) {
                // eslint-disable-next-line no-await-in-loop -- the per-row reference, in order
                await reference.patch("notes", entry.id, entry.patch);
            }

            expect(snapshot(harness.database)).toStrictEqual(snapshot(single.database));
        } finally {
            single.close();
        }
    });

    it("reads in chunks under the bind limit and splits past the statement cap into consecutive batches", async () => {
        expect.assertions(3);

        const { calls, exec, reset } = recording(harness.exec);
        const writer = make(exec);
        const ids = ((await writer.insertMany?.("notes", documents(120))) ?? []) as string[];
        const stored: number[] = [];

        reset();

        // 100 ids per read; two statements per row, so 50 rows per batch of 100.
        await writer.patchMany?.("notes", edits(ids), { onStored: (batch) => stored.push(batch.length) });

        expect(calls).toStrictEqual({ all: 2, batch: 3, run: 0 });
        expect(stored).toStrictEqual([50, 50, 20]);
        expect(updateRecords(harness.database)).toStrictEqual(ids);
    });

    it("falls back to patch per row for a batch whose row moved after the read, and applies every row", async () => {
        expect.assertions(4);

        let moved = false;
        const { exec, reset, statements } = recording(harness.exec, {}, (batch) => {
            if (!moved && batch.length > 1 && touches(batch, "id-030")) {
                moved = true;
                moveRow(harness.database, "id-030");
            }
        });
        const writer = make(exec);
        const ids = ((await writer.insertMany?.("notes", documents(50))) ?? []) as string[];

        reset();
        await writer.patchMany?.("notes", edits(ids));

        // The aborted batch left nothing; patch then re-read every row, the moved one included.
        expect(moved).toBe(true);
        expect(statements.filter((statement) => isPerRowRead(statement))).toHaveLength(50);
        expect(bodies(harness.database)).toStrictEqual(edits(ids).map((entry) => entry.patch["body"]));
        expect(updateRecords(harness.database)).toStrictEqual(ids);
    });

    it("raises patch's ConflictError at a row that keeps moving, leaving the rows before it patched as patch per row does", async () => {
        expect.assertions(3);

        // A writer that commits to row 30 just before every write that touches it.
        const racing =
            (database: Harness["database"]) =>
            (batch: { params: ReadonlyArray<unknown>; sql: string }[]): void => {
                if (touches(batch, "id-030")) {
                    moveRow(database, "id-030");
                }
            };
        const writer = make(recording(harness.exec, {}, racing(harness.database)).exec);
        const ids = ((await writer.insertMany?.("notes", documents(50))) ?? []) as string[];
        const error = await writer.patchMany?.("notes", edits(ids)).catch((error_: unknown) => error_);

        const single = createSqliteBatchHarness();

        try {
            const reference = make(recording(single.exec, {}, racing(single.database)).exec);

            await reference.insertMany?.("notes", documents(50));

            let referenceError: unknown;

            try {
                for (const entry of edits(ids)) {
                    // eslint-disable-next-line no-await-in-loop -- the per-row reference, in order
                    await reference.patch("notes", entry.id, entry.patch);
                }
            } catch (error_) {
                referenceError = error_;
            }

            expect(error instanceof ConflictError && error.kind === "occ").toBe(true);
            expect(String(error)).toBe(String(referenceError));
            expect({ bodies: bodies(harness.database), records: updateRecords(harness.database) }).toStrictEqual({
                bodies: bodies(single.database),
                records: updateRecords(single.database),
            });
        } finally {
            single.close();
        }
    });

    it("propagates any other batch failure without falling back", async () => {
        expect.assertions(3);

        const ids = ((await make(harness.exec).insertMany?.("notes", documents(5))) ?? []) as string[];
        const { exec, statements } = recording(harness.exec, {
            batch: async () => {
                throw new Error("network lost");
            },
        });

        await expect(make(exec).patchMany?.("notes", edits(ids))).rejects.toThrow("network lost");
        expect(statements.filter((statement) => isPerRowRead(statement))).toHaveLength(0);
        expect(bodies(harness.database)).toStrictEqual(documents(5).map((document) => document["body"]));
    });

    it("reports the first batch as stored when the second one fails, and keeps it patched", async () => {
        expect.assertions(3);

        let batches = 0;
        const writer = make(
            recording(harness.exec, {
                batch: async (statements) => {
                    if (statements.some((statement) => isGuard(statement.sql))) {
                        batches += 1;

                        if (batches === 2) {
                            throw new Error("second patch batch lost");
                        }
                    }

                    await (harness.exec.batch as NonNullable<SqlCtxExec["batch"]>)(statements);
                },
            }).exec,
        );
        const ids = ((await writer.insertMany?.("notes", documents(60))) ?? []) as string[];
        const stored: ReadonlyArray<string>[] = [];

        await expect(writer.patchMany?.("notes", edits(ids), { onStored: (batch) => stored.push(batch) })).rejects.toThrow("second patch batch lost");

        expect(stored).toStrictEqual([ids.slice(0, 50)]);
        expect(bodies(harness.database)).toStrictEqual([
            ...edits(ids.slice(0, 50)).map((entry) => entry.patch["body"]),
            ...documents(60)
                .slice(50)
                .map((document) => document["body"]),
        ]);
    });

    it.each([
        ["a refused value", (ids: string[]) => edits(ids).map((entry, index) => (index === 3 ? { id: entry.id, patch: { body: 5 } } : entry)), "VALIDATION"],
        ["a missing row", (ids: string[]) => [...edits(ids), { id: "id-999", patch: { body: "x" } }], "document not found"],
    ])("throws %s before sending anything", async (_label, build, message) => {
        expect.assertions(2);

        const checked = notes(
            {},
            {
                body: {
                    ...col("string"),
                    parse: (value: unknown) => {
                        if (typeof value !== "string") {
                            throw new TypeError("VALIDATION: body must be a string");
                        }

                        return value;
                    },
                },
            },
        );
        const { calls, exec, reset } = recording(harness.exec);
        const writer = make(exec, checked);
        const ids = ((await writer.insertMany?.("notes", documents(5))) ?? []) as string[];

        reset();

        await expect(writer.patchMany?.("notes", build(ids))).rejects.toThrow(message);
        expect(calls.batch).toBe(0);
    });

    describe("with a per-row verify", () => {
        /** A verify that admits a row only while its stored `n` is the one the caller expects, recording what it saw. */
        const expecting = (seen: unknown[][], expected: number) => {
            return {
                verify: (previous: Record<string, unknown>, next: Record<string, unknown>): boolean => {
                    seen.push([previous["n"], previous["body"], next["body"]]);

                    return previous["n"] === expected;
                },
            };
        };

        it("takes each row's verify on the row the batch read and its post-image, then writes one batch", async () => {
            expect.assertions(3);

            const { calls, exec, reset } = recording(harness.exec);
            const writer = make(exec);
            const ids = ((await writer.insertMany?.("notes", documents(50))) ?? []) as string[];
            const seen: unknown[][] = [];

            reset();
            await writer.patchMany?.(
                "notes",
                edits(ids).map((entry, index) => {
                    return { ...entry, options: expecting(seen, index) };
                }),
            );

            expect(calls).toStrictEqual({ all: 1, batch: 1, run: 0 });
            expect(seen).toStrictEqual(documents(50).map((document, index) => [index, document["body"], `edited-${String(index)}`]));
            expect(bodies(harness.database)).toStrictEqual(edits(ids).map((entry) => entry.patch["body"]));
        });

        it("refuses the whole call with patch's error when one row's verify says no, before writing any row", async () => {
            expect.assertions(4);

            const { calls, exec, reset } = recording(harness.exec);
            const writer = make(exec);
            const ids = ((await writer.insertMany?.("notes", documents(50))) ?? []) as string[];
            const patches = edits(ids).map((entry, index) => {
                return { ...entry, options: expecting([], index === 30 ? -1 : index) };
            });

            reset();

            const batched = await writer.patchMany?.("notes", patches).catch((error: unknown) => error);
            const single = await writer.patch("notes", ids[30] as string, { body: "x" }, expecting([], -1)).catch((error: unknown) => error);

            expect(batched).toMatchObject({ code: "FORBIDDEN" });
            expect(String(batched)).toBe(String(single));
            expect(calls.batch).toBe(0);
            expect(bodies(harness.database)).toStrictEqual(documents(50).map((document) => document["body"]));
        });

        it("takes the verify again on the re-read row when a moved row sends its batch through patch", async () => {
            expect.assertions(2);

            let moved = false;
            let target = "";
            const { exec, reset } = recording(harness.exec, {}, (batch) => {
                if (!moved && batch.length > 1 && touches(batch, target)) {
                    moved = true;
                    moveRow(harness.database, target);
                }
            });
            const writer = make(exec);
            const ids = ((await writer.insertMany?.("notes", documents(10))) ?? []) as string[];
            const seen: unknown[][] = [];

            target = ids[5] as string;

            reset();
            await writer.patchMany?.(
                "notes",
                edits(ids).map((entry, index) => {
                    return { ...entry, options: index === 5 ? expecting(seen, 5) : undefined };
                }),
            );

            // Once on the batch's read, once on patch's re-read, which sees the concurrent write.
            expect(seen).toStrictEqual([
                [5, "b5", "edited-5"],
                [5, "concurrent", "edited-5"],
            ]);
            expect(bodies(harness.database)).toStrictEqual(edits(ids).map((entry) => entry.patch["body"]));
        });

        it("passes the verify to patch on the per-row path", async () => {
            expect.assertions(2);

            const writer = make(harness.exec);
            const ids = ((await writer.insertMany?.("notes", documents(3))) ?? []) as string[];

            // An operator patch is never batched.
            await expect(
                writer.patchMany?.(
                    "notes",
                    ids.map((id, index) => {
                        return { id, options: expecting([], index === 1 ? -1 : index), patch: { n: { increment: 0 } } };
                    }),
                ),
            ).rejects.toMatchObject({ code: "FORBIDDEN" });
            expect(rowsOf(harness.database, `SELECT "_version" FROM "notes" ORDER BY "n"`).map((row) => row["_version"])).toStrictEqual([1, null, null]);
        });
    });

    it("keeps the first row patched when an onUpdate hook on a unique column makes the second collide, as patch per row does", async () => {
        expect.assertions(2);

        // The patch never names `slug`; its hook writes the same value into every row it updates.
        const hooked = notes({}, { slug: col("string", { onUpdateFn: () => "same", unique: true }) });
        const run = async (
            database: Harness["database"],
            exec: SqlCtxExec,
            write: (writer: ReturnType<typeof createSqlCtxDb>, patches: { id: string; patch: Record<string, unknown> }[]) => Promise<unknown>,
        ): Promise<unknown> => {
            const writer = make(exec, hooked);
            const ids = ((await writer.insertMany?.("notes", [
                { body: "b0", n: 0, slug: "s0" },
                { body: "b1", n: 1, slug: "s1" },
            ])) ?? []) as string[];
            const error = await write(writer, edits(ids)).catch((error_: unknown) => error_);

            return { bodies: bodies(database), conflict: error instanceof ConflictError ? error.kind : error };
        };
        const batched = await run(harness.database, harness.exec, async (writer, patches) => writer.patchMany?.("notes", patches));
        const single = createSqliteBatchHarness();

        try {
            const reference = await run(single.database, single.exec, async (writer, patches) => {
                for (const entry of patches) {
                    // eslint-disable-next-line no-await-in-loop -- the per-row reference, in order
                    await writer.patch("notes", entry.id, entry.patch);
                }
            });

            expect(batched).toStrictEqual({ bodies: ["edited-0", "b1"], conflict: "unique" });
            expect(batched).toStrictEqual(reference);
        } finally {
            single.close();
        }
    });

    const updateTrigger = (timing: string): Record<string, unknown> => {
        return { triggerMap: { t: { handler: async () => undefined, op: "update", timing } } };
    };
    const ineligible: [
        string,
        SchemaLike,
        (base: SqlCtxExec) => Partial<SqlCtxExec>,
        ((ids: string[]) => { id: string; patch: Record<string, unknown> }[])?,
    ][] = [
        [
            "a before-update trigger",
            notes(updateTrigger("before")),
            () => {
                return {};
            },
        ],
        [
            "an after-update trigger",
            notes(updateTrigger("after")),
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
            "a unique column in the patch",
            notes({}, { body: col("string", { unique: true }) }),
            () => {
                return {};
            },
        ],
        [
            "the soft-delete marker in the patch",
            notes({ softDeleteMode: { field: "deletedAt" } }, { deletedAt: optionalNumber }),
            () => {
                return {};
            },
            (ids) =>
                ids.map((id) => {
                    return { id, patch: { deletedAt: 5 } };
                }),
        ],
        [
            "an operator patch",
            notes(),
            () => {
                return {};
            },
            (ids) =>
                ids.map((id) => {
                    return { id, patch: { n: { increment: 1 } } };
                }),
        ],
        [
            "a repeated id",
            notes(),
            () => {
                return {};
            },
            (ids) => [...edits(ids), { id: ids[0] as string, patch: { body: "again" } }],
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

    it.each(ineligible)("patches row by row with %s, leaving what patch per row leaves", async (_label, schema, extra, build = edits) => {
        expect.assertions(3);

        const { exec, reset, statements } = recording(harness.exec, extra(harness.exec));
        const writer = make(exec, schema);
        const ids: string[] = [];

        for (const document of documents(5)) {
            // eslint-disable-next-line no-await-in-loop -- in order, so both databases mint the same ids
            ids.push(await writer.insert("notes", document));
        }

        const patches = build(ids);

        reset();
        await writer.patchMany?.("notes", patches);

        const single = createSqliteBatchHarness();

        try {
            const reference = make({ ...single.exec, ...extra(single.exec) }, schema);

            for (const document of documents(5)) {
                // eslint-disable-next-line no-await-in-loop -- the per-row reference, in order
                await reference.insert("notes", document);
            }

            for (const entry of patches) {
                // eslint-disable-next-line no-await-in-loop -- the per-row reference, in order
                await reference.patch("notes", entry.id, entry.patch);
            }

            expect(snapshot(harness.database)).toStrictEqual(snapshot(single.database));
        } finally {
            single.close();
        }

        expect(statements.some((statement) => isGuard(statement))).toBe(false);
        expect(statements.filter((statement) => isPerRowRead(statement))).toHaveLength(patches.length);
    });
});
