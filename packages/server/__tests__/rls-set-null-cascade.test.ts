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
 * An `onDelete: "set null"` rewrite of a holder row meets the holder table's update forbids on the row it would store,
 * the way a cascading removal meets its delete forbids. A refusal fails the parent's delete.
 */
const schema = defineSchema({
    folders: defineTable({ ownerId: v.string() }),
    notes: defineTable({ folderId: v.optional(v.union(v.id("folders"), v.null())), locked: v.boolean(), ownerId: v.string() }).relations((r) => {
        return { folder: r.one("folders", { field: "folderId", onDelete: "set null" }) };
    }),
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

const own = (table: string, on: "delete" | "read" | "update"): Policy<TestContext> =>
    definePolicy<TestContext>({
        on,
        table,
        when: ({ auth }) => {
            return { ownerId: auth.userId };
        },
    });

// Locked notes may never be changed, by anyone.
const keepLocked = forbid<TestContext>({
    on: "update",
    table: "notes",
    when: () => {
        return { locked: true };
    },
});
const base = [own("folders", "read"), own("folders", "delete"), own("notes", "read"), own("notes", "update")];

let folder: string;
let lockedNote: string;
let looseNote: string;

describe("rls(): a set-null cascade", () => {
    beforeEach(async () => {
        runtime = createInProcessRuntime(schema, { sql: nodeSqlExec() });
        raw = runtime.createWriters(resolveInProcessIdentity(null)).rawDatabase as unknown as FacadeWriterLike;
        folder = (await bindTableFacade(raw, "folders").insert({ ownerId: "alice" })) as string;
        lockedNote = (await bindTableFacade(raw, "notes").insert({ folderId: folder, locked: true, ownerId: "bob" })) as string;
        looseNote = (await bindTableFacade(raw, "notes").insert({ folderId: folder, locked: false, ownerId: "bob" })) as string;
    });

    it("control: the holder's update forbid refuses a direct patch of the same column", async () => {
        expect.assertions(1);

        await expect(asMutation([...base, keepLocked], async (db) => db["notes"]!.patch(lockedNote, { folderId: null }))).rejects.toMatchObject({
            code: "FORBIDDEN",
        });
    });

    it("refuses the parent's delete when an update forbid protects a holder, and changes nothing", async () => {
        expect.assertions(4);

        await expect(asMutation([...base, keepLocked], async (db) => db["folders"]!.delete(folder))).rejects.toMatchObject({ code: "FORBIDDEN" });

        await expect(fieldOf("folders", folder, "_id")).resolves.toBe(folder);
        await expect(fieldOf("notes", lockedNote, "folderId")).resolves.toBe(folder);
        await expect(fieldOf("notes", looseNote, "folderId")).resolves.toBe(folder);
    });

    it("control: without the forbid the cascade nulls every holder, with no update grant of the holder's own", async () => {
        expect.assertions(3);

        await asMutation([own("folders", "read"), own("folders", "delete")], async (db) => db["folders"]!.delete(folder));

        await expect(fieldOf("folders", folder, "deletedAt")).resolves.toBeUndefined();
        await expect(fieldOf("notes", lockedNote, "folderId")).resolves.toBeNull();
        await expect(fieldOf("notes", looseNote, "folderId")).resolves.toBeNull();
    });
});
