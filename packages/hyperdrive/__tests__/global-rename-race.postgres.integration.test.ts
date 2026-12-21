import type { SqlExec } from "@lunora/sql-store";
import { runSqlGlobalTableMigrations } from "@lunora/sql-store";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { fromPostgresJs } from "../src/create-hyperdrive";
import { postgresDialect } from "../src/global-dialect";
import { buildPgExec } from "../src/global-exec";
import type { Provisioned } from "./_helpers/rename-race";
import {
    carriesRowsOver,
    idsOf,
    insertRow,
    newNameOnly,
    oldRelease,
    provisioned,
    refusesWhenNewTableGainsRows,
    refusesWhenOldTableGainsRows,
    renamed,
    resetTables,
    STARTUP_TIMEOUT,
    TEST_TIMEOUT,
} from "./_helpers/rename-race";

/**
 * The same race cases on a Postgres server named by `LUNORA_POSTGRES_URL` (a `postgres://` URL that carries the server's
 * credentials), plus the lock only a second connection can show. Skipped without it, so it is not one of the MySQL job's suites.
 */
const POSTGRES_URL = process.env["LUNORA_POSTGRES_URL"] ?? "";

/** A database of its own on the server, so the case's tables never meet another suite's. */
const provisionPostgres = async (): Promise<Provisioned> => {
    if (POSTGRES_URL === "") {
        return "LUNORA_POSTGRES_URL is not set";
    }

    const url = new URL(POSTGRES_URL);
    const database = `lunora_race_${String(process.pid)}_${Date.now().toString(36)}`;
    const admin = postgres(url.href, { fetch_types: false, max: 1 });

    await admin.unsafe(`CREATE DATABASE "${database}"`);

    url.pathname = `/${database}`;

    const client = postgres(url.href, { fetch_types: false, max: 4 });

    return {
        close: async () => {
            await client.end();
            await admin.unsafe(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
            await admin.end();
        },
        contend: async () => {
            try {
                await client.begin(async (other) => other.unsafe(`LOCK TABLE "memos" IN ROW EXCLUSIVE MODE NOWAIT`));
            } catch (error) {
                return (error as { code?: string }).code;
            }

            return undefined;
        },
        dialect: postgresDialect,
        exec: buildPgExec(fromPostgresJs(() => client as never)),
        query: async (statement) => [...(await client.unsafe(statement))] as Record<string, unknown>[],
        quote: (identifier) => `"${identifier}"`,
    };
};

describe.skipIf(POSTGRES_URL === "")("a declared table rename racing the other release — Postgres (LUNORA_POSTGRES_URL)", () => {
    let held: Provisioned | undefined;

    beforeAll(async () => {
        held = await provisionPostgres();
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

/** Only a server with a second connection can show the lock: pglite is one connection, and the MySQL harness hides its pool. */
describe.skipIf(POSTGRES_URL === "")("a declared table rename racing the other release — lock on Postgres (LUNORA_POSTGRES_URL)", () => {
    let held: Provisioned | undefined;

    beforeAll(async () => {
        held = await provisionPostgres();
    }, STARTUP_TIMEOUT);

    afterAll(async () => {
        await (typeof held === "string" ? undefined : held?.close());
    });

    it(
        "holds the lock on the empty table while it re-checks it, so another connection cannot write meanwhile",
        async () => {
            expect.assertions(2);

            const target = provisioned(held);

            await runSqlGlobalTableMigrations(target.exec, oldRelease, target.dialect);
            await insertRow(target, "notes", "n1", { body: "kept", score: "1" });
            await runSqlGlobalTableMigrations(target.exec, newNameOnly, target.dialect);

            // The re-check inside the transaction is the first read of `memos` made through its connection.
            let refusal: string | undefined = "never tried";
            let tried = false;
            const probing: SqlExec = {
                ...target.exec,
                transaction: async (work) =>
                    (target.exec.transaction as NonNullable<SqlExec["transaction"]>)(async (tx) =>
                        work({
                            ...tx,
                            all: async (query, parameters) => {
                                const rows = await tx.all(query, parameters);
                                const due = !tried && query.includes(`FROM ${target.quote("memos")} LIMIT 1`);

                                tried ||= due;
                                refusal = due ? await target.contend?.() : refusal;

                                return rows;
                            },
                        }),
                    ),
            };

            await runSqlGlobalTableMigrations(probing, renamed, target.dialect);

            // 55P03: lock_not_available.
            expect(refusal).toBe("55P03");
            await expect(idsOf(target, "memos")).resolves.toStrictEqual(["n1"]);
        },
        TEST_TIMEOUT,
    );
});
