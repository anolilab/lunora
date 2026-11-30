/**
 * The generated shard's `isQueryFunction` decides which dispatches take the host's read gate: every `query`, internal
 * and per-dispatch ones included, and never a mutation or an action (an action would hold every mutation on the shard
 * for the length of its outbound I/O).
 */
import { DatabaseSync } from "node:sqlite";

import { beforeAll, describe, expect, it } from "vitest";

import { LUNORA_FUNCTIONS } from "./fixtures/delta-sync/lunora/_generated/functions";
import { createShardDO } from "./fixtures/delta-sync/lunora/_generated/shard";

const createState = (): unknown => {
    const database = new DatabaseSync(":memory:");
    const run = (query: string, ...parameters: unknown[]): unknown => {
        const rows = database.prepare(query).all(...(parameters as never[])) as unknown[];

        return { one: () => rows[0], toArray: () => rows, [Symbol.iterator]: () => rows[Symbol.iterator]() };
    };

    return {
        acceptWebSocket: () => undefined,
        getWebSockets: () => [],
        id: { name: "shard-a" },
        storage: { sql: { exec: run } },
    };
};

const register = (path: string, entry: Record<string, unknown>): void => {
    (LUNORA_FUNCTIONS as unknown as Record<string, unknown>)[path] = { args: {}, handler: () => undefined, ...entry };
};

describe("emitted shard — isQueryFunction", () => {
    beforeAll(() => {
        register("queryGate:query", { kind: "query" });
        register("queryGate:internalQuery", { kind: "query", visibility: "internal" });
        register("queryGate:perDispatchQuery", { kind: "query", perDispatch: true });
        register("queryGate:mutation", { kind: "mutation" });
        register("queryGate:action", { kind: "action" });
    });

    it("is true exactly for registered queries", () => {
        expect.assertions(1);

        const ShardClass = createShardDO({});
        const shard = new ShardClass(createState() as never, {}) as unknown as { isQueryFunction: (path: string) => boolean };
        const paths = [
            "queryGate:query",
            "queryGate:internalQuery",
            "queryGate:perDispatchQuery",
            "queryGate:mutation",
            "queryGate:action",
            "queryGate:unregistered",
        ];

        expect(Object.fromEntries(paths.map((path) => [path, shard.isQueryFunction(path)]))).toStrictEqual({
            "queryGate:action": false,
            "queryGate:internalQuery": true,
            "queryGate:mutation": false,
            "queryGate:perDispatchQuery": true,
            "queryGate:query": true,
            "queryGate:unregistered": false,
        });
    });
});
