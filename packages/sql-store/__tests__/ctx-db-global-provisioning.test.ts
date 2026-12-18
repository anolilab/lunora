import type { SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { aggregateTableName } from "@lunora/shard-engine";
import { describe, expect, it, vi } from "vitest";

import { columnNamesOfCreateTable, runSqlGlobalTableMigrations, runSqlGlobalTableMigrationsOnce } from "../src/ctx-db-global-provisioning";
import { runSqlAggregateMigrations } from "../src/ctx-db-migrations";
import type { SqlCtxExec } from "../src/sql-exec";
import { OCC_VERSION_COLUMN } from "../src/sql-exec";
import { BIGINT_KEY_LENGTH } from "../src/value-codec";
import { createSqliteBatchHarness, createSqliteHarness, makeSqliteDialect } from "./_helpers/sqlite";

/**
 * Provisioning on an exec with `batch` reads the catalog and writes the missing DDL in a few atomic
 * batches; without `batch` it runs statement by statement. The two must end in the same database, and the batched one
 * must only ever do LESS than the sequential one. A table that needs an ALTER, or whose batch fails, is handed to the
 * sequential path rather than approximated.
 */

const dialect = makeSqliteDialect();

const ADD_COLUMN_RE = /add column/iu;
const BACKFILL_RE = /^update "notes" set "slug"/iu;

const column = (kind: string, extra: Record<string, unknown> = {}): ValidatorLike => {
    return { _meta: { column: { notNull: true, ...extra } }, kind };
};

const optional = (inner: ValidatorLike): ValidatorLike => ({ _meta: inner._meta, inner, kind: "optional" }) as ValidatorLike;

/** A table shaped like a real app's: scalar columns, an optional one, two secondary indexes, and (every 5th) a unique column. */
const tableAt = (position: number, extraField?: string): SchemaLike["tables"][string] => {
    const shape: Record<string, ValidatorLike> = {
        body: optional(column("string")),
        createdBy: column("string"),
        done: column("boolean"),
        score: column("number"),
        title: column("string"),
    };

    if (position % 4 === 0) {
        shape["amount"] = column("bigint");
    }

    if (position % 6 === 0) {
        shape["payload"] = column("any");
    }

    if (position % 5 === 0) {
        shape["slug"] = column("string", { unique: true });
    }

    if (extraField !== undefined) {
        shape[extraField] = column("string");
    }

    return {
        indexes: [
            { fields: ["createdBy"], name: "by_creator" },
            { fields: ["done", "score"], name: "by_state" },
        ],
        shape,
        shardMode: { kind: "global" },
    } as unknown as SchemaLike["tables"][string];
};

const schemaOf = (count: number, overrides: Record<number, string> = {}): SchemaLike => {
    return {
        tables: Object.fromEntries(Array.from({ length: count }, (_, index) => [`table_${String(index)}`, tableAt(index, overrides[index])])),
    };
};

/** Everything the engine holds that provisioning is responsible for, in a comparable order. */
const catalogOf = (database: { prepare: (query: string) => { all: () => unknown[] } }): { markers: unknown[]; objects: unknown[] } => {
    return {
        markers: (database.prepare("SELECT name FROM __lunora_migration_state ORDER BY name").all() as { name: string }[]).map((row) => row.name),
        objects: database.prepare("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name").all(),
    };
};

/** The catalog a provisioned database ends with when provisioned statement by statement (an exec with no `batch`). */
const sequentialCatalog = async (schema: SchemaLike): Promise<{ markers: unknown[]; objects: unknown[]; trips: number }> => {
    const base = createSqliteHarness();
    let trips = 0;
    const exec: SqlCtxExec = {
        all: (query, parameters) => {
            trips += 1;

            return base.exec.all(query, parameters);
        },
        run: (query, parameters) => {
            trips += 1;

            return base.exec.run(query, parameters);
        },
    };

    await runSqlGlobalTableMigrations(exec, schema, dialect);

    // The harness hides its database; re-derive the catalog through the exec.
    const objects = await base.exec.all("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name", []);
    const markerRows = await base.exec.all("SELECT name FROM __lunora_migration_state ORDER BY name", []);
    const markers = markerRows.map((row) => row["name"]);

    base.close();

    return { markers, objects, trips };
};

describe("batched .global() provisioning", () => {
    it("ends in the same database as the statement-by-statement path", async () => {
        expect.assertions(2);

        const schema = schemaOf(42);
        const sequential = await sequentialCatalog(schema);
        const harness = createSqliteBatchHarness();

        await runSqlGlobalTableMigrations(harness.exec, schema, dialect);

        expect(catalogOf(harness.database)).toEqual({ markers: sequential.markers, objects: sequential.objects });
        expect(sequential.markers.length).toBeGreaterThan(0);

        harness.close();
    });

    it("provisions a fresh database in a handful of round trips instead of one per statement", async () => {
        expect.assertions(2);

        const schema = schemaOf(42);
        const sequential = await sequentialCatalog(schema);
        const harness = createSqliteBatchHarness();

        await runSqlGlobalTableMigrations(harness.exec, schema, dialect);

        // The catalog (one read, plus the marker table's rows when it exists) plus ceil(statements / 50) batches.
        expect(harness.trips()).toBeLessThanOrEqual(10);
        expect(sequential.trips).toBeGreaterThan(300);

        harness.close();
    });

    it("sends no write when the database is already provisioned", async () => {
        expect.assertions(2);

        const schema = schemaOf(42);
        const harness = createSqliteBatchHarness();

        await runSqlGlobalTableMigrations(harness.exec, schema, dialect);

        const before = harness.trips();
        const writes: string[] = [];
        const exec: SqlCtxExec = {
            ...harness.exec,
            batch: (statements) => {
                writes.push(...statements.map((statement) => statement.sql));

                return harness.exec.batch?.(statements) ?? Promise.resolve();
            },
            run: (query, parameters) => {
                writes.push(query);

                return harness.exec.run(query, parameters);
            },
        };

        await runSqlGlobalTableMigrations(exec, schema, dialect);

        expect(writes).toEqual([]);
        expect(harness.trips() - before).toBe(2);

        harness.close();
    });

    it("adds only the new table when the schema grows", async () => {
        expect.assertions(2);

        const harness = createSqliteBatchHarness();

        await runSqlGlobalTableMigrations(harness.exec, schemaOf(10), dialect);

        const before = harness.trips();

        await runSqlGlobalTableMigrations(harness.exec, schemaOf(11), dialect);

        // Two catalog reads and one batch for the single new table.
        expect(harness.trips() - before).toBe(3);

        const expected = await sequentialCatalog(schemaOf(11));

        expect(catalogOf(harness.database)).toEqual({ markers: expected.markers, objects: expected.objects });

        harness.close();
    });

    it("hands a table that needs an ALTER to the sequential path", async () => {
        expect.assertions(1);

        const harness = createSqliteBatchHarness();

        await runSqlGlobalTableMigrations(harness.exec, schemaOf(6), dialect);
        await runSqlGlobalTableMigrations(harness.exec, schemaOf(6, { 2: "label" }), dialect);

        const columns = harness.database.prepare("SELECT name FROM pragma_table_info('table_2')").all() as { name: string }[];

        expect(columns.map((row) => row.name)).toContain("label");

        harness.close();
    });

    it("leaves an index whose stored columns differ to the sequential path, which re-creates it", async () => {
        expect.assertions(2);

        const schema = schemaOf(3);
        const harness = createSqliteBatchHarness();

        await runSqlGlobalTableMigrations(harness.exec, schema, dialect);
        harness.database.exec('DROP INDEX "table_1_by_creator"; CREATE INDEX "table_1_by_creator" ON "table_1" ("title")');
        await runSqlGlobalTableMigrations(harness.exec, schema, dialect);

        const held = harness.database.prepare("SELECT sql FROM sqlite_master WHERE name = 'table_1_by_creator'").all() as { sql: string }[];

        expect(held[0]?.sql).toContain('"createdBy"');
        expect(held[0]?.sql).not.toContain('("title")');

        harness.close();
    });

    // SQLite folds identifier case, so a table stored as "Table_0" IS the declared "table_0". Treating it as new left the
    // `CREATE TABLE IF NOT EXISTS` a no-op and skipped the repair of its missing columns.
    it("repairs the columns of an existing table whose stored name differs from the declared one only in case", async () => {
        expect.assertions(2);

        const harness = createSqliteBatchHarness();

        harness.database.exec('CREATE TABLE "Table_0" ("id" TEXT PRIMARY KEY, "_creationTime" REAL NOT NULL)');

        // No declared indexes: nothing in the new-table plan references a missing column, so a misclassified table
        // would not even fail its batch and fall back; it would just never be repaired.
        const bare = { tables: { table_0: { ...tableAt(1), indexes: [] } } } as unknown as SchemaLike;

        await runSqlGlobalTableMigrations(harness.exec, bare, dialect);

        const columns = (harness.database.prepare("SELECT name FROM pragma_table_info('table_0')").all() as { name: string }[]).map((row) => row.name);

        expect(columns).toContain("title");
        expect(columns).toContain("_version");

        harness.close();
    });

    it("does not re-create an index whose stored name differs from the declared one only in case", async () => {
        expect.assertions(1);

        const harness = createSqliteBatchHarness();

        await runSqlGlobalTableMigrations(harness.exec, schemaOf(2), dialect);
        harness.database.exec('DROP INDEX "table_1_by_creator"; CREATE INDEX "TABLE_1_BY_CREATOR" ON "table_1" ("createdBy", "_creationTime", "id")');

        const writes: string[] = [];

        await runSqlGlobalTableMigrations(
            {
                ...harness.exec,
                batch: (statements) => {
                    writes.push(...statements.map((statement) => statement.sql));

                    return harness.exec.batch?.(statements) ?? Promise.resolve();
                },
            },
            schemaOf(2),
            dialect,
        );

        expect(writes.filter((statement) => /by_creator/iu.test(statement))).toEqual([]);

        harness.close();
    });

    it("re-records a missing rewrite marker on an existing table instead of skipping it", async () => {
        expect.assertions(1);

        const schema = schemaOf(8);
        const harness = createSqliteBatchHarness();

        await runSqlGlobalTableMigrations(harness.exec, schema, dialect);
        harness.database.exec("DELETE FROM __lunora_migration_state");
        await runSqlGlobalTableMigrations(harness.exec, schema, dialect);

        const expected = await sequentialCatalog(schema);

        expect(catalogOf(harness.database).markers).toEqual(expected.markers);

        harness.close();
    });

    it("never records a rewrite as finished over legacy rows when the catalog it read was stale", async () => {
        expect.assertions(4);

        const schema = schemaOf(4);
        const harness = createSqliteBatchHarness();

        await runSqlGlobalTableMigrations(harness.exec, schema, dialect);

        // table_0 carries a bigint column. Put it back in the state of a database provisioned before the key encoding:
        // decimal text in the column, and no record that the rewrite ran.
        harness.database.exec("DELETE FROM __lunora_migration_state");
        harness.database.exec("INSERT INTO table_0 (id, _creationTime, title, createdBy, done, score, slug, amount) VALUES ('a', 1, 't', 'c', 0, 1, 's', '5')");

        // A read that does not see table_0 (a lagging replica): the planner believes the table is new.
        const stale: SqlCtxExec = {
            ...harness.exec,
            all: async (query, parameters) => {
                const rows = await harness.exec.all(query, parameters);

                return query.includes("FROM sqlite_master WHERE type IN") ? rows.filter((row) => !String(row["name"]).startsWith("table_0")) : rows;
            },
        };

        await runSqlGlobalTableMigrations(stale, schema, dialect);

        const recorded = (harness.database.prepare("SELECT name FROM __lunora_migration_state").all() as { name: string }[]).map((row) => row.name);

        expect(recorded).not.toContain("bigint-key:table_0");

        // The next sweep reads a true catalog, finds the marker missing, and runs the rewrite.
        await runSqlGlobalTableMigrations(harness.exec, schema, dialect);

        const row = harness.database.prepare("SELECT amount FROM table_0 WHERE id = 'a'").all() as { amount: string }[];
        const after = (harness.database.prepare("SELECT name FROM __lunora_migration_state").all() as { name: string }[]).map((entry) => entry.name);

        expect(row[0]?.amount).toHaveLength(BIGINT_KEY_LENGTH);
        expect(row[0]?.amount).not.toBe("5");
        expect(after).toContain("bigint-key:table_0");

        harness.close();
    });

    it("rolls a failed batch back whole and falls back to the sequential path", async () => {
        expect.assertions(2);

        const schema = schemaOf(12);
        const harness = createSqliteBatchHarness();
        let failed = false;
        const exec: SqlCtxExec = {
            ...harness.exec,
            batch: (statements) => {
                if (!failed) {
                    failed = true;

                    // Apply a prefix through the real transaction, then fail: nothing of it may survive.
                    return harness.exec.batch?.([...statements.slice(0, 3), { params: [], sql: "THIS IS NOT SQL" }]) ?? Promise.resolve();
                }

                return harness.exec.batch?.(statements) ?? Promise.resolve();
            },
        };

        await runSqlGlobalTableMigrations(exec, schema, dialect);

        const sequential = await sequentialCatalog(schema);

        expect(failed).toBe(true);
        expect(catalogOf(harness.database)).toEqual({ markers: sequential.markers, objects: sequential.objects });

        harness.close();
    });

    it("reports a unique index over duplicate rows with the diagnostic the sequential path gives", async () => {
        expect.assertions(1);

        const harness = createSqliteBatchHarness();
        const plain = schemaOf(2);

        await runSqlGlobalTableMigrations(harness.exec, plain, dialect);

        harness.database.exec(
            "INSERT INTO table_1 (id, _creationTime, title, createdBy, done, score) VALUES ('a', 1, 't', 'same', 0, 1), ('b', 2, 't', 'same', 0, 1)",
        );

        const unique = {
            tables: {
                ...plain.tables,
                table_1: { ...plain.tables["table_1"], indexes: [{ fields: ["createdBy"], name: "by_creator_unique", unique: true }] },
            },
        } as unknown as SchemaLike;

        await expect(runSqlGlobalTableMigrations(harness.exec, unique, dialect)).rejects.toThrow(/unique index "table_1_by_creator_unique"/u);

        harness.close();
    });

    it("provisions sequentially when the catalog read is refused", async () => {
        expect.assertions(1);

        const schema = schemaOf(6);
        const harness = createSqliteBatchHarness();
        const exec: SqlCtxExec = {
            ...harness.exec,
            all: (query, parameters) =>
                query.includes("FROM sqlite_master WHERE type IN") ? Promise.reject(new Error("not authorized")) : harness.exec.all(query, parameters),
        };

        await runSqlGlobalTableMigrations(exec, schema, dialect);

        const sequential = await sequentialCatalog(schema);

        expect(catalogOf(harness.database)).toEqual({ markers: sequential.markers, objects: sequential.objects });

        harness.close();
    });
});

/**
 * Execs for two isolates over one database whose first `ADD COLUMN`s each wait until both have asked for one, so both
 * are past their probe: the interleaving two cold isolates hit, made deterministic instead of left to microtask order.
 */
const racingIsolates = (base: SqlCtxExec): { isolate: () => SqlCtxExec; statements: string[] } => {
    const waiting: (() => void)[] = [];
    const statements: string[] = [];
    const arrive = async (): Promise<void> =>
        new Promise<void>((resolve) => {
            waiting.push(resolve);

            if (waiting.length === 2) {
                for (const release of waiting) {
                    release();
                }
            }
        });

    return {
        isolate: () => {
            return {
                all: (query, parameters) => base.all(query, parameters),
                run: async (query, parameters) => {
                    statements.push(query);

                    const isFirstAlter = ADD_COLUMN_RE.test(query) && waiting.length < 2;

                    if (isFirstAlter) {
                        await arrive();
                    }

                    return base.run(query, parameters);
                },
            };
        },
        statements,
    };
};

/**
 * Wraps isolate execs so the backfill of whichever one's `ADD COLUMN` succeeds waits for `releaseWinner`: the
 * interleaving where the isolate that lost the race finishes provisioning before the winner's `UPDATE` lands.
 */
const holdingWinnerBackfill = (): { held: (exec: SqlCtxExec) => SqlCtxExec; releaseWinner: () => void } => {
    let releaseWinner: () => void = () => {};
    const winnerMayBackfill = new Promise<void>((resolve) => {
        releaseWinner = resolve;
    });
    let winner: SqlCtxExec | undefined;

    return {
        held: (exec) => {
            const wrapped: SqlCtxExec = {
                all: (query, parameters) => exec.all(query, parameters),
                run: async (query, parameters) => {
                    await (BACKFILL_RE.test(query) && winner === wrapped ? winnerMayBackfill : undefined);

                    const result = await exec.run(query, parameters);

                    if (ADD_COLUMN_RE.test(query)) {
                        winner = wrapped;
                    }

                    return result;
                },
            };

            return wrapped;
        },
        releaseWinner,
    };
};

describe("two isolates provisioning one database at once", () => {
    it("adds a missing column once and fails neither, though both probed before either altered", async () => {
        expect.assertions(4);

        const base = createSqliteHarness();

        await base.exec.run(
            `CREATE TABLE "notes" ("id" TEXT PRIMARY KEY, "_creationTime" REAL NOT NULL, "${OCC_VERSION_COLUMN}" INTEGER, "body" TEXT NOT NULL)`,
            [],
        );

        await base.exec.run(`INSERT INTO "notes" ("id", "_creationTime", "body") VALUES ('n1', 1, 'hello')`, []);

        const { isolate, statements } = racingIsolates(base.exec);

        const schema = {
            tables: {
                notes: { indexes: [], shape: { body: column("string"), slug: column("string", { defaultValue: "untitled" }) }, shardMode: { kind: "global" } },
            },
        } as unknown as SchemaLike;

        const results = await Promise.allSettled([
            runSqlGlobalTableMigrations(isolate(), schema, dialect),
            runSqlGlobalTableMigrations(isolate(), schema, dialect),
        ]);
        const columns = await base.exec.all(`SELECT name FROM pragma_table_info('notes') WHERE name = 'slug'`, []);

        expect(statements.filter((statement) => ADD_COLUMN_RE.test(statement))).toHaveLength(2);
        expect(results.map((result) => result.status)).toStrictEqual(["fulfilled", "fulfilled"]);
        expect(columns).toHaveLength(1);
        // The isolate that lost the ALTER fills the rows too, rather than finishing before the winner's UPDATE lands.
        expect(statements.filter((statement) => BACKFILL_RE.test(statement))).toHaveLength(2);

        base.close();
    });

    it("does not let the isolate that lost the ALTER finish before the old rows hold the default", async () => {
        expect.assertions(2);

        const base = createSqliteHarness();

        await base.exec.run(
            `CREATE TABLE "notes" ("id" TEXT PRIMARY KEY, "_creationTime" REAL NOT NULL, "${OCC_VERSION_COLUMN}" INTEGER, "body" TEXT NOT NULL)`,
            [],
        );
        await base.exec.run(`INSERT INTO "notes" ("id", "_creationTime", "body") VALUES ('n1', 1, 'hello')`, []);

        const { isolate } = racingIsolates(base.exec);
        const { held, releaseWinner } = holdingWinnerBackfill();
        const schema = {
            tables: {
                notes: { indexes: [], shape: { body: column("string"), slug: column("string", { defaultValue: "untitled" }) }, shardMode: { kind: "global" } },
            },
        } as unknown as SchemaLike;

        const first = runSqlGlobalTableMigrations(held(isolate()), schema, dialect);
        const second = runSqlGlobalTableMigrations(held(isolate()), schema, dialect);
        await Promise.race([first, second]);
        const rows = await base.exec.all(`SELECT "slug" FROM "notes"`, []);
        const rowsWhenLoserFinished = rows.map((row) => {
            return { ...row };
        });

        releaseWinner();

        await expect(Promise.all([first, second])).resolves.toBeDefined();
        expect(rowsWhenLoserFinished).toStrictEqual([{ slug: "untitled" }]);

        base.close();
    });

    it("adds a defaulted column and fills its old rows in one batch where the exec has one", async () => {
        expect.assertions(2);

        const harness = createSqliteBatchHarness();

        await harness.exec.run(
            `CREATE TABLE "notes" ("id" TEXT PRIMARY KEY, "_creationTime" REAL NOT NULL, "${OCC_VERSION_COLUMN}" INTEGER, "body" TEXT NOT NULL)`,
            [],
        );
        await harness.exec.run(`INSERT INTO "notes" ("id", "_creationTime", "body") VALUES ('n1', 1, 'hello')`, []);

        const batches: string[][] = [];
        const { batch } = harness.exec;
        const exec: SqlCtxExec = {
            ...harness.exec,
            batch: async (statements) => {
                batches.push(statements.map((statement) => statement.sql));

                return batch?.(statements);
            },
        };
        const schema = {
            tables: {
                notes: { indexes: [], shape: { body: column("string"), slug: column("string", { defaultValue: "untitled" }) }, shardMode: { kind: "global" } },
            },
        } as unknown as SchemaLike;

        await runSqlGlobalTableMigrations(exec, schema, dialect);

        expect(batches.find((statements) => statements.some((statement) => ADD_COLUMN_RE.test(statement)))).toStrictEqual([
            expect.stringMatching(ADD_COLUMN_RE),
            expect.stringMatching(BACKFILL_RE),
        ]);
        expect(
            harness.database
                .prepare(`SELECT "slug" FROM "notes"`)
                .all()
                .map((row) => {
                    return { ...row };
                }),
        ).toStrictEqual([{ slug: "untitled" }]);

        harness.close();
    });

    it("adds `__count__` to a legacy aggregate companion once and fails neither", async () => {
        expect.assertions(2);

        const base = createSqliteHarness();
        const companion = aggregateTableName("notes", "byBody");

        // The companion shape from before `__count__` existed.
        await base.exec.run(`CREATE TABLE "${companion}" ("__key__" TEXT PRIMARY KEY, "__value__" REAL)`, []);

        const { isolate } = racingIsolates(base.exec);
        const schema = {
            tables: {
                notes: {
                    aggregateIndexes: [{ by: ["body"], name: "byBody", on: "notes", op: "count" }],
                    indexes: [],
                    shape: { body: column("string") },
                    shardMode: { kind: "global" },
                },
            },
        } as unknown as SchemaLike;

        const results = await Promise.allSettled([
            runSqlAggregateMigrations(isolate(), schema, dialect),
            runSqlAggregateMigrations(isolate(), schema, dialect),
        ]);
        const columns = await base.exec.all(`SELECT name FROM pragma_table_info('${companion}') WHERE name = '__count__'`, []);

        expect(results.map((result) => result.status)).toStrictEqual(["fulfilled", "fulfilled"]);
        expect(columns).toHaveLength(1);

        base.close();
    });

    it("surfaces the ALTER's own error when the column cannot be found after it either", async () => {
        expect.assertions(1);

        const base = createSqliteHarness();
        const alterError = new Error("disk I/O error");
        const exec: SqlCtxExec = {
            all: async () => {
                throw new Error("probe failed");
            },
            run: async (query, parameters) => {
                if (ADD_COLUMN_RE.test(query)) {
                    throw alterError;
                }

                return base.exec.run(query, parameters);
            },
        };
        const schema = {
            tables: {
                notes: {
                    aggregateIndexes: [{ by: ["body"], name: "byBody", on: "notes", op: "count" }],
                    indexes: [],
                    shape: { body: column("string") },
                    shardMode: { kind: "global" },
                },
            },
        } as unknown as SchemaLike;

        await expect(runSqlAggregateMigrations(exec, schema, dialect)).rejects.toBe(alterError);

        base.close();
    });
});

describe("backfilling a required column the drift repair finds", () => {
    const notesWithSlug = async (base: ReturnType<typeof createSqliteHarness>): Promise<void> => {
        await base.exec.run(
            `CREATE TABLE "notes" ("id" TEXT PRIMARY KEY, "_creationTime" REAL NOT NULL, "${OCC_VERSION_COLUMN}" INTEGER, "body" TEXT NOT NULL, "slug" TEXT)`,
            [],
        );
        await base.exec.run(`INSERT INTO "notes" ("id", "_creationTime", "body") VALUES ('n1', 1, 'hello')`, []);
    };

    it("leaves an existing column alone, factory and NULLs, when an unrelated column is missing", async () => {
        expect.assertions(2);

        const base = createSqliteHarness();
        let factoryCalls = 0;

        await notesWithSlug(base);

        const schema = {
            tables: {
                notes: {
                    indexes: [],
                    shape: {
                        body: column("string"),
                        slug: column("string", {
                            defaultFn: () => {
                                factoryCalls += 1;

                                throw new Error("factory failed");
                            },
                        }),
                        tag: column("string", { defaultValue: "none" }),
                    },
                    shardMode: { kind: "global" },
                },
            },
        } as unknown as SchemaLike;

        await runSqlGlobalTableMigrations(base.exec, schema, dialect);

        const rows = await base.exec.all(`SELECT "slug", "tag" FROM "notes"`, []);

        expect(factoryCalls).toBe(0);
        expect(
            rows.map((row) => {
                return { ...row };
            }),
        ).toStrictEqual([{ slug: null, tag: "none" }]);

        base.close();
    });

    it("adds a column whose default factory throws, leaves its old rows NULL and reports it as an error", async () => {
        expect.assertions(2);

        const base = createSqliteHarness();
        const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});

        await notesWithSlug(base);

        const schema = {
            tables: {
                notes: {
                    indexes: [],
                    shape: {
                        body: column("string"),
                        slug: column("string"),
                        tag: column("string", {
                            defaultFn: () => {
                                throw new Error("factory failed");
                            },
                        }),
                    },
                    shardMode: { kind: "global" },
                },
            },
        } as unknown as SchemaLike;

        await runSqlGlobalTableMigrations(base.exec, schema, dialect);

        const rows = await base.exec.all(`SELECT "tag" FROM "notes"`, []);

        expect(
            rows.map((row) => {
                return { ...row };
            }),
        ).toStrictEqual([{ tag: null }]);
        expect(errorLog).toHaveBeenCalledWith(expect.stringContaining('"notes.tag"'), expect.objectContaining({ column: "tag", table: "notes" }));

        errorLog.mockRestore();
        base.close();
    });
});

describe("columnNamesOfCreateTable", () => {
    it("reads the columns a Lunora table is created with", () => {
        expect.assertions(1);

        const names = columnNamesOfCreateTable(
            'CREATE TABLE "notes" ("id" TEXT PRIMARY KEY, "_creationTime" REAL NOT NULL, "_version" INTEGER, "body" TEXT NOT NULL)',
        );

        expect([...names]).toEqual(["id", "_creationTime", "_version", "body"]);
    });

    it("reads a column appended by ALTER TABLE ADD COLUMN, which rewrites the stored text", () => {
        expect.assertions(1);

        expect(columnNamesOfCreateTable('CREATE TABLE "notes" ("id" TEXT PRIMARY KEY, "body" TEXT, "slug" TEXT)').has("slug")).toBe(true);
    });

    it("does not split on commas or parentheses inside a type, a default or a quoted name", () => {
        expect.assertions(1);

        const names = columnNamesOfCreateTable(
            `CREATE TABLE "weird" ("a,b" TEXT, "c(d" TEXT DEFAULT ('x,y'), price NUMERIC(10, 2), "q""r" TEXT, [br] TEXT, \`tick\` TEXT)`,
        );

        expect([...names]).toEqual(["a,b", "c(d", "price", 'q"r', "br", "tick"]);
    });

    it("finds nothing in a statement it cannot read, so the caller treats every column as missing", () => {
        expect.assertions(2);

        expect(columnNamesOfCreateTable("not a create statement").size).toBe(0);
        expect(columnNamesOfCreateTable('CREATE TABLE "t" (').size).toBe(0);
    });
});

describe("the shared sweep when the request that started it has ended", () => {
    const ORPHANED = "This promise was created by a request that has since ended, so it can never settle.";

    it("lets a later caller run its own sweep instead of failing on the orphaned one", async () => {
        expect.assertions(3);

        const base = createSqliteHarness();
        const scope = {};
        const schema = schemaOf(1);
        let release: (error: unknown) => void = () => {};
        const gate = new Promise<never>((_resolve, reject) => {
            release = reject;
        });
        let reached: () => void = () => {};
        const stopped = new Promise<void>((resolve) => {
            reached = resolve;
        });
        const hanging: SqlCtxExec = {
            all: async (query, parameters) => {
                reached();
                await gate;

                return base.exec.all(query, parameters);
            },
            run: (query, parameters) => base.exec.run(query, parameters),
        };

        runSqlGlobalTableMigrationsOnce(scope, hanging, schema, dialect).catch(() => {});

        await stopped;

        const later = runSqlGlobalTableMigrationsOnce(scope, base.exec, schema, dialect);

        // The runtime fails the awaiting request, and the creating one, with this once its request has ended.
        release(new Error(ORPHANED));

        await expect(later).resolves.toBeUndefined();

        const tables = await base.exec.all(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'table_0'`, []);

        expect(tables).toHaveLength(1);
        // A third caller finds the finished sweep rather than running another.
        await expect(runSqlGlobalTableMigrationsOnce(scope, base.exec, schema, dialect)).resolves.toBeUndefined();

        base.close();
    });
});
