import type { SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { runSqlGlobalTableMigrations } from "@lunora/sql-store";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createHyperdriveGlobalCtxDb } from "../src/global";
import { mysqlDialect } from "../src/global-dialect";
import type { MysqlHarness } from "./_helpers/mysql-mem";
import { tryCreateMysqlHarness } from "./_helpers/mysql-mem";

/**
 * A declared column rename that changes only the case of a name, against a real MySQL. The server folds identifiers by the
 * collation of its catalog, so `Ä` and `ä` are the same column name there while `a` and `ä` are not. Runs on
 * `mysql-memory-server` as the other MySQL suites do, or on a server you run with `LUNORA_MYSQL_URL` (see the helper).
 */
const STARTUP_TIMEOUT = 180_000;
const TEST_TIMEOUT = 30_000;

const text = (renamedFrom?: string): ValidatorLike => {
    return { _meta: { column: { notNull: true, ...(renamedFrom === undefined ? {} : { renamedFrom }) } }, kind: "string" };
};

const schemaOf = (field: string, renamedFrom?: string): SchemaLike =>
    ({ tables: { notes: { indexes: [], shape: { [field]: text(renamedFrom) }, shardMode: { kind: "global" } } } }) as unknown as SchemaLike;

let harness: MysqlHarness;
let unavailable: string | undefined;

const columns = async (): Promise<string[]> => {
    const rows = await harness.query("SELECT column_name AS name FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'notes'");

    return rows.map((row) => String(row["name"])).toSorted((left, right) => left.localeCompare(right));
};

const valueOf = async (field: string): Promise<unknown> => {
    const [row] = await harness.query(`SELECT \`${field}\` AS value FROM \`notes\``);

    return row?.["value"];
};

describe("a declared case-only column rename — MySQL integration", () => {
    beforeAll(async () => {
        const result = await tryCreateMysqlHarness();

        if (result.harness) {
            harness = result.harness;
        } else {
            unavailable = result.unavailable;
        }
    }, STARTUP_TIMEOUT);

    beforeEach(async (context) => {
        if (unavailable !== undefined) {
            context.skip(unavailable);
        }

        await harness.query("DROP TABLE IF EXISTS `notes`");
        await harness.query("DROP TABLE IF EXISTS `__cdc_log`");
    });

    afterAll(async () => {
        await harness?.close();
    });

    it.each([
        ["an ASCII name", "Title", "title"],
        ["a name with a non-ASCII capital", "Ärger", "ärger"],
        ["a name whose only capital is non-ASCII", "École", "école"],
        ["a name in the other direction", "ärger", "Ärger"],
    ])(
        "renames %s in place, keeps the rows, and is idempotent on retry",
        async (_name, from, to) => {
            expect.assertions(5);

            await runSqlGlobalTableMigrations(harness.exec, schemaOf(from), mysqlDialect);
            await createHyperdriveGlobalCtxDb({ engine: "mysql", exec: harness.exec, schema: schemaOf(from) }).insert(
                "notes",
                { _id: "n1", [from]: "kept" },
                { allowExplicitId: true },
            );

            const renamed = schemaOf(to, from);

            await runSqlGlobalTableMigrations(harness.exec, renamed, mysqlDialect);

            const held = await columns();

            expect(held).toContain(to);
            expect(held.includes(from)).toBe(from === to);
            await expect(valueOf(to)).resolves.toBe("kept");

            // A second pass, as a retry or another isolate runs it, changes nothing and does not refuse.
            await expect(runSqlGlobalTableMigrations(harness.exec, renamed, mysqlDialect)).resolves.toBeUndefined();
            await expect(columns()).resolves.toStrictEqual(held);
        },
        TEST_TIMEOUT,
    );
});
