import type { DatabaseWriterLike } from "@lunora/shard-engine";
import { beforeAll, describe, test } from "vitest";

import { batchedAsync } from "../../../tools/bench-batch";
import { makeSeededRelationWriter } from "./relation-predicates.shared";

/**
 * To-many `{ messages: { some: W } }` — `EXISTS` push-down vs semijoin over the
 * child message set. See `relation-predicates-to-one-is.bench.ts` for the shared
 * caveat on reading the ratios. Every bench runs its call {@link CALLS} times per sample
 * (`tools/bench-batch.ts` says why).
 */
const CALLS = 10;

let pushWriter: DatabaseWriterLike;
let semijoinWriter: DatabaseWriterLike;

beforeAll(async () => {
    pushWriter = await makeSeededRelationWriter("always");
    semijoinWriter = await makeSeededRelationWriter("never");
});

describe("to-many `some` — EXISTS push-down vs semijoin (broad match)", () => {
    test(`push-down: users where messages.some(broad body) ×${String(CALLS)}`, async ({ bench }) => {
        await bench(
            `push-down: users where messages.some(broad body) ×${String(CALLS)}`,
            batchedAsync(CALLS, async () => {
                await pushWriter.findMany("users", { limit: 50, where: { messages: { some: { body: { contains: "1" } } } } });
            }),
        ).run();
    });

    test(`semijoin: users where messages.some(broad body) ×${String(CALLS)}`, async ({ bench }) => {
        await bench(
            `semijoin: users where messages.some(broad body) ×${String(CALLS)}`,
            batchedAsync(CALLS, async () => {
                await semijoinWriter.findMany("users", { limit: 50, where: { messages: { some: { body: { contains: "1" } } } } });
            }),
        ).run();
    });
});
