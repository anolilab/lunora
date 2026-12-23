/**
 * The emitted shard of an app whose schema names two D1 databases, driven end to end over two `node:sqlite` stores:
 * each `.global()` table is provisioned in, written to and read from its own database only, and the named database is
 * handed a request that pins its reads to the primary and carries no bookmark callbacks of the default one.
 */
import { DatabaseSync } from "node:sqlite";

import { createD1CtxDb } from "@lunora/d1";
import { describe, expect, it } from "vitest";

import { createShardDO } from "./fixtures/multi-database/lunora/_generated/shard";
import schema from "./fixtures/multi-database/lunora/schema";

interface Shard {
    fetch: (request: Request) => Promise<Response>;
}

interface GlobalRequest {
    bookmark?: string;
    cdc?: boolean;
    onBookmark?: (bookmark: string | undefined) => void;
    onWrite?: (table: string, settledLate?: boolean) => void;
    shardKey?: string;
}

const OWNER = "owner-1";

/** A Durable Object's own storage: one `node:sqlite` database per instance. */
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
        storage: {
            setAlarm: () => Promise.resolve(),
            sql: { exec: run },
            transaction: async <R>(closure: () => Promise<R>): Promise<R> => {
                run("BEGIN");

                try {
                    const result = await closure();

                    run("COMMIT");

                    return result;
                } catch (error) {
                    run("ROLLBACK");

                    throw error;
                }
            },
        },
    };
};

/** One D1 store: the exec a writer runs over, and a way to list the tables it holds. */
const createStore = (): {
    exec: {
        all: (query: string, parameters: ReadonlyArray<unknown>) => Promise<Record<string, unknown>[]>;
        run: (query: string, parameters: ReadonlyArray<unknown>) => Promise<void>;
    };
    tables: () => string[];
} => {
    const database = new DatabaseSync(":memory:");
    const all = (query: string, parameters: ReadonlyArray<unknown>): Record<string, unknown>[] => database.prepare(query).all(...(parameters as never[]));

    return {
        exec: {
            all: (query, parameters) => Promise.resolve(all(query, parameters)),
            run: (query, parameters) => {
                all(query, parameters);

                return Promise.resolve();
            },
        },
        tables: () =>
            all(
                String.raw`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\_\_%' ESCAPE '\' AND name NOT LIKE 'sqlite\_%' ESCAPE '\' ORDER BY name`,
                [],
            ).map((row) => String(row["name"])),
    };
};

const setup = (): {
    audit: ReturnType<typeof createStore>;
    auditRequests: GlobalRequest[];
    defaultRequests: GlobalRequest[];
    primary: ReturnType<typeof createStore>;
    shard: Shard;
} => {
    const primary = createStore();
    const audit = createStore();
    const defaultRequests: GlobalRequest[] = [];
    const auditRequests: GlobalRequest[] = [];
    const ShardClass = createShardDO({
        d1: ((_env: unknown, request: GlobalRequest) => {
            defaultRequests.push(request);

            return createD1CtxDb({ cdc: request.cdc ?? false, exec: primary.exec, schema: schema as never });
        }) as never,
        d1Databases: {
            audit: ((_env: unknown, request: GlobalRequest) => {
                auditRequests.push(request);

                return createD1CtxDb({ cdc: request.cdc ?? false, database: "audit", exec: audit.exec, schema: schema as never });
            }) as never,
        },
    }) as unknown as new (state: never, env: never) => Shard;

    return { audit, auditRequests, defaultRequests, primary, shard: new ShardClass(createState() as never, {} as never) };
};

const call = async (shard: Shard, functionPath: string, args: Record<string, unknown>): Promise<unknown> => {
    const response = await shard.fetch(
        new Request("https://shard.internal/rpc", {
            body: JSON.stringify({ args, functionPath }),
            headers: { "content-type": "application/json", "x-lunora-userid": OWNER },
            method: "POST",
        }),
    );

    if (!response.ok) {
        throw new Error(`${functionPath} failed: ${await response.text()}`);
    }

    return ((await response.json()) as { result?: unknown }).result;
};

describe("emitted shard — a schema that names two global databases", () => {
    it("writes a named database's table to that database and provisions nothing else there", async () => {
        expect.assertions(2);

        const { audit, primary, shard } = setup();

        await call(shard, "notes:add", { body: "hello", boardId: "b1" });

        expect(audit.tables()).toStrictEqual(["audit_log"]);
        expect(primary.tables()).toStrictEqual([]);
    });

    it("writes the default database's table to the default database and provisions nothing else there", async () => {
        expect.assertions(2);

        const { audit, primary, shard } = setup();

        await call(shard, "notes:createBoard", { name: "board" });

        expect(primary.tables()).toStrictEqual(["boards"]);
        expect(audit.tables()).toStrictEqual([]);
    });

    it("hands the named database a primary-pinned request with no bookmark callbacks and no changelog, and never lends it the default one's", async () => {
        expect.assertions(4);

        const { auditRequests, defaultRequests, shard } = setup();

        await call(shard, "notes:add", { body: "hello", boardId: "b1" });
        await call(shard, "notes:createBoard", { name: "board" });

        expect(auditRequests.length).toBeGreaterThan(0);
        expect(auditRequests.every((request) => request.bookmark === "first-primary" && request.onBookmark === undefined && request.cdc === false)).toBe(true);
        expect(defaultRequests.length).toBeGreaterThan(0);
        expect(defaultRequests.every((request) => request.bookmark !== "first-primary" && request.onBookmark !== undefined)).toBe(true);
    });

    it("tells every global writer which shard writes, so a job its triggers schedule belongs to that shard", async () => {
        expect.assertions(2);

        const { auditRequests, defaultRequests, shard } = setup();

        await call(shard, "notes:add", { body: "hello", boardId: "b1" });
        await call(shard, "notes:createBoard", { name: "board" });

        expect(new Set(defaultRequests.map((request) => request.shardKey))).toStrictEqual(new Set(["shard-a"]));
        expect(new Set(auditRequests.map((request) => request.shardKey))).toStrictEqual(new Set(["shard-a"]));
    });
});
