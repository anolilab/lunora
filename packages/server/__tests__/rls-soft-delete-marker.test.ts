import { DatabaseSync } from "node:sqlite";

import type { SqlExec } from "@lunora/shard-engine";
import { v } from "@lunora/values";
import { beforeEach, describe, expect, it } from "vitest";

import type { FacadeEntry, FacadeWriterLike } from "../src/facade";
import { bindTableFacade } from "../src/facade";
import { createInProcessRuntime, resolveInProcessIdentity } from "../src/in-process";
import type { Middleware, Policy } from "../src/index";
import { definePolicy, forbid, initLunora, rls } from "../src/index";
import { defineSchema, defineTable } from "../src/schema";

/**
 * The `.softDelete()` marker is engine-owned: a patch, replace or insert that names it is refused whatever the update
 * policy says, so a soft delete cannot be done under the update gate while `delete()` is denied. `delete()` and
 * `restore()` stay the way to change it, each under its own policy.
 */
const schema = defineSchema({
    posts: defineTable({ ownerId: v.string(), title: v.string() }).softDelete(),
});

interface TestContext {
    auth: { getIdentity: () => Promise<Record<string, unknown>>; userId: string };
    db: FacadeWriterLike;
}

const lunora = initLunora.dataModel<Record<string, never>>().create();

const rlsForTest = (policies: ReadonlyArray<Policy<TestContext>>): Middleware<any, any> =>
    (rls as unknown as (p: ReadonlyArray<Policy<TestContext>>) => Middleware<any, any>)(policies);

const nodeSqlExec = (): SqlExec => {
    const database = new DatabaseSync(":memory:");

    return {
        exec: <Row>(query: string, ...params: unknown[]) => {
            const rows = database.prepare(query).all(...(params as never[])) as Row[];

            return { one: () => rows[0] as Row, [Symbol.iterator]: () => rows[Symbol.iterator](), toArray: () => rows };
        },
    };
};

let runtime: ReturnType<typeof createInProcessRuntime>;
let raw: FacadeWriterLike;
let post: string;

/** One column of a stored row, read around the policies; `undefined` when there is no such row. */
const fieldOf = async (table: string, id: string, field: string): Promise<unknown> => {
    const row = (await raw.get(table, id)) as Record<string, unknown> | null;

    return row?.[field];
};

const asMutation = async <Result>(
    policies: Policy<TestContext>[],
    body: (db: Record<string, any> & Record<string, FacadeEntry>) => Promise<Result>,
): Promise<Result> =>
    runtime.runInTransaction(async () =>
        lunora.mutation
            .use(rlsForTest(policies))
            .mutation(async ({ ctx }) => body(ctx.db as unknown as Record<string, FacadeEntry>))
            .handler(
                {
                    auth: {
                        getIdentity: async () => {
                            return { roles: [], userId: "alice" };
                        },
                        userId: "alice",
                    },
                    db: raw,
                },
                {},
            ),
    );

const readAll = definePolicy<TestContext>({ on: "read", table: "posts", when: () => true });
const insertAll = definePolicy<TestContext>({ on: "insert", table: "posts", when: () => true });
const updateAll = definePolicy<TestContext>({ on: "update", table: "posts", when: () => true });
// Nobody may delete: no delete policy grants it, and this forbid says so outright.
const keepPosts = forbid<TestContext>({ on: "delete", table: "posts", when: () => true });
const policies = [readAll, insertAll, updateAll, keepPosts];

const refused = { code: "BAD_REQUEST" };

describe("rls(): the soft-delete marker", () => {
    beforeEach(async () => {
        runtime = createInProcessRuntime(schema, { sql: nodeSqlExec() });
        raw = runtime.createWriters(resolveInProcessIdentity(null)).rawDatabase as unknown as FacadeWriterLike;
        post = (await bindTableFacade(raw, "posts").insert({ ownerId: "alice", title: "a" })) as string;
    });

    it("control: delete() is FORBIDDEN, and a patch of another column goes through", async () => {
        expect.assertions(3);

        await expect(asMutation(policies, async (db) => db["posts"]!.delete(post))).rejects.toMatchObject({ code: "FORBIDDEN" });

        await asMutation(policies, async (db) => db["posts"]!.patch(post, { title: "edited" }));

        await expect(fieldOf("posts", post, "title")).resolves.toBe("edited");
        await expect(fieldOf("posts", post, "deletedAt")).resolves.toBeUndefined();
    });

    it("refuses every caller write that names the marker, though the update policy allows it", async () => {
        expect.assertions(11);

        await expect(asMutation(policies, async (db) => db["posts"]!.patch(post, { deletedAt: 1 }))).rejects.toMatchObject(refused);
        await expect(asMutation(policies, async (db) => db.patchMany("posts", [{ id: post, patch: { deletedAt: 1 } }]))).rejects.toMatchObject(refused);
        await expect(
            asMutation(policies, async (db) => db.patchWhere("posts", { patch: { deletedAt: 1 }, where: { ownerId: "alice" } })),
        ).rejects.toMatchObject(refused);
        await expect(
            asMutation(policies, async (db) => db.patchWhere("posts", { patch: { deletedAt: 1 }, where: { ownerId: "nobody" } })),
        ).rejects.toMatchObject(refused);
        await expect(asMutation(policies, async (db) => db.insertMany("posts", [{ deletedAt: 1, ownerId: "alice", title: "c" }]))).rejects.toMatchObject(
            refused,
        );
        await expect(
            asMutation(policies, async (db) => db.patchIf("posts", post, { patch: { deletedAt: 1 }, where: { ownerId: "alice" } })),
        ).rejects.toMatchObject(refused);
        await expect(asMutation(policies, async (db) => db["posts"]!.replace(post, { deletedAt: 1, ownerId: "alice", title: "a" }))).rejects.toMatchObject(
            refused,
        );
        await expect(asMutation(policies, async (db) => db["posts"]!.insert({ deletedAt: 1, ownerId: "alice", title: "b" }))).rejects.toMatchObject(refused);
        await expect(
            asMutation(policies, async (db) => db["posts"]!.upsert({ create: { ownerId: "alice", title: "a" }, target: "title", update: { deletedAt: 1 } })),
        ).rejects.toMatchObject(refused);
        await expect(
            asMutation(policies, async (db) =>
                db["posts"]!.upsert({ create: { deletedAt: 1, ownerId: "alice", title: "new" }, target: "title", update: { ownerId: "alice" } }),
            ),
        ).rejects.toMatchObject(refused);

        await expect(fieldOf("posts", post, "deletedAt")).resolves.toBeUndefined();
    });

    it("control: restore() and a delete the policy allows still work, and a tombstone stays hidden from reads", async () => {
        expect.assertions(4);

        const allowDelete = definePolicy<TestContext>({ on: "delete", table: "posts", when: () => true });
        const open = [readAll, insertAll, updateAll, allowDelete];

        await asMutation(open, async (db) => db["posts"]!.delete(post));

        await expect(fieldOf("posts", post, "deletedAt")).resolves.toBeTypeOf("number");
        await expect(asMutation(open, async (db) => db["posts"]!.findMany())).resolves.toMatchObject({ page: [] });

        await asMutation(open, async (db) => db["posts"]!.restore(post));

        await expect(fieldOf("posts", post, "deletedAt")).resolves.toBeNull();
        await expect(asMutation(open, async (db) => db["posts"]!.findMany())).resolves.toMatchObject({ page: [{ _id: post }] });
    });

    it("allows a write that repeats the stored marker, and refuses one that would change it", async () => {
        expect.assertions(7);

        const allowDelete = definePolicy<TestContext>({ on: "delete", table: "posts", when: () => true });
        const open = [readAll, insertAll, updateAll, allowDelete];

        // On a live row null is the stored value: a no-op, and a whole read-back document replaces.
        await asMutation(open, async (db) => db["posts"]!.patch(post, { deletedAt: null, title: "b" }));
        await asMutation(open, async (db) => db["posts"]!.insert({ deletedAt: null, ownerId: "alice", title: "fresh" }));

        await expect(asMutation(open, async (db) => db["posts"]!.patch(post, { deletedAt: 5 }))).rejects.toMatchObject(refused);

        await asMutation(open, async (db) => db["posts"]!.delete(post));

        // A tombstone cannot be cleared through patch, only through restore().
        await expect(asMutation(open, async (db) => db["posts"]!.patch(post, { deletedAt: null }))).rejects.toMatchObject(refused);
        await expect(fieldOf("posts", post, "deletedAt")).resolves.toBeTypeOf("number");

        await asMutation(open, async (db) => db["posts"]!.restore(post));

        const restored = (await raw.get("posts", post)) as Record<string, unknown>;

        await asMutation(open, async (db) => db["posts"]!.replace(post, { deletedAt: restored["deletedAt"], ownerId: "alice", title: "c" }));

        await expect(fieldOf("posts", post, "title")).resolves.toBe("c");
        await expect(fieldOf("posts", post, "deletedAt")).resolves.toBeNull();
        await expect(asMutation(open, async (db) => db["posts"]!.findMany())).resolves.toMatchObject({
            page: expect.arrayContaining([expect.objectContaining({ title: "c" })]),
        });
        await expect(asMutation(open, async (db) => db["posts"]!.findMany())).resolves.toMatchObject({
            page: expect.arrayContaining([expect.objectContaining({ title: "fresh" })]),
        });
    });
});
