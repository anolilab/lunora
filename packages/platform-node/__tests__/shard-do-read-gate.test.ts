import { ShardDO } from "@lunora/do";
import { describe, expect, it } from "vitest";

import { createNodeShardRegistry } from "../src/node-shard-registry";
import type { NodeShardState } from "../src/node-shard-state";
import { createNodeShardState } from "../src/node-shard-state";

/**
 * A query reaching a Node-backed shard while a mutation is between BEGIN and COMMIT. The Node host shares one
 * connection and has no input gate, so before the read gate the query's SQL was refused with SHARD_UNAVAILABLE (503)
 * and nothing retried it.
 */
class ReadGateShardDO extends ShardDO {
    public readonly mutationEntered = Promise.withResolvers<undefined>();

    private readonly mutationRelease = Promise.withResolvers<undefined>();

    public constructor(
        private readonly shardState: NodeShardState,
        private readonly gatesQueries: boolean,
    ) {
        super(shardState as never, {});
    }

    public releaseMutation(): void {
        this.mutationRelease.resolve(undefined);
    }

    public override async handleRpc(functionPath: string): Promise<unknown> {
        const { sql } = this.shardState.storage;

        if (functionPath === "rows:write") {
            return this.runInTransaction(async () => {
                sql.exec("INSERT INTO rows_ (id) VALUES ('A')");
                this.mutationEntered.resolve(undefined);

                await this.mutationRelease.promise;

                return "written";
            });
        }

        if (functionPath === "rows:read") {
            return (sql.exec("SELECT id FROM rows_ ORDER BY id") as { toArray: () => { id: string }[] }).toArray().map((row) => row.id);
        }

        return "action ran";
    }

    // eslint-disable-next-line class-methods-use-this -- test double: the registry is fixed per path
    protected override isMutationFunction(functionPath: string): boolean {
        return functionPath === "rows:write";
    }

    protected override isQueryFunction(functionPath: string): boolean {
        return this.gatesQueries && functionPath === "rows:read";
    }
}

const rpc = (functionPath: string): Request =>
    new Request("https://shard.internal/rpc", {
        body: JSON.stringify({ args: {}, functionPath }),
        headers: { "content-type": "application/json" },
        method: "POST",
    });

const withShard = async (gatesQueries: boolean, run: (shardDo: ReadGateShardDO) => Promise<void>): Promise<void> => {
    const registry = createNodeShardRegistry();

    try {
        const state = createNodeShardState(registry.shardFor("tenant-42"));

        state.storage.sql.exec("CREATE TABLE rows_ (id TEXT PRIMARY KEY)");

        await run(new ReadGateShardDO(state, gatesQueries));
    } finally {
        registry.close();
    }
};

describe("a query on a Node-backed shard while a mutation is open", () => {
    it("waits for the commit and answers 200 with the committed row", async () => {
        expect.assertions(3);

        await withShard(true, async (shardDo) => {
            const mutation = shardDo.fetch(rpc("rows:write"));

            await shardDo.mutationEntered.promise;

            let answered = false;
            const query = shardDo.fetch(rpc("rows:read")).then((response) => {
                answered = true;

                return response;
            });

            // The action below completes a whole dispatch, so a query the gate let through would have answered by then.
            const action = await shardDo.fetch(rpc("rows:act"));

            await action.text();

            expect(answered).toBe(false);

            shardDo.releaseMutation();

            const committed = await mutation;

            expect(committed.status).toBe(200);

            const response = await query;

            expect({ body: await response.text(), status: response.status }).toStrictEqual({ body: expect.stringContaining('["A"]'), status: 200 });
        });
    }, 5000);

    it("does not hold an action dispatched at the same moment", async () => {
        expect.assertions(2);

        await withShard(true, async (shardDo) => {
            const mutation = shardDo.fetch(rpc("rows:write"));

            await shardDo.mutationEntered.promise;

            // Answered while the mutation still holds its transaction open: a gated action would never get here.
            const action = await shardDo.fetch(rpc("rows:act"));

            expect({ body: await action.text(), status: action.status }).toStrictEqual({ body: expect.stringContaining("action ran"), status: 200 });

            shardDo.releaseMutation();

            const committed = await mutation;

            expect(committed.status).toBe(200);
        });
    }, 5000);

    it("dispatches a query the subclass does not mark as one exactly as before, refused while the transaction is open", async () => {
        expect.assertions(2);

        await withShard(false, async (shardDo) => {
            const mutation = shardDo.fetch(rpc("rows:write"));

            await shardDo.mutationEntered.promise;

            const query = await shardDo.fetch(rpc("rows:read"));

            expect(query.status).toBe(503);

            shardDo.releaseMutation();

            const committed = await mutation;

            expect(committed.status).toBe(200);
        });
    }, 5000);
});
