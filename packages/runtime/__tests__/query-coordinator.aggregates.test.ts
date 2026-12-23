import { describe, expect, it } from "vitest";

import type { FanOutRequest } from "../src/query-coordinator";
import { createQueryCoordinator, createStaticShardRegistry } from "../src/query-coordinator";
import type { ShardNamespaceLike } from "../src/resolve-shard";

/**
 * Cross-shard aggregate merge — `count` / `aggregate({sum/max/min})` /
 * `groupBy` fan-outs collapse per-shard payloads via the
 * `MergeStrategy` so the coordinator can serve a global answer over a
 * shardBy table.
 */

interface ShardSpy {
    namespace: ShardNamespaceLike;
}

const createShards = (responses: Record<string, unknown>): ShardSpy => {
    const stubFor = (shardKey: string) => {
        return {
            async fetch(): Promise<Response> {
                const value = responses[shardKey];

                return Response.json(value, { status: 200 });
            },
        };
    };

    const namespace: ShardNamespaceLike = {
        get: (id) => stubFor((id as { __name: string }).__name),
        getByName: (name) => stubFor(name),
        idFromName: (name) => {
            return { __name: name };
        },
    };

    return { namespace };
};

const buildRequest = (overrides: Partial<FanOutRequest>): FanOutRequest => {
    return {
        args: {},
        fanOut: { merge: { kind: "sum" }, table: "messages" },
        functionPath: "messages:list",
        ...overrides,
    };
};

describe("cross-shard merge — count + aggregate(sum/max/min)", () => {
    it("count fans out as sum", async () => {
        expect.assertions(2);

        const registry = createStaticShardRegistry({ messages: ["a", "b", "c"] });
        const spy = createShards({ a: 3, b: 5, c: 2 });
        const coordinator = createQueryCoordinator({ registry });

        const result = await coordinator.fanOut<number>(spy.namespace, buildRequest({ fanOut: { merge: { kind: "sum" }, table: "messages" } }));

        expect(result.data).toBe(10);
        expect(result.ok).toBe(3);
    });

    it("max picks the largest per-shard scalar", async () => {
        expect.assertions(1);

        const registry = createStaticShardRegistry({ messages: ["a", "b", "c"] });
        const spy = createShards({ a: 7, b: 99, c: 42 });
        const coordinator = createQueryCoordinator({ registry });

        const result = await coordinator.fanOut<number>(spy.namespace, buildRequest({ fanOut: { merge: { kind: "max" }, table: "messages" } }));

        expect(result.data).toBe(99);
    });

    it("min picks the smallest per-shard scalar", async () => {
        expect.assertions(1);

        const registry = createStaticShardRegistry({ messages: ["a", "b", "c"] });
        const spy = createShards({ a: 7, b: 99, c: 42 });
        const coordinator = createQueryCoordinator({ registry });

        const result = await coordinator.fanOut<number>(spy.namespace, buildRequest({ fanOut: { merge: { kind: "min" }, table: "messages" } }));

        expect(result.data).toBe(7);
    });

    it("min / max return null when every shard payload is non-numeric", async () => {
        expect.assertions(2);

        const registry = createStaticShardRegistry({ messages: ["a", "b"] });
        const spy = createShards({ a: null, b: null });
        const coordinator = createQueryCoordinator({ registry });

        const maxResult = await coordinator.fanOut(spy.namespace, buildRequest({ fanOut: { merge: { kind: "max" }, table: "messages" } }));
        const minResult = await coordinator.fanOut(spy.namespace, buildRequest({ fanOut: { merge: { kind: "min" }, table: "messages" } }));

        expect(maxResult.data).toBeNull();
        expect(minResult.data).toBeNull();
    });
});

describe("cross-shard merge — min / max over a text column", () => {
    it("keeps the string extremum each shard reports", async () => {
        expect.assertions(2);

        const registry = createStaticShardRegistry({ messages: ["a", "b", "c"] });
        const spy = createShards({ a: "beta", b: "alpha", c: null });
        const coordinator = createQueryCoordinator({ registry });

        const maxResult = await coordinator.fanOut(spy.namespace, buildRequest({ fanOut: { merge: { kind: "max" }, table: "messages" } }));
        const minResult = await coordinator.fanOut(spy.namespace, buildRequest({ fanOut: { merge: { kind: "min" }, table: "messages" } }));

        expect(maxResult.data).toBe("beta");
        expect(minResult.data).toBe("alpha");
    });

    it("orders strings by code point, as SQLite's binary collation does", async () => {
        expect.assertions(2);

        // U+1F600 sorts after U+FF21 by code point (and UTF-8 bytes), but before it by UTF-16 code unit.
        const registry = createStaticShardRegistry({ messages: ["a", "b"] });
        const spy = createShards({ a: "\u{1F600}", b: "\uFF21" });
        const coordinator = createQueryCoordinator({ registry });

        const maxResult = await coordinator.fanOut(spy.namespace, buildRequest({ fanOut: { merge: { kind: "max" }, table: "messages" } }));
        const minResult = await coordinator.fanOut(spy.namespace, buildRequest({ fanOut: { merge: { kind: "min" }, table: "messages" } }));

        expect(maxResult.data).toBe("\u{1F600}");
        expect(minResult.data).toBe("\uFF21");
    });

    it("puts numbers before strings when shards disagree on the type", async () => {
        expect.assertions(2);

        const registry = createStaticShardRegistry({ messages: ["a", "b"] });
        const spy = createShards({ a: 7, b: "seven" });
        const coordinator = createQueryCoordinator({ registry });

        const maxResult = await coordinator.fanOut(spy.namespace, buildRequest({ fanOut: { merge: { kind: "max" }, table: "messages" } }));
        const minResult = await coordinator.fanOut(spy.namespace, buildRequest({ fanOut: { merge: { kind: "min" }, table: "messages" } }));

        expect(maxResult.data).toBe("seven");
        expect(minResult.data).toBe(7);
    });

    it("groupBy(max) keeps a string group value", async () => {
        expect.assertions(1);

        const registry = createStaticShardRegistry({ messages: ["a", "b"] });
        const spy = createShards({
            a: [{ key: { channelId: "c1" }, value: "alpha" }],
            b: [{ key: { channelId: "c1" }, value: "gamma" }],
        });
        const coordinator = createQueryCoordinator({ registry });

        const result = await coordinator.fanOut<ReadonlyArray<{ key: Record<string, unknown>; value: null | number | string }>>(
            spy.namespace,
            buildRequest({ fanOut: { merge: { kind: "groupBy", op: "max" }, table: "messages" } }),
        );

        expect(result.data).toEqual([{ key: { channelId: "c1" }, value: "gamma" }]);
    });
});

describe("cross-shard merge — groupBy", () => {
    it("groupBy(sum) reduces per-shard entries into one per distinct key", async () => {
        expect.assertions(1);

        const registry = createStaticShardRegistry({ messages: ["a", "b"] });
        const spy = createShards({
            a: [
                { key: { channelId: "c1" }, value: 4 },
                { key: { channelId: "c2" }, value: 1 },
            ],
            b: [
                { key: { channelId: "c1" }, value: 7 },
                { key: { channelId: "c3" }, value: 2 },
            ],
        });
        const coordinator = createQueryCoordinator({ registry });

        const result = await coordinator.fanOut<ReadonlyArray<{ key: Record<string, unknown>; value: null | number }>>(
            spy.namespace,
            buildRequest({ fanOut: { merge: { kind: "groupBy" }, table: "messages" } }),
        );

        const sorted = result.data.toSorted((left, right) => String(left.key["channelId"]).localeCompare(String(right.key["channelId"])));

        expect(sorted).toEqual([
            { key: { channelId: "c1" }, value: 11 },
            { key: { channelId: "c2" }, value: 1 },
            { key: { channelId: "c3" }, value: 2 },
        ]);
    });

    it("groupBy(max) reduces with max across shards", async () => {
        expect.assertions(1);

        const registry = createStaticShardRegistry({ messages: ["a", "b"] });
        const spy = createShards({
            a: [{ key: { channelId: "c1" }, value: 4 }],
            b: [{ key: { channelId: "c1" }, value: 11 }],
        });
        const coordinator = createQueryCoordinator({ registry });

        const result = await coordinator.fanOut<ReadonlyArray<{ key: Record<string, unknown>; value: null | number }>>(
            spy.namespace,
            buildRequest({ fanOut: { merge: { kind: "groupBy", op: "max" }, table: "messages" } }),
        );

        expect(result.data).toEqual([{ key: { channelId: "c1" }, value: 11 }]);
    });

    it("groupBy treats keys canonically (property order doesn't matter)", async () => {
        expect.assertions(2);

        const registry = createStaticShardRegistry({ messages: ["a", "b"] });
        const spy = createShards({
            a: [{ key: { a: 1, b: 2 }, value: 5 }],
            b: [{ key: { a: 1, b: 2 }, value: 3 }],
        });
        const coordinator = createQueryCoordinator({ registry });

        const result = await coordinator.fanOut<ReadonlyArray<{ key: Record<string, unknown>; value: null | number }>>(
            spy.namespace,
            buildRequest({ fanOut: { merge: { kind: "groupBy" }, table: "messages" } }),
        );

        expect(result.data).toHaveLength(1);
        expect(result.data[0]?.value).toBe(8);
    });
});
