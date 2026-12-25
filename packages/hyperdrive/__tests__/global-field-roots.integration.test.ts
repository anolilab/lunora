import type { SchemaLike } from "@lunora/shard-engine";
import { runSqlGlobalTableMigrations } from "@lunora/sql-store";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { v } from "../../values/src/v";
import { createHyperdriveGlobalCtxDb } from "../src/global";
import { mysqlDialect, postgresDialect } from "../src/global-dialect";
import type { MysqlHarness } from "./_helpers/mysql-mem";
import { tryCreateMysqlHarness } from "./_helpers/mysql-mem";
import { provisionPostgres } from "./_helpers/postgres-url";

/**
 * A field name is quoted as an SQL identifier, and MySQL resolves identifiers case-insensitively: a case variant of a
 * declared column, or a column the schema no longer declares, must be refused rather than read. Runs on
 * `mysql-memory-server` or on the server `LUNORA_MYSQL_URL` names, and on `LUNORA_POSTGRES_URL` for Postgres.
 */
const STARTUP_TIMEOUT = 180_000;
const TEST_TIMEOUT = 60_000;

const schema = {
    tables: { emps: { indexes: [], shape: { name: v.string(), salary: v.number(), ssn: v.string() }, shardMode: { kind: "global" } } },
} as unknown as SchemaLike;

const refused = (field: string) => expect.objectContaining({ code: "BAD_REQUEST", message: expect.stringContaining(`"${field}"`) });

const exercise = async (writer: any): Promise<void> => {
    await writer.insert("emps", { name: "Ada", salary: 123_456, ssn: "123-45-6789" });

    await expect(writer.aggregate("emps", { field: "salary", op: "max" })).resolves.toBe(123_456);
    await expect(writer.groupBy("emps", { by: ["name"] })).resolves.toHaveLength(1);

    await expect(writer.groupBy("emps", { by: ["SSN"] })).rejects.toStrictEqual(refused("SSN"));
    await expect(writer.aggregate("emps", { field: "SALARY", op: "max" })).rejects.toStrictEqual(refused("SALARY"));
    await expect(writer.groupBy("emps", { agg: { field: "Salary", op: "max" }, by: ["name"] })).rejects.toStrictEqual(refused("Salary"));
    await expect(writer.findMany("emps", { where: { SSN: "123-45-6789" } })).rejects.toStrictEqual(refused("SSN"));
    await expect(writer.findMany("emps", { orderBy: [{ SSN: "asc" }] })).rejects.toStrictEqual(refused("SSN"));
    await expect(writer.findMany("emps", { where: { legacySecret: "hunter2" } })).rejects.toStrictEqual(refused("legacySecret"));
    await expect(writer.findMany("emps", { where: { legacySecret: { gt: "a" } } })).rejects.toStrictEqual(refused("legacySecret"));
    await expect(writer.findMany("emps", { orderBy: [{ legacySecret: "asc" }] })).rejects.toStrictEqual(refused("legacySecret"));
};

describe("global field roots on MySQL", () => {
    let harness: MysqlHarness;
    let unavailable: string | undefined;

    beforeAll(async () => {
        const result = await tryCreateMysqlHarness();

        if (result.harness) {
            harness = result.harness;
        } else {
            unavailable = result.unavailable;
        }
    }, STARTUP_TIMEOUT);

    beforeEach((context) => {
        if (unavailable !== undefined) {
            context.skip(unavailable);
        }
    });

    afterAll(async () => {
        await harness?.close();
    });

    it("refuses case variants and undeclared columns", async () => {
        expect.hasAssertions();

        await runSqlGlobalTableMigrations(harness.exec, schema, mysqlDialect);
        await harness.query("ALTER TABLE `emps` ADD COLUMN `legacySecret` VARCHAR(40)");
        await exercise(createHyperdriveGlobalCtxDb({ clock: () => 1, engine: "mysql", exec: harness.exec, schema }));
    });
});

describe("global field roots on Postgres", () => {
    let target: Exclude<Awaited<ReturnType<typeof provisionPostgres>>, string>;
    let unavailable: string | undefined;

    beforeAll(async () => {
        const result = await provisionPostgres();

        if (typeof result === "string") {
            unavailable = result;
        } else {
            target = result;
        }
    }, TEST_TIMEOUT);

    beforeEach((context) => {
        if (unavailable !== undefined) {
            context.skip(unavailable);
        }
    });

    afterAll(async () => {
        await target?.close();
    });

    it("refuses case variants and undeclared columns", async () => {
        expect.hasAssertions();

        await runSqlGlobalTableMigrations(target.exec, schema, postgresDialect);
        await target.exec.run(`ALTER TABLE "emps" ADD COLUMN "legacySecret" TEXT`, []);
        await exercise(createHyperdriveGlobalCtxDb({ clock: () => 1, engine: "postgres", exec: target.exec, schema }));
    });
});
