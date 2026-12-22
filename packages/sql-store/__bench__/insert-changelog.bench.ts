import type { SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { beforeAll, describe, test } from "vitest";

import { createLatencyClock } from "../../../tools/bench-latency";
import { createSqliteBatchHarness, makeSqliteDialect } from "../__tests__/_helpers/sqlite";
import type { SqlCtxExec } from "../src/ctx-db";
import { createSqlCtxDb } from "../src/ctx-db";

/**
 * A single-row `insert` into a `.global()` table with the changelog on, with no interactive transaction (D1). The
 * row and its change record go out as one batch, one round trip. Written as the row followed by its record, every
 * insert costs two, and the changelog-on bench runs about 1.7x slower.
 *
 * Every exec call waits out a virtual round trip (`tools/bench-latency.ts`), because the cost being guarded is the
 * trip: the SQL behind it is microseconds on in-memory SQLite and would hide a doubling. The control is the same
 * insert with the changelog off, which is one trip either way.
 */

const INSERTS = 20;
/** Virtual latency of one D1 call. Sized so the round trips, not the SQLite work, dominate the iteration. */
const ROUND_TRIP_TICKS = 100;

const col = (kind: string): ValidatorLike => {
    return { _meta: { column: { notNull: true } }, kind };
};

const schema: SchemaLike = {
    tables: { notes: { indexes: [], shape: { body: col("string"), n: col("number") }, shardMode: { kind: "global" } } },
};

const clock = createLatencyClock();

const store = (cdc: boolean) => {
    const harness = createSqliteBatchHarness();
    const exec: SqlCtxExec = {
        all: async (query, parameters) => {
            await clock.delay(ROUND_TRIP_TICKS);

            return harness.exec.all(query, parameters);
        },
        batch: async (statements) => {
            await clock.delay(ROUND_TRIP_TICKS);

            return harness.exec.batch!(statements);
        },
        run: async (query, parameters) => {
            await clock.delay(ROUND_TRIP_TICKS);

            return harness.exec.run(query, parameters);
        },
    };

    return createSqlCtxDb({ cdc, clock: () => 1_700_000_000_000, dialect: makeSqliteDialect(), exec, schema });
};

const withChangelog = store(true);
const withoutChangelog = store(false);

// The first write provisions the table and the changelog; keep that out of the measured inserts.
beforeAll(async () => {
    await clock.run(async () => withChangelog.insert("notes", { body: "warm", n: -1 }));
    await clock.run(async () => withoutChangelog.insert("notes", { body: "warm", n: -1 }));
});

const insertRows = async (writer: ReturnType<typeof store>): Promise<void> => {
    await clock.run(async () => {
        for (let index = 0; index < INSERTS; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- one insert per request, as an app issues them
            await writer.insert("notes", { body: `note ${String(index)}`, n: index });
        }
    });
};

describe(".global() insert — round trips per row", () => {
    test("20 inserts, changelog on", async ({ bench }) => {
        await bench("20 inserts, changelog on", async () => {
            await insertRows(withChangelog);
        }).run();
    });

    test("20 inserts, changelog off (control)", async ({ bench }) => {
        await bench("20 inserts, changelog off (control)", async () => {
            await insertRows(withoutChangelog);
        }).run();
    });
});
