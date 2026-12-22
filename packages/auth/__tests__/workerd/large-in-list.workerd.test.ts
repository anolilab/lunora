import { env, runInDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import { doExecutor } from "../../src/do-store";
import type { SqlExecutor } from "../../src/sql-store";
import { createSqlAuthStore, d1Executor } from "../../src/sql-store";

/**
 * An `in` list against the real engines, which refuse a statement with more than
 * 100 bound parameters. `node:sqlite` allows far more.
 */

const IDS = Array.from({ length: 100 }, (_, index) => `u${String(index)}`);

/** A page of 100 users by id, as better-auth reads an organization's members. */
const readPage = async (executor: SqlExecutor): Promise<number> => {
    await executor.run(`CREATE TABLE "inList" ("id" TEXT PRIMARY KEY)`, []);
    await executor.run(`INSERT INTO "inList" ("id") SELECT "value" FROM json_each(?)`, [JSON.stringify([...IDS, "outsider"])]);

    const rows = await createSqlAuthStore(executor).read("inList", {
        limit: 100,
        where: [{ connector: "AND", field: "id", mode: "sensitive", operator: "in", value: IDS }],
    });

    return rows.length;
};

describe("createSqlAuthStore reads a 100-id page on workerd", () => {
    it("on D1", async () => {
        expect.assertions(1);

        await expect(readPage(d1Executor(env.TEST_DB))).resolves.toBe(100);
    });

    it("in a Durable Object", async () => {
        expect.assertions(1);

        const stub = env.AUTH_DO.get(env.AUTH_DO.idFromName("large-in-list"));

        await runInDurableObject(stub, async (_instance, state) => {
            await expect(readPage(doExecutor(state.storage))).resolves.toBe(100);
        });
    });
});
