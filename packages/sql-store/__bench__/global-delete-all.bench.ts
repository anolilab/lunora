import type { DatabaseWriterLike, SchemaLike, SqlExec, ValidatorLike } from "@lunora/shard-engine";
import { createShardCtxDb as createShardContextDatabase } from "@lunora/shard-engine";
import { describe, test } from "vitest";

import { createSqliteBatchHarness, makeSqliteDialect } from "../__tests__/_helpers/sqlite";
import { createSqlCtxDb } from "../src/ctx-db";

/**
 * `deleteAll` on a `.global()` table, through a shard `ctx.db` with this package's writer as its D1 store: the
 * erase an app runs to wipe a table. Each page of ids must reach the writer as one batched `deleteMany`. Sent one
 * id at a time it becomes a read and a write per row, about 4000 statements for these 2000 rows where the
 * batched erase needs 9, and the bench slows by that multiple.
 *
 * The table is refilled before every iteration, outside the measured call.
 */

const ROW_COUNT = 2000;

const col = (kind: string): ValidatorLike => {
    return { _meta: { column: { notNull: true } }, kind };
};

const schema: SchemaLike = {
    tables: { notes: { indexes: [], shape: { body: col("string"), n: col("number") }, shardMode: { kind: "global" } } },
};

const harness = createSqliteBatchHarness();
const globalDatabase = createSqlCtxDb({ clock: () => 1, dialect: makeSqliteDialect(), exec: harness.exec, schema });
// A global-only schema keeps the shard-local SQLite out of the erase; touching it would be a bug.
const sql: SqlExec = {
    exec: () => {
        throw new Error("a global erase must not touch the shard-local SQLite");
    },
};

const writer = createShardContextDatabase({ clock: () => 1, globalDb: { writerFor: () => globalDatabase }, schema, sql });
const rows = Array.from({ length: ROW_COUNT }, (_, index) => {
    return { body: `note ${String(index)}`, n: index };
});

const refill = async (): Promise<void> => {
    await (globalDatabase.insertMany as NonNullable<DatabaseWriterLike["insertMany"]>)("notes", rows, { limit: ROW_COUNT });
};

describe("deleteAll on a .global() table", () => {
    test("2000 rows, plain table", async ({ bench }) => {
        await bench("2000 rows, plain table", { beforeEach: refill }, async () => {
            const { deleted } = await (writer.deleteAll as NonNullable<DatabaseWriterLike["deleteAll"]>)("notes");

            if (deleted !== ROW_COUNT) {
                throw new Error(`expected ${String(ROW_COUNT)} deletes, got ${String(deleted)}`);
            }
        }).run();
    });
});
