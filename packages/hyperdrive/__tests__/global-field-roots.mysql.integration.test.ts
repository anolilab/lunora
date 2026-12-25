import { runSqlGlobalTableMigrations } from "@lunora/sql-store";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createHyperdriveGlobalCtxDb } from "../src/global";
import { mysqlDialect } from "../src/global-dialect";
import { exercise, schema } from "./_helpers/field-roots-cases";
import type { MysqlHarness } from "./_helpers/mysql-mem";
import { tryCreateMysqlHarness } from "./_helpers/mysql-mem";

/** Runs on `mysql-memory-server` or on the server `LUNORA_MYSQL_URL` names. */
const STARTUP_TIMEOUT = 180_000;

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
