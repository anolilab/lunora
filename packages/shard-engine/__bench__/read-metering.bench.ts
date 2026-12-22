import { beforeAll, describe, test } from "vitest";

import createSqliteExec from "../__tests__/_helpers/node-sqlite";
import type { DatabaseWriterLike, SchemaLike } from "../src/ctx-db";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "../src/ctx-db";
import { TransactionHeadroomTracker } from "../src/transaction-headroom";

/**
 * Every `/rpc` dispatch and every subscription re-run reads through a `TransactionHeadroomTracker`, which sizes
 * each returned document in UTF-8 bytes. Counting those bytes code point by code point cost more than decoding
 * the row (a metered `collect()` ran 3-6x slower than an unmetered one), so this times a metered `collect()` at
 * the two document sizes where that showed. A sizing pass that walks the string again shows up here as a
 * multiple of the read, not a few percent.
 *
 * Limits are set high so the tracker only counts and never refuses the read.
 */

const LIMITS = { maxReadBytes: 2 ** 40, maxReadRows: 2 ** 40, maxWrittenBytes: 2 ** 40, maxWrittenRows: 2 ** 40 };

const schema: SchemaLike = {
    tables: {
        notes: {
            indexes: [{ fields: ["bucket"], name: "by_bucket" }],
            shape: { body: { kind: "string" }, bucket: { kind: "string" }, n: { kind: "number" } },
        },
    },
};

const body = (chars: number): string => "lorem ipsum dolor sit amet ".repeat(Math.ceil(chars / 27)).slice(0, chars);

const fixture = (bucket: string, rows: number, chars: number) => {
    const { sql } = createSqliteExec();

    runShardMigrations(sql, schema);

    // A fresh tracker per read, as a dispatch mints one; its totals would otherwise grow across iterations.
    const metered = (): DatabaseWriterLike => createShardContextDatabase({ headroom: new TransactionHeadroomTracker(LIMITS), schema, sql });

    return {
        collect: async (): Promise<void> => {
            const page = await metered()
                .query("notes")
                .withIndex("by_bucket", (q) => q.eq("bucket", bucket))
                .collect();

            if (page.length !== rows) {
                throw new Error(`expected ${String(rows)} rows, read ${String(page.length)}`);
            }
        },
        seed: async (): Promise<void> => {
            const writer = createShardContextDatabase({ schema, sql });
            const text = body(chars);

            for (let index = 0; index < rows; index += 1) {
                // eslint-disable-next-line no-await-in-loop -- sequential seed writes into the same DB
                await writer.insert("notes", { body: text, bucket, n: index });
            }
        },
    };
};

const twoKb = fixture("two-kb", 2000, 2048);
const sixteenKb = fixture("sixteen-kb", 500, 16_384);

beforeAll(async () => {
    await twoKb.seed();
    await sixteenKb.seed();
});

describe("metered collect() — UTF-8 sizing of every read document", () => {
    test("2000 × 2 KB documents", async ({ bench }) => {
        await bench("2000 × 2 KB documents", twoKb.collect).run();
    });

    test("500 × 16 KB documents", async ({ bench }) => {
        await bench("500 × 16 KB documents", sixteenKb.collect).run();
    });
});
