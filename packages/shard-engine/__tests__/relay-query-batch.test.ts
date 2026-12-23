import { encodeWire } from "@lunora/wire";
import { describe, expect, it } from "vitest";

import type { RelayQueryReply, RelayQueryRun } from "../src/relay";
import { RELAY_QUERY_BATCH, RelayQueryBatcher } from "../src/relay-query-batch";

type Batch = Pick<RelayQueryRun, "bookmark" | "functionPath" | "runs">;

const answer = (batch: Batch): RelayQueryReply => {
    return {
        cursor: 3,
        epoch: "e1",
        outcomes: [{ json: JSON.stringify(encodeWire({ total: 7n })), ranges: [["items", []]], tables: ["items"] }],
        runs: batch.runs.map(() => {
            return { outcome: 0 };
        }),
    };
};

const request = { args: {}, socket: {} };

describe("a relay's live query batches", () => {
    it("sends a full batch at once and the rest in a second one", async () => {
        expect.assertions(1);

        const sizes: number[] = [];
        const batcher = new RelayQueryBatcher(async (batch) => {
            sizes.push(batch.runs.length);

            return answer(batch);
        });

        await Promise.all(Array.from({ length: RELAY_QUERY_BATCH + 1 }, async () => batcher.run("items:list", request)));

        expect(sizes).toStrictEqual([RELAY_QUERY_BATCH, 1]);
    });

    it("never mixes queries, or a refresh that must read at a bookmark with a run that need not", async () => {
        expect.assertions(1);

        const batches: string[] = [];
        const batcher = new RelayQueryBatcher(async (batch) => {
            batches.push(`${batch.functionPath}@${batch.bookmark ?? "any"}`);

            return answer(batch);
        });

        await Promise.all([batcher.run("items:list", request), batcher.run("users:list", request), batcher.run("items:list", request, "bookmark-1")]);

        expect(batches).toStrictEqual(["items:list@any", "users:list@any", "items:list@bookmark-1"]);
    });

    it("hands every run of a shared result the same decoded value, with the owner's position", async () => {
        expect.assertions(3);

        const batcher = new RelayQueryBatcher(async (batch) => answer(batch));
        const [first, second] = await Promise.all([batcher.run("items:list", request), batcher.run("items:list", request)]);

        expect(first).toMatchObject({ cursor: 3, epoch: "e1" });
        expect(first?.outcome).toMatchObject({ ranges: new Map([["items", []]]), result: { total: 7n }, tables: new Set(["items"]) });
        // One object, so its encoding and its diff are computed once for all the sockets it answers.
        expect(second?.outcome).toBe(first?.outcome);
    });

    it("asks again for the runs a full reply deferred", async () => {
        expect.assertions(2);

        const sizes: number[] = [];
        const batcher = new RelayQueryBatcher(async (batch) => {
            sizes.push(batch.runs.length);

            return {
                ...answer(batch),
                runs: batch.runs.map((_, index) => (index === 0 ? { outcome: 0 } : { deferred: true as const })),
            };
        });
        const runs = await Promise.all(Array.from({ length: 3 }, async () => batcher.run("items:list", request)));

        expect(sizes).toStrictEqual([3, 2, 1]);
        expect(runs.map((run) => run.outcome?.result)).toStrictEqual([{ total: 7n }, { total: 7n }, { total: 7n }]);
    });

    it("fails every run as retryable when the owner did not answer, or answered for another batch", async () => {
        expect.assertions(2);

        const silent = new RelayQueryBatcher(() => Promise.resolve(undefined));
        const short = new RelayQueryBatcher(() => Promise.resolve({ outcomes: [], runs: [] }));

        await expect(silent.run("items:list", request)).rejects.toMatchObject({ code: "SHARD_UNAVAILABLE", status: 503 });
        await expect(short.run("items:list", request)).rejects.toMatchObject({ code: "SHARD_UNAVAILABLE", status: 503 });
    });
});
