import type { AggregateIndexDefinitionLike, SchemaLike } from "@lunora/shard-engine";
import { describe, test } from "vitest";

import { batchedAsync } from "../../../tools/bench-batch";
import { makeWriter } from "./shared";

/**
 * `insert` against a schema with an `aggregateIndex` (`byProject`): the counter
 * companion update fires inline per write. Subtract the bare-insert baseline to
 * price the aggregate-maintenance path. One scenario per file with its own writer
 * (see `write-throughput-insert-bare.bench.ts`).
 */

/** Calls per sample; `tools/bench-batch.ts` says why a sample is a batch. */
const CALLS = 100;

const byProject: AggregateIndexDefinitionLike = { by: ["projectId"], name: "byProject", on: "todos", op: "count" };

const schema: SchemaLike = {
    tables: {
        todos: {
            aggregateIndexes: [byProject],
            indexes: [],
            shape: { projectId: { kind: "string" }, seq: { kind: "number" } },
        },
    },
};

const writer = makeWriter(schema);
let counter = 0;

describe("write throughput — aggregateIndex insert", () => {
    test(`+ aggregateIndex: insert (counter companion updates inline) ×${String(CALLS)}`, async ({ bench }) => {
        await bench(
            `+ aggregateIndex: insert (counter companion updates inline) ×${String(CALLS)}`,
            batchedAsync(CALLS, async () => {
                counter += 1;
                await writer.insert("todos", { _id: `a${String(counter)}`, projectId: "p1", seq: counter });
            }),
        ).run();
    });
});
