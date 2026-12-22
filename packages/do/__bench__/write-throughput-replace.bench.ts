import type { DatabaseWriterLike, SchemaLike } from "@lunora/shard-engine";
import { beforeAll, describe, test } from "vitest";

import { batchedAsync } from "../../../tools/bench-batch";
import { makeWriter } from "./shared";

/**
 * `replace` (full-row substitute) against the bare table. The writer is built AND
 * seeded inside `beforeAll` — never at module scope: CodSpeed's instrumented
 * runner measures the bench body in a context that doesn't carry module-level
 * seed state, so a module-level seed row is absent at run time ("document not
 * found: seed"). See `write-throughput-patch.bench.ts`.
 */

/** Calls per sample; `tools/bench-batch.ts` says why a sample is a batch. */
const CALLS = 100;

const SEED_ID = "seed";

const schema: SchemaLike = {
    tables: {
        todos: {
            indexes: [],
            shape: { projectId: { kind: "string" }, seq: { kind: "number" } },
        },
    },
};

let writer: DatabaseWriterLike;
let counter = 0;

// Seed with `allowExplicitId` so the row lands under SEED_ID — the default
// insert path ignores an explicit `_id` and mints a fresh one, so without this
// `replace(SEED_ID, …)` throws "document not found". See
// `write-throughput-patch.bench.ts`.
beforeAll(async () => {
    writer = makeWriter(schema);
    await writer.insert("todos", { _id: SEED_ID, projectId: "p1", seq: 0 }, { allowExplicitId: true });
});

describe("write throughput — bare replace", () => {
    test(`bare: replace (full-row substitute on seed row) ×${String(CALLS)}`, async ({ bench }) => {
        await bench(
            `bare: replace (full-row substitute on seed row) ×${String(CALLS)}`,
            batchedAsync(CALLS, async () => {
                counter += 1;
                await writer.replace("todos", SEED_ID, { _id: SEED_ID, projectId: "p1", seq: counter });
            }),
        ).run();
    });
});
