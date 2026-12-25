import { runSqlGlobalTableMigrations } from "@lunora/sql-store";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createHyperdriveGlobalCtxDb } from "../src/global";
import { postgresDialect } from "../src/global-dialect";
import { exercise, schema } from "./_helpers/field-roots-cases";
import { provisionPostgres } from "./_helpers/postgres-url";

/** Runs on the server `LUNORA_POSTGRES_URL` names. */
const TEST_TIMEOUT = 60_000;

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
