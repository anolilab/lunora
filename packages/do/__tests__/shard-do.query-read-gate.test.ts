import { describe, expect, it } from "vitest";

import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * `isQueryFunction` routes a query dispatch through `ShardHost.runShared`. A host with an input gate (Cloudflare, and
 * this plain state double) has no such member, so a query marked as one must dispatch exactly as it did before.
 */
class ParkingQueryShard extends ShardDO {
    public readonly entered: PromiseWithResolvers<undefined>[] = [Promise.withResolvers(), Promise.withResolvers()];

    public readonly release = Promise.withResolvers<undefined>();

    private runs = 0;

    public override async handleRpc(functionPath: string): Promise<unknown> {
        const run = this.runs;

        this.runs += 1;
        this.entered[run]?.resolve(undefined);

        await this.release.promise;

        return { functionPath, run };
    }

    // eslint-disable-next-line class-methods-use-this -- mirrors the codegen override for a registry holding one query
    protected override isMutationFunction(): boolean {
        return false;
    }

    // eslint-disable-next-line class-methods-use-this -- mirrors the codegen override for a registry holding one query
    protected override isQueryFunction(functionPath: string): boolean {
        return functionPath === "notes:list";
    }
}

const rpc = (): Request =>
    new Request("https://shard.internal/rpc", {
        body: JSON.stringify({ args: {}, functionPath: "notes:list" }),
        headers: { "content-type": "application/json" },
        method: "POST",
    });

describe("a query dispatch on a host without runShared", () => {
    it("runs straight through, two at once, exactly as before", async () => {
        expect.assertions(3);

        const database = createSqliteExec();

        try {
            const state: ShardDOState = {
                acceptWebSocket() {},
                getWebSockets() {
                    return [];
                },
                storage: { sql: database.sql as unknown as ShardDOState["storage"]["sql"] },
            };
            const shard = new ParkingQueryShard(state, {});

            expect((shard as unknown as { shardHost: { runShared?: unknown } }).shardHost.runShared).toBeUndefined();

            const first = shard.fetch(rpc());
            const second = shard.fetch(rpc());

            // Both handlers are inside at once: nothing on this host serializes two reads.
            await Promise.all(shard.entered.map(async (entered) => entered.promise));
            shard.release.resolve(undefined);

            const responses = await Promise.all([first, second]);

            expect(responses.map((response) => response.status)).toStrictEqual([200, 200]);
            await expect(responses[1]?.text()).resolves.toContain('"run":1');
        } finally {
            database.close();
        }
    }, 5000);
});
