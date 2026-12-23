/**
 * The vector sync record as the EMITTED shard wires it: the generated `buildCtx`
 * and `adminWriter` have to hand the writer both halves (the record and the sync),
 * and the generated `vectorSyncTarget` is what the alarm retries through. The
 * behaviour itself is covered in `@lunora/do`; this proves a generated app has it.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SchemaIR } from "../src/ir";
import { makeGeneratedShard, transactionalHost } from "./_helpers/generated-composition";

const NOW = 1_700_000_000_000;
const HOUR_MS = 3_600_000;

const vectorIndexes = [{ field: "body", name: "posts_body", table: "posts" }];
const schemaIr: SchemaIR = {
    tables: [
        {
            indexes: [],
            name: "posts",
            rankIndexes: [],
            relations: [],
            searchIndexes: [],
            shape: { body: { kind: "string" } },
            shardMode: "root",
            vectorIndexes,
        },
    ],
    vectorIndexes,
};
const schemaSource = `export default { vectorIndexes: {}, tables: { posts: {
    indexes: [], shape: { body: { kind: "string" } },
    vectorIndexes: [{ dimensions: 1, embed: async () => [1], field: "body", name: "posts_body" }],
} } };`;

interface AdminWriter {
    delete: (table: string, id: string) => Promise<void>;
    insert: (table: string, row: Record<string, unknown>) => Promise<string>;
}

interface Probe {
    adminWriter: (headroom?: undefined, auth?: undefined, options?: { vectorSync?: false }) => AdminWriter;
    alarm: () => Promise<void>;
    handleRpc: (path: string, args: Record<string, unknown>) => Promise<unknown>;
}

describe("generated shard vector sync", () => {
    let root: string;
    let database: DatabaseSync;
    let reachable: boolean;
    let stored: Set<string>;
    let shard: Probe;

    const records = (): unknown[] => database.prepare("SELECT row_id, attempts FROM __lunora_vector_sync").all();

    beforeEach(async () => {
        vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
        root = mkdtempSync(join(tmpdir(), "lunora-vector-sync-"));
        database = new DatabaseSync(":memory:");
        reachable = true;
        stored = new Set();
        mkdirSync(join(root, "lunora"));
        writeFileSync(
            join(root, "lunora", "action.ts"),
            'export const run = { args: {}, kind: "action", handler: async (ctx) => ctx.db.insert("posts", { body: "from an action" }) };',
        );
        writeFileSync(
            join(root, "lunora", "cold.ts"),
            'export const write = { args: {}, kind: "mutation", handler: async (ctx) => ctx.db.insert("posts", { body: "from a mutation" }) };',
        );
        writeFileSync(join(root, "lunora", "blocker.ts"), 'export const block = { args: {}, kind: "mutation", handler: () => undefined };');

        const call = <T>(result: T): T => {
            if (!reachable) {
                throw new Error("vectorize unreachable");
            }

            return result;
        };
        const index = {
            deleteByIds: async (ids: string[]) => {
                call(undefined);

                for (const id of ids) {
                    stored.delete(id);
                }

                return { mutationId: "delete" };
            },
            describe: async () => {
                return { dimensions: 1, vectorCount: stored.size };
            },
            getByIds: async () => call([]),
            query: async () => call({ count: 0, matches: [] }),
            upsert: async (vectors: { id: string }[]) => {
                call(undefined);

                for (const { id } of vectors) {
                    stored.add(id);
                }

                return { mutationId: "upsert" };
            },
        };
        const Shard = await makeGeneratedShard(
            root,
            false,
            {
                vectors: () => {
                    return { posts_body: index };
                },
            },
            "action",
            "mutation",
            schemaSource,
            schemaIr,
        );

        shard = new Shard(transactionalHost(database).state, {}) as unknown as Probe;
    });

    afterEach(() => {
        vi.useRealTimers();
        database.close();
        rmSync(root, { force: true, recursive: true });
    });

    it.each(["cold:write", "action:run"])("records a failed sync of %s and retries it from the alarm", async (path) => {
        expect.assertions(4);

        reachable = false;

        const id = await shard.handleRpc(path, {});

        expect(records()).toEqual([{ attempts: 1, row_id: id }]);
        expect(stored.size).toBe(0);

        reachable = true;
        vi.setSystemTime(NOW + HOUR_MS);
        await shard.alarm();

        expect(stored).toStrictEqual(new Set([id]));
        expect(records()).toEqual([]);
    });

    it("covers an admin write and its delete, and leaves out a writer that opted out of vector sync", async () => {
        expect.assertions(4);

        await shard.handleRpc("cold:write", {});

        const id = await shard.adminWriter().insert("posts", { body: "from Studio" });

        expect(stored.has(id)).toBe(true);

        reachable = false;
        await shard.adminWriter().delete("posts", id);

        expect(records()).toEqual([{ attempts: 1, row_id: id }]);

        await shard.adminWriter(undefined, undefined, { vectorSync: false }).insert("posts", { body: "replayed" });

        expect(records()).toHaveLength(1);

        reachable = true;
        vi.setSystemTime(NOW + HOUR_MS);
        await shard.alarm();

        expect([stored.has(id), records()]).toEqual([false, []]);
    });
});
