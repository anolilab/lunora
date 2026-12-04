import type { SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { D1Exec } from "../src/d1-ctx-db";
import { createD1CtxDb, runD1GlobalTableMigrationsOnce } from "../src/d1-ctx-db";
import { createD1Exec } from "./_helpers/node-sqlite-d1";

/**
 * An app whose auth path provisions the `.global()` tables before its ctx-db does reads the catalog and runs the
 * base sweep once per isolate: both go through the memo keyed on the D1 binding (`provisionScope`).
 */

const col = (kind: string): ValidatorLike => {
    return { _meta: { column: { notNull: true } }, kind };
};

const schema: SchemaLike = {
    tables: { channels: { indexes: [{ fields: ["name"], name: "by_name", unique: true }], shape: { name: col("string") }, shardMode: { kind: "global" } } },
};

const BASE_SWEEP_CATALOG_READ = /SELECT type, name, tbl_name, sql FROM sqlite_master/u;

let harness: ReturnType<typeof createD1Exec>;
let baseSweeps: number;
let exec: D1Exec;

describe("the base `.global()` sweep is shared between the auth path and the ctx-db", () => {
    beforeEach(() => {
        harness = createD1Exec();
        baseSweeps = 0;
        exec = {
            ...harness.exec,
            // The batching exec is what reads the catalog (the fallback sweeps statement by statement).
            batch: async (statements) => {
                await Promise.all(statements.map(async (statement) => harness.exec.run(statement.sql, statement.params)));
            },
            all: (query, parameters) => {
                baseSweeps += BASE_SWEEP_CATALOG_READ.test(query) ? 1 : 0;

                return harness.exec.all(query, parameters);
            },
        };
    });

    afterEach(() => {
        harness.close();
    });

    it("reads the catalog for the base sweep once when the auth path provisions first and the ctx-db follows", async () => {
        expect.assertions(2);

        const binding = {};

        await runD1GlobalTableMigrationsOnce(binding, exec, schema);
        await createD1CtxDb({ exec, provisionScope: binding, schema }).findMany("channels");

        expect(baseSweeps).toBe(1);

        await createD1CtxDb({ exec, provisionScope: binding, schema }).findMany("channels");

        expect(baseSweeps).toBe(1);
    });

    it("sweeps once per binding, not once per process", async () => {
        expect.assertions(1);

        await runD1GlobalTableMigrationsOnce({}, exec, schema);
        await createD1CtxDb({ exec, provisionScope: {}, schema }).findMany("channels");

        expect(baseSweeps).toBe(2);
    });

    it("shares one run between concurrent callers and runs again after a failure", async () => {
        expect.assertions(4);

        const binding = {};
        let attempts = 0;
        // Without `batch` the sweep goes statement by statement, and a failing statement is raised to the caller.
        const flaky: D1Exec = {
            all: harness.exec.all,
            run: async (query, parameters) => {
                if (/^\s*CREATE TABLE.*"channels"/isu.test(query)) {
                    attempts += 1;

                    if (attempts === 1) {
                        throw new Error("transient");
                    }
                }

                return harness.exec.run(query, parameters);
            },
        };

        await expect(
            Promise.all([runD1GlobalTableMigrationsOnce(binding, flaky, schema), runD1GlobalTableMigrationsOnce(binding, flaky, schema)]),
        ).rejects.toThrow("transient");

        expect(attempts).toBe(1);

        await expect(runD1GlobalTableMigrationsOnce(binding, flaky, schema)).resolves.toBeUndefined();
        expect(attempts).toBe(2);
    });
});
