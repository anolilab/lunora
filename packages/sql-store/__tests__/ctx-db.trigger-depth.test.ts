/** The trigger recursion guard of a `.global()` writer counts how deep a chain is, not how many rows trigger at once. */
import type { SchemaLike, TriggerContextLike, ValidatorLike } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createSqlCtxDb } from "../src/ctx-db";
import { createSqliteHarness, makeSqliteDialect } from "./_helpers/sqlite";

const text = { _meta: { column: { notNull: true } }, kind: "string" } as ValidatorLike;

/** A `posts` insert writes to `target`, which is `posts` itself for a trigger that never stops. */
const schemaWriting = (target: "log" | "posts"): SchemaLike =>
    ({
        tables: {
            log: { indexes: [], shape: { title: text }, shardMode: { kind: "global" } },
            posts: {
                indexes: [],
                shape: { title: text },
                shardMode: { kind: "global" },
                triggerMap: {
                    record: {
                        handler: async (context: TriggerContextLike) => {
                            await context.db.insert(target, { title: "written by the trigger" });
                        },
                        op: "insert",
                        timing: "after",
                    },
                },
            },
        },
    }) as never;

let harness: ReturnType<typeof createSqliteHarness>;

describe("trigger recursion guard on a .global() table", () => {
    beforeEach(() => {
        harness = createSqliteHarness();
    });

    afterEach(() => {
        harness.close();
    });

    it("lets more rows than the depth limit trigger in one Promise.all", async () => {
        expect.assertions(1);

        const database = createSqlCtxDb({ dialect: makeSqliteDialect(), exec: harness.exec, schema: schemaWriting("log") });

        await Promise.all(Array.from({ length: 60 }, async () => database.insert("posts", { title: "hi" })));

        await expect(database.count("log")).resolves.toBe(60);
    });

    it("still stops a trigger that fires itself", async () => {
        expect.assertions(1);

        const database = createSqlCtxDb({ dialect: makeSqliteDialect(), exec: harness.exec, schema: schemaWriting("posts") });

        await expect(database.insert("posts", { title: "hi" })).rejects.toThrow(/trigger recursion exceeded 50 levels/u);
    });
});
