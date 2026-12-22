import { DatabaseSync } from "node:sqlite";

import { beforeAll, describe, test } from "vitest";

import { createLatencyClock } from "../../../tools/bench-latency";
import { executorFor, runInTransaction } from "../__tests__/helpers/sqlite-auth-db";
import { appendAuthAuditEntry, ensureAuthAuditTable } from "../src/audit";
import type { SqlExecutor } from "../src/sql-store";

/**
 * The auth audit append with bounded `retention`, on an executor with `batch` (D1). It runs inside the awaited
 * after-hook of every audited auth request, so its round trips sit on that request's latency. The insert and the
 * retention trim go out as one batch, one round trip. Sent as two statements they cost two, and this bench
 * roughly doubles.
 *
 * Every executor call waits out a virtual round trip (`tools/bench-latency.ts`), because the cost being guarded is
 * the trip: both statements are microseconds on in-memory SQLite. The log is held at its retention cap, so every
 * append also trims one row, as a long-running deployment's does.
 */

const APPENDS = 20;
const RETENTION = 200;
/** Virtual latency of one D1 call. Sized so the round trips, not the SQLite work, dominate the iteration. */
const ROUND_TRIP_TICKS = 100;

const clock = createLatencyClock();
const database = new DatabaseSync(":memory:");
const local = executorFor(database);

const executor: SqlExecutor = {
    all: async (sql, parameters) => {
        await clock.delay(ROUND_TRIP_TICKS);

        return local.all(sql, parameters);
    },
    batch: async (statements) => {
        await clock.delay(ROUND_TRIP_TICKS);

        return runInTransaction(database, statements);
    },
    run: async (sql, parameters) => {
        await clock.delay(ROUND_TRIP_TICKS);

        return local.run(sql, parameters);
    },
};

let ts = 1_700_000_000_000;

const append = async (): Promise<void> => {
    ts += 1;
    await appendAuthAuditEntry(executor, { event: "sign-in", outcome: "success", ts }, { retention: RETENTION });
};

// Create the table and fill the log to its cap, so each measured append trims.
beforeAll(async () => {
    await clock.run(async () => {
        await ensureAuthAuditTable(executor);

        for (let index = 0; index < RETENTION; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- sequential seed appends into the same log
            await append();
        }
    });
});

describe("auth audit append with retention", () => {
    test("20 audited requests at the retention cap", async ({ bench }) => {
        await bench("20 audited requests at the retention cap", async () => {
            await clock.run(async () => {
                for (let index = 0; index < APPENDS; index += 1) {
                    // eslint-disable-next-line no-await-in-loop -- one append per request, as the after-hook issues them
                    await append();
                }
            });
        }).run();
    });
});
