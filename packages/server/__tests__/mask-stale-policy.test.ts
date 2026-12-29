import type { SqlExec } from "@lunora/shard-engine";
import { v } from "@lunora/values";
import { describe, expect, it } from "vitest";

import type { FacadeWriterLike } from "../src/facade";
import { createInProcessRuntime, resolveInProcessIdentity } from "../src/in-process";
import type { MaskPolicies, Middleware } from "../src/index";
import { definePolicy, initLunora, mask, rls } from "../src/index";
import { defineSchema, defineTable } from "../src/schema";
import nodeSqlExec from "./_helpers/node-sqlite";

/**
 * A mask keyed on a name the schema no longer holds covers nothing. After a `.renamedFrom()` rename the stored values
 * moved to the new name, so a policy still written for the old one must be refused rather than serve them in the clear.
 *
 * Over the real shard engine on `node:sqlite`: the rows are written under the old schema, the schema is then swapped
 * for the renamed one on the same database, and the procedure reads through a mask nobody edited.
 */
const before = defineSchema({ users: defineTable({ name: v.string(), ssn: v.string() }) });
const columnRenamed = defineSchema({ users: defineTable({ name: v.string(), taxId: v.string().renamedFrom("ssn") }) });
const tableRenamed = defineSchema({ accounts: defineTable({ name: v.string(), ssn: v.string() }).renamedFrom("users") });

const guardedRenamed = defineSchema({ users: defineTable({ name: v.string(), taxId: v.string().renamedFrom("ssn") }).public() }).rls("required");

const lunora = initLunora.dataModel<Record<string, never>>().create();

const writerFor = (schema: ReturnType<typeof defineSchema>, sql: SqlExec, guarded = false): FacadeWriterLike => {
    const writers = createInProcessRuntime(schema, { sql }).createWriters(resolveInProcessIdentity(null));

    return (guarded ? writers.database : writers.rawDatabase) as unknown as FacadeWriterLike;
};

/** Seed one row under the pre-rename schema, then open the same database under `after`; `guarded` is the `.rls("required")` writer production hands a handler. */
const openRenamed = async (after: ReturnType<typeof defineSchema>, guarded = false): Promise<FacadeWriterLike> => {
    const sql = nodeSqlExec();

    await (writerFor(before, sql) as unknown as { insert: (table: string, row: Record<string, unknown>) => Promise<string> }).insert("users", {
        name: "ada",
        ssn: "111-11-1111",
    });

    return writerFor(after, sql, guarded);
};

const maskForTest = (policies: MaskPolicies<any>): Middleware<any, any> => (mask as unknown as (p: MaskPolicies<any>) => Middleware<any, any>)(policies);

/** `collect()` of `table` through a query behind `chain`, first step outermost. */
const readThrough = async (db: FacadeWriterLike, chain: Middleware<any, any>[], table: string): Promise<unknown> => {
    let builder = lunora.query;

    for (const step of chain) {
        builder = builder.use(step) as typeof builder;
    }

    return builder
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
};

const readAll = async (db: FacadeWriterLike, policies: MaskPolicies<any>, table: string): Promise<unknown> => readThrough(db, [maskForTest(policies)], table);

describe("mask — a policy naming a table or column the schema no longer holds is refused", () => {
    it("serves a renamed column masked once the policy follows the rename", async () => {
        expect.assertions(1);

        const db = await openRenamed(columnRenamed);

        await expect(readAll(db, { users: { taxId: "redact" } }, "users")).resolves.toMatchObject([{ name: "ada", taxId: null }]);
    });

    it("refuses the policy still keyed on the old column name instead of returning the value in the clear", async () => {
        expect.assertions(1);

        const db = await openRenamed(columnRenamed);

        await expect(readAll(db, { users: { ssn: "redact" } }, "users")).rejects.toMatchObject({ code: "MASK_UNSUPPORTED" });
    });

    it("refuses the policy still keyed on the old table name", async () => {
        expect.assertions(2);

        const db = await openRenamed(tableRenamed);

        await expect(readAll(db, { users: { ssn: "redact" } }, "accounts")).rejects.toMatchObject({ code: "MASK_UNSUPPORTED" });
        await expect(readAll(db, { accounts: { ssn: "redact" } }, "accounts")).resolves.toMatchObject([{ ssn: null }]);
    });

    it("names the stale column and tells the author to follow the rename", async () => {
        expect.assertions(1);

        const db = await openRenamed(columnRenamed);

        await expect(readAll(db, { users: { ssn: "redact" } }, "users")).rejects.toThrow(/"users\.ssn".*\.renamedFrom\(\)/u);
    });

    it("refuses the stale policy on the guarded writer of a required-RLS schema, and serves the current one masked", async () => {
        expect.assertions(2);

        const db = await openRenamed(guardedRenamed, true);

        await expect(readAll(db, { users: { ssn: "redact" } }, "users")).rejects.toMatchObject({ code: "MASK_UNSUPPORTED" });
        await expect(readAll(db, { users: { taxId: "redact" } }, "users")).resolves.toMatchObject([{ taxId: null }]);
    });

    it("refuses the stale policy behind an rls() step and behind a second mask()", async () => {
        expect.assertions(3);

        const db = await openRenamed(columnRenamed);
        const open = definePolicy({
            on: "read",
            table: "users",
            when: () => {
                return {};
            },
        });

        await expect(readThrough(db, [rls([open] as never) as never, maskForTest({ users: { ssn: "redact" } })], "users")).rejects.toMatchObject({
            code: "MASK_UNSUPPORTED",
        });
        // The stale one is the inner mask: the outer, current one hands it a wrapped writer, which still carries the schema's columns.
        await expect(readThrough(db, [maskForTest({ users: { ssn: "redact" } }), maskForTest({ users: { taxId: "redact" } })], "users")).rejects.toMatchObject({
            code: "MASK_UNSUPPORTED",
        });
        await expect(
            readThrough(db, [maskForTest({ users: { taxId: "redact" } }), maskForTest({ users: { taxId: "redact" } })], "users"),
        ).resolves.toMatchObject([{ taxId: null }]);
    });

    it("lets a policy name a system column", async () => {
        expect.assertions(1);

        const db = await openRenamed(columnRenamed);

        await expect(readAll(db, { users: { _creationTime: "redact", taxId: "redact" } }, "users")).resolves.toHaveLength(1);
    });
});
