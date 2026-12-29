/**
 * A cached result is answered from the body its first hit built. That body must read exactly like a fresh run's, go when a
 * write drops the result, and only ever come from a call the cache really answered.
 */
import { readRequestLog } from "@lunora/observability";
import { afterEach, describe, expect, it } from "vitest";

import type { QueryReadScope, ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import createSqliteExec from "./_helpers/node-sqlite";

const databases: ReturnType<typeof createSqliteExec>[] = [];

class CachedShard extends ShardDO {
    public readonly handlers = new Map<string, () => unknown>();

    public override async handleRpc(functionPath: string, _args?: Record<string, unknown>, _headroom?: unknown, scope?: QueryReadScope): Promise<unknown> {
        if (functionPath === "notes:write") {
            this.recordChangedTable("notes");

            return undefined;
        }

        this.getCtxDbReadHook(scope)("notes", "note-1");

        return this.handlers.get(functionPath)?.();
    }

    public override flushRequestLog(): void {
        super.flushRequestLog();
    }

    // eslint-disable-next-line class-methods-use-this -- mirrors the emitted override
    protected override isCacheableQuery(functionPath: string): boolean {
        return functionPath !== "notes:write";
    }
}

const createShard = (): { shard: CachedShard; sql: ReturnType<typeof createSqliteExec>["sql"] } => {
    const database = createSqliteExec();

    databases.push(database);

    const state: ShardDOState = {
        acceptWebSocket() {},
        getWebSockets: () => [],
        storage: { sql: database.sql as unknown as ShardDOState["storage"]["sql"] },
    };

    return { shard: new CachedShard(state, {}, { reactiveCache: {} }), sql: database.sql };
};

const call = async (shard: CachedShard, functionPath: string): Promise<{ contentType: string | null; status: number; text: string }> => {
    const response = await shard.fetch(
        new Request("https://shard.internal/rpc", {
            body: JSON.stringify({ args: {}, functionPath }),
            headers: { "content-type": "application/json" },
            method: "POST",
        }),
    );

    return { contentType: response.headers.get("content-type"), status: response.status, text: await response.text() };
};

describe("the body of a cached result", () => {
    afterEach(() => {
        for (const database of databases.splice(0)) {
            database.close();
        }
    });

    it("reads like a fresh run's, wire-encoded values included, and is built once", async () => {
        expect.assertions(5);

        const { shard } = createShard();
        let reads = 0;

        shard.handlers.set("notes:list", () => {
            return {
                at: new Date(0),
                bytes: new Uint8Array([1, 2]).buffer,
                get counted() {
                    reads += 1;

                    return "ë";
                },
                size: 10n,
            };
        });

        const fresh = await call(shard, "notes:list");
        const hit = await call(shard, "notes:list");
        const afterFirstHit = reads;
        const again = await call(shard, "notes:list");

        expect(fresh.status).toBe(200);
        expect(fresh.text).toContain("ë");
        expect(hit).toStrictEqual(fresh);
        expect(again).toStrictEqual(fresh);
        expect(reads).toBe(afterFirstHit);
    });

    it("answers a result that is not an object, and none at all, as a fresh run does", async () => {
        expect.assertions(2);

        const { shard } = createShard();

        shard.handlers.set("notes:count", () => 3);
        shard.handlers.set("notes:nothing", () => undefined);

        for (const path of ["notes:count", "notes:nothing"]) {
            // eslint-disable-next-line no-await-in-loop -- the second call has to find the first one's entry
            const fresh = await call(shard, path);

            // eslint-disable-next-line no-await-in-loop -- as above
            await expect(call(shard, path)).resolves.toStrictEqual(fresh);
        }
    });

    it("goes when a write drops the result", async () => {
        expect.assertions(2);

        const { shard } = createShard();
        let version = 1;

        shard.handlers.set("notes:list", () => [{ version }]);

        await call(shard, "notes:list");

        await expect(call(shard, "notes:list")).resolves.toMatchObject({ text: '{"result":[{"version":1}]}' });

        version = 2;
        await call(shard, "notes:write");
        await call(shard, "notes:list");

        await expect(call(shard, "notes:list")).resolves.toMatchObject({ text: '{"result":[{"version":2}]}' });
    });

    it("records a call whose result cannot be sent as failed, and only that", async () => {
        expect.assertions(2);

        const { shard, sql } = createShard();

        shard.handlers.set("notes:regexp", () => {
            return { pattern: /x/u };
        });

        // The second one finds the result in the cache.
        const responses = [await call(shard, "notes:regexp"), await call(shard, "notes:regexp")];

        shard.flushRequestLog();

        expect(responses.map(({ status, text }) => [status, text.includes("WIRE_ENCODE_FAILED")])).toStrictEqual([
            [500, true],
            [500, true],
        ]);
        expect(readRequestLog(sql).map((row) => row.outcome)).toStrictEqual(["error", "error"]);
    });

    it("counts a call as answered by the cache only when its own handler did not run", async () => {
        expect.assertions(2);

        const { shard, sql } = createShard();
        const entered = Promise.withResolvers<undefined>();
        const release = Promise.withResolvers<undefined>();

        shard.handlers.set("notes:list", () => []);
        shard.handlers.set("notes:slow", async () => {
            entered.resolve(undefined);
            await release.promise;

            return [];
        });

        await call(shard, "notes:list");

        const slow = call(shard, "notes:slow");

        await entered.promise;
        // Another call's hit, while the slow one is still running.
        await call(shard, "notes:list");
        release.resolve(undefined);
        await slow;
        shard.flushRequestLog();

        const rows = readRequestLog(sql);

        expect(rows.find((row) => row.functionPath === "notes:slow")?.cacheHit).toBe(false);
        expect(rows.filter((row) => row.functionPath === "notes:list").map((row) => row.cacheHit)).toStrictEqual([true, false]);
    });
});
