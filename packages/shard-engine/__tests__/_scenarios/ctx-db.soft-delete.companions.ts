import type { RowVectorsLike, SchemaLike as VectorSchemaLike, VectorSearchLike } from "@lunora/bindings/vectors";
import { createVectorSyncHook } from "@lunora/bindings/vectors";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { aggregateTableName } from "../../src/aggregate-tally";
import type { DatabaseWriterLike, SchemaLike, WriteHook } from "../../src/ctx-db";
import { backfillAggregateIndexes, createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../../src/ctx-db";
import { clearCompanionSignatures, readCompanionSignature, writeCompanionSignature } from "../../src/ctx-db-companion-state";
import { rankTableName } from "../../src/rank";
import type { SqlHarness } from "../_helpers/sql-harness";

/** The harness factory of the project running this scenario — see {@link runSoftDeleteCompanionScenarios}. */
let createHarness: () => SqlHarness;

/**
 * Companions a soft delete must drop, because no read-time marker filter is
 * possible for them: the rank companion (its row carries no marker column),
 * external Vectorize (its query can't be scoped), and the aggregate companion
 * (a maintained tally, so there is nothing to filter at read time). A soft
 * delete removes the row from all three, like a physical delete; `restore()`
 * re-adds them via the patch path.
 */
const FIXED = 1_700_000_000_000;

const embed = async (value: string): Promise<ReadonlyArray<number>> => [value.length];

/**
 * The `ctx-db.soft-delete.companions` suite, over whichever SQLite the caller's harness opens:
 * `node:sqlite` from `../ctx-db.soft-delete.companions.test.ts`, a Durable Object's `state.storage.sql`
 * from `../workerd/ctx-db.soft-delete.companions.workerd.test.ts`.
 */
const runSoftDeleteCompanionScenarios = (factory: () => SqlHarness): void => {
    createHarness = factory;

    describe("soft delete — rank companion", () => {
        const schema: SchemaLike = {
            tables: {
                scores: {
                    indexes: [],
                    rankIndexes: [{ name: "by_score", on: "scores", sortBy: [{ direction: "desc", field: "score" }] }],
                    shape: { deletedAt: { kind: "number" }, score: { kind: "number" } },
                    softDeleteMode: { field: "deletedAt" },
                },
            },
        };

        let harness: SqlHarness;

        const setup = async (): Promise<DatabaseWriterLike> => {
            runShardMigrations(harness.sql, schema);

            const writer = createShardContextDatabase({ clock: () => FIXED, schema, sql: harness.sql });

            await writer.insert("scores", { _id: "s1", score: 10 }, { allowExplicitId: true });
            await writer.insert("scores", { _id: "s2", score: 20 }, { allowExplicitId: true });
            await writer.insert("scores", { _id: "s3", score: 30 }, { allowExplicitId: true });

            return writer;
        };

        beforeEach(() => {
            harness = createHarness();
        });

        afterEach(() => {
            harness.close();
        });

        it("excludes a soft-deleted row from rankPage, and restore re-adds it", async () => {
            expect.assertions(3);

            const writer = await setup();

            await writer.delete("scores", "s2");

            const afterDelete = await writer.rankPage("scores", "by_score", {});

            expect(afterDelete.page.map((row) => row["_id"])).toStrictEqual(["s3", "s1"]);

            await writer.restore!("scores", "s2");

            const afterRestore = await writer.rankPage("scores", "by_score", {});

            expect(afterRestore.page.map((row) => row["_id"])).toStrictEqual(["s3", "s2", "s1"]);

            // hardDelete keeps it out for good.
            await writer.delete("scores", "s2", { hard: true });

            const afterHard = await writer.rankPage("scores", "by_score", {});

            expect(afterHard.page.map((row) => row["_id"])).toStrictEqual(["s3", "s1"]);
        });

        const companionRowCount = (): number => {
            const rows = harness.sql.exec(`SELECT COUNT(*) AS n FROM ${rankTableName("scores", "by_score")}`).toArray() as { n: number }[];

            return rows[0]!.n;
        };

        it("a write to a soft-deleted row does not re-enter the rank companion", async () => {
            expect.assertions(2);

            const writer = await setup();

            await writer.delete("scores", "s2");
            await writer.patch("scores", "s2", { score: 99 });

            const page = await writer.rankPage("scores", "by_score", {});

            expect(page.page.map((row) => row["_id"])).toStrictEqual(["s3", "s1"]);
            expect(companionRowCount()).toBe(2);
        });

        it("restore after such a write re-adds the row exactly once, at its new position", async () => {
            expect.assertions(3);

            const writer = await setup();

            await writer.delete("scores", "s2");
            await writer.patch("scores", "s2", { score: 99 });

            await expect(writer.restore!("scores", "s2")).resolves.toBeUndefined();

            const page = await writer.rankPage("scores", "by_score", {});

            expect(page.page.map((row) => row["_id"])).toStrictEqual(["s2", "s3", "s1"]);
            expect(companionRowCount()).toBe(3);
        });

        it("a patch that clears the marker after such a write re-adds the row at its new position", async () => {
            expect.assertions(2);

            const writer = await setup();

            await writer.delete("scores", "s2");
            await writer.patch("scores", "s2", { score: 99 });
            await writer.patch("scores", "s2", { deletedAt: null });

            const page = await writer.rankPage("scores", "by_score", {});

            expect(page.page.map((row) => row["_id"])).toStrictEqual(["s2", "s3", "s1"]);
            expect(companionRowCount()).toBe(3);
        });

        it("a marker-only patch restoring a soft-deleted row re-adds it", async () => {
            expect.assertions(2);

            const writer = await setup();

            await writer.delete("scores", "s2");
            await writer.patch("scores", "s2", { deletedAt: null });

            const page = await writer.rankPage("scores", "by_score", {});

            expect(page.page.map((row) => row["_id"])).toStrictEqual(["s3", "s2", "s1"]);
            expect(companionRowCount()).toBe(3);
        });

        it("rebuilds, on its next touch, a companion that kept a soft-deleted row's entry from before that write was refused", async () => {
            expect.assertions(2);

            const writer = await setup();
            const rankTable = rankTableName("scores", "by_score");
            const kept = harness.sql.exec(`SELECT * FROM ${rankTable} WHERE __id__ = 's2'`).toArray()[0] as Record<string, unknown>;
            const columns = Object.keys(kept);

            await writer.delete("scores", "s2");
            harness.sql.exec(
                `INSERT INTO ${rankTable} (${columns.map((column) => `"${column}"`).join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
                ...columns.map((column) => kept[column]),
            );

            // The marker such a shard holds: the rank format it was built under, before the refusal.
            const signature = JSON.parse(readCompanionSignature(harness.sql, rankTable)!) as unknown[];

            writeCompanionSignature(harness.sql, rankTable, JSON.stringify([1, ...signature.slice(1)]));

            const upgraded = createShardContextDatabase({ clock: () => FIXED, schema, sql: harness.sql });
            const page = await upgraded.rankPage("scores", "by_score", {});

            expect(page.page.map((row) => row["_id"])).toStrictEqual(["s3", "s1"]);
            expect(companionRowCount()).toBe(2);
        });

        it("restore replaces an entry a soft-deleted row kept from before that write was refused", async () => {
            expect.assertions(3);

            const writer = await setup();
            const rankTable = rankTableName("scores", "by_score");

            // What a write into the deleted row left behind on a shard that ran before the refusal.
            const kept = harness.sql.exec(`SELECT * FROM ${rankTable} WHERE __id__ = 's2'`).toArray()[0] as Record<string, unknown>;
            const columns = Object.keys(kept);

            await writer.delete("scores", "s2");
            harness.sql.exec(
                `INSERT INTO ${rankTable} (${columns.map((column) => `"${column}"`).join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
                ...columns.map((column) => kept[column]),
            );

            await expect(writer.restore!("scores", "s2")).resolves.toBeUndefined();

            const page = await writer.rankPage("scores", "by_score", {});

            expect(page.page.map((row) => row["_id"] as string).toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["s1", "s2", "s3"]);
            expect(companionRowCount()).toBe(3);
        });
    });

    /**
     * The aggregate companion is the one a soft delete keeps — by dropping the row
     * from its tally rather than by read-filtering. It has to be that way round:
     * the companion row carries no marker column, so a reader that could not trust
     * it had to fall back to the SQL scan — and the scan REFUSES a projected field
     * (it would reduce the order-preserving key, not the value). Before the
     * companion became live-only, that left a bigint column with no way to be
     * aggregated at all on a `.softDelete()` table, at any magnitude.
     *
     * Every case here aggregates a PROJECTED column, because that is the shape the
     * scan cannot answer: a case that groups or counts on a plain column would pass
     * off the scan with the fix reverted and prove nothing.
     */
    describe("soft delete — aggregate companion", () => {
        const schema: SchemaLike = {
            tables: {
                invoices: {
                    aggregateIndexes: [
                        { by: ["currency"], field: "amountMinor", name: "sumByCurrency", on: "invoices", op: "sum" },
                        { by: ["currency"], field: "amountMinor", name: "maxByCurrency", on: "invoices", op: "max" },
                        // `loose` is `v.any()`: its stored form depends on the RUNTIME
                        // value, so a bigint under it is padded-key text exactly like a
                        // declared one. The recompute has to reduce it in JS too.
                        { by: ["currency"], field: "loose", name: "maxLooseByCurrency", on: "invoices", op: "max" },
                    ],
                    indexes: [],
                    shape: { amountMinor: { kind: "bigint" }, currency: { kind: "string" }, deletedAt: { kind: "number" }, loose: { kind: "any" } },
                    softDeleteMode: { field: "deletedAt" },
                },
            },
        } as unknown as SchemaLike;

        let harness: SqlHarness;

        const setup = async (): Promise<DatabaseWriterLike> => {
            runShardMigrations(harness.sql, schema);

            const writer = createShardContextDatabase({ clock: () => FIXED, schema, sql: harness.sql });

            await writer.insert("invoices", { _id: "i1", amountMinor: 9n, currency: "usd", loose: 9n }, { allowExplicitId: true });
            await writer.insert("invoices", { _id: "i2", amountMinor: 10n, currency: "usd", loose: 10n }, { allowExplicitId: true });
            await writer.insert("invoices", { _id: "i3", amountMinor: 200n, currency: "eur", loose: 200n }, { allowExplicitId: true });

            return writer;
        };

        beforeEach(() => {
            harness = createHarness();
        });

        afterEach(() => {
            harness.close();
        });

        it("sums a bigint column on a soft-delete table (pre-fix: threw, no path existed)", async () => {
            expect.assertions(2);

            const writer = await setup();

            await expect(writer.aggregate("invoices", { field: "amountMinor", op: "sum", where: { currency: "usd" } })).resolves.toBe(19);

            await writer.delete("invoices", "i1");

            await expect(writer.aggregate("invoices", { field: "amountMinor", op: "sum", where: { currency: "usd" } })).resolves.toBe(10);
        });

        it("re-adds the row to the tally on restore", async () => {
            expect.assertions(2);

            const writer = await setup();

            await writer.delete("invoices", "i2");

            await expect(writer.aggregate("invoices", { field: "amountMinor", op: "sum", where: { currency: "usd" } })).resolves.toBe(9);

            await writer.restore!("invoices", "i2");

            await expect(writer.aggregate("invoices", { field: "amountMinor", op: "sum", where: { currency: "usd" } })).resolves.toBe(19);
        });

        it("recomputes a max group's extreme over live rows only", async () => {
            expect.assertions(2);

            // The departing row carries the stored extreme, which is the branch that
            // recomputes from the source table — so that recompute has to exclude
            // soft-deleted rows too, or the deleted 10n comes straight back.
            const writer = await setup();

            await expect(writer.aggregate("invoices", { field: "amountMinor", op: "max", where: { currency: "usd" } })).resolves.toBe(10);

            await writer.delete("invoices", "i2");

            await expect(writer.aggregate("invoices", { field: "amountMinor", op: "max", where: { currency: "usd" } })).resolves.toBe(9);
        });

        it("omits a group whose last live row was soft-deleted, summing a bigint", async () => {
            expect.assertions(3);

            // Reduces a PROJECTED field, so it goes through the companion — the scan
            // would refuse it. A companion row left at count 0 would surface as a
            // phantom group the SQL `GROUP BY` it stands in for never returns.
            const writer = await setup();
            const options = { agg: { field: "amountMinor", op: "sum" }, by: ["currency"] } as const;

            await expect(writer.groupBy("invoices", options)).resolves.toHaveLength(2);

            await writer.delete("invoices", "i3");

            const groups = await writer.groupBy("invoices", options);

            expect(groups.map((group) => group.key["currency"])).toStrictEqual(["usd"]);
            expect(groups[0]?.value).toBe(19);
        });

        it("recomputes a v.any() column's extreme into the companion as a value, not a padded key", async () => {
            expect.assertions(1);

            // The projection runs on the RUNTIME type, so a bigint under a `v.any()`
            // column is stored as the same padded key a declared one is. Gating the
            // recompute on the DECLARED kind sent this down the SQL branch, where
            // MAX over the padded text coerces to ~1e39 and is written back as the
            // group's extreme — the same silent wrong number, one declaration away.
            //
            // Asserted against the companion row rather than through `aggregate()`,
            // because the READER's refusal (`assertReducibleBySql`) is narrow in the
            // same way and would serve this column off the scan — a separate,
            // pre-existing gap recorded in plan 312 §10. This pins the write.
            const writer = await setup();

            await writer.delete("invoices", "i2");

            // Named through `aggregateTableName` rather than spelled out, so the
            // assertion cannot drift from the companion's real naming rule.
            const companion = aggregateTableName("invoices", "maxLooseByCurrency");
            const usd = harness.sql.exec(`SELECT __value__ AS value FROM ${companion} WHERE __key__ = ?`, JSON.stringify({ currency: "usd" })).toArray()[0] as
                | undefined
                | { value: number };

            expect(usd?.value).toBe(9);
        });

        it("seeds the EXPLICIT backfill over live rows only", async () => {
            expect.assertions(1);

            // `backfillAggregateIndexes` is the eager entry to the lazy rebuild; a
            // host that pre-seeds its companions must get the same answer as one
            // that does not. The lazy path is covered above; this is the eager one.
            const writer = await setup();

            await writer.delete("invoices", "i1");

            // Forget the rebuild markers so the eager seed rebuilds rather than
            // trusting the companions the writes above built.
            clearCompanionSignatures(harness.sql);
            backfillAggregateIndexes(harness.sql, schema);

            const usd = harness.sql
                .exec(
                    `SELECT __value__ AS value FROM ${aggregateTableName("invoices", "sumByCurrency")} WHERE __key__ = ?`,
                    JSON.stringify({ currency: "usd" }),
                )
                .toArray()[0] as undefined | { value: number };

            expect(usd?.value).toBe(10);
        });

        it("holds the 2^53 companion bound on rows that are dead on arrival", async () => {
            expect.assertions(2);

            // The liveness gate decides what the tally COUNTS, and must not decide
            // what the table ACCEPTS. A row stamped deleted on insert, or patched
            // while dead, contributes nothing today — but `restore()` makes it
            // contribute tomorrow, and the refusal would land there: on a write the
            // caller cannot fix, leaving a row that can never be brought back.
            const writer = await setup();
            const huge = 9_007_199_254_740_993n;

            const onInsert = await writer
                .insert("invoices", { _id: "dead", amountMinor: huge, currency: "usd", deletedAt: 5 }, { allowExplicitId: true })
                .catch((error: unknown) => error);

            expect((onInsert as Error).message).toContain("MAX_SAFE_INTEGER");

            await writer.delete("invoices", "i1");

            const onPatch = await writer.patch("invoices", "i1", { amountMinor: huge }).catch((error: unknown) => error);

            expect((onPatch as Error).message).toContain("MAX_SAFE_INTEGER");
        });

        it("rebuilds a companion in a fresh ctx-db over live rows only", async () => {
            expect.assertions(1);

            // The lazy backfill rebuilds from the source table on first touch, so it
            // is a second place the live-only rule has to hold — a fresh ctx-db
            // reading after a soft delete must not re-tally the deleted row.
            const writer = await setup();

            await writer.delete("invoices", "i1");

            const reader = createShardContextDatabase({ clock: () => FIXED, schema, sql: harness.sql });

            await expect(reader.aggregate("invoices", { field: "amountMinor", op: "sum", where: { currency: "usd" } })).resolves.toBe(10);
        });
    });

    describe("soft delete — Vectorize sync", () => {
        const ctxSchema: SchemaLike = {
            tables: {
                messages: {
                    indexes: [],
                    shape: { deletedAt: { kind: "number" }, text: { kind: "string" } },
                    softDeleteMode: { field: "deletedAt" },
                },
            },
        };

        const vectorsSchema: VectorSchemaLike = {
            tables: { messages: { vectorIndexes: [{ embed, field: "text", name: "messages-text" }] } },
            vectorIndexes: {},
        };

        const fakeVectors = (): RowVectorsLike & VectorSearchLike & { deletes: [string, ReadonlyArray<string>][]; upserts: [string, unknown][] } => {
            const upserts: [string, unknown][] = [];
            const deletes: [string, ReadonlyArray<string>][] = [];

            return {
                deleteBareIds: async () => {},
                deleteByIds: vi.fn<VectorSearchLike["deleteByIds"]>(async () => {
                    return { skipped: [] };
                }),
                deleteRowVectors: vi.fn<RowVectorsLike["deleteRowVectors"]>(async (indexName, indexIds) => {
                    deletes.push([indexName, indexIds]);
                }),
                deletes,
                getByIds: vi.fn<VectorSearchLike["getByIds"]>(async () => []),
                query: vi.fn<VectorSearchLike["query"]>(async () => {
                    return { count: 0, matches: [] };
                }),
                upsert: vi.fn<VectorSearchLike["upsert"]>(async (indexName, input) => {
                    upserts.push([indexName, input]);
                }),
                upsertMany: vi.fn<RowVectorsLike["upsertMany"]>(async (indexName, inputs) => {
                    upserts.push(...inputs.map((input): [string, unknown] => [indexName, input]));
                }),
                upsertNow: vi.fn<VectorSearchLike["upsertNow"]>(async (indexName, input) => {
                    upserts.push([indexName, input]);
                }),
                upserts,
            };
        };

        let harness: SqlHarness;

        beforeEach(() => {
            harness = createHarness();
        });

        afterEach(() => {
            harness.close();
        });

        it("drops the vector on soft delete and re-upserts on restore", async () => {
            expect.assertions(3);

            runShardMigrations(harness.sql, ctxSchema);

            const vectors = fakeVectors();
            const onWrite: WriteHook = createVectorSyncHook({ schema: vectorsSchema, vectors });
            const writer = createShardContextDatabase({ clock: () => FIXED, idGenerator: () => "m1", onWrite, schema: ctxSchema, sql: harness.sql });

            await writer.insert("messages", { text: "hello" });

            expect(vectors.upserts).toHaveLength(1);

            // Soft delete must REMOVE the vector (else it leaks into similarity search).
            await writer.delete("messages", "m1");

            expect(vectors.deletes).toStrictEqual([["messages-text", ["m1"]]]);

            // Restore re-embeds it.
            await writer.restore!("messages", "m1");

            expect(vectors.upserts).toHaveLength(2);
        });

        it("never gives a soft-deleted row a vector, whatever writes follow the delete", async () => {
            expect.assertions(7);

            // Codegen hands the hook the SAME schema object `ctx.db` runs on, so the
            // soft-delete marker is visible to it — model that here.
            const schema = {
                tables: { messages: { ...ctxSchema.tables["messages"]!, ...vectorsSchema.tables["messages"]! } },
                vectorIndexes: {},
            };

            runShardMigrations(harness.sql, schema);

            // Stateful double: what is in the index right now, not what was called.
            const stored = new Map<string, unknown>();
            const vectors: RowVectorsLike & VectorSearchLike = {
                deleteBareIds: async () => {},
                deleteByIds: async () => {
                    return { skipped: [] };
                },
                deleteRowVectors: async (_index, ids) => {
                    for (const id of ids) {
                        stored.delete(id);
                    }
                },
                getByIds: async () => [],
                query: async () => {
                    return {
                        count: stored.size,
                        matches: [...stored.keys()].map((id) => {
                            return { id, metadata: {}, score: 1 };
                        }),
                    };
                },
                upsert: async (_index, input) => {
                    stored.set(input.id, input.input);
                },
                upsertMany: async () => {},
                upsertNow: async (_index, input) => {
                    stored.set(input.id, input.input);
                },
            };
            const onWrite: WriteHook = createVectorSyncHook({ allowSharedNamespace: true, schema, vectors });
            const writer = createShardContextDatabase({ clock: () => FIXED, idGenerator: () => "m1", onWrite, schema, sql: harness.sql });

            await writer.insert("messages", { text: "hello" });
            await writer.delete("messages", "m1");

            // A patch on the hidden row must not bring its vector (and metadata) back.
            await writer.patch("messages", "m1", { text: "edited while deleted" });

            expect(stored.size).toBe(0);
            await expect(writer.query("messages").collect()).resolves.toHaveLength(0);

            // Nor may a replace.
            await writer.replace("messages", "m1", { deletedAt: FIXED, text: "replaced while deleted" });

            expect(stored.size).toBe(0);

            // Restore re-embeds the row's CURRENT text.
            await writer.restore!("messages", "m1");

            expect([...stored.entries()]).toStrictEqual([["m1", "replaced while deleted"]]);

            // Delete again, then patch again: still gone.
            await writer.delete("messages", "m1");

            expect(stored.size).toBe(0);

            await writer.patch("messages", "m1", { text: "second edit while deleted" });

            expect(stored.size).toBe(0);

            await writer.restore!("messages", "m1");

            expect([...stored.entries()]).toStrictEqual([["m1", "second edit while deleted"]]);
        });
    });
};

export default runSoftDeleteCompanionScenarios;
