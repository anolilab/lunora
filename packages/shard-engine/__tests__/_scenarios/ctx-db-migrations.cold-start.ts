import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { runShardMigrations } from "../../src/ctx-db-migrations";
import type { SchemaLike } from "../../src/schema-types";
import { buildWideSchema, spySql } from "../_helpers/ctx-db-migration-spy";
import type { SqlHarness } from "../_helpers/sql-harness";

/**
 * Cold-start invariants on a warm shard, shared by the `node:sqlite` and workerd
 * runners: a wake reads `sqlite_master` and the index ledger once each, issues no
 * index DDL, and repairs an index that has gone missing. Runtime-only measurements
 * (workerd's row counters, node's simulated FTS5) stay in their runners.
 */

/** One table with a rank index over `fields`. Its companion table is rebuilt when their number changes. */
const rankedBy = (...fields: string[]): SchemaLike =>
    ({
        tables: {
            scores: {
                indexes: [],
                rankIndexes: [
                    {
                        name: "top",
                        on: "scores",
                        sortBy: fields.map((field) => {
                            return { direction: "desc", field };
                        }),
                    },
                ],
                shape: { points: { kind: "number" }, wins: { kind: "number" } },
            },
        },
    }) as unknown as SchemaLike;

/** Runs the shared cold-start scenarios; `createHarness` supplies the SQLite of the runner calling it. */
const runColdStartScenarios = (createHarness: () => SqlHarness): void => {
    let harness: SqlHarness;

    describe("runShardMigrations cold start on a warm shard", () => {
        beforeEach(() => {
            harness = createHarness();
        });

        afterEach(() => {
            harness.close();
        });

        it("reads sqlite_master and the index ledger once per wake and issues no index DDL", () => {
            expect.assertions(5);

            const schema = buildWideSchema(5, 5);

            runShardMigrations(harness.sql, schema, { cdc: true });

            // A fresh wrapper stands in for a post-hibernation wake on the same database.
            const { sql: wakeSql, stats } = spySql(harness.sql);

            runShardMigrations(wakeSql, schema, { cdc: true });

            expect(stats.sqliteMasterScans).toBe(1);
            expect(stats.ledgerScans).toBe(1);
            expect(stats.statements.some((query) => query.includes('INSERT OR IGNORE INTO "__lunora_framework_indexes"'))).toBe(false);
            expect(stats.statements.some((query) => query.includes("DROP INDEX"))).toBe(false);
            expect(stats.statements.filter((query) => query.trimStart().startsWith("CREATE"))).toStrictEqual([]);
        });

        it("repairs an index dropped from a warm shard on the next wake", () => {
            expect.assertions(2);

            const schema = buildWideSchema(1, 2);

            runShardMigrations(harness.sql, schema);
            harness.sql.exec(`DROP INDEX "items_0_by_field1"`);

            expect(harness.sql.exec(`SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = 'items_0_by_field1'`).toArray()).toStrictEqual([]);

            runShardMigrations(harness.sql, schema);

            expect(harness.sql.exec(`SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = 'items_0_by_field1'`).toArray()).toHaveLength(1);
        });

        it("rebuilds a dropped companion table together with the index SQLite dropped with it", () => {
            expect.assertions(2);

            const companions = (): unknown[] =>
                harness.sql.exec(`SELECT type, name FROM sqlite_master WHERE tbl_name LIKE 'scores%rank%' AND sql IS NOT NULL ORDER BY name`).toArray();

            runShardMigrations(harness.sql, rankedBy("points"));

            const before = companions();

            runShardMigrations(harness.sql, rankedBy("points", "wins"));

            expect(before).toHaveLength(2);
            expect(companions()).toStrictEqual(before);
        });
    });
};

export default runColdStartScenarios;
