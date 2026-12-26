/**
 * A `defineMigration` on a `.global()` table, run by the emitted shard over the database that holds the rows: the drift
 * gate accepts such a migration as covering a breaking change, so it has to be able to rewrite them.
 */
import { DatabaseSync } from "node:sqlite";

import { createD1CtxDb } from "@lunora/d1";
import { beforeEach, describe, expect, it } from "vitest";

import { createShardDO } from "./fixtures/multi-database/lunora/_generated/shard";
import schema from "./fixtures/multi-database/lunora/schema";

interface Shard {
    fetch: (request: Request) => Promise<Response>;
}

type Row = Record<string, unknown>;
type Database = ReturnType<typeof createD1CtxDb>;

const ADMIN_TOKEN = "s3cret-admin";

const createState = (): unknown => {
    const database = new DatabaseSync(":memory:");
    const run = (query: string, ...parameters: unknown[]): unknown => {
        const rows = database.prepare(query).all(...(parameters as never[])) as unknown[];

        return { one: () => rows[0], toArray: () => rows, [Symbol.iterator]: () => rows[Symbol.iterator]() };
    };

    return {
        acceptWebSocket: () => undefined,
        getWebSockets: () => [],
        id: { name: "__root__" },
        storage: { setAlarm: () => Promise.resolve(), sql: { exec: run }, transaction: async <R>(closure: () => Promise<R>): Promise<R> => closure() },
    };
};

const createStore = (database: string): Database => {
    const sqlite = new DatabaseSync(":memory:");
    const all = (query: string, parameters: ReadonlyArray<unknown>): Row[] => sqlite.prepare(query).all(...(parameters as never[]));

    return createD1CtxDb({
        database,
        exec: {
            all: (query, parameters) => Promise.resolve(all(query, parameters)),
            run: (query, parameters) => {
                all(query, parameters);

                return Promise.resolve();
            },
        },
        schema: schema as never,
    });
};

let primary: Database;
let audit: Database;
let shard: Shard;

const migrate = async (args: Row): Promise<{ body: Row; status: number }> => {
    const response = await shard.fetch(
        new Request("https://shard.internal/rpc", {
            body: JSON.stringify({ args, functionPath: "__lunora_admin__:runMigration" }),
            headers: { authorization: `Bearer ${ADMIN_TOKEN}`, "content-type": "application/json" },
            method: "POST",
        }),
    );

    return { body: (await response.json()) as Row, status: response.status };
};

describe("emitted shard — a data migration on a .global() table", () => {
    beforeEach(() => {
        primary = createStore("default");
        audit = createStore("audit");

        const ShardClass = createShardDO({ d1: () => primary, d1Databases: { audit: () => audit } }) as unknown as new (state: never, env: never) => Shard;

        shard = new ShardClass(createState() as never, { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN } as never);
    });

    it("rewrites the rows in the default database, and only once", async () => {
        expect.assertions(3);

        await primary.insert("boards", { name: "roadmap", ownerId: "u1" });

        await expect(migrate({ id: "shout-boards", table: "boards" })).resolves.toMatchObject({
            body: { result: { changed: 1, processed: 1, status: "completed" } },
        });
        await expect(primary.findMany("boards", {})).resolves.toMatchObject({ page: [{ name: "ROADMAP", ownerId: "u1" }] });

        await primary.insert("boards", { name: "late", ownerId: "u1" });

        // Finished, so a second run is a no-op.
        await expect(migrate({ id: "shout-boards", table: "boards" })).resolves.toMatchObject({ body: { result: { changed: 1, processed: 1 } } });
    });

    it("rewrites a named database's table in that database", async () => {
        expect.assertions(2);

        await audit.insert("audit_log", { action: "opened", boardId: "b1" });

        await expect(migrate({ id: "tag-audit", table: "audit_log" })).resolves.toMatchObject({ body: { result: { changed: 1, status: "completed" } } });
        await expect(audit.findMany("audit_log", {})).resolves.toMatchObject({ page: [{ action: "migrated:opened" }] });
    });

    it("stops after a bounded number of rows and goes on from there when asked again", async () => {
        expect.assertions(3);

        for (let index = 0; index < 160; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- one SQLite handle
            await primary.insert("boards", { name: `board ${String(index)}`, ownerId: "u1" });
        }

        await expect(migrate({ id: "shout-boards", table: "boards" })).resolves.toMatchObject({ body: { result: { processed: 150, status: "in_progress" } } });
        await expect(migrate({ id: "shout-boards", table: "boards" })).resolves.toMatchObject({ body: { result: { processed: 160, status: "completed" } } });

        const { page } = (await primary.findMany("boards", { limit: 200 })) as { page: Row[] };

        expect(page.filter((row) => String(row["name"]).startsWith("BOARD "))).toHaveLength(160);
    });

    it("refuses a run started on one shard by hand, which would rewrite every row again", async () => {
        expect.assertions(2);

        await primary.insert("boards", { name: "roadmap", ownerId: "u1" });

        const { status } = await migrate({ id: "shout-boards" });

        expect(status).toBe(400);
        await expect(primary.findMany("boards", {})).resolves.toMatchObject({ page: [{ name: "roadmap" }] });
    });
});
