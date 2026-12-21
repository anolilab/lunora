import type { SqlExec } from "@lunora/sql-store";
import { createDB } from "mysql-memory-server";
import mysql from "mysql2/promise";

import { buildMysqlExec } from "../../src/global-exec";

/**
 * Adapts a **real MySQL 8.0** server (downloaded + spawned by
 * [`mysql-memory-server`](https://www.npmjs.com/package/mysql-memory-server) —
 * no Docker, no external service) to the async {@link SqlExec} the store core
 * consumes, via the package's own {@link buildMysqlExec} adapter.
 *
 * This is the third real-engine gate, alongside the D1 suite's `node:sqlite` and
 * the pglite Postgres suite. It proves the MySQL SQL the core renders through
 * drizzle (backtick identifiers, `?` placeholders, `ON DUPLICATE KEY` upserts,
 * `information_schema` probes, affected-rows OCC) actually runs — including the
 * `CLIENT_FOUND_ROWS` requirement (set here) without which an idempotent
 * `patch`/`replace` would raise a spurious OCC conflict.
 *
 * Startup is slow (mysqld download on first run, then ~spawn), so callers share
 * one server across a suite via `beforeAll` and reset tables per test.
 */
interface MysqlHarness {
    /** Stop the connection and the mysqld process. */
    close: () => Promise<void>;
    /** Connection details, e.g. for building an `env.HYPERDRIVE`-shaped binding double. */
    connection: { database: string; host: string; password?: string; port: number; user: string };
    /** The {@link SqlExec} the store core / migrations run against (wraps `connection.query`). */
    exec: SqlExec;
    /** Raw query escape hatch (text protocol) for assertions + per-test table resets. */
    query: (sql: string, parameters?: ReadonlyArray<unknown>) => Promise<Record<string, unknown>[]>;
    /** The same server through ONE connection (not a pool), which a global write must refuse. */
    singleConnectionExec: SqlExec;
}

/**
 * Points the suites at a server you already run instead of downloading mysqld: set this variable to a `mysql://` URL that carries the
 * server's credentials. The harness creates a database of its own on that server and drops it on close, so the server can be shared and long-lived.
 */
const MYSQL_URL_ENV = "LUNORA_MYSQL_URL";

interface MysqlTarget {
    database: string;
    host: string;
    password?: string;
    port: number;
    stop: () => Promise<void>;
    user: string;
}

const provisionTarget = async (): Promise<MysqlTarget> => {
    const url = process.env[MYSQL_URL_ENV];

    if (url === undefined || url === "") {
        const database = await createDB({ version: "8.0.x" });

        return { database: database.dbName, host: "127.0.0.1", port: database.port, stop: async () => database.stop?.(), user: database.username };
    }

    const parsed = new URL(url);
    const login = { password: decodeURIComponent(parsed.password), user: decodeURIComponent(parsed.username) };
    const database = `lunora_${String(process.pid)}_${Date.now().toString(36)}`;
    const admin = await mysql.createConnection({ host: parsed.hostname, ...login, port: Number(parsed.port || 3306) });

    await admin.query(`CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4`);

    return {
        database,
        host: parsed.hostname,
        ...login,
        port: Number(parsed.port || 3306),
        stop: async () => {
            await admin.query(`DROP DATABASE IF EXISTS \`${database}\``);
            await admin.end();
        },
    };
};

const createMysqlHarness = async (): Promise<MysqlHarness> => {
    const database = await provisionTarget();
    const options = {
        database: database.database,
        // The store's affected-rows OCC guard needs matched- (not changed-) row counts.
        flags: ["FOUND_ROWS"],
        host: database.host,
        ...(database.password === undefined ? {} : { password: database.password }),
        port: database.port,
        user: database.user,
    };
    // A pool, as production hands one: a global write holds one pooled connection for its transaction.
    const connection = mysql.createPool(options);
    const single = await mysql.createConnection(options);

    return {
        close: async () => {
            await single.end();
            await connection.end();
            await database.stop();
        },
        connection: {
            database: database.database,
            host: database.host,
            ...(database.password === undefined ? {} : { password: database.password }),
            port: database.port,
            user: database.user,
        },
        exec: buildMysqlExec(() => connection),
        singleConnectionExec: buildMysqlExec(() => single),
        query: async (sql, parameters = []) => {
            const [rows] = await connection.query(sql, parameters as unknown[]);

            return rows as Record<string, unknown>[];
        },
    };
};

/**
 * Set to `1` where mysqld is expected to be obtainable — the `test-mysql` job in
 * `.github/workflows/test.yml`, and any local run that wants the gate to be a
 * gate. It turns {@link tryCreateMysqlHarness}'s skip into a failure.
 */
const MYSQL_REQUIRED_ENV = "LUNORA_MYSQL_TESTS";

/**
 * Like {@link createMysqlHarness}, but gated on the environment actually being
 * able to provision mysqld: `mysql-memory-server` downloads the MySQL binary on
 * first use, and restricted sandboxes (e.g. an egress proxy answering the CDN
 * with HTTP 403) make that download impossible. Suites consume this and skip —
 * with the captured reason — instead of failing on an environment limitation.
 *
 * A skip is indistinguishable from a pass, though: the MySQL suites are the only
 * gate proving the dialect's SQL executes, and for as long as nothing asserted
 * otherwise they could report green having run nothing. So where mysqld IS meant
 * to be obtainable — {@link MYSQL_REQUIRED_ENV} set — the failure is raised
 * rather than captured, and the suite goes red instead of quietly empty.
 */
const tryCreateMysqlHarness = async (): Promise<{ harness?: MysqlHarness; unavailable?: string }> => {
    try {
        return { harness: await createMysqlHarness() };
    } catch (error) {
        const reason = `mysql-memory-server could not provision mysqld in this environment: ${error instanceof Error ? error.message : String(error)}`;

        if (process.env[MYSQL_REQUIRED_ENV] === "1") {
            throw new Error(`${reason} — ${MYSQL_REQUIRED_ENV}=1 says it should have been, so this is a broken gate, not an environment limitation.`, {
                cause: error,
            });
        }

        return { unavailable: reason };
    }
};

export type { MysqlHarness };
export { tryCreateMysqlHarness };
