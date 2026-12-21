import type { SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import type { SqlDialect, SqlExec } from "@lunora/sql-store";
import { runSqlGlobalTableMigrations } from "@lunora/sql-store";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { fromPostgresJs } from "../src/create-hyperdrive";
import { mysqlDialect, postgresDialect } from "../src/global-dialect";
import { buildPgExec } from "../src/global-exec";
import { tryCreateMysqlHarness } from "./_helpers/mysql-mem";
import createPgliteHarness from "./_helpers/pglite-exec";

/**
 * A declared table rename finds one of its two tables empty, then an isolate of the release that still writes to it inserts a
 * row before the pass drops it. The drop has to look again at the moment it happens and refuse, or the row is discarded with
 * the table. Run against a real MySQL (`mysql-memory-server`, or `LUNORA_MYSQL_URL`) and a real Postgres (`LUNORA_POSTGRES_URL`,
 * a `postgres://` URL that carries the server's credentials; skipped without it).
 */
const STARTUP_TIMEOUT = 180_000;
const TEST_TIMEOUT = 30_000;

const text = (renamedFrom?: string): ValidatorLike => {
    return { _meta: { column: { notNull: true, ...(renamedFrom === undefined ? {} : { renamedFrom }) } }, kind: "string" };
};

const schemaOf = (table: string, shape: Record<string, ValidatorLike>, extra: Record<string, unknown> = {}): SchemaLike =>
    ({ tables: { [table]: { indexes: [], shape, shardMode: { kind: "global" }, ...extra } } }) as unknown as SchemaLike;

const oldRelease = schemaOf("notes", { body: text(), score: text() });
/** The other release's name for the table, which it provisions empty. */
const newNameOnly = schemaOf("memos", { score: text(), text: text() });
const renamed = schemaOf("memos", { score: text(), text: text("body") }, { renamedFromTable: "notes" });

interface Target {
    close: () => Promise<void>;
    /** From a second connection: try to take a write-compatible lock on `memos` without waiting; the error code when refused. */
    contend?: () => Promise<string | undefined>;
    dialect: SqlDialect;
    exec: SqlExec;
    query: (statement: string) => Promise<Record<string, unknown>[]>;
    /** Quote an identifier the engine's way. */
    quote: (identifier: string) => string;
}

const tablesOf = async (target: Target): Promise<string[]> => {
    const schema = target.dialect.name === "postgres" ? "current_schema()" : "DATABASE()";
    const rows = await target.query(`SELECT table_name AS name FROM information_schema.tables WHERE table_schema = ${schema}`);

    return rows.map((row) => String(row["name"]));
};

const resetTables = async (target: Target): Promise<void> => {
    for (const name of await tablesOf(target)) {
        // eslint-disable-next-line no-await-in-loop -- DDL on one connection, one table at a time.
        await target.query(`DROP TABLE IF EXISTS ${target.quote(name)}`);
    }
};

const insertRow = async (target: Target, table: string, id: string, columns: Record<string, string>): Promise<void> => {
    const names = ["id", "_creationTime", ...Object.keys(columns)].map((name) => target.quote(name)).join(", ");
    const values = [`'${id}'`, "1", ...Object.values(columns).map((value) => `'${value}'`)].join(", ");

    await target.query(`INSERT INTO ${target.quote(table)} (${names}) VALUES (${values})`);
};

const idsOf = async (target: Target, table: string): Promise<string[]> => {
    const rows = await target.query(`SELECT id FROM ${target.quote(table)}`);

    return rows.map((row) => String(row["id"]));
};

/** A server that could not be provisioned is a string: the reason the cases skip. */
type Provisioned = Target | string;

const provisioned = (held: Provisioned | undefined): Target => {
    if (held === undefined || typeof held === "string") {
        throw new Error("the engine was not provisioned");
    }

    return held;
};

/** The exec, with `onProbe` run once, right after the first emptiness read of `table` has answered "empty". */
const racingExec = (target: Target, table: string, onProbe: () => Promise<void>): SqlExec => {
    let fired = false;
    const probe = `FROM ${target.quote(table)} LIMIT 1`;

    return {
        ...target.exec,
        all: async (query, parameters) => {
            const rows = await target.exec.all(query, parameters);

            const due = !fired && query.includes(probe);

            fired ||= due;
            await (due ? onProbe() : undefined);

            return rows;
        },
    };
};

const provisionMysql = async (): Promise<Provisioned> => {
    const { harness, unavailable } = await tryCreateMysqlHarness();

    return harness === undefined
        ? (unavailable ?? "mysqld is not available")
        : {
              close: async () => harness.close(),
              dialect: mysqlDialect,
              exec: harness.exec,
              query: async (statement) => harness.query(statement),
              quote: (identifier) => `\`${identifier}\``,
          };
};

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

/** An embedded Postgres, so the Postgres path runs where no server is configured. One connection: no lock contention to observe. */
const provisionPglite = async (): Promise<Provisioned> => {
    const harness = await createPgliteHarness();

    return {
        close: async () => harness.close(),
        dialect: postgresDialect,
        exec: harness.exec,
        query: async (statement) => harness.query(statement),
        quote: (identifier) => `"${identifier}"`,
    };
};

/** Each engine case runs on an empty database; a case whose server is not there skips with the reason. */
describe.each([
    ["MySQL", provisionMysql],
    ["Postgres (LUNORA_POSTGRES_URL)", provisionPostgres],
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
            expect.assertions(2);

            const { dialect, exec } = provisioned(held);

            await runSqlGlobalTableMigrations(exec, oldRelease, dialect);
            await insertRow(provisioned(held), "notes", "n1", { body: "kept", score: "1" });
            await runSqlGlobalTableMigrations(exec, newNameOnly, dialect);
            await runSqlGlobalTableMigrations(exec, renamed, dialect);

            await expect(idsOf(provisioned(held), "memos")).resolves.toStrictEqual(["n1"]);
            await expect(tablesOf(provisioned(held))).resolves.not.toContain("notes");
        },
        TEST_TIMEOUT,
    );

    it(
        "refuses, and keeps the row, when the other release inserts into the empty new table before the drop",
        async () => {
            expect.assertions(4);

            const { dialect, exec } = provisioned(held);

            await runSqlGlobalTableMigrations(exec, oldRelease, dialect);
            await insertRow(provisioned(held), "notes", "n1", { body: "kept", score: "1" });
            await runSqlGlobalTableMigrations(exec, newNameOnly, dialect);

            const racing = racingExec(provisioned(held), "memos", async () => insertRow(provisioned(held), "memos", "late", { score: "2", text: "late" }));

            await expect(runSqlGlobalTableMigrations(racing, renamed, dialect)).rejects.toThrow(/"memos" gained rows after it was found empty/u);
            await expect(idsOf(provisioned(held), "memos")).resolves.toStrictEqual(["late"]);
            await expect(idsOf(provisioned(held), "notes")).resolves.toStrictEqual(["n1"]);
            // Nothing stays locked behind the refusal: the table takes a write at once.
            await expect(insertRow(provisioned(held), "memos", "after", { score: "3", text: "after" })).resolves.toBeUndefined();
        },
        TEST_TIMEOUT,
    );

    it(
        "refuses, and keeps the row, when the other release inserts into the emptied old table before the drop",
        async () => {
            expect.assertions(2);

            const { dialect, exec } = provisioned(held);

            await runSqlGlobalTableMigrations(exec, oldRelease, dialect);
            await runSqlGlobalTableMigrations(exec, newNameOnly, dialect);
            await insertRow(provisioned(held), "memos", "m1", { score: "1", text: "kept" });

            const racing = racingExec(provisioned(held), "notes", async () => insertRow(provisioned(held), "notes", "late", { body: "late", score: "2" }));

            await expect(runSqlGlobalTableMigrations(racing, renamed, dialect)).rejects.toThrow(/"notes" gained rows after it was found empty/u);
            await expect(idsOf(provisioned(held), "notes")).resolves.toStrictEqual(["late"]);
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
