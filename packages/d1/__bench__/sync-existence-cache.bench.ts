import type { AggregateIndexDefinitionLike, DatabaseWriterLike, RankIndexDefinitionLike, SchemaLike } from "@lunora/do";
import { beforeAll, describe, test } from "vitest";

import { batchedAsync } from "../../../tools/bench-batch";
import { col, createD1Exec } from "../__tests__/_helpers/node-sqlite-d1";
import { createD1CtxDb as createD1ContextDatabase, runD1AggregateMigrations, runD1RankMigrations } from "../src/d1-ctx-db";

/**
 * Compares a warm insert (cached `sqlite_master` existence probe) with a cold one (fresh writer, probes the
 * aggregate and rank companions).
 */
const CLOCK = 1_700_000_000_000;

const byProject: AggregateIndexDefinitionLike = { by: ["projectId"], name: "byProject", on: "todos", op: "count" };
const total: AggregateIndexDefinitionLike = { by: [], name: "total", on: "todos", op: "count" };
const bySeq: RankIndexDefinitionLike = {
    name: "bySeq",
    on: "todos",
    partitionBy: ["projectId"],
    sortBy: [{ direction: "asc", field: "seq" }],
};

const schema: SchemaLike = {
    tables: {
        todos: {
            aggregateIndexes: [byProject, total],
            indexes: [],
            rankIndexes: [bySeq],
            shape: { priority: col("string"), projectId: col("string"), seq: col("number") },
        },
    },
};

const buildWriter = async (): Promise<DatabaseWriterLike> => {
    const harness = createD1Exec();

    harness.ddl(
        `CREATE TABLE "todos" (
            "id" TEXT PRIMARY KEY,
            "_creationTime" INTEGER NOT NULL,
            "priority" TEXT,
            "projectId" TEXT,
            "seq" INTEGER
        )`,
    );

    await runD1AggregateMigrations(harness.exec, schema);
    await runD1RankMigrations(harness.exec, schema);

    return createD1ContextDatabase({ clock: () => CLOCK, exec: harness.exec, schema });
};

// Warm writer: the first insert primes the existence cache; benched writes
// thereafter hit the cache and issue zero sqlite_master probes.
let warm: DatabaseWriterLike;
let warmSeq = 0;

// Build + prime the warm writer in a file-level beforeAll. CodSpeed's instrumented runner does not pick up
// module-top-level await state, and vitest's own bench runner skips hooks registered inside a `describe`, which
// left the warm arm throwing on an undefined writer and recording no samples. A file-level hook runs under both.
beforeAll(async () => {
    warm = await buildWriter();
    await warm.insert("todos", { _id: "warmup", priority: "medium", projectId: "p0", seq: -1 }, { allowExplicitId: true });
});

describe("d1 write — sync existence cache", () => {
    test("warm insert (cached existence — zero sqlite_master probes) ×100", async ({ bench }) => {
        await bench(
            "warm insert (cached existence — zero sqlite_master probes) ×100",
            batchedAsync(100, async () => {
                warmSeq += 1;
                await warm.insert("todos", { _id: `w${String(warmSeq)}`, priority: "medium", projectId: "p1", seq: warmSeq }, { allowExplicitId: true });
            }),
        ).run();
    });

    test("cold insert (cache miss — pays the existence probes)", async ({ bench }) => {
        await bench("cold insert (cache miss — pays the existence probes)", async () => {
            // A fresh writer per iteration forces the first-write cache-miss path.
            const cold = await buildWriter();

            await cold.insert("todos", { _id: "c1", priority: "medium", projectId: "p1", seq: 1 }, { allowExplicitId: true });
        }).run();
    });
});
