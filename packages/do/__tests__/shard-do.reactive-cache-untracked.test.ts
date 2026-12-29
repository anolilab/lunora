/**
 * The reactive cache drops a result when this shard writes what it read. A result built from anything else has nothing to
 * drop it, so it must not be kept at all.
 */
import { afterEach, describe, expect, it } from "vitest";

import type { QueryReadScope, ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import createSqliteExec from "./_helpers/node-sqlite";

const databases: ReturnType<typeof createSqliteExec>[] = [];

class UntrackedShard extends ShardDO {
    public runs = 0;

    public override handleRpc(functionPath: string, _args?: Record<string, unknown>, _headroom?: unknown, scope?: QueryReadScope): Promise<unknown> {
        this.runs += 1;
        this.getCtxDbReadHook(scope)("notes", "note-1");

        if (functionPath === "notes:withTime") {
            scope?.markUntracked();
        }

        if (functionPath === "notes:withProfiles") {
            this.getCtxDbReadHook(scope)("profiles", "*scan");
        }

        return Promise.resolve({ run: this.runs });
    }

    // eslint-disable-next-line class-methods-use-this -- mirrors the emitted override
    protected override globalTables(): ReadonlySet<string> {
        return new Set(["profiles"]);
    }

    // eslint-disable-next-line class-methods-use-this -- mirrors the emitted override
    protected override isCacheableQuery(): boolean {
        return true;
    }
}

const createShard = (): UntrackedShard => {
    const database = createSqliteExec();

    databases.push(database);

    const state: ShardDOState = {
        acceptWebSocket() {},
        getWebSockets: () => [],
        storage: { sql: database.sql as unknown as ShardDOState["storage"]["sql"] },
    };

    return new UntrackedShard(state, {}, { reactiveCache: {} });
};

const call = async (shard: UntrackedShard, functionPath: string): Promise<unknown> => {
    const response = await shard.fetch(
        new Request("https://shard.internal/rpc", {
            body: JSON.stringify({ args: {}, functionPath }),
            headers: { "content-type": "application/json" },
            method: "POST",
        }),
    );

    return response.json();
};

describe("reactive cache + reads the shard cannot watch", () => {
    afterEach(() => {
        for (const database of databases.splice(0)) {
            database.close();
        }
    });

    it("keeps a result read from this shard's own tables", async () => {
        expect.assertions(2);

        const shard = createShard();

        await expect(call(shard, "notes:list")).resolves.toStrictEqual({ result: { run: 1 } });
        await expect(call(shard, "notes:list")).resolves.toStrictEqual({ result: { run: 1 } });
    });

    it.each(["notes:withTime", "notes:withProfiles"])("runs %s again on every call", async (functionPath) => {
        expect.assertions(2);

        const shard = createShard();

        await expect(call(shard, functionPath)).resolves.toStrictEqual({ result: { run: 1 } });
        await expect(call(shard, functionPath)).resolves.toStrictEqual({ result: { run: 2 } });
    });
});
