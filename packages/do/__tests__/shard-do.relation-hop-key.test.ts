import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { RELATION_HOP_KEY_INSTANCE, RELATION_HOP_KEY_PATH } from "../../../shared/relation-hop";
import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * The reserved `ShardDO` instance mints the deployment's reverse-relation hop key once and persists it,
 * so every isolate (a fresh instance over the same storage) reads the same key. Any other instance
 * must not serve the route.
 */
class HolderShard extends ShardDO {
    // eslint-disable-next-line class-methods-use-this -- abstract stub; these tests never dispatch an RPC
    public override handleRpc(): Promise<unknown> {
        return Promise.resolve(undefined);
    }
}

let database: ReturnType<typeof createSqliteExec>;

const buildState = (name: string): ShardDOState =>
    ({
        acceptWebSocket() {},
        getWebSockets() {
            return [];
        },
        id: { name },
        storage: { sql: database.sql },
    }) as unknown as ShardDOState;

const readKey = async (shard: HolderShard): Promise<{ key?: string; status: number }> => {
    const response = await shard.fetch(new Request(`https://relation-hop.internal${RELATION_HOP_KEY_PATH}`));
    const body = response.ok ? (JSON.parse(await response.text()) as { key?: string }) : {};

    return { ...body, status: response.status };
};

describe("shardDO relation-hop key holder", () => {
    beforeEach(() => {
        database = createSqliteExec();
    });

    afterEach(() => {
        database.close();
    });

    it("mints a key and returns the same one to a fresh instance over the same storage", async () => {
        expect.assertions(3);

        const first = await readKey(new HolderShard(buildState(RELATION_HOP_KEY_INSTANCE), {}));
        const afterRestart = await readKey(new HolderShard(buildState(RELATION_HOP_KEY_INSTANCE), {}));

        expect(first.status).toBe(200);
        expect(first.key?.length).toBeGreaterThanOrEqual(32);
        expect(afterRestart.key).toBe(first.key);
    });

    it("gives two deployments (separate storage) different keys", async () => {
        expect.assertions(1);

        const one = await readKey(new HolderShard(buildState(RELATION_HOP_KEY_INSTANCE), {}));
        const other = createSqliteExec();

        try {
            const state = { ...buildState(RELATION_HOP_KEY_INSTANCE), storage: { sql: other.sql } } as unknown as ShardDOState;
            const two = await readKey(new HolderShard(state, {}));

            expect(two.key).not.toBe(one.key);
        } finally {
            other.close();
        }
    });

    it("control: an ordinary shard does not serve the key route", async () => {
        expect.assertions(2);

        const result = await readKey(new HolderShard(buildState("shard-a"), {}));

        expect(result.key).toBeUndefined();
        expect(database.raw("SELECT name FROM sqlite_master WHERE name = '__lunora_relation_hop_key'")).toHaveLength(0);
    });

    it("answers nothing but the key route on the holder", async () => {
        expect.assertions(1);

        const holder = new HolderShard(buildState(RELATION_HOP_KEY_INSTANCE), {});
        const response = await holder.fetch(new Request("https://relation-hop.internal/rpc", { body: "{}", method: "POST" }));

        expect(response.status).toBe(404);
    });
});
