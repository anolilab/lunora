import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { provisionMysql, provisionPglite } from "./_helpers/rename-engines";
import type { Provisioned } from "./_helpers/rename-race";
import {
    carriesRowsOver,
    provisioned,
    refusesWhenNewTableGainsRows,
    refusesWhenOldTableGainsRows,
    resetTables,
    STARTUP_TIMEOUT,
    TEST_TIMEOUT,
} from "./_helpers/rename-race";

/**
 * Run against a real MySQL (`mysql-memory-server`, or `LUNORA_MYSQL_URL`) and an embedded Postgres. The CI job that runs this file
 * fails on a skipped case, so a Postgres server configured by URL lives in `global-rename-race.postgres.integration.test.ts`.
 * Each engine case runs on an empty database; a case whose server is not there skips with the reason.
 */
describe.each([
    ["MySQL", provisionMysql],
    ["Postgres (pglite)", provisionPglite],
] as const)("a declared table rename racing the other release — %s", (_engine, provision) => {
    let held: Provisioned | undefined;

    beforeAll(async () => {
        held = await provision();
    }, STARTUP_TIMEOUT);

    beforeEach(async (context) => {
        context.skip(typeof held === "string", typeof held === "string" ? held : "");
        await resetTables(provisioned(held));
    });

    afterAll(async () => {
        await (typeof held === "string" ? undefined : held?.close());
    });

    it(
        "carries the rows over when the empty table stays empty",
        async () => {
            expect.assertions(3);

            await expect(carriesRowsOver(provisioned(held))).resolves.toBeUndefined();
        },
        TEST_TIMEOUT,
    );

    it(
        "refuses, and keeps the row, when the other release inserts into the empty new table before the drop",
        async () => {
            expect.assertions(5);

            await expect(refusesWhenNewTableGainsRows(provisioned(held))).resolves.toBeUndefined();
        },
        TEST_TIMEOUT,
    );

    it(
        "refuses, and keeps the row, when the other release inserts into the emptied old table before the drop",
        async () => {
            expect.assertions(3);

            await expect(refusesWhenOldTableGainsRows(provisioned(held))).resolves.toBeUndefined();
        },
        TEST_TIMEOUT,
    );
});
