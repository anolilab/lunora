import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { advanceClientWatermark, migrateClientWatermark, readClientWatermark, runShardMigrations } from "../src/ctx-db";
import { readClientWatermarkRow, touchClientWatermark, trimClientWatermark } from "../src/ctx-db-client-watermark";
import messagesSchema from "./_helpers/messages-schema";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * The `__client_watermark` table: the per-client custom-mutator high-watermark.
 * It rides the CDC gate (custom mutators imply CDC), so `runShardMigrations(...,
 * { cdc: true })` creates it and a non-CDC shard never pays for it. The dispatch
 * path reads the watermark to classify an incoming `mutationId` (already
 * processed / next / out-of-order) and advances it monotonically.
 */

let harness: ReturnType<typeof createSqliteExec>;

const tableExists = (name: string): boolean => harness.sql.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", name).toArray().length > 0;

describe("ctx-db client watermark", () => {
    beforeEach(() => {
        harness = createSqliteExec();
    });

    afterEach(() => {
        harness.close();
    });

    it("is created with CDC and absent without it", () => {
        expect.assertions(2);

        runShardMigrations(harness.sql, messagesSchema, { cdc: false });

        expect(tableExists("__client_watermark")).toBe(false);

        harness.close();
        harness = createSqliteExec();
        runShardMigrations(harness.sql, messagesSchema, { cdc: true });

        expect(tableExists("__client_watermark")).toBe(true);
    });

    it("reads 0 for an unseen client", () => {
        expect.assertions(1);

        migrateClientWatermark(harness.sql);

        expect(readClientWatermark(harness.sql, "user-1", "client-a")).toBe(0);
    });

    it("advances and reads back per client, isolated by client id", () => {
        expect.assertions(3);

        migrateClientWatermark(harness.sql);

        advanceClientWatermark(harness.sql, "user-1", "client-a", 1, 1000);
        advanceClientWatermark(harness.sql, "user-1", "client-a", 2, 1000);
        advanceClientWatermark(harness.sql, "user-1", "client-b", 5, 1000);

        expect(readClientWatermark(harness.sql, "user-1", "client-a")).toBe(2);
        expect(readClientWatermark(harness.sql, "user-1", "client-b")).toBe(5);
        expect(readClientWatermark(harness.sql, "user-1", "client-c")).toBe(0);
    });

    it("isolates the watermark by identity so a reused client id can't cross users", () => {
        expect.assertions(2);

        migrateClientWatermark(harness.sql);

        // Same client id, two different authenticated identities — each keeps its
        // own counter, so one user can't suppress the other's sequence.
        advanceClientWatermark(harness.sql, "user-1", "shared-client", 9, 1000);

        expect(readClientWatermark(harness.sql, "user-2", "shared-client")).toBe(0);
        expect(readClientWatermark(harness.sql, "user-1", "shared-client")).toBe(9);
    });

    it("never regresses the watermark (monotonic MAX upsert)", () => {
        expect.assertions(1);

        migrateClientWatermark(harness.sql);

        advanceClientWatermark(harness.sql, "user-1", "client-a", 7, 1000);
        // A stale/out-of-order advance must not lower the high-watermark.
        advanceClientWatermark(harness.sql, "user-1", "client-a", 3, 1000);

        expect(readClientWatermark(harness.sql, "user-1", "client-a")).toBe(7);
    });

    it("stamps last_seen_at on every advance, monotonic watermark or not", () => {
        expect.assertions(2);

        migrateClientWatermark(harness.sql);

        advanceClientWatermark(harness.sql, "user-1", "client-a", 7, 1000);
        advanceClientWatermark(harness.sql, "user-1", "client-a", 3, 5000);

        expect(readClientWatermarkRow(harness.sql, "user-1", "client-a")).toStrictEqual({ lastMutationId: 7, lastSeenAt: 5000 });
        expect(readClientWatermarkRow(harness.sql, "user-1", "client-b")).toBeUndefined();
    });

    it("touches last_seen_at without moving the watermark", () => {
        expect.assertions(1);

        migrateClientWatermark(harness.sql);

        advanceClientWatermark(harness.sql, "user-1", "client-a", 4, 1000);
        touchClientWatermark(harness.sql, "user-1", "client-a", 9000);

        expect(readClientWatermarkRow(harness.sql, "user-1", "client-a")).toStrictEqual({ lastMutationId: 4, lastSeenAt: 9000 });
    });

    it("trims only the rows last seen before the cutoff", () => {
        expect.assertions(3);

        migrateClientWatermark(harness.sql);

        advanceClientWatermark(harness.sql, "user-1", "stale", 1, 1000);
        advanceClientWatermark(harness.sql, "user-1", "fresh", 1, 5000);

        expect(trimClientWatermark(harness.sql, 5000, 10)).toBe(false);
        expect(readClientWatermarkRow(harness.sql, "user-1", "stale")).toBeUndefined();
        expect(readClientWatermark(harness.sql, "user-1", "fresh")).toBe(1);
    });

    it("trims at most a batch, oldest first, and reports the stale rows left over", () => {
        expect.assertions(3);

        migrateClientWatermark(harness.sql);

        advanceClientWatermark(harness.sql, "user-1", "oldest", 1, 1000);
        advanceClientWatermark(harness.sql, "user-1", "older", 1, 2000);
        advanceClientWatermark(harness.sql, "user-1", "old", 1, 3000);

        expect(trimClientWatermark(harness.sql, 5000, 2)).toBe(true);
        expect(readClientWatermark(harness.sql, "user-1", "old")).toBe(1);
        expect(trimClientWatermark(harness.sql, 5000, 2)).toBe(false);
    });

    it("upgrades a table without last_seen_at, stamping existing rows with the upgrade time", () => {
        expect.assertions(2);

        harness.sql.exec(
            "CREATE TABLE __client_watermark (identity TEXT NOT NULL, client_id TEXT NOT NULL, last_mutation_id INTEGER NOT NULL, PRIMARY KEY (identity, client_id))",
        );
        harness.sql.exec("INSERT INTO __client_watermark (identity, client_id, last_mutation_id) VALUES ('user-1', 'client-a', 6)");

        vi.useFakeTimers({ now: 50_000, toFake: ["Date"] });

        try {
            migrateClientWatermark(harness.sql);
        } finally {
            vi.useRealTimers();
        }

        expect(readClientWatermarkRow(harness.sql, "user-1", "client-a")).toStrictEqual({ lastMutationId: 6, lastSeenAt: 50_000 });

        // A second cold start leaves the stamp alone.
        migrateClientWatermark(harness.sql);

        expect(readClientWatermarkRow(harness.sql, "user-1", "client-a")?.lastSeenAt).toBe(50_000);
    });
});
