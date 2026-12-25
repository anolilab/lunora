import type { SchemaLike } from "@lunora/shard-engine";
import { describe, expect, it } from "vitest";

import { initLunora, mask } from "../../server/src/index";
import createSqliteExec from "../../shard-engine/__tests__/_helpers/node-sqlite";
import { createShardCtxDb, runShardMigrations } from "../../shard-engine/src/ctx-db";
import { v } from "../../values/src/v";
import { createD1CtxDb, runD1GlobalTableMigrations } from "../src/d1-ctx-db";
import { createD1Exec } from "./_helpers/node-sqlite-d1";

const schema = {
    tables: { users: { indexes: [], shape: { name: v.string(), ssn: v.string() }, shardMode: { kind: "global" } } },
} as unknown as SchemaLike;

const lunora = initLunora.dataModel<Record<string, never>>().create();

const RAW_SSN = "123-45-6789";

/** The shard facade over a D1 writer, the composition the runtime uses; `mask()` goes on top of it. */
const setup = async (): Promise<any> => {
    const { exec } = createD1Exec();

    await runD1GlobalTableMigrations(exec, schema);

    const d1: any = createD1CtxDb({ exec, idGenerator: () => crypto.randomUUID(), schema });

    await d1.insert("users", { name: "Ada", ssn: RAW_SSN });
    await d1.insert("users", { name: "Bob", ssn: "987-65-4321" });

    const { sql } = createSqliteExec();

    runShardMigrations(sql, schema);

    return createShardCtxDb({ clock: () => 1_700_000_000_000, globalDb: { writerFor: () => d1 }, schema, sql });
};

const masked = async (run: (db: any) => Promise<unknown>) =>
    lunora.query
        .use((mask as any)({ users: { ssn: "redact" } }))
        .query(async ({ ctx }) => run((ctx as any).db))
        .handler(
            {
                auth: {
                    getIdentity: async () => {
                        return { roles: [], userId: "u1" };
                    },
                    userId: "u1",
                },
                db: await setup(),
            },
            {},
        );

describe("mask() over a global table read with a differently cased field name", () => {
    it("refuses the exact masked name in groupBy", async () => {
        expect.assertions(1);

        await expect(masked((db) => db.groupBy("users", { by: ["ssn"] }))).rejects.toMatchObject({ code: "MASK_UNSUPPORTED" });
    });

    it("keeps the findMany output redacted", async () => {
        expect.assertions(1);

        const page: any = await masked((db) => db.findMany("users", {}));

        expect(page.page.map((row: any) => row.ssn)).not.toContain(RAW_SSN);
    });

    it("refuses a where on a case variant of the masked field", async () => {
        expect.assertions(1);

        await expect(masked((db) => db.count("users", { where: { SSN: { gte: "123-45-0000" } } }))).rejects.toMatchObject({
            code: "BAD_REQUEST",
            message: expect.stringContaining('"SSN"'),
        });
    });

    it("refuses a groupBy key and a reducer field spelled in another case", async () => {
        expect.assertions(2);

        await expect(masked((db) => db.groupBy("users", { by: ["SSN"] }))).rejects.toMatchObject({
            code: "BAD_REQUEST",
            message: expect.stringContaining('"SSN"'),
        });
        await expect(masked((db) => db.groupBy("users", { agg: { field: "sSN", op: "max" }, by: ["name"] }))).rejects.toMatchObject({
            code: "BAD_REQUEST",
            message: expect.stringContaining('"sSN"'),
        });
    });

    it("refuses an aggregate over a case variant of the masked field", async () => {
        expect.assertions(1);

        await expect(masked((db) => db.aggregate("users", { field: "SSN", op: "max" }))).rejects.toMatchObject({
            code: "BAD_REQUEST",
            message: expect.stringContaining('"SSN"'),
        });
    });

    it("refuses an orderBy and a findFirst on a case variant of the masked field", async () => {
        expect.assertions(2);

        await expect(masked((db) => db.findMany("users", { orderBy: [{ SSN: "desc" }] }))).rejects.toMatchObject({
            code: "BAD_REQUEST",
            message: expect.stringContaining('"SSN"'),
        });
        await expect(masked((db) => db.findFirst("users", { where: { SSN: RAW_SSN } }))).rejects.toMatchObject({
            code: "BAD_REQUEST",
            message: expect.stringContaining('"SSN"'),
        });
    });
});
