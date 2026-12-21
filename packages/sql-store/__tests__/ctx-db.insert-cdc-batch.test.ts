import type { SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { CDC_LOG_TABLE, ConflictError } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createSqlCtxDb } from "../src/ctx-db";
import { createSqliteBatchHarness, makeSqliteDialect } from "./_helpers/sqlite";

/**
 * A lone `insert` into a `.global()` table with the changelog on: the row and its change record are one D1
 * batch (one round trip, committed together), not the row followed by its record.
 */

const col = (kind: string, extra: Record<string, unknown> = {}): ValidatorLike => {
    return { _meta: { column: { notNull: true, ...extra } }, kind };
};

const dialect = makeSqliteDialect();

const schema = {
    tables: {
        notes: { indexes: [], shape: { body: col("string"), slug: col("string", { unique: true }) }, shardMode: { kind: "global" } },
        tallies: {
            aggregateIndexes: [{ by: ["org"], name: "count_by_org", on: "tallies", op: "count" }],
            indexes: [],
            shape: { org: col("string") },
            shardMode: { kind: "global" },
        },
    },
} as never as SchemaLike;

describe("createSqlCtxDb — insert with the changelog on", () => {
    let harness: ReturnType<typeof createSqliteBatchHarness>;

    beforeEach(() => {
        harness = createSqliteBatchHarness();
    });

    afterEach(() => {
        harness.close();
    });

    const countOf = (table: string): number => (harness.database.prepare(`SELECT COUNT(*) AS n FROM "${table}"`).get() as { n: number }).n;
    const logged = (): number => countOf(CDC_LOG_TABLE);

    it("stores the row and its change record in one round trip", async () => {
        expect.assertions(3);

        const writer = createSqlCtxDb({ cdc: true, clock: () => 1, dialect, exec: harness.exec, schema });

        await writer.insert("notes", { body: "warm", slug: "warm" });

        const before = harness.trips();
        const loggedBefore = logged();

        await writer.insert("notes", { body: "a", slug: "a" });

        expect(harness.trips() - before).toBe(1);
        expect(logged() - loggedBefore).toBe(1);
        expect(countOf("notes")).toBe(2);
    });

    it("writes the change record once, with the row, ahead of the aggregate companions", async () => {
        expect.assertions(3);

        const writer = createSqlCtxDb({ cdc: true, clock: () => 1, dialect, exec: harness.exec, schema });

        await writer.insert("tallies", { org: "a" });

        const before = harness.trips();
        const loggedBefore = logged();

        await writer.insert("tallies", { org: "a" });

        expect(harness.trips() - before).toBe(2);
        expect(logged() - loggedBefore).toBe(1);
        await expect(writer.count("tallies", { org: "a" })).resolves.toBe(2);
    });

    it("keeps a unique breach a ConflictError and stores neither the row nor a record", async () => {
        expect.assertions(3);

        const writer = createSqlCtxDb({ cdc: true, clock: () => 1, dialect, exec: harness.exec, schema });

        await writer.insert("notes", { body: "a", slug: "same" });

        const loggedBefore = logged();

        await expect(writer.insert("notes", { body: "b", slug: "same" })).rejects.toBeInstanceOf(ConflictError);
        expect(logged()).toBe(loggedBefore);
        expect(countOf("notes")).toBe(1);
    });

    it("leaves no row behind when its change record cannot be written", async () => {
        expect.assertions(2);

        const writer = createSqlCtxDb({ cdc: true, clock: () => 1, dialect, exec: harness.exec, schema });

        await writer.insert("notes", { body: "warm", slug: "warm" });
        harness.database.prepare(`DROP TABLE "${CDC_LOG_TABLE}"`).run();

        await expect(writer.insert("notes", { body: "a", slug: "a" })).rejects.toThrow(CDC_LOG_TABLE);
        expect(countOf("notes")).toBe(1);
    });
});
