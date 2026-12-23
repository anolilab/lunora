/**
 * A patch of `null` on an optional column removes the field. The update gate previews the row before the store checks
 * it, so both must see the field absent. Runs over the real writer, whose published columns the gate reads.
 */
import { DatabaseSync } from "node:sqlite";

import type { SqlExec } from "@lunora/shard-engine";
import { describe, expect, it } from "vitest";

import { createInProcessRuntime, resolveInProcessIdentity } from "../src/in-process";
import { definePolicy, defineSchema, defineTable, initLunora, rls, v } from "../src/index";

interface TestContext {
    auth: { userId: null | string };
    db: unknown;
}

const lunora = initLunora.dataModel<Record<string, never>>().create();

const createSql = (): SqlExec => {
    const database = new DatabaseSync(":memory:");

    return {
        exec: <Row>(query: string, ...bindings: unknown[]) => {
            const rows = database.prepare(query).all(...(bindings as never[])) as Row[];

            return { one: () => rows[0] as Row, [Symbol.iterator]: () => rows[Symbol.iterator](), toArray: () => rows };
        },
    };
};

describe("rls update gate — a patch that removes a field", () => {
    it("judges the row without the field, as the store writes it", async () => {
        expect.assertions(3);

        const schema = defineSchema({ tickets: defineTable({ claimedBy: v.optional(v.string()), title: v.string() }) }).rls("required");
        const { database: db } = createInProcessRuntime(schema, { sql: createSql() }).createWriters(resolveInProcessIdentity(null));
        const always = (on: "insert" | "read") => definePolicy<TestContext>({ on, table: "tickets", when: () => true });
        const policies = [
            always("insert"),
            always("read"),
            definePolicy<TestContext>({
                on: "update",
                table: "tickets",
                when: ({ auth, row }) => row?.["claimedBy"] === auth.userId || row?.["claimedBy"] === undefined,
            }),
        ];
        const run = async <R>(userId: string, body: (writer: any) => Promise<R>): Promise<R> =>
            lunora.mutation
                .use((rls as any)(policies))
                .mutation(async ({ ctx }) => body((ctx as any).db))
                .handler({ auth: { userId }, db }, {});

        const id = await run("u1", async (writer) => writer.insert("tickets", { claimedBy: "u1", title: "a" }));
        const release = async (writer: any) => writer.patch("tickets", id, { claimedBy: null });

        await expect(run("u2", release)).rejects.toMatchObject({ code: "FORBIDDEN" });
        await expect(run("u1", release)).resolves.toBeUndefined();
        await expect(run("u1", async (writer) => Object.hasOwn(await writer.get("tickets", id), "claimedBy"))).resolves.toBe(false);
    });
});
