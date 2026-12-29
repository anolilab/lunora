import type { DatabaseWriterLike } from "@lunora/shard-engine";
import { beforeAll, describe, test } from "vitest";

import { batchedAsync } from "../../../tools/bench-batch";
import { makeSeededRelationWriter } from "./relation-predicates.shared";

/**
 * To-many `{ messages: { some: W } }` — `EXISTS` push-down vs semijoin over the
 * child message set. See `relation-predicates-to-one-is.bench.ts` for the shared
 * caveat on reading the ratios.
 */
let pushWriter: DatabaseWriterLike;
let semijoinWriter: DatabaseWriterLike;

beforeAll(async () => {
    pushWriter = await makeSeededRelationWriter("always");
    semijoinWriter = await makeSeededRelationWriter("never");
});

describe("to-many `some` — EXISTS push-down vs semijoin (broad match)", () => {
    test("push-down: users where messages.some(broad body) ×10", async ({ bench }) => {
        await bench(
            "push-down: users where messages.some(broad body) ×10",
            batchedAsync(10, async () => {
                await pushWriter.findMany("users", { limit: 50, where: { messages: { some: { body: { contains: "1" } } } } });
            }),
        ).run();
    });

    test("semijoin: users where messages.some(broad body) ×10", async ({ bench }) => {
        await bench(
            "semijoin: users where messages.some(broad body) ×10",
            batchedAsync(10, async () => {
                await semijoinWriter.findMany("users", { limit: 50, where: { messages: { some: { body: { contains: "1" } } } } });
            }),
        ).run();
    });
});
