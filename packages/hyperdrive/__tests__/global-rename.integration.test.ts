import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import renameDataCases from "./_helpers/rename-data-cases";
import { provisionMysql, provisionPglite } from "./_helpers/rename-engines";
import type { Provisioned } from "./_helpers/rename-race";
import { provisioned, resetTables, STARTUP_TIMEOUT, TEST_TIMEOUT } from "./_helpers/rename-race";

/**
 * What a declared rename keeps, on a real MySQL (`mysql-memory-server`, or `LUNORA_MYSQL_URL`) and an embedded Postgres. The
 * twin on a Postgres server is `global-rename.postgres.integration.test.ts`.
 */
describe.each([
    ["MySQL", provisionMysql],
    ["Postgres (pglite)", provisionPglite],
] as const)("a declared rename — %s", (_engine, provision) => {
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

    it.each(renameDataCases)(
        "%s",
        async (_name, run) => {
            expect.hasAssertions();

            await run(provisioned(held), async () => resetTables(provisioned(held)));
        },
        TEST_TIMEOUT,
    );
});
