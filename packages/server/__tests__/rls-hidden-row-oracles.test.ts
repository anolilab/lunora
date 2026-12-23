/**
 * A row the read policy hides must not be confirmable through a write path: `patchIf`'s `applied`, a written foreign
 * key (hidden parent vs absent parent) and `related({ _id })` all answer a hidden row exactly as an absent one.
 */
import { DatabaseSync } from "node:sqlite";

import type { SqlExec } from "@lunora/shard-engine";
import { createShardCtxDb, runShardMigrations } from "@lunora/shard-engine";
import { v } from "@lunora/values";
import { describe, expect, it } from "vitest";

import { bindTableFacade } from "../src/facade";
import type { Middleware, Policy } from "../src/index";
import { definePolicy, initLunora, rls } from "../src/index";
import { defineSchema, defineTable } from "../src/schema";

interface TestContext {
    auth: { getIdentity: () => Promise<Record<string, unknown>>; userId: string };
    db: any;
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

const asUser = async <T>(writer: unknown, userId: string, policies: ReadonlyArray<Policy<TestContext>>, body: (db: any) => Promise<T>): Promise<T> =>
    lunora.mutation
        .use(rlsForTest(policies))
        .mutation(async ({ ctx }) => body((ctx as unknown as TestContext).db))
        .handler(
            {
                auth: {
                    getIdentity: async () => {
                        return { roles: [], userId };
                    },
                    userId,
                },
                db: writer,
            } satisfies TestContext,
            {},
        );

const outcome = async (promise: Promise<unknown>): Promise<string> =>
    promise.then(
        () => "ok",
        (error: unknown) => `${String((error as { code?: string }).code)}: ${(error as Error).message}`,
    );

const own = (table: string, on: "delete" | "insert" | "read" | "update"): Policy<TestContext> =>
    definePolicy<TestContext>({
        on,
        table,
        when: ({ auth, row }) => (on === "insert" ? row?.["ownerId"] === auth.userId : { ownerId: auth.userId }),
    });

const open = (table: string, on: "insert" | "update"): Policy<TestContext> => definePolicy<TestContext>({ on, table, when: () => true });

const setup = async (schema: ReturnType<typeof defineSchema>, seed: (writer: any) => Promise<void>): Promise<any> => {
    const sql = nodeSqlExec();

    runShardMigrations(sql, schema as never);

    const writer: any = createShardCtxDb({ clock: () => 1_700_000_000_000, schema: schema as never, sql });

    await seed(writer);

    return writer;
};

const explicit = { allowExplicitId: true };

describe("patchIf does not answer a where about a row the read policy hides", () => {
    const schema = defineSchema({ notes: defineTable({ ownerId: v.string(), secret: v.string() }) });
    // Anyone may update; only the owner reads.
    const policies = [own("notes", "read"), open("notes", "update")];

    const seed = async (writer: any): Promise<void> => {
        await writer.insert("notes", { _id: "n_bob", ownerId: "bob", secret: "s3cr3t" }, explicit);
        await writer.insert("notes", { _id: "n_alice", ownerId: "alice", secret: "mine" }, explicit);
    };

    const probe = async (writer: any, id: string, secret: string, patch: Record<string, unknown> = {}): Promise<unknown> =>
        asUser(writer, "alice", policies, async (db) => db.patchIf("notes", id, { patch, where: { secret } }));

    it("a correct and a wrong guess about a hidden row answer alike, and nothing is written", async () => {
        expect.assertions(3);

        const writer = await setup(schema, seed);
        const right = await probe(writer, "n_bob", "s3cr3t", { secret: "changed" });
        const wrong = await probe(writer, "n_bob", "nope", { secret: "changed" });

        expect(right).toStrictEqual({ applied: false, doc: null });
        expect(wrong).toStrictEqual(right);
        await expect(writer.get("notes", "n_bob")).resolves.toStrictEqual(expect.objectContaining({ secret: "s3cr3t" }));
    });

    it("answers a hidden row the way an absent id is answered", async () => {
        expect.assertions(1);

        const writer = await setup(schema, seed);

        await expect(probe(writer, "n_none", "s3cr3t", { secret: "changed" })).resolves.toStrictEqual(
            await probe(writer, "n_bob", "s3cr3t", { secret: "changed" }),
        );
    });

    it("control: a visible row reports applied for a match and not applied for a miss", async () => {
        expect.assertions(3);

        const writer = await setup(schema, seed);
        const hit = (await probe(writer, "n_alice", "mine", { secret: "changed" })) as { applied: boolean; doc: unknown };
        const miss = (await probe(writer, "n_alice", "nope")) as { applied: boolean };

        expect(hit.applied).toBe(true);
        expect(hit.doc).toStrictEqual(expect.objectContaining({ _id: "n_alice", secret: "changed" }));
        expect(miss.applied).toBe(false);
    });

    it("control: an unconditional patch of a hidden row still reports applied, without the row", async () => {
        expect.assertions(1);

        const writer = await setup(schema, seed);
        const result = await asUser(writer, "alice", policies, async (db) => db.patchIf("notes", "n_bob", { patch: { secret: "x" }, where: {} }));

        expect(result).toStrictEqual({ applied: true, attempts: 1, doc: null });
    });

    it("patchWhere and deleteWhere count only rows the read policy shows", async () => {
        expect.assertions(4);

        const writer = await setup(schema, seed);
        const all = [own("notes", "read"), open("notes", "update"), definePolicy<TestContext>({ on: "delete", table: "notes", when: () => true })];
        const patched = await asUser(writer, "alice", all, async (db) => db.patchWhere("notes", { patch: { secret: "x" }, where: { secret: "s3cr3t" } }));
        const deleted = await asUser(writer, "alice", all, async (db) => db.deleteWhere("notes", { secret: "s3cr3t" }));

        expect(patched).toStrictEqual(expect.objectContaining({ patched: 0 }));
        expect(deleted).toStrictEqual({ deleted: 0 });
        await expect(writer.get("notes", "n_bob")).resolves.toStrictEqual(expect.objectContaining({ secret: "s3cr3t" }));
        await expect(asUser(writer, "alice", all, async (db) => db.deleteWhere("notes", { secret: "mine" }))).resolves.toStrictEqual({ deleted: 1 });
    });
});

describe("a written foreign key to a parent the caller cannot read", () => {
    const schema = defineSchema({
        folders: defineTable({ ownerId: v.string() }),
        notes: defineTable({ folderId: v.id("folders"), ownerId: v.string() }).relations((r) => {
            return { folder: r.one("folders", { field: "folderId" }) };
        }),
    });
    const policies = [own("folders", "read"), own("notes", "read"), own("notes", "insert"), own("notes", "update")];
    const absent = "f_absent";

    const seed = async (writer: any): Promise<void> => {
        await writer.insert("folders", { _id: "f_bob", ownerId: "bob" }, explicit);
        await writer.insert("folders", { _id: "f_alice", ownerId: "alice" }, explicit);
        await writer.insert("notes", { _id: "n_alice", folderId: "f_alice", ownerId: "alice" }, explicit);
        await writer.insert("notes", { _id: "n_alice2", folderId: "f_alice", ownerId: "alice" }, explicit);
    };

    const writes: Record<string, (db: any, folderId: string) => Promise<unknown>> = {
        insert: async (db, folderId) => db.insert("notes", { folderId, ownerId: "alice" }),
        insertMany: async (db, folderId) => db.insertMany("notes", [{ folderId, ownerId: "alice" }]),
        patch: async (db, folderId) => db.patch("notes", "n_alice", { folderId }),
        patchMany: async (db, folderId) => db.patchMany("notes", [{ id: "n_alice", patch: { folderId } }]),
        patchWhere: async (db, folderId) => db.patchWhere("notes", { patch: { folderId }, where: { ownerId: "alice" } }),
        replace: async (db, folderId) => db.replace("notes", "n_alice", { folderId, ownerId: "alice" }),
        upsert: async (db, folderId) =>
            bindTableFacade(db, "notes").upsert({ create: { folderId, ownerId: "alice" }, target: "ownerId", update: { folderId } }),
    };

    describe.each(Object.entries(writes))("%s", (name, write) => {
        it(`${name}: a hidden parent is refused exactly like an absent one, and nothing is attached`, async () => {
            expect.assertions(3);

            const writer = await setup(schema, seed);
            const hidden = await outcome(asUser(writer, "alice", policies, async (db) => write(db, "f_bob")));
            const missing = await outcome(asUser(writer, "alice", policies, async (db) => write(db, absent)));

            expect(missing).toMatch(/^VALIDATION_ERROR/u);
            expect(hidden).toBe(missing.replace(absent, "f_bob"));
            await expect(writer.findMany("notes", { where: { folderId: "f_bob" } })).resolves.toStrictEqual(expect.objectContaining({ page: [] }));
        });

        it(`${name}: control, a parent the caller can read is accepted`, async () => {
            expect.assertions(1);

            const writer = await setup(schema, seed);

            await expect(outcome(asUser(writer, "alice", policies, async (db) => write(db, "f_alice")))).resolves.toBe("ok");
        });
    });

    it("control: patching other columns of a row whose parent the caller no longer reads is not refused", async () => {
        expect.assertions(1);

        const writer = await setup(schema, async (w) => {
            await seed(w);
            await w.insert("notes", { _id: "n_odd", folderId: "f_bob", ownerId: "alice" }, explicit);
        });

        await expect(outcome(asUser(writer, "alice", policies, async (db) => db.patch("notes", "n_odd", { ownerId: "alice" })))).resolves.toBe("ok");
    });

    it("control: replacing a row of a table with no policy of its own keeps an unchanged key to a parent the caller cannot read", async () => {
        expect.assertions(1);

        const writer = await setup(schema, async (w) => {
            await seed(w);
            await w.insert("notes", { _id: "n_odd", folderId: "f_bob", ownerId: "alice" }, explicit);
        });
        const readOnly = [own("folders", "read")];

        await expect(
            outcome(asUser(writer, "alice", readOnly, async (db) => db.replace("notes", "n_odd", { folderId: "f_bob", ownerId: "carol" }))),
        ).resolves.toBe("ok");
    });

    it("control: the raw writer without rls() still accepts any existing parent", async () => {
        expect.assertions(2);

        const writer = await setup(schema, seed);

        await expect(writer.insert("notes", { folderId: "f_bob", ownerId: "alice" })).resolves.toStrictEqual(expect.any(String));
        await expect(outcome(writer.insert("notes", { folderId: absent, ownerId: "alice" }))).resolves.toMatch(/^VALIDATION_ERROR/u);
    });

    it("control: a parent table with no read policy keeps the writer's own check", async () => {
        expect.assertions(1);

        const writer = await setup(schema, seed);
        const noFolderPolicy = [own("notes", "read"), own("notes", "insert")];

        await expect(outcome(asUser(writer, "alice", noFolderPolicy, async (db) => db.insert("notes", { folderId: "f_bob", ownerId: "alice" })))).resolves.toBe(
            "ok",
        );
    });
});

describe("a self-referencing foreign key next to a forged _id", () => {
    const schema = defineSchema({
        nodes: defineTable({ ownerId: v.string(), parentId: v.optional(v.id("nodes")) }).relations((r) => {
            return { parent: r.one("nodes", { field: "parentId" }) };
        }),
    });
    const policies = [own("nodes", "read"), own("nodes", "insert"), open("nodes", "update")];
    const absent = "n_absent";

    const seed = async (writer: any): Promise<void> => {
        await writer.insert("nodes", { _id: "n_bob", ownerId: "bob" }, explicit);
        await writer.insert("nodes", { _id: "n_alice", ownerId: "alice" }, explicit);
    };

    // The store mints the id (or keeps the row's own), so the `_id` in the document names no row being written.
    const writes: Record<string, (db: any, parentId: string) => Promise<unknown>> = {
        insert: async (db, parentId) => db.insert("nodes", { _id: parentId, ownerId: "alice", parentId }),
        insertMany: async (db, parentId) => db.insertMany("nodes", [{ _id: parentId, ownerId: "alice", parentId }]),
        "insert under a clientId": async (db, parentId) =>
            db.insert("nodes", { _id: parentId, ownerId: "alice", parentId }, { ...explicit, clientId: "0b6e8f0a-3f0e-4c52-9d55-0c1f6c1f7a10" }),
        patch: async (db, parentId) => db.patch("nodes", "n_alice", { _id: parentId, parentId }),
        patchMany: async (db, parentId) => db.patchMany("nodes", [{ id: "n_alice", patch: { _id: parentId, parentId } }]),
        replace: async (db, parentId) => db.replace("nodes", "n_alice", { _id: parentId, ownerId: "alice", parentId }),
    };

    it.each(Object.entries(writes))("%s: a hidden parent is refused exactly like an absent one, and nothing is attached", async (_name, write) => {
        expect.assertions(3);

        const writer = await setup(schema, seed);
        const hidden = await outcome(asUser(writer, "alice", policies, async (db) => write(db, "n_bob")));
        const missing = await outcome(asUser(writer, "alice", policies, async (db) => write(db, absent)));

        expect(missing).toMatch(/^VALIDATION_ERROR/u);
        expect(hidden).toBe(missing.replace(absent, "n_bob"));
        await expect(writer.findMany("nodes", { where: { parentId: "n_bob" } })).resolves.toStrictEqual(expect.objectContaining({ page: [] }));
    });

    it.each([
        ["patch", async (db: any) => db.patch("nodes", "n_alice", { parentId: "n_alice" })],
        ["replace", async (db: any) => db.replace("nodes", "n_alice", { ownerId: "alice", parentId: "n_alice" })],
        ["a trusted insert", async (db: any) => db.insert("nodes", { _id: "n_new", ownerId: "alice", parentId: "n_new" }, explicit)],
    ] as const)("control: %s may point a row at itself", async (_name, write) => {
        expect.assertions(1);

        const writer = await setup(schema, seed);

        await expect(outcome(asUser(writer, "alice", policies, write))).resolves.toBe("ok");
    });
});

describe("a write whose foreign keys the store does not check", () => {
    const schema = defineSchema({
        folders: defineTable({ ownerId: v.string() }),
        notes: defineTable({ folderId: v.id("folders"), ownerId: v.string() }).relations((r) => {
            return { folder: r.one("folders", { field: "folderId" }) };
        }),
    });
    const policies = [own("folders", "read"), own("notes", "read"), own("notes", "insert"), own("notes", "update")];
    const absent = "f_absent";

    const seed = async (writer: any): Promise<void> => {
        await writer.insert("folders", { _id: "f_bob", ownerId: "bob" }, explicit);
        await writer.insert("folders", { _id: "f_alice", ownerId: "alice" }, explicit);
        await writer.insert("notes", { _id: "n_alice", folderId: "f_alice", ownerId: "alice" }, explicit);
    };

    const writes: Record<string, (db: any, folderId: string) => Promise<unknown>> = {
        insertManyUnsafe: async (db, folderId) => db.insertManyUnsafe("notes", [{ folderId, ownerId: "alice" }]),
        "trusted insert": async (db, folderId) => db.insert("notes", { folderId, ownerId: "alice" }, explicit),
        "trusted replace": async (db, folderId) => db.replace("notes", "n_alice", { folderId, ownerId: "alice" }, explicit),
    };

    describe.each(Object.entries(writes))("%s", (name, write) => {
        it.each([
            ["with a policy of its own", policies],
            ["with no policy of its own", [own("folders", "read")]],
        ])(`${name}: a table %s refuses a hidden parent exactly like an absent one, and attaches nothing`, async (_label, active) => {
            expect.assertions(3);

            const writer = await setup(schema, seed);
            const hidden = await outcome(asUser(writer, "alice", active, async (db) => write(db, "f_bob")));
            const missing = await outcome(asUser(writer, "alice", active, async (db) => write(db, absent)));

            expect(missing).toMatch(/^VALIDATION_ERROR/u);
            expect(hidden).toBe(missing.replace(absent, "f_bob"));
            await expect(writer.findMany("notes", { where: { folderId: "f_bob" } })).resolves.toStrictEqual(expect.objectContaining({ page: [] }));
        });

        it(`${name}: control, a readable parent is accepted`, async () => {
            expect.assertions(1);

            const writer = await setup(schema, seed);

            await expect(outcome(asUser(writer, "alice", policies, async (db) => write(db, "f_alice")))).resolves.toBe("ok");
        });

        it(`${name}: control, a caller that reads every parent may write a dangling reference`, async () => {
            expect.assertions(1);

            const writer = await setup(schema, seed);
            const admin = [definePolicy<TestContext>({ on: "read", table: "folders", when: () => true }), open("notes", "insert"), open("notes", "update")];

            await expect(outcome(asUser(writer, "root", admin, async (db) => write(db, absent)))).resolves.toBe("ok");
        });
    });

    it("control: a trusted replace keeps an unchanged key to a parent the caller cannot read", async () => {
        expect.assertions(1);

        const writer = await setup(schema, async (w) => {
            await seed(w);
            await w.insert("notes", { _id: "n_odd", folderId: "f_bob", ownerId: "alice" }, explicit);
        });

        await expect(
            outcome(asUser(writer, "alice", policies, async (db) => db.replace("notes", "n_odd", { folderId: "f_bob", ownerId: "alice" }, explicit))),
        ).resolves.toBe("ok");
    });

    describe("a parent in the same batch", () => {
        const tree = defineSchema({
            nodes: defineTable({ ownerId: v.string(), parentId: v.optional(v.id("nodes")) }).relations((r) => {
                return { parent: r.one("nodes", { field: "parentId" }) };
            }),
        });
        const treePolicies = [own("nodes", "read"), own("nodes", "insert")];
        const importPair = async (writer: any, parentId: string, options?: { allowExplicitId: boolean }): Promise<string> =>
            outcome(
                asUser(writer, "alice", treePolicies, async (db) =>
                    db.insertManyUnsafe(
                        "nodes",
                        [
                            { ownerId: "alice", parentId },
                            { _id: parentId, ownerId: "alice" },
                        ],
                        options,
                    ),
                ),
            );
        const seedTree = async (writer: any): Promise<void> => writer.insert("nodes", { _id: "n_bob", ownerId: "bob" }, explicit);

        it("control: is accepted when the batch inserts it under an explicit id", async () => {
            expect.assertions(1);

            await expect(importPair(await setup(tree, seedTree), "n_new", explicit)).resolves.toBe("ok");
        });

        it("is refused when the store mints the ids, so the reference would dangle", async () => {
            expect.assertions(1);

            await expect(importPair(await setup(tree, seedTree), "n_new")).resolves.toMatch(/^VALIDATION_ERROR/u);
        });

        it("is refused when the explicit id is a hidden row", async () => {
            expect.assertions(1);

            await expect(importPair(await setup(tree, seedTree), "n_bob", explicit)).resolves.toMatch(/^VALIDATION_ERROR/u);
        });
    });
});

describe("related({ _id }) on a start row the caller cannot read", () => {
    const schema = defineSchema({
        notes: defineTable({ ownerId: v.string(), parentId: v.optional(v.id("notes")) }).relations((r) => {
            return { parent: r.one("notes", { field: "parentId" }) };
        }),
    });
    const policies = [own("notes", "read")];

    const seed = async (writer: any): Promise<void> => {
        await writer.insert("notes", { _id: "n_bob", ownerId: "bob" }, explicit);
        await writer.insert("notes", { _id: "n_alice", ownerId: "alice" }, explicit);
    };

    it("a hidden id answers what an absent id answers", async () => {
        expect.assertions(2);

        const writer = await setup(schema, seed);
        const absent = await outcome(asUser(writer, "alice", policies, async (db) => db.related({ _id: "n_none" })));
        const hidden = await outcome(asUser(writer, "alice", policies, async (db) => db.related({ _id: "n_bob" })));

        expect(absent).toMatch(/^BAD_REQUEST/u);
        expect(hidden.replace("n_bob", "n_none")).toBe(absent);
    });

    it("control: a readable start row resolves", async () => {
        expect.assertions(1);

        const writer = await setup(schema, seed);

        await expect(outcome(asUser(writer, "alice", policies, async (db) => db.related({ _id: "n_alice" })))).resolves.toBe("ok");
    });
});
