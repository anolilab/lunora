import { DatabaseSync } from "node:sqlite";

import type { SqlExec } from "@lunora/shard-engine";
import { v } from "@lunora/values";
import { describe, expect, it } from "vitest";

import type { FacadeWriterLike } from "../src/facade";
import { createInProcessRuntime, resolveInProcessIdentity } from "../src/in-process";
import type { Middleware } from "../src/index";
import { definePolicy, initLunora, rls } from "../src/index";
import { defineSchema, defineTable } from "../src/schema";

/**
 * An rls() policy keyed on a table name the schema no longer holds applies to nothing. After a `.renamedFrom()` rename the
 * rows live under the new name, so a policy still written for the old one must be refused: unless the table declares
 * `.rls("required")` the renamed table would otherwise be served without the filter the author wrote.
 *
 * Over the real shard engine on `node:sqlite`, as the mask twin: rows written under the old schema, the schema swapped for
 * the renamed one on the same database, and a procedure reading through a policy nobody edited.
 */
const before = defineSchema({ users: defineTable({ name: v.string(), owner: v.string() }) });
const tableRenamed = defineSchema({ accounts: defineTable({ name: v.string(), owner: v.string() }).renamedFrom("users") });
const guardedRenamed = defineSchema({ accounts: defineTable({ name: v.string(), owner: v.string() }).renamedFrom("users") }).rls("required");

const lunora = initLunora.dataModel<Record<string, never>>().create();

const nodeSqlExec = (): SqlExec => {
    const database = new DatabaseSync(":memory:");

    return {
        exec: <Row>(query: string, ...params: unknown[]) => {
            const rows = database.prepare(query).all(...(params as never[])) as Row[];

            return { one: () => rows[0] as Row, [Symbol.iterator]: () => rows[Symbol.iterator](), toArray: () => rows };
        },
    };
};

const writerFor = (schema: ReturnType<typeof defineSchema>, sql: SqlExec, guarded = false): FacadeWriterLike => {
    const writers = createInProcessRuntime(schema, { sql }).createWriters(resolveInProcessIdentity(null));

    return (guarded ? writers.database : writers.rawDatabase) as unknown as FacadeWriterLike;
};

const openRenamed = async (after: ReturnType<typeof defineSchema>, guarded = false): Promise<FacadeWriterLike> => {
    const sql = nodeSqlExec();

    await (writerFor(before, sql) as unknown as { insert: (table: string, row: Record<string, unknown>) => Promise<string> }).insert("users", {
        name: "ada",
        owner: "someone else",
    });

    return writerFor(after, sql, guarded);
};

const ownRowsOf = (table: string) =>
    definePolicy({
        on: "read",
        table,
        when: () => {
            return { owner: "u1" };
        },
    });

const rlsForTest = (policies: unknown[]): Middleware<any, any> => (rls as unknown as (p: unknown[]) => Middleware<any, any>)(policies);

const readAll = async (db: FacadeWriterLike, table: string, policyTable: string): Promise<unknown> =>
    lunora.query
        .use(rlsForTest([ownRowsOf(policyTable)]))
        .query(async ({ ctx }) => (ctx.db as unknown as { query: (name: string) => { collect: () => Promise<unknown> } }).query(table).collect())
        .handler(
            {
                auth: {
                    getIdentity: async () => {
                        return { roles: [], userId: "u1" };
                    },
                    userId: "u1",
                },
                db,
            },
            {},
        );

describe("rls — a policy naming a table the schema no longer holds is refused", () => {
    it("filters the renamed table once the policy follows the rename", async () => {
        expect.assertions(1);

        const db = await openRenamed(tableRenamed);

        await expect(readAll(db, "accounts", "accounts")).resolves.toStrictEqual([]);
    });

    it("refuses the policy still keyed on the old table name instead of serving every row", async () => {
        expect.assertions(1);

        const db = await openRenamed(tableRenamed);

        await expect(readAll(db, "accounts", "users")).rejects.toMatchObject({ code: "RLS_POLICY_UNKNOWN_TABLE" });
    });

    it("names the stale table and tells the author to follow the rename", async () => {
        expect.assertions(1);

        const db = await openRenamed(tableRenamed);

        await expect(readAll(db, "accounts", "users")).rejects.toThrow(/table "users".*\.renamedFrom\(\)/u);
    });

    it("refuses the stale policy on the guarded writer of a required-RLS schema too", async () => {
        expect.assertions(2);

        const db = await openRenamed(guardedRenamed, true);

        await expect(readAll(db, "accounts", "users")).rejects.toMatchObject({ code: "RLS_POLICY_UNKNOWN_TABLE" });
        await expect(readAll(db, "accounts", "accounts")).resolves.toStrictEqual([]);
    });
});
