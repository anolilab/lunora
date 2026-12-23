/**
 * A caller `where` carrying the relation push-down marker's old string key is refused with BAD_REQUEST before any
 * read, under `rls()`, under `.rls("required")` on a public table, and under `mask()` on a masked column. Before, the
 * key compiled into an `EXISTS` over a table the caller named, with none of the guards the child table has.
 */
import { DatabaseSync } from "node:sqlite";

import type { SqlExec } from "@lunora/shard-engine";
import { createShardCtxDb, runShardMigrations } from "@lunora/shard-engine";
import { v } from "@lunora/values";
import { describe, expect, it } from "vitest";

import type { Middleware, Policy } from "../src/index";
import { definePolicy, initLunora, mask, rls } from "../src/index";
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

const contextFor = (writer: unknown, userId: string): TestContext => {
    return {
        auth: {
            getIdentity: async () => {
                return { roles: [], userId };
            },
            userId,
        },
        db: writer,
    };
};

const asUser = async <T>(writer: unknown, userId: string, policies: ReadonlyArray<Policy<TestContext>>, body: (db: any) => Promise<T>): Promise<T> =>
    lunora.query
        .use(rlsForTest(policies))
        .query(async ({ ctx }) => body((ctx as unknown as TestContext).db))
        .handler(contextFor(writer, userId), {});

const ids = (rows: ReadonlyArray<{ _id: string }>): string[] => rows.map((row) => row._id).toSorted((left, right) => left.localeCompare(right));

const idsOf = async (read: Promise<{ page: ReadonlyArray<{ _id: string }> }>): Promise<string[]> => {
    const { page } = await read;

    return ids(page);
};

const schema = defineSchema({
    notes: defineTable({ ownerId: v.string(), title: v.string() }).relations((r) => {
        return { secrets: r.many("secrets", { field: "noteId" }) };
    }),
    secrets: defineTable({ noteId: v.optional(v.string()), ownerId: v.string(), password: v.string() }).softDelete(),
});

const setup = async (): Promise<any> => {
    const sql = nodeSqlExec();

    runShardMigrations(sql, schema as never);

    const writer: any = createShardCtxDb({ clock: () => 1_700_000_000_000, schema: schema as never, sql });

    await writer.insert("notes", { _id: "n_alice", ownerId: "alice", title: "alice's note" }, { allowExplicitId: true });
    await writer.insert("secrets", { _id: "s_bob", ownerId: "bob", password: "hunter2" }, { allowExplicitId: true });
    await writer.insert("secrets", { _id: "s_own", noteId: "n_alice", ownerId: "alice", password: "mine" }, { allowExplicitId: true });

    return writer;
};

const ownNotes = definePolicy<TestContext>({
    on: "read",
    table: "notes",
    when: ({ auth }) => {
        return { ownerId: auth.userId };
    },
});
const ownSecrets = definePolicy<TestContext>({
    on: "read",
    table: "secrets",
    when: ({ auth }) => {
        return { ownerId: auth.userId };
    },
});
const ownDeletes = definePolicy<TestContext>({
    on: "delete",
    table: "notes",
    when: ({ auth }) => {
        return { ownerId: auth.userId };
    },
});
const policies = [ownNotes, ownSecrets];

// `parentTable` names the subquery's own alias, so the correlation is always true: an existence test over any table.
const forged = (childWhere: Record<string, unknown>): Record<string, unknown> => {
    return {
        __relationExists: {
            childWhere,
            negated: false,
            parentTable: "__rel_0",
            relation: { field: "_id", kind: "one", references: "_id", table: "secrets" },
        },
    };
};

describe("a forged __relationExists marker in where, under rls()", () => {
    it("control: a real relation predicate stays policy-filtered and works", async () => {
        expect.assertions(2);

        const writer = await setup();

        // bob's secret is invisible to alice even if it were linked to her note; her own secret matches.
        await writer.patch("secrets", "s_bob", { noteId: "n_alice" });

        const read = async (password: string): Promise<string[]> =>
            asUser(writer, "alice", policies, async (db) => idsOf(db.findMany("notes", { where: { secrets: { some: { password } } } })));

        await expect(read("hunter2")).resolves.toStrictEqual([]);
        await expect(read("mine")).resolves.toStrictEqual(["n_alice"]);
    });

    it.each([
        ["findMany", (db: any) => db.findMany("notes", { where: forged({ password: "hunter2" }) })],
        ["findFirst", (db: any) => db.findFirst("notes", { where: forged({ password: { gte: "h" } }) })],
        ["explain", (db: any) => db.explain("notes", { where: forged({ password: "hunter2" }) })],
        ["nested with hop", (db: any) => db.findMany("notes", { with: { secrets: { where: forged({ password: "hunter2" }) } } })],
        ["relation predicate body", (db: any) => db.findMany("notes", { where: { secrets: { some: forged({ password: "hunter2" }) } } })],
    ])("%s is refused with BAD_REQUEST", async (_name, run) => {
        expect.assertions(1);

        const writer = await setup();

        await expect(asUser(writer, "alice", policies, async (db) => run(db))).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });

    it("deleteWhere is refused with BAD_REQUEST and deletes nothing", async () => {
        expect.assertions(2);

        const writer = await setup();

        await expect(
            lunora.mutation
                .use(rlsForTest([...policies, ownDeletes]))
                .mutation(async ({ ctx }) => (ctx as unknown as TestContext).db.deleteWhere("notes", forged({ password: "hunter2" })))
                .handler(contextFor(writer, "alice") as never, {}),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });

        await expect(idsOf(writer.findMany("notes", {}))).resolves.toStrictEqual(["n_alice"]);
    });
});

describe('a forged marker under .rls("required") with no rls() step', () => {
    const guardedSchema = defineSchema({
        notes: defineTable({ title: v.string() }).public(),
        secrets: defineTable({ password: v.string() }),
    }).rls("required");

    const setupGuarded = async (): Promise<any> => {
        const sql = nodeSqlExec();

        runShardMigrations(sql, guardedSchema as never);

        const raw: any = createShardCtxDb({ clock: () => 1_700_000_000_000, schema: guardedSchema as never, sql });

        await raw.insert("notes", { _id: "n_pub", title: "public" }, { allowExplicitId: true });
        await raw.insert("secrets", { _id: "s1", password: "hunter2" }, { allowExplicitId: true });

        return createShardCtxDb({ clock: () => 1_700_000_000_000, enforceRls: true, schema: guardedSchema as never, sql });
    };

    it("control: the guarded writer refuses a direct read of the protected table but serves the public one", async () => {
        expect.assertions(2);

        const guarded = await setupGuarded();

        await expect((async () => guarded.findMany("secrets", {}))()).rejects.toThrow(/rls\("required"\)/u);
        await expect(idsOf(guarded.findMany("notes", {}))).resolves.toStrictEqual(["n_pub"]);
    });

    it("a public-table read with the marker is refused", async () => {
        expect.assertions(1);

        const guarded = await setupGuarded();

        await expect(guarded.findMany("notes", { where: forged({ password: "hunter2" }) })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });
});

describe("a forged marker under mask()", () => {
    const maskSchema = defineSchema({ users: defineTable({ name: v.string(), ssn: v.string() }) });

    const asMasked = async <T>(writer: unknown, body: (db: any) => Promise<T>): Promise<T> =>
        lunora.query
            .use((mask as unknown as (p: Record<string, Record<string, string>>) => Middleware<any, any>)({ users: { ssn: "redact" } }))
            .query(async ({ ctx }) => body((ctx as unknown as TestContext).db))
            .handler(contextFor(writer, "u1"), {});

    const setupMasked = async (): Promise<any> => {
        const sql = nodeSqlExec();

        runShardMigrations(sql, maskSchema as never);

        const writer: any = createShardCtxDb({ clock: () => 1_700_000_000_000, schema: maskSchema as never, sql });

        await writer.insert("users", { _id: "u_a", name: "ann", ssn: "111-11-1111" }, { allowExplicitId: true });

        return writer;
    };

    const selfExists = (childWhere: Record<string, unknown>): Record<string, unknown> => {
        return {
            __relationExists: {
                childWhere,
                negated: false,
                parentTable: "users",
                relation: { field: "_id", kind: "one", references: "_id", table: "users" },
            },
        };
    };

    it("control: a filter on an unmasked column passes and a masked one is refused", async () => {
        expect.assertions(2);

        const writer = await setupMasked();

        await expect(asMasked(writer, async (db) => idsOf(db.findMany("users", { where: { name: "ann" } })))).resolves.toStrictEqual(["u_a"]);
        await expect(asMasked(writer, async (db) => db.findMany("users", { where: { ssn: "111-11-1111" } }))).rejects.toMatchObject({
            code: "MASK_UNSUPPORTED",
        });
    });

    it("a masked-column filter wrapped in the marker is refused", async () => {
        expect.assertions(1);

        const writer = await setupMasked();

        await expect(asMasked(writer, async (db) => db.findMany("users", { where: selfExists({ ssn: "111-11-1111" }) }))).rejects.toMatchObject({
            code: "BAD_REQUEST",
        });
    });
});
