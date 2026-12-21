import { DatabaseSync } from "node:sqlite";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { appendAuthAuditEntry, ensureAuthAuditTable, readAuthAuditLog } from "../src/audit";
import type { SqlExecutor } from "../src/sql-store";
import { executorFor, runInTransaction } from "./helpers/sqlite-auth-db";

let database: DatabaseSync;
let runs: number;
let batches: number;

/** The shared `node:sqlite` executor, counting statements sent one at a time and batches. */
const countingExecutor = (withBatch: boolean): SqlExecutor => {
    const inner = executorFor(database);
    const executor: SqlExecutor = {
        ...inner,
        run: async (sql, parameters) => {
            runs += 1;

            return inner.run(sql, parameters);
        },
    };

    if (withBatch) {
        executor.batch = async (statements) => {
            batches += 1;

            return runInTransaction(database, statements);
        };
    }

    return executor;
};

const appendAt = async (executor: SqlExecutor, ts: number, retention?: number): Promise<void> => {
    await appendAuthAuditEntry(executor, { event: "sign-in", outcome: "success", ts }, { retention });
};

describe("audit append with bounded retention", () => {
    beforeEach(() => {
        database = new DatabaseSync(":memory:");
        runs = 0;
        batches = 0;
    });

    afterEach(() => {
        database.close();
    });

    it("sends the insert and the retention trim as one batch when the executor has one", async () => {
        expect.assertions(3);

        const executor = countingExecutor(true);

        await ensureAuthAuditTable(executor);
        runs = 0;

        await appendAt(executor, 1, 3);

        expect(batches).toBe(1);
        expect(runs).toBe(0);

        for (let ts = 2; ts <= 6; ts += 1) {
            // eslint-disable-next-line no-await-in-loop -- appends must land in order for the trim to be checkable
            await appendAt(executor, ts, 3);
        }

        const rows = await readAuthAuditLog(executor);

        expect(rows.map((row) => row.ts)).toStrictEqual([6, 5, 4]);
    });

    it("sends the insert and the trim one at a time on an executor without a batch", async () => {
        expect.assertions(1);

        const executor = countingExecutor(false);

        await ensureAuthAuditTable(executor);
        runs = 0;

        await appendAt(executor, 1, 3);

        expect(runs).toBe(2);
    });

    it("sends the insert alone without a retention", async () => {
        expect.assertions(2);

        const executor = countingExecutor(true);

        await ensureAuthAuditTable(executor);
        runs = 0;

        await appendAt(executor, 1);

        expect(runs).toBe(1);
        expect(batches).toBe(0);
    });
});
