import mysql from "mysql2/promise";
import { Client, Pool } from "pg";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { HyperdriveLike, Mysql2Like, NodePgLike, PostgresJsLike } from "../src";
import { createHyperdrive, fromMysql2, fromNodePg, fromPostgresJs } from "../src";
import type { MysqlHarness } from "./_helpers/mysql-mem";
import { tryCreateMysqlHarness } from "./_helpers/mysql-mem";
import type { PgliteWireHarness } from "./_helpers/pglite-wire";
import createPgliteWireHarness from "./_helpers/pglite-wire";

const fakeBinding = (): HyperdriveLike => {
    return {
        connectionString: "postgres://app:secret@hyperdrive.local:5432/appdb", // gitleaks:allow -- test fixture connection string, not a real secret
        database: "appdb",
        host: "hyperdrive.local",
        password: "secret",
        port: 5432,
        user: "app",
    };
};

describe("createHyperdrive", () => {
    it("passes the binding connection string through verbatim", () => {
        expect.assertions(1);

        const { connectionString } = createHyperdrive(fakeBinding());

        expect(connectionString).toBe("postgres://app:secret@hyperdrive.local:5432/appdb"); // gitleaks:allow -- test fixture connection string, not a real secret
    });

    it("does not read the discrete fields when only the connection string is used", () => {
        expect.assertions(1);

        // A host may refuse its discrete fields (the Node binding does for a URL that requires TLS).
        const refusing = Object.defineProperty({ ...fakeBinding() }, "host", {
            get: () => {
                throw new Error("discrete fields refused");
            },
        });

        expect(createHyperdrive(refusing).connectionString).toBe("postgres://app:secret@hyperdrive.local:5432/appdb"); // gitleaks:allow -- test fixture connection string, not a real secret
    });

    it("lifts the discrete connection parts into config", () => {
        expect.assertions(1);

        const { config } = createHyperdrive(fakeBinding());

        expect(config).toStrictEqual({
            database: "appdb",
            host: "hyperdrive.local",
            password: "secret",
            port: 5432,
            user: "app",
        });
    });
});

describe("fromNodePg", () => {
    it("delegates to the driver's query and returns its rows", async () => {
        expect.assertions(3);

        const rows = [{ id: "1" }, { id: "2" }];
        const query = vi.fn<NodePgLike["query"]>().mockResolvedValue({ rows });
        const driver: NodePgLike = { query };

        const sql = fromNodePg(() => driver);
        const result = await sql.query<{ id: string }>("select id from t where org = $1", ["acme"]);

        expect(result).toBe(rows);
        expect(query).toHaveBeenCalledTimes(1);
        expect(query).toHaveBeenCalledWith("select id from t where org = $1", ["acme"]);
    });

    it("defaults params to an empty array", async () => {
        expect.assertions(1);

        const query = vi.fn<NodePgLike["query"]>().mockResolvedValue({ rows: [] });

        await fromNodePg(() => {
            return { query };
        }).query("select 1");

        expect(query).toHaveBeenCalledWith("select 1", []);
    });
});

describe("fromPostgresJs", () => {
    it("runs a transaction through the loaded driver's begin, on the reserved client", async () => {
        expect.assertions(2);

        const unsafe = vi.fn<PostgresJsLike["unsafe"]>().mockResolvedValue([]);
        const txUnsafe = vi.fn<PostgresJsLike["unsafe"]>().mockResolvedValue([{ id: "tx" }]);
        const begin = vi.fn<NonNullable<PostgresJsLike["begin"]>>(async (work) => await work({ unsafe: txUnsafe }));

        const rows = await fromPostgresJs(() => {
            return { begin, unsafe };
        }).transaction?.(async (tx) => await tx.query("select 1"));

        expect(rows).toStrictEqual([{ id: "tx" }]);
        expect(unsafe).not.toHaveBeenCalled();
    });

    it("rejects a transaction on a driver without begin rather than committing statement by statement", async () => {
        expect.assertions(1);

        const sql = fromPostgresJs(() => {
            return { unsafe: vi.fn<PostgresJsLike["unsafe"]>().mockResolvedValue([]) };
        });

        await expect(sql.transaction?.(async () => 1)).rejects.toMatchObject({
            code: "GLOBAL_TRANSACTION_UNSUPPORTED",
            message: expect.stringContaining("begin()"),
        });
    });

    it("delegates to the driver's unsafe escape hatch and returns the rows", async () => {
        expect.assertions(2);

        const rows = [{ id: "x" }];
        const unsafe = vi.fn<PostgresJsLike["unsafe"]>().mockResolvedValue(rows);
        const driver: PostgresJsLike = { unsafe };

        const sql = fromPostgresJs(() => driver);
        const result = await sql.query("select id from t");

        expect(result).toBe(rows);
        expect(unsafe).toHaveBeenCalledWith("select id from t", [], { prepare: true });
    });

    it("forwards explicit params positionally", async () => {
        expect.assertions(1);

        const unsafe = vi.fn<PostgresJsLike["unsafe"]>().mockResolvedValue([]);

        await fromPostgresJs(() => {
            return { unsafe };
        }).query("select id from t where org = $1", ["acme"]);

        // `prepare: true`: `.unsafe` defaults to unnamed statements, which Hyperdrive's
        // transaction pooling does not reliably support.
        expect(unsafe).toHaveBeenCalledWith("select id from t where org = $1", ["acme"], { prepare: true });
    });

    /** A server holding a plan made before a column was renamed: it refuses that exact text, and only that. */
    const stalePlanFor = (text: string, rows: unknown[] = []) =>
        vi.fn<PostgresJsLike["unsafe"]>(async (sent) => {
            if (sent === text) {
                throw Object.assign(new Error("cached plan must not change result type"), { code: "0A000", routine: "RevalidateCachedQuery" });
            }

            return rows;
        });

    it("runs a query whose prepared plan went stale again as a new statement, and keeps to the new one", async () => {
        expect.assertions(3);

        const unsafe = stalePlanFor("select * from t", [{ id: "x" }]);
        const sql = fromPostgresJs(() => {
            return { unsafe };
        });

        await expect(sql.query("select * from t")).resolves.toStrictEqual([{ id: "x" }]);
        await expect(sql.query("select * from t")).resolves.toStrictEqual([{ id: "x" }]);
        expect(unsafe.mock.calls.map(([text]) => text)).toStrictEqual(["select * from t", "select * from t /* plan 1 */", "select * from t /* plan 1 */"]);
    });

    it("surfaces a stale plan inside a transaction, which it aborted, and plans afresh on the next attempt", async () => {
        expect.assertions(3);

        const unsafe = stalePlanFor("select * from t");
        const begin = vi.fn<NonNullable<PostgresJsLike["begin"]>>(async (work) => await work({ unsafe }));
        const sql = fromPostgresJs(() => {
            return { begin, unsafe };
        });
        const attempt = async (): Promise<unknown> => await sql.transaction?.(async (tx) => await tx.query("select * from t"));

        await expect(attempt()).rejects.toMatchObject({ code: "0A000" });
        expect(unsafe).toHaveBeenCalledTimes(1);
        await expect(attempt()).resolves.toStrictEqual([]);
    });

    it("does not run any other failure again", async () => {
        expect.assertions(2);

        const unsafe = vi.fn<PostgresJsLike["unsafe"]>().mockRejectedValue(Object.assign(new Error("LISTEN is not supported"), { code: "0A000" }));

        await expect(
            fromPostgresJs(() => {
                return { unsafe };
            }).query("listen x"),
        ).rejects.toMatchObject({ code: "0A000" });
        expect(unsafe).toHaveBeenCalledTimes(1);
    });

    it("builds the driver on the first query, once, not when wrapped", async () => {
        expect.assertions(3);

        const unsafe = vi.fn<PostgresJsLike["unsafe"]>().mockResolvedValue([]);
        const load = vi.fn<() => Promise<PostgresJsLike>>(async () => {
            return { unsafe };
        });
        const sql = fromPostgresJs(load);

        expect(load).not.toHaveBeenCalled();

        await Promise.all([sql.query("select 1"), sql.query("select 2")]);

        expect(load).toHaveBeenCalledTimes(1);
        expect(unsafe).toHaveBeenCalledTimes(2);
    });

    it("rejects the query with the loader's own error and retries the load on the next one", async () => {
        expect.assertions(3);

        const unsafe = vi.fn<PostgresJsLike["unsafe"]>().mockResolvedValue([]);
        const load = vi.fn<() => Promise<PostgresJsLike>>().mockRejectedValueOnce(new Error("Cannot find module 'postgres'"));

        load.mockResolvedValue({ unsafe });

        const sql = fromPostgresJs(load);

        await expect(sql.query("select 1")).rejects.toThrow("Cannot find module 'postgres'");
        await expect(sql.query("select 1")).resolves.toStrictEqual([]);
        expect(load).toHaveBeenCalledTimes(2);
    });
});

describe("fromMysql2", () => {
    it("returns the first element of the [rows, fields] tuple", async () => {
        expect.assertions(3);

        const rows = [{ id: 7 }];
        const mysqlQuery = vi.fn<Mysql2Like["query"]>().mockResolvedValue([rows, []]);
        const connection: Mysql2Like = { query: mysqlQuery };

        const sql = fromMysql2(() => connection);
        const result = await sql.query<{ id: number }>("select id from t where org = ?", ["acme"]);

        expect(result).toBe(rows);
        expect(mysqlQuery).toHaveBeenCalledWith("select id from t where org = ?", [{ toSqlString: expect.any(Function), toString: expect.any(Function) }]);
        expect((mysqlQuery.mock.calls[0]?.[1] as [{ toSqlString: () => string }])[0].toSqlString()).toBe("'acme'");
    });

    it("defaults params to an empty array", async () => {
        expect.assertions(1);

        const mysqlQuery = vi.fn<Mysql2Like["query"]>().mockResolvedValue([[], []]);

        await fromMysql2(() => {
            return { query: mysqlQuery };
        }).query("select 1");

        expect(mysqlQuery).toHaveBeenCalledWith("select 1", []);
    });

    it("yields [] for a non-SELECT ResultSetHeader (DML)", async () => {
        expect.assertions(1);

        // mysql2 returns a ResultSetHeader object (not an array) for DML such as
        // INSERT/UPDATE/DELETE — the adapter must normalise it to [] to honour
        // the empty-array-for-non-SELECT contract.
        const header = { affectedRows: 1, fieldCount: 0, insertId: 42, warningStatus: 0 };
        const mysqlQuery = vi.fn<Mysql2Like["query"]>().mockResolvedValue([header, undefined]);

        const result = await fromMysql2(() => {
            return { query: mysqlQuery };
        }).query("insert into t (id) values (?)", [42]);

        expect(result).toStrictEqual([]);
    });
});

describe("adapter dbSystem stamp (read by ctx.sql auto-instrumentation)", () => {
    it("stamps postgresql on the postgres.js and node-postgres adapters, mysql on mysql2", () => {
        expect.assertions(3);

        const unsafe = vi.fn<PostgresJsLike["unsafe"]>();
        const query = vi.fn<NodePgLike["query"]>();
        const mysqlQuery = vi.fn<Mysql2Like["query"]>();

        // The OTel `db.system.name` values: the span's system must be the real
        // engine, decided by which adapter built the client.
        expect(
            fromPostgresJs(() => {
                return { unsafe };
            }).dbSystem,
        ).toBe("postgresql");
        expect(
            fromNodePg(() => {
                return { query };
            }).dbSystem,
        ).toBe("postgresql");
        expect(
            fromMysql2(() => {
                return { query: mysqlQuery };
            }).dbSystem,
        ).toBe("mysql");
    });
});

// Real-binding integration, CI-gated (real engines + wire servers are too slow
// for the local fast path).
//
// What this layer HONESTLY covers: an `env.HYPERDRIVE`-shaped binding
// (`HyperdriveLike` is exactly the structural surface workerd hands user code)
// consumed by `createHyperdrive`, whose `connectionString` / discrete `config`
// parts are dialled by the REAL `postgres` (postgres.js), `pg` (node-postgres)
// and `mysql2` drivers over real TCP sockets speaking the real Postgres/MySQL
// wire protocols to real engines (pglite / mysql-memory-server) — then rows and
// driver errors round-trip back through the fromPostgresJs / fromNodePg /
// fromMysql2 adapters. No mocks anywhere on the query path.
//
// What still only runs on real Cloudflare: workerd injecting the binding into
// `env`, and Hyperdrive's own edge proxy (pooling, caching, TLS to the origin
// DB). The binding here points at a local wire server instead of that proxy —
// the connection-string contract the package consumes is identical.
describe.skipIf(!process.env.CI)("real Hyperdrive binding (CI-only)", () => {
    const STARTUP_TIMEOUT = 180_000;
    const TEST_TIMEOUT = 30_000;

    describe("postgres — real drivers through env.HYPERDRIVE-shaped binding (pglite wire server)", () => {
        let harness: PgliteWireHarness;

        beforeAll(async () => {
            harness = await createPgliteWireHarness();

            // Seed through the in-process escape hatch; every driver below must
            // see these rows through the wire — proof they hit the same engine.
            await harness.query("CREATE TABLE todos (id text PRIMARY KEY, title text NOT NULL, seq int NOT NULL)");
            await harness.query("INSERT INTO todos (id, title, seq) VALUES ('t1', 'ship hyperdrive', 1), ('t2', 'write tests', 2)");
        }, STARTUP_TIMEOUT);

        afterAll(async () => {
            await harness?.close();
        });

        it(
            "postgres.js connects through the binding connectionString and round-trips a SELECT",
            async () => {
                expect.assertions(3);

                const { connectionString } = createHyperdrive(harness.binding);
                // max: 1 — the wire server multiplexes a single-connection engine.
                const driver = postgres(connectionString, { max: 1 });

                try {
                    const sql = fromPostgresJs(() => driver);

                    await expect(sql.query("SELECT 1 + 1 AS sum")).resolves.toEqual([{ sum: 2 }]);
                    await expect(sql.query("SELECT title FROM todos WHERE id = $1", ["t1"])).resolves.toEqual([{ title: "ship hyperdrive" }]);
                    await expect(sql.query("SELECT id FROM missing_table")).rejects.toThrow(/relation "missing_table" does not exist/u);
                } finally {
                    await driver.end();
                }
            },
            TEST_TIMEOUT,
        );

        it(
            "node-postgres Client connects through the binding connectionString and round-trips a SELECT",
            async () => {
                expect.assertions(3);

                const { connectionString } = createHyperdrive(harness.binding);
                const client = new Client({ connectionString });

                await client.connect();

                try {
                    const sql = fromNodePg(() => client);

                    await expect(sql.query("SELECT 1 + 1 AS sum")).resolves.toEqual([{ sum: 2 }]);
                    await expect(sql.query("SELECT title FROM todos WHERE id = $1", ["t2"])).resolves.toEqual([{ title: "write tests" }]);
                    await expect(sql.query("SELECT id FROM missing_table")).rejects.toThrow(/relation "missing_table" does not exist/u);
                } finally {
                    await client.end();
                }
            },
            TEST_TIMEOUT,
        );

        it(
            "node-postgres Pool connects through the binding's discrete config parts and round-trips a SELECT",
            async () => {
                expect.assertions(3);

                // The other consumption form createHyperdrive surfaces: drivers
                // that prefer a config object over a DSN.
                const { config } = createHyperdrive(harness.binding);
                const pool = new Pool({ ...config, max: 1 });

                try {
                    const sql = fromNodePg(() => pool);

                    await expect(sql.query("SELECT 1 + 1 AS sum")).resolves.toEqual([{ sum: 2 }]);
                    await expect(sql.query("SELECT id FROM todos WHERE seq > $1 ORDER BY seq", [0])).resolves.toEqual([{ id: "t1" }, { id: "t2" }]);
                    await expect(sql.query("SELECT id FROM missing_table")).rejects.toThrow(/relation "missing_table" does not exist/u);
                } finally {
                    await pool.end();
                }
            },
            TEST_TIMEOUT,
        );
    });

    describe("mysql — real mysql2 driver through env.HYPERDRIVE-shaped binding (mysql-memory-server)", () => {
        let harness: MysqlHarness;
        let mysqlUnavailable: string | undefined;

        beforeAll(async () => {
            // mysql-memory-server downloads the MySQL binary on first use; in
            // sandboxes where that download is blocked (e.g. an egress proxy
            // answering 403) the leg skips with the reason instead of failing.
            const result = await tryCreateMysqlHarness();

            if (result.harness) {
                harness = result.harness;
            } else {
                mysqlUnavailable = result.unavailable;
            }
        }, STARTUP_TIMEOUT);

        beforeEach((context) => {
            if (mysqlUnavailable !== undefined) {
                context.skip(mysqlUnavailable);
            }
        });

        afterAll(async () => {
            await harness?.close();
        });

        it(
            "mysql2 connects through the binding's discrete config parts and round-trips a SELECT",
            async () => {
                expect.assertions(3);

                const binding: HyperdriveLike = {
                    connectionString: `mysql://${harness.connection.user}@${harness.connection.host}:${String(harness.connection.port)}/${harness.connection.database}`,
                    database: harness.connection.database,
                    host: harness.connection.host,
                    password: "",
                    port: harness.connection.port,
                    user: harness.connection.user,
                };
                const { config } = createHyperdrive(binding);
                const connection = await mysql.createConnection({
                    database: config.database,
                    host: config.host,
                    password: config.password,
                    port: config.port,
                    user: config.user,
                });

                try {
                    await connection.query("CREATE TABLE hyperdrive_roundtrip (id VARCHAR(16) PRIMARY KEY, title TEXT NOT NULL)");
                    await connection.query("INSERT INTO hyperdrive_roundtrip (id, title) VALUES ('m1', 'ship hyperdrive')");

                    // No cast: a real mysql2 connection satisfies `Mysql2Like`
                    // directly. This line is the assertion — if the projection
                    // regresses to a parameter type that cannot accept
                    // `ExecuteValues`, the suite stops compiling here rather than
                    // passing behind an `as unknown as`.
                    const sql = fromMysql2(() => connection);

                    await expect(sql.query("SELECT 1 + 1 AS sum")).resolves.toEqual([{ sum: 2 }]);
                    await expect(sql.query("SELECT title FROM hyperdrive_roundtrip WHERE id = ?", ["m1"])).resolves.toEqual([{ title: "ship hyperdrive" }]);
                    await expect(sql.query("SELECT id FROM missing_table")).rejects.toThrow(/missing_table/u);
                } finally {
                    await connection.end();
                }
            },
            TEST_TIMEOUT,
        );
    });
});
