import type { FacadeEntry, Middleware, Policy } from "@lunora/server";
import { bindTableFacade, definePolicies, definePolicy, defineSchema, defineTable, initLunora, mask, rls, v } from "@lunora/server";
import type { SchemaLike } from "@lunora/shard-engine";
import { createShardCtxDb, readCdcCursor, runShardMigrations } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { lunoraTest } from "../src/index";
import { createSqlExec } from "../src/node-sqlite";
import trackHarnesses from "./harness-tracker";

/**
 * The per-table facade's soft-delete surface (`ctx.db.<table>.delete()` →
 * soft, `.restore()`, `.hardDelete()`, `findMany({ includeDeleted })`) over the
 * REAL `@lunora/do` writer — proving `bindTableFacade` wires `delete`'s `hard`
 * option and `restore` end to end.
 */
const schema: SchemaLike = {
    tables: {
        posts: {
            indexes: [],
            relationMap: {},
            shape: { deletedAt: { kind: "number" }, title: { kind: "string" } },
            softDeleteMode: { field: "deletedAt" },
        },
    },
};

let harness: ReturnType<typeof createSqlExec>;

const setup = () => {
    runShardMigrations(harness.sql, schema);

    return bindTableFacade(createShardCtxDb({ clock: () => 1_700_000_000_000, schema, sql: harness.sql }), "posts");
};

const ids = (page: unknown): unknown[] => (page as { page: Record<string, unknown>[] }).page.map((row) => row["_id"]);

describe("facade soft delete over the real writer", () => {
    beforeEach(() => {
        harness = createSqlExec();
    });

    afterEach(() => {
        harness.close();
    });

    it("delete soft-hides, restore brings back, hardDelete removes", async () => {
        expect.assertions(5);

        const posts = setup();
        const a = (await posts.insert({ title: "a" })) as string;

        await posts.insert({ title: "b" });

        // Soft delete hides from findMany but the row survives.
        await posts.delete(a);

        expect(ids(await posts.findMany({}))).toHaveLength(1);
        await expect(posts.count()).resolves.toBe(1);

        // includeDeleted re-includes it; restore makes it live again.
        expect(ids(await posts.findMany({ includeDeleted: true }))).toHaveLength(2);

        await posts.restore(a);

        await expect(posts.count()).resolves.toBe(2);

        // hardDelete removes it for good.
        await posts.hardDelete(a);

        expect(ids(await posts.findMany({ includeDeleted: true }))).toHaveLength(1);
    });
});

describe("upsert with onDeleted: restore on a .dropStalePatches() table", () => {
    beforeEach(() => {
        harness = createSqlExec();
    });

    afterEach(() => {
        harness.close();
    });

    it("reports a restore the store dropped as stale instead of returning the row's id", async () => {
        expect.assertions(3);

        const staleSchema: SchemaLike = { tables: { posts: { ...schema.tables["posts"], dropStalePatchesMode: true } as SchemaLike["tables"][string] } };
        let baseline: number | undefined;

        runShardMigrations(harness.sql, staleSchema, { cdc: true });

        const posts = bindTableFacade(
            createShardCtxDb({ baselineSeq: () => baseline, cdc: true, clock: () => 1_700_000_000_000, schema: staleSchema, sql: harness.sql }),
            "posts",
        );
        const upsert = () => posts.upsert({ create: { title: "a" }, onDeleted: "restore", target: "title" });
        const id = (await posts.insert({ title: "a" })) as string;
        const beforeDelete = readCdcCursor(harness.sql);

        await posts.delete(id);

        baseline = beforeDelete;

        await expect(upsert()).rejects.toMatchObject({ code: "CONFLICT", message: expect.stringContaining("could not be restored") });
        await expect(posts.count()).resolves.toBe(0);

        baseline = readCdcCursor(harness.sql);

        await expect(upsert()).resolves.toStrictEqual({ created: false, id });
    });
});

/**
 * A soft-deleted row keeps its unique values, so an `upsert` on such a key matches no live row and its insert breaks
 * the index. Both stores compose `upsert` from the same facade, so each case runs against both.
 */
const accountColumns = { badge: v.optional(v.string().nullable()), email: v.string(), handle: v.string(), owner: v.string() };
const accountsSchema = defineSchema({
    globalAccounts: defineTable(accountColumns)
        .index("by_handle", ["handle"], { unique: true })
        .index("by_email", ["email"], { unique: true })
        .index("by_badge", ["badge"], { unique: true })
        .global()
        .softDelete(),
    shardAccounts: defineTable(accountColumns)
        .index("by_handle", ["handle"], { unique: true })
        .index("by_email", ["email"], { unique: true })
        .index("by_badge", ["badge"], { unique: true })
        .softDelete(),
});

type AccountTable = keyof typeof accountsSchema.tables;

const alice = { email: "alice@example.com", handle: "alice", owner: "u1" };
const { mutation } = initLunora.dataModel().create();
const harnesses = trackHarnesses();

/** The policies a store's `ctx.db` runs under: a caller reads its own rows, and writes only rows it owns. */
const ownRows = (table: AccountTable): Middleware<any, any> => {
    const when = ({ auth }: { auth: { userId: string | null } }) => {
        return { owner: auth.userId };
    };

    // The builder types `ctx.db` nominally and the middleware structurally, so the cast is needed outside codegen's types.
    return (rls as unknown as (policies: ReadonlyArray<Policy>) => Middleware<any, any>)(
        definePolicies([
            definePolicy({ on: "read", table, when }),
            definePolicy({ on: "insert", table, when }),
            definePolicy({ on: "update", table, when }),
        ] as Policy[]),
    );
};

const upsertAs = (table: AccountTable, onDeleted?: "error" | "restore") =>
    mutation
        .input({ email: v.string(), handle: v.string(), owner: v.string() })
        .use(ownRows(table))
        .mutation(async ({ args, ctx }) =>
            (ctx.db as unknown as Record<AccountTable, FacadeEntry>)[table].upsert({ create: args, onDeleted, target: "handle" }),
        );

/** Everything a caller can tell about a rejection. */
const rejectionOf = async (run: Promise<unknown>): Promise<Record<string, unknown>> => {
    try {
        await run;
    } catch (error) {
        return { ...(error as object), message: (error as Error).message };
    }

    throw new Error("expected a rejection");
};

describe.each(["shardAccounts", "globalAccounts"] as const)("upsert on a soft-deleted unique key (%s)", (table) => {
    afterEach(harnesses.closeAll);

    const open = () => {
        const t = harnesses.track(lunoraTest(accountsSchema));

        return {
            accounts: <T>(use: (entry: FacadeEntry) => Promise<T>): Promise<T> =>
                t.run(async (ctx) => use((ctx.db as unknown as Record<AccountTable, FacadeEntry>)[table])),
            t,
        };
    };

    it("says the key belongs to a deleted row and names onDeleted", async () => {
        expect.assertions(4);

        const { accounts } = open();
        const id = await accounts(async (entry) => entry.insert(alice));

        await accounts(async (entry) => entry.delete(id as string));

        const single = await rejectionOf(accounts(async (entry) => entry.upsert({ create: alice, target: "handle" })));
        const many = await rejectionOf(accounts(async (entry) => entry.upsertMany({ rows: [{ create: alice }], target: "handle" })));

        expect(single).toMatchObject({ code: "CONFLICT", kind: "unique", message: expect.stringMatching(/soft-deleted.*onDeleted: "restore"/u) });
        expect(many).toMatchObject({ code: "CONFLICT", kind: "unique", message: single["message"] });
        // The message reaches the client, so it names the column and neither its value nor the row.
        expect(JSON.stringify(single)).not.toContain("alice");
        expect(JSON.stringify(single)).not.toContain(id);
    });

    it("works again once the row is restored or removed", async () => {
        expect.assertions(4);

        const { accounts } = open();
        const upsertAlice = () => accounts(async (entry) => entry.upsert({ create: alice, target: "handle" }));
        const id = (await accounts(async (entry) => entry.insert(alice))) as string;

        await accounts(async (entry) => entry.delete(id));

        await expect(upsertAlice()).rejects.toThrow(/soft-deleted/u);

        await accounts(async (entry) => entry.restore(id));

        await expect(upsertAlice()).resolves.toStrictEqual({ created: false, id });

        await accounts(async (entry) => entry.delete(id));

        await expect(upsertAlice()).rejects.toThrow(/soft-deleted/u);

        await accounts(async (entry) => entry.hardDelete(id));

        await expect(upsertAlice()).resolves.toMatchObject({ created: true });
    });

    it("keeps the plain conflict when another unique column is what collided", async () => {
        expect.assertions(1);

        const { accounts } = open();

        await accounts(async (entry) => entry.insert(alice));

        await expect(accounts(async (entry) => entry.upsert({ create: { ...alice, handle: "bob" }, target: "handle" }))).rejects.toThrow(
            `unique constraint violation on "${table}"`,
        );
    });

    it("explains a deleted row the caller's read policy shows", async () => {
        expect.assertions(1);

        const { accounts, t } = open();
        const id = await accounts(async (entry) => entry.insert(alice));

        await accounts(async (entry) => entry.delete(id as string));

        await expect(t.withIdentity({ userId: "u1" }).mutation(upsertAs(table), alice)).rejects.toThrow(/soft-deleted/u);
    });

    it("answers for a deleted row the caller cannot read exactly as for a live one", async () => {
        expect.assertions(2);

        const { accounts, t } = open();
        const id = await accounts(async (entry) => entry.insert(alice));
        const attempt = async () =>
            rejectionOf(t.withIdentity({ userId: "u2" }).mutation(upsertAs(table), { email: "u2@example.com", handle: "alice", owner: "u2" }));
        const whileLive = await attempt();

        await accounts(async (entry) => entry.delete(id as string));

        expect(whileLive).toMatchObject({ code: "CONFLICT", message: `unique constraint violation on "${table}"` });
        await expect(attempt()).resolves.toStrictEqual(whileLive);
    });

    it("refuses an insert the policy denies before it says anything about the key", async () => {
        expect.assertions(1);

        const { accounts, t } = open();
        const id = await accounts(async (entry) => entry.insert(alice));

        await accounts(async (entry) => entry.delete(id as string));

        await expect(t.withIdentity({ userId: "u1" }).mutation(upsertAs(table), { ...alice, owner: "u2" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it('restores and updates the deleted row with onDeleted: "restore"', async () => {
        expect.assertions(4);

        const { accounts } = open();
        const id = (await accounts(async (entry) => entry.insert(alice))) as string;

        await accounts(async (entry) => entry.delete(id));

        const update = { email: "new@example.com" };

        await expect(
            accounts(async (entry) => entry.upsert({ create: { ...alice, owner: "u9" }, onDeleted: "restore", target: "handle", update })),
        ).resolves.toStrictEqual({ created: false, id });

        // `owner` is not in `update`, so it keeps the value it was deleted with.
        await expect(accounts(async (entry) => entry.findMany({}))).resolves.toMatchObject({ page: [{ ...alice, _id: id, ...update }] });

        // A live match and a new key take the usual branches.
        await expect(accounts(async (entry) => entry.upsert({ create: alice, onDeleted: "restore", target: "handle" }))).resolves.toStrictEqual({
            created: false,
            id,
        });
        await expect(
            accounts(async (entry) =>
                entry.upsert({ create: { email: "bob@example.com", handle: "bob", owner: "u1" }, onDeleted: "restore", target: "handle" }),
            ),
        ).resolves.toMatchObject({ created: true });
    });

    it('applies onDeleted: "restore" to every row of an upsertMany', async () => {
        expect.assertions(2);

        const { accounts } = open();
        const bob = { email: "bob@example.com", handle: "bob", owner: "u1" };
        const id = (await accounts(async (entry) => entry.insert(alice))) as string;

        await accounts(async (entry) => entry.delete(id));

        const results = await accounts(async (entry) =>
            entry.upsertMany({ onDeleted: "restore", rows: [{ create: bob }, { create: alice }], target: "handle" }),
        );

        expect(results).toMatchObject([{ created: true }, { created: false, id }]);
        await expect(accounts(async (entry) => entry.exists({ handle: "alice" }))).resolves.toBe(true);
    });

    it("restores only a deleted row the caller can read and may update", async () => {
        expect.assertions(5);

        const { accounts, t } = open();
        const id = (await accounts(async (entry) => entry.insert(alice))) as string;

        await accounts(async (entry) => entry.delete(id));

        // Hidden from u2: the answer a live hidden row gives, and the row stays deleted.
        const hidden = t.withIdentity({ userId: "u2" }).mutation(upsertAs(table, "restore"), { email: "u2@example.com", handle: "alice", owner: "u2" });

        await expect(hidden).rejects.toMatchObject({ code: "CONFLICT", message: `unique constraint violation on "${table}"` });
        await expect(accounts(async (entry) => entry.exists({ handle: "alice" }))).resolves.toBe(false);

        // The owner may restore the row, but not hand it to someone else on the way.
        await expect(t.withIdentity({ userId: "u1" }).mutation(upsertAs(table, "restore"), { ...alice, owner: "u2" })).rejects.toMatchObject({
            code: "FORBIDDEN",
        });
        // A shard rolls the refused mutation back; a `.global()` restore, which u1 may do, has already committed.
        await expect(accounts(async (entry) => entry.exists({ handle: "alice" }))).resolves.toBe(table === "globalAccounts");
        await expect(t.withIdentity({ userId: "u1" }).mutation(upsertAs(table, "restore"), alice)).resolves.toStrictEqual({ created: false, id });
    });

    it("restores through a mask() that hides the deletion marker", async () => {
        expect.assertions(2);

        const { accounts, t } = open();
        const id = (await accounts(async (entry) => entry.insert(alice))) as string;

        await accounts(async (entry) => entry.delete(id));

        const upsertMasked = mutation
            .use(ownRows(table))
            .use(mask({ [table]: { deletedAt: "redact" } }) as unknown as Middleware<any, any>)
            .mutation(async ({ ctx }) =>
                (ctx.db as unknown as Record<AccountTable, FacadeEntry>)[table].upsert({ create: alice, onDeleted: "restore", target: "handle" }),
            );

        await expect(t.withIdentity({ userId: "u1" }).mutation(upsertMasked, {})).resolves.toStrictEqual({ created: false, id });
        await expect(accounts(async (entry) => entry.exists({ handle: "alice" }))).resolves.toBe(true);
    });

    it("inserts when the key is null, which no deleted row can hold", async () => {
        expect.assertions(2);

        const { accounts } = open();
        const bob = { badge: null, email: "bob@example.com", handle: "bob", owner: "u1" };
        const id = (await accounts(async (entry) => entry.insert({ ...alice, badge: null }))) as string;

        await accounts(async (entry) => entry.delete(id));

        await expect(accounts(async (entry) => entry.upsert({ create: bob, onDeleted: "restore", target: "badge" }))).resolves.toMatchObject({ created: true });
        await expect(accounts(async (entry) => entry.exists({ handle: "alice" }))).resolves.toBe(false);
    });
});
