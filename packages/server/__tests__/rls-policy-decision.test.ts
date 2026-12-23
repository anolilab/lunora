/**
 * A policy decision that is not `true`, `false`, `undefined` or a plain predicate object must fail the
 * request, not read as `{}` (allow-all). Runs rls() over the real shard engine.
 */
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

const schema = defineSchema({
    docs: defineTable({
        handle: v.string(),
        level: v.number(),
        meta: v.object({ ownerId: v.string() }),
        ownerId: v.string(),
        secret: v.string(),
    }).index("byHandle", ["handle"], { unique: true }),
    places: defineTable({ at: v.geoPoint(), ownerId: v.string() }).geoIndex("byAt", { field: "at" }),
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
let bobId: string;

const contextFor = (userId: string): TestContext => {
    return {
        auth: {
            getIdentity: async () => {
                return { roles: [], userId };
            },
            userId,
        },
        db: raw,
    };
};

type Db = Record<string, any> & Record<string, FacadeEntry>;

const run = async <Result>(userId: string, middlewares: Middleware<any, any>[], body: (db: Db) => Promise<Result>): Promise<Result> => {
    let builder: any = lunora.mutation;

    for (const middleware of middlewares) {
        builder = builder.use(middleware);
    }

    return runtime.runInTransaction(async () =>
        builder.mutation(async ({ ctx }: { ctx: { db: unknown } }) => body(ctx.db as Db)).handler(contextFor(userId), {}),
    );
};

const codeOf = async (promise: Promise<unknown>): Promise<string> =>
    promise.then(
        () => "ok",
        (error: unknown) => (error as { code?: string }).code ?? (error as Error).message,
    );

const ownersOf = (page: { page: Record<string, unknown>[] }): string[] => page.page.map((row) => String(row["ownerId"])).toSorted((a, b) => a.localeCompare(b));

const readOwn = definePolicy<TestContext>({
    on: "read",
    table: "docs",
    when: ({ auth }) => {
        return { ownerId: auth.userId };
    },
});
const updateOwn = definePolicy<TestContext>({
    on: "update",
    table: "docs",
    when: ({ auth }) => {
        return { ownerId: auth.userId };
    },
});

const asWhen = (decision: unknown): Policy<TestContext>["when"] => (() => decision) as unknown as Policy<TestContext>["when"];
const grant = (on: "read" | "update", decision: unknown): Policy<TestContext> => definePolicy<TestContext>({ on, table: "docs", when: asWhen(decision) });
const asyncGrant = (on: "read" | "update"): Policy<TestContext> =>
    definePolicy<TestContext>({
        on,
        table: "docs",
        when: (async ({ auth }: { auth: { userId: string } }) => {
            return { ownerId: auth.userId };
        }) as unknown as Policy<TestContext>["when"],
    });
const readAll = definePolicy<TestContext>({ on: "read", table: "docs", when: () => true });

const outcome = async (promise: Promise<unknown>, pick: (value: any) => unknown): Promise<unknown> =>
    promise.then(pick, (error: unknown) => `threw ${(error as { code?: string }).code ?? (error as Error).name}`);

describe("a policy decision that is not a decision", () => {
    beforeEach(async () => {
        runtime = createInProcessRuntime(schema, { sql: nodeSqlExec() });
        raw = runtime.createWriters(resolveInProcessIdentity(null)).rawDatabase as unknown as FacadeWriterLike;
        await bindTableFacade(raw, "docs").insert({ handle: "a", level: 1, meta: { ownerId: "alice" }, ownerId: "alice", secret: "s-alice" });
        bobId = (await bindTableFacade(raw, "docs").insert({ handle: "b", level: 1, meta: { ownerId: "bob" }, ownerId: "bob", secret: "s-bob" })) as string;
    });

    it("control: a sync read grant shows alice only her row", async () => {
        expect.assertions(1);
        expect(ownersOf(await run("alice", [rlsForTest([readOwn])], async (db) => db.findMany("docs", {})))).toStrictEqual(["alice"]);
    });

    it("control: a sync update grant refuses alice patching bob's row", async () => {
        expect.assertions(1);
        await expect(codeOf(run("alice", [rlsForTest([readAll, updateOwn])], async (db) => db["docs"]!.patch(bobId, { secret: "x" })))).resolves.toBe(
            "FORBIDDEN",
        );
    });

    it("control: `{}` stays allow-all", async () => {
        expect.assertions(1);
        expect(ownersOf(await run("alice", [rlsForTest([grant("read", {})])], async (db) => db.findMany("docs", {})))).toStrictEqual(["alice", "bob"]);
    });

    it("refuses an async read grant instead of showing every row", async () => {
        expect.assertions(1);
        await expect(codeOf(run("alice", [rlsForTest([asyncGrant("read")])], async (db) => db.findMany("docs", {})))).resolves.toBe("INTERNAL");
    });

    it("refuses an async update grant instead of letting alice patch bob's row", async () => {
        expect.assertions(2);
        await expect(
            codeOf(run("alice", [rlsForTest([readAll, asyncGrant("update")])], async (db) => db["docs"]!.patch(bobId, { secret: "pwned" }))),
        ).resolves.toBe("INTERNAL");
        expect(((await bindTableFacade(raw, "docs").get(bobId)) as Record<string, unknown>)["secret"]).toBe("s-bob");
    });

    it("names the table and operation in the error", async () => {
        expect.assertions(1);
        await expect(run("alice", [rlsForTest([asyncGrant("read")])], async (db) => db.findMany("docs", {}))).rejects.toThrow(
            /policy on "docs" \(read\).*Promise/u,
        );
    });

    it.each([
        ["a Date", new Date(0)],
        ["a Map", new Map([["ownerId", "alice"]])],
        ["null", null],
        ["a class instance", Object.assign(Object.create({ inherited: true }) as object, { ownerId: "alice" })],
        ["a string", "alice"],
        ["a number", 1],
    ])("refuses %s as a read or update grant", async (_label, decision) => {
        expect.assertions(2);
        await expect(codeOf(run("alice", [rlsForTest([grant("read", decision)])], async (db) => db.findMany("docs", {})))).resolves.toBe("INTERNAL");
        await expect(
            codeOf(run("alice", [rlsForTest([readAll, grant("update", decision)])], async (db) => db["docs"]!.patch(bobId, { level: 3 }))),
        ).resolves.toBe("INTERNAL");
    });

    it("refuses a decision that is not a decision on a forbid too", async () => {
        expect.assertions(1);

        const forbidAsync = forbid<TestContext>({ on: "read", table: "docs", when: asWhen(Promise.resolve(true)) });

        await expect(codeOf(run("alice", [rlsForTest([readAll, forbidAsync])], async (db) => db.findMany("docs", {})))).resolves.toBe("INTERNAL");
    });

    it.each([
        ["{ AND: {...} }", { AND: { ownerId: "alice" } }],
        ["{ OR: {...} }", { OR: { ownerId: "alice" } }],
        ["{ NOT: [...] }", { NOT: [{ ownerId: "bob" }] }],
        ["a malformed group nested in a branch", { OR: [{ AND: "junk" }] }],
    ])("refuses a grant %s on findMany, get and patch alike", async (_label, decision) => {
        expect.assertions(3);

        const many = await outcome(
            run("alice", [rlsForTest([grant("read", decision)])], async (db) => db.findMany("docs", {})),
            (page) => ownersOf(page),
        );
        const one = await outcome(
            run("alice", [rlsForTest([grant("read", decision)])], async (db) => db.get("docs", bobId)),
            (row) => row,
        );
        const write = await codeOf(run("alice", [rlsForTest([readAll, grant("update", decision)])], async (db) => db["docs"]!.patch(bobId, { level: 3 })));

        expect(many).toBe("threw INTERNAL");
        expect(one).toBe("threw INTERNAL");
        expect(write).toBe("INTERNAL");
    });

    it("control: a well-formed AND grant still works", async () => {
        expect.assertions(1);
        expect(
            ownersOf(await run("alice", [rlsForTest([grant("read", { AND: [{ ownerId: "alice" }] })])], async (db) => db.findMany("docs", {}))),
        ).toStrictEqual(["alice"]);
    });

    it.each([{ AND: undefined }, { OR: undefined }, { NOT: undefined }])("reads %j as an absent key: allow-all in a grant, like {}", async (decision) => {
        expect.assertions(2);
        expect(ownersOf(await run("alice", [rlsForTest([grant("read", decision)])], async (db) => db.findMany("docs", {})))).toStrictEqual(["alice", "bob"]);
        await expect(
            codeOf(run("alice", [rlsForTest([readAll, grant("update", decision)])], async (db) => db["docs"]!.patch(bobId, { level: 3 }))),
        ).resolves.toBe("ok");
    });

    it("keeps an undefined group beside a real constraint constraining", async () => {
        expect.assertions(1);
        expect(
            ownersOf(await run("alice", [rlsForTest([grant("read", { AND: undefined, ownerId: "alice" })])], async (db) => db.findMany("docs", {}))),
        ).toStrictEqual(["alice"]);
    });

    it.each([{ AND: null }, { OR: null }, { NOT: null }])("still refuses %j", async (decision) => {
        expect.assertions(1);
        await expect(codeOf(run("alice", [rlsForTest([grant("read", decision)])], async (db) => db.findMany("docs", {})))).resolves.toBe("INTERNAL");
    });
});
