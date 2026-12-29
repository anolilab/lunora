import type { ColumnMetaLike, DatabaseWriterLike, SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { runSqlGlobalTableMigrations } from "@lunora/sql-store";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createHyperdriveGlobalCtxDb } from "../src/global";
import { mysqlDialect, postgresDialect } from "../src/global-dialect";
import type { MysqlHarness } from "./_helpers/mysql-mem";
import { tryCreateMysqlHarness } from "./_helpers/mysql-mem";
import { COMBOS, nullPlacementOrder, pageAll } from "./_helpers/null-placement";
import type { PgliteHarness } from "./_helpers/pglite-exec";
import createPgliteHarness from "./_helpers/pglite-exec";

/**
 * `orderBy: [{ score: { sort, nulls } }]` on a `.global()` table over a real Postgres and a real MySQL.
 *
 * Postgres is given the placement as an explicit `NULLS FIRST/LAST`; MySQL has no such clause, so a
 * non-default placement is emulated with a leading `(score IS NULL)` sort key. Both must agree with the
 * keyset seek, or paging a page boundary inside the NULL run skips or repeats rows. The paged result is
 * checked against an independent reference sort, so an ORDER BY and a seek that were wrong in the same way
 * would not pass.
 *
 * MySQL is provisioned by `mysql-memory-server`; where that download is blocked the MySQL half skips with the
 * captured reason, exactly as `global-collation-parity.test.ts` does.
 */
const STARTUP_TIMEOUT = 180_000;
const TEST_TIMEOUT = 30_000;

const col = (kind: string, column: Partial<ColumnMetaLike> = {}): ValidatorLike => {
    return { _meta: { column: { notNull: true, ...column } }, kind };
};

const schema: SchemaLike = {
    tables: {
        items: {
            indexes: [],
            shape: { score: col("number", { notNull: false }) },
            shardMode: { kind: "global" },
        },
    },
};

/** Four NULLs and a tie on 3, so a page boundary lands inside the NULL run and inside a tie. */
const ROWS: [string, null | number][] = [
    ["a", null],
    ["b", 3],
    ["c", null],
    ["d", 1],
    ["e", null],
    ["f", 3],
    ["g", 2],
    ["h", null],
];

let mysql: MysqlHarness;
let mysqlUnavailable: string | undefined;
let pg: PgliteHarness;

const seed = async (engine: "mysql" | "postgres"): Promise<DatabaseWriterLike> => {
    const exec = engine === "mysql" ? mysql.exec : pg.exec;

    await runSqlGlobalTableMigrations(exec, schema, engine === "mysql" ? mysqlDialect : postgresDialect);

    const writer = createHyperdriveGlobalCtxDb({ clock: () => 1_700_000_000_000, engine, exec, schema });

    for (const [id, score] of ROWS) {
        // eslint-disable-next-line no-await-in-loop -- deterministic seed order on a single shared connection
        await writer.insert("items", score === null ? { _id: id } : { _id: id, score }, { allowExplicitId: true });
    }

    return writer;
};

describe.each([["postgres"], ["mysql"]] as const)("global store — orderBy null placement on %s", (engine) => {
    beforeAll(async () => {
        if (engine === "mysql") {
            const result = await tryCreateMysqlHarness();

            if (result.harness) {
                mysql = result.harness;
            } else {
                mysqlUnavailable = result.unavailable;
            }
        }
    }, STARTUP_TIMEOUT);

    beforeEach(async (context) => {
        if (engine === "mysql") {
            if (mysqlUnavailable !== undefined) {
                context.skip(mysqlUnavailable);
            }

            await mysql.query("DROP TABLE IF EXISTS `items`");
        } else {
            pg = await createPgliteHarness();
        }
    });

    afterEach(async () => {
        if (engine === "postgres") {
            await pg?.close();
        }
    });

    afterAll(async () => {
        await mysql?.close();
    });

    it.each(COMBOS)(
        "pages $sort with nulls $nulls in the reference order, with no row skipped or repeated",
        async (combo) => {
            expect.assertions(2);

            const writer = await seed(engine);
            const unpaged = await writer.findMany("items", { orderBy: [{ score: combo }] });

            expect(unpaged.page.map((row) => String(row["_id"]))).toStrictEqual(nullPlacementOrder(ROWS, combo));
            await expect(pageAll(writer, "items", "score", combo)).resolves.toStrictEqual(nullPlacementOrder(ROWS, combo));
        },
        TEST_TIMEOUT,
    );
});
