import { DatabaseSync } from "node:sqlite";

import type { SqlExec } from "@lunora/shard-engine";
import { v } from "@lunora/values";
import { beforeEach, describe, expect, it } from "vitest";

import type { FacadeEntry, FacadeWriterLike } from "../src/facade";
import { bindTableFacade } from "../src/facade";
import { createInProcessRuntime, resolveInProcessIdentity } from "../src/in-process";
import type { Middleware, Policy } from "../src/index";
import { definePolicy, explainAccess, forbid, initLunora, mask, rls } from "../src/index";
import { defineSchema, defineTable } from "../src/schema";

/**
 * A forbid read through the real shard engine on `node:sqlite`: `findMany` runs its `NOT predicate` in
 * SQL, while the fluent `query()` reader and the write gate check it row by row. All three must refuse the
 * same rows, or a row a read hides is served by the other reader or written anyway.
 */
const schema = defineSchema({ docs: defineTable({ name: v.string() }) });

interface TestContext {
    auth: { getIdentity: () => Promise<Record<string, unknown>>; userId: string };
    db: FacadeWriterLike;
}

interface FluentReader {
    query: (table: string) => { collect: () => Promise<Record<string, unknown>[]> };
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
let ids: { admin: string; plain: string };

const contextFor = (): TestContext => {
    return {
        auth: {
            getIdentity: async () => {
                return { roles: [], userId: "u1" };
            },
            userId: "u1",
        },
        db: raw,
    };
};

const asQuery = async <Result>(policies: Policy<TestContext>[], body: (db: FluentReader & Record<string, FacadeEntry>) => Promise<Result>): Promise<Result> =>
    lunora.query
        .use(rlsForTest(policies))
        .query(async ({ ctx }) => body(ctx.db as unknown as FluentReader & Record<string, FacadeEntry>))
        .handler(contextFor(), {});

const asMutation = async <Result>(policies: Policy<TestContext>[], body: (db: Record<string, FacadeEntry>) => Promise<Result>): Promise<Result> =>
    runtime.runInTransaction(async () =>
        lunora.mutation
            .use(rlsForTest(policies))
            .mutation(async ({ ctx }) => body(ctx.db as unknown as Record<string, FacadeEntry>))
            .handler(contextFor(), {}),
    );

const names = (rows: ReadonlyArray<Record<string, unknown>>): string[] =>
    rows.map((row) => String(row["name"])).toSorted((left, right) => left.localeCompare(right));

/** What findMany's SQL and the fluent query() reader each return under `policies`. */
const readBoth = async (policies: Policy<TestContext>[]): Promise<{ fluent: string[]; sql: string[] }> =>
    asQuery(policies, async (db) => {
        const { page } = (await db["docs"]!.findMany()) as { page: Record<string, unknown>[] };

        return { fluent: names(await db.query("docs").collect()), sql: names(page) };
    });

const readAll = definePolicy<TestContext>({ on: "read", table: "docs", when: () => true });
const updateAll = definePolicy<TestContext>({ on: "update", table: "docs", when: () => true });
const forbidOn =
    (where: Record<string, unknown>) =>
    (on: "read" | "update"): Policy<TestContext> =>
        forbid<TestContext>({
            on,
            table: "docs",
            when: () => where,
        });
const noAdmin = (on: "read" | "update"): Policy<TestContext> =>
    forbid<TestContext>({
        on,
        table: "docs",
        when: () => {
            return { name: { contains: "admin" } };
        },
    });

describe("forbid through the shard engine", () => {
    beforeEach(async () => {
        runtime = createInProcessRuntime(schema, { sql: nodeSqlExec() });
        raw = runtime.createWriters(resolveInProcessIdentity(null)).rawDatabase as unknown as FacadeWriterLike;
        ids = {
            admin: (await bindTableFacade(raw, "docs").insert({ name: "ADMIN panel" })) as string,
            plain: (await bindTableFacade(raw, "docs").insert({ name: "plain" })) as string,
        };
    });

    it("hides a row a case-folded contains forbids from findMany and from the fluent query() reader alike", async () => {
        expect.assertions(2);

        const read = await readBoth([readAll, noAdmin("read")]);

        expect(read.sql).toStrictEqual(["plain"]);
        expect(read.fluent).toStrictEqual(["plain"]);
    });

    it("keeps a row a grant's exact comparison admits in the fluent reader, as findMany keeps it", async () => {
        expect.assertions(2);

        const notAdminPanel = definePolicy<TestContext>({
            on: "read",
            table: "docs",
            when: () => {
                return { name: { ne: "Admin panel" } };
            },
        });
        const read = await readBoth([notAdminPanel]);

        expect(read.sql).toStrictEqual(["ADMIN panel", "plain"]);
        expect(read.fluent).toStrictEqual(["ADMIN panel", "plain"]);
    });

    it("reads a forbid's id as the stored row id, as SQL does, in the fluent reader and the write gate", async () => {
        expect.assertions(4);

        const adminById = forbidOn({ id: ids.admin });
        const read = await readBoth([readAll, adminById("read")]);

        expect(read.sql).toStrictEqual(["plain"]);
        expect(read.fluent).toStrictEqual(["plain"]);
        await expect(asMutation([updateAll, adminById("update")], async (db) => db["docs"]!.patch(ids.admin, { name: "ADMIN 2" }))).rejects.toMatchObject({
            code: "FORBIDDEN",
        });
        await expect(
            asMutation([updateAll, adminById("update")], async (db) => db["docs"]!.patch(ids.plain, { name: "still plain" })),
        ).resolves.toBeUndefined();
    });

    it("refuses to update a row a case-folded contains forbids, as the read hides it", async () => {
        expect.assertions(2);

        await expect(asMutation([updateAll, noAdmin("update")], async (db) => db["docs"]!.patch(ids.admin, { name: "ADMIN panel 2" }))).rejects.toMatchObject({
            code: "FORBIDDEN",
        });
        await expect(asMutation([updateAll, noAdmin("update")], async (db) => db["docs"]!.patch(ids.plain, { name: "still plain" }))).resolves.toBeUndefined();
    });

    it("refuses a forbid that compares a field with {}, which SQL and the row check read differently", async () => {
        expect.assertions(3);

        const emptyBag = (on: "read" | "update"): Policy<TestContext> =>
            forbid<TestContext>({
                on,
                table: "docs",
                when: () => {
                    return { name: {} };
                },
            });

        await expect(asQuery([readAll, emptyBag("read")], async (db) => db["docs"]!.findMany())).rejects.toMatchObject({ code: "BAD_REQUEST" });
        await expect(asQuery([readAll, emptyBag("read")], async (db) => db.query("docs").collect())).rejects.toMatchObject({ code: "BAD_REQUEST" });
        await expect(asMutation([updateAll, emptyBag("update")], async (db) => db["docs"]!.patch(ids.plain, { name: "x" }))).rejects.toMatchObject({
            code: "BAD_REQUEST",
        });
    });

    it("refuses a forbid that compares a field with a class instance holding operator keys, an operator bag only to SQL", async () => {
        expect.assertions(3);

        class Comparison {
            public readonly eq = "plain";
        }

        const classBag = (on: "read" | "update"): Policy<TestContext> =>
            forbid<TestContext>({
                on,
                table: "docs",
                when: () => {
                    return { name: new Comparison() as unknown as string };
                },
            });

        await expect(asQuery([readAll, classBag("read")], async (db) => db["docs"]!.findMany())).rejects.toMatchObject({ code: "BAD_REQUEST" });
        await expect(asQuery([readAll, classBag("read")], async (db) => db.query("docs").collect())).rejects.toMatchObject({ code: "BAD_REQUEST" });
        await expect(asMutation([updateAll, classBag("update")], async (db) => db["docs"]!.patch(ids.plain, { name: "x" }))).rejects.toMatchObject({
            code: "BAD_REQUEST",
        });
    });
});

describe("a forbid over a range SQL orders by its stored encoding", () => {
    const mixed = defineSchema({ docs: defineTable({ data: v.optional(v.bytes()), name: v.string(), score: v.optional(v.any()) }) });

    beforeEach(async () => {
        runtime = createInProcessRuntime(mixed, { sql: nodeSqlExec() });
        raw = runtime.createWriters(resolveInProcessIdentity(null)).rawDatabase as unknown as FacadeWriterLike;
        ids = {
            admin: (await bindTableFacade(raw, "docs").insert({ data: new Uint8Array([1, 2]), name: "numeric", score: 1 })) as string,
            plain: (await bindTableFacade(raw, "docs").insert({ data: new Uint8Array([0]), name: "plain", score: "5" })) as string,
        };
    });

    it.each([
        ["a number against a text bound", { score: { lte: "0" } }],
        ["a byte value", { data: { gte: new Uint8Array([1, 2]) } }],
    ])("hides %s from both readers and refuses its write", async (_label, where) => {
        expect.assertions(4);

        const refuse = forbidOn(where);
        const read = await readBoth([readAll, refuse("read")]);

        expect(read.sql).toStrictEqual(["plain"]);
        expect(read.fluent).toStrictEqual(["plain"]);
        await expect(asMutation([updateAll, refuse("update")], async (db) => db["docs"]!.patch(ids.admin, { name: "numeric 2" }))).rejects.toMatchObject({
            code: "FORBIDDEN",
        });
        await expect(asMutation([updateAll, refuse("update")], async (db) => db["docs"]!.patch(ids.plain, { name: "still plain" }))).resolves.toBeUndefined();
    });
});

describe("a forbid over a comparison another store may decide differently", () => {
    const mixed = defineSchema({ docs: defineTable({ data: v.optional(v.bytes()), name: v.string(), score: v.optional(v.any()) }) });

    beforeEach(async () => {
        runtime = createInProcessRuntime(mixed, { sql: nodeSqlExec() });
        raw = runtime.createWriters(resolveInProcessIdentity(null)).rawDatabase as unknown as FacadeWriterLike;
        ids = {
            // 0xD0 is "0A==" as base64, which sorts below "EA==" (0x10) though the byte sorts above it.
            admin: (await bindTableFacade(raw, "docs").insert({ data: new Uint8Array([0xd0]), name: "Numéric", score: 1 })) as string,
            plain: (await bindTableFacade(raw, "docs").insert({ data: new Uint8Array([0]), name: "plain", score: "5" })) as string,
        };
    });

    it.each([
        ["a byte range whose raw and base64 orders disagree (a native binary column)", { data: { gte: new Uint8Array([0x10]) } }],
        ["text a legacy folding MySQL collation equates", { name: "numeric" }],
        ["text a legacy folding MySQL collation orders otherwise", { name: { lte: "NUMERIC" } }],
        ["a number a numeric column's affinity equates with text", { score: "1" }],
    ])("hides %s from the fluent reader and refuses its write, whatever this store decides", async (_label, where) => {
        expect.assertions(3);

        const refuse = forbidOn(where);
        const fluent = await asQuery([readAll, refuse("read")], async (db) => names(await db.query("docs").collect()));

        expect(fluent).toStrictEqual(["plain"]);
        await expect(asMutation([updateAll, refuse("update")], async (db) => db["docs"]!.patch(ids.admin, { name: "Numéric 2" }))).rejects.toMatchObject({
            code: "FORBIDDEN",
        });
        await expect(asMutation([updateAll, refuse("update")], async (db) => db["docs"]!.patch(ids.plain, { name: "still plain" }))).resolves.toBeUndefined();
    });
});

describe("restore under an update forbid", () => {
    const softSchema = defineSchema({ docs: defineTable({ name: v.string() }).softDelete() });
    const marker = (softSchema.tables["docs"] as unknown as { softDeleteMode: { field: string } }).softDeleteMode.field;
    // Refuses every update whose row ends up live, so only the restored row, never the tombstone, matches it.
    const noLiveRow = forbid<TestContext>({
        on: "update",
        table: "docs",
        when: () => {
            return { [marker]: null };
        },
    });

    beforeEach(async () => {
        runtime = createInProcessRuntime(softSchema, { sql: nodeSqlExec() });
        raw = runtime.createWriters(resolveInProcessIdentity(null)).rawDatabase as unknown as FacadeWriterLike;
        ids = { admin: (await bindTableFacade(raw, "docs").insert({ name: "gone" })) as string, plain: "" };
        await runtime.runInTransaction(async () => bindTableFacade(raw, "docs").delete(ids.admin));
    });

    it("is refused when the forbid refuses the restored row, and leaves the row deleted", async () => {
        expect.assertions(2);

        await expect(asMutation([updateAll, noLiveRow], async (db) => db["docs"]!.restore(ids.admin))).rejects.toMatchObject({ code: "FORBIDDEN" });
        await expect(raw.get("docs", ids.admin)).resolves.toMatchObject({ [marker]: expect.anything() });
    });

    it("keeps an outer rls() step's refusal when a mask() separates the two steps", async () => {
        expect.assertions(2);

        const restore = lunora.mutation
            .use(rlsForTest([updateAll]))
            .use(mask({ docs: { name: "redact" } }) as unknown as Middleware<any, any>)
            .use(rlsForTest([updateAll, noLiveRow]))
            .mutation(async ({ ctx }) => (ctx.db as unknown as Record<string, FacadeEntry>)["docs"]!.restore(ids.admin));

        await expect(runtime.runInTransaction(async () => restore.handler(contextFor(), {}))).rejects.toMatchObject({ code: "FORBIDDEN" });
        await expect(raw.get("docs", ids.admin)).resolves.toMatchObject({ [marker]: expect.anything() });
    });

    it("goes through when no forbid refuses the restored row", async () => {
        expect.assertions(1);

        await asMutation([updateAll], async (db) => db["docs"]!.restore(ids.admin));

        await expect(raw.get("docs", ids.admin)).resolves.toMatchObject({ [marker]: null });
    });
});

describe("a forbid over a relation predicate on the fluent query() reader", () => {
    beforeEach(() => {
        runtime = createInProcessRuntime(schema, { sql: nodeSqlExec() });
        raw = runtime.createWriters(resolveInProcessIdentity(null)).rawDatabase as unknown as FacadeWriterLike;
    });

    it("is refused, since a row check cannot resolve it and would hide every row", async () => {
        expect.assertions(1);

        const flaggedComments = forbid<TestContext>({
            on: "read",
            table: "docs",
            when: () => {
                return { comments: { some: { flagged: true } } };
            },
        });

        await expect(asQuery([readAll, flaggedComments], async (db) => db.query("docs").collect())).rejects.toMatchObject({
            code: "RELATION_PREDICATE_UNSUPPORTED",
        });
    });
});

describe("explainAccess of a case-folded contains forbid", () => {
    it("refuses the row the request refuses, on a write and on a read", () => {
        expect.assertions(2);

        const row = { name: "ADMIN panel" };

        expect(explainAccess({ operation: "update", policies: [updateAll, noAdmin("update")], row, table: "docs" }).reason).toBe(
            "forbidden by policy #1: the forbid predicate is undecided for the row (a NULL, or a comparison the SQL read may decide either way), which refuses it",
        );
        expect(explainAccess({ operation: "read", policies: [readAll, noAdmin("read")], row, table: "docs" })).toMatchObject({ allowed: false, denied: [1] });
    });
});

describe("explainAccess of a read a forbid refuses outright", () => {
    it("calls no forbid after it and checks no predicate before it, as the request does", () => {
        expect.assertions(2);

        let laterCalls = 0;
        const explanation = explainAccess({
            operation: "read",
            policies: [
                readAll,
                forbid({
                    on: "read",
                    table: "docs",
                    when: () => {
                        return { name: { eq: undefined } };
                    },
                }),
                forbid({ on: "read", table: "docs", when: () => true }),
                forbid({
                    on: "read",
                    table: "docs",
                    when: () => {
                        laterCalls += 1;

                        throw new Error("never called by the request");
                    },
                }),
            ],
            table: "docs",
        });

        expect(explanation.reason).toBe("forbidden by policy #2: returned true: every row is forbidden");
        expect(laterCalls).toBe(0);
    });
});

describe("a delete forbid on a table a cascade reaches", () => {
    const cascading = defineSchema({
        notes: defineTable({ body: v.string(), docId: v.id("docs"), pinned: v.boolean() }).relations((r) => {
            return { doc: r.one("docs", { field: "docId", onDelete: "cascade" }) };
        }),
        docs: defineTable({ name: v.string() }),
    });
    const deleteDocs = definePolicy<TestContext>({ on: "delete", table: "docs", when: () => true });
    const keepPinned = forbid<TestContext>({
        on: "delete",
        table: "notes",
        when: () => {
            return { pinned: true };
        },
    });
    let notes: { loose: string; pinned: string };

    beforeEach(async () => {
        runtime = createInProcessRuntime(cascading, { sql: nodeSqlExec() });
        raw = runtime.createWriters(resolveInProcessIdentity(null)).rawDatabase as unknown as FacadeWriterLike;
        ids = {
            admin: (await bindTableFacade(raw, "docs").insert({ name: "with a pinned note" })) as string,
            plain: (await bindTableFacade(raw, "docs").insert({ name: "with a loose note" })) as string,
        };
        notes = {
            loose: (await bindTableFacade(raw, "notes").insert({ body: "b", docId: ids.plain, pinned: false })) as string,
            pinned: (await bindTableFacade(raw, "notes").insert({ body: "a", docId: ids.admin, pinned: true })) as string,
        };
    });

    it("refuses a parent delete whose cascade would remove a row the forbid protects, and deletes nothing", async () => {
        expect.assertions(4);

        await expect(asMutation([deleteDocs, keepPinned], async (db) => db["docs"]!.delete(ids.admin))).rejects.toMatchObject({ code: "FORBIDDEN" });
        await expect(asMutation([deleteDocs, keepPinned], async (db) => db["docs"]!.deleteMany([ids.admin]))).rejects.toMatchObject({
            code: "FORBIDDEN",
        });
        await expect(raw.get("docs", ids.admin)).resolves.not.toBeNull();
        await expect(raw.get("notes", notes.pinned)).resolves.not.toBeNull();
    });

    it("cascades as before when the forbid refuses none of the rows it reaches", async () => {
        expect.assertions(2);

        await asMutation([deleteDocs, keepPinned], async (db) => db["docs"]!.delete(ids.plain));

        await expect(raw.get("docs", ids.plain)).resolves.toBeNull();
        await expect(raw.get("notes", notes.loose)).resolves.toBeNull();
    });
});
