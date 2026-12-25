import { runShardMigrations } from "@lunora/shard-engine";
import { describe, expect, it } from "vitest";

import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import messagesSchema from "./_helpers/messages-schema";
import createSqliteExec from "./_helpers/node-sqlite";

class EchoShard extends ShardDO {
    // eslint-disable-next-line class-methods-use-this -- test double: echoes its argument shape
    public override handleRpc(_path: string, args: unknown): Promise<unknown> {
        return Promise.resolve({ ok: true, args: typeof args });
    }
}

const rpc = async (args: unknown): Promise<Response> => {
    const database = createSqliteExec();

    runShardMigrations(database.sql, messagesSchema);

    const state: ShardDOState = {
        acceptWebSocket() {},
        getWebSockets: () => [],
        storage: { sql: database.sql as unknown as ShardDOState["storage"]["sql"] },
    };
    const shard = new EchoShard(state, {});
    const response = await shard.fetch(
        new Request("https://shard.internal/rpc", {
            body: JSON.stringify({ args, functionPath: "messages:list" }),
            headers: { "content-type": "application/json" },
            method: "POST",
        }),
    );

    database.close?.();

    return response;
};

describe("malformed wire frame in RPC args", () => {
    it("accepts a well-formed bigint frame", async () => {
        expect.assertions(1);

        const response = await rpc({ n: ["$lunora.wire$", "bigint", "12"] });

        expect(response.status).toBe(200);
    });

    it.each([
        ["an over-long bigint frame", { n: ["$lunora.wire$", "bigint", "9".repeat(2000)] }],
        ["a malformed set frame", { n: ["$lunora.wire$", "set", 5] }],
        ["args that decode to a non-object", ["$lunora.wire$", "bigint", "12"]],
    ])("answers %s with a coded 400", async (_name, args) => {
        expect.assertions(2);

        const response = await rpc(args);
        const body = await response.json();

        expect(response.status).toBe(400);
        expect(body).toMatchObject({ error: { code: "BAD_REQUEST" } });
    });
});
