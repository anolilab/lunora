import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { POSTGRES_URL, provisionPostgres } from "./_helpers/postgres-url";
import renameDataCases from "./_helpers/rename-data-cases";
import type { Provisioned } from "./_helpers/rename-race";
import { provisioned, resetTables, STARTUP_TIMEOUT, TEST_TIMEOUT } from "./_helpers/rename-race";

/**
 * What a declared rename keeps, on the Postgres server `LUNORA_POSTGRES_URL` names. Several connections make isolates that
 * start at once really race; one makes every statement meet the plans the connection prepared before the rename.
 */
describe.skipIf(POSTGRES_URL === "").each([
    ["several connections", async () => provisionPostgres(4)],
    ["one held connection", async () => provisionPostgres(1)],
] as const)("a declared rename — Postgres (LUNORA_POSTGRES_URL), %s", (_connections, provision) => {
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
