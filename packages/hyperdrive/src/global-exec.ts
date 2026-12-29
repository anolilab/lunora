/**
 * {@link SqlExec} adapters over a Hyperdrive-backed driver.
 *
 * The store core renders each statement for the target engine *before* it
 * reaches the exec — drizzle's dialect numbers Postgres `$1, $2, …` placeholders
 * and quotes identifiers per engine (`"…"` on Postgres, `` `…` `` on MySQL). So
 * these adapters just forward the rendered `{ sql, params }` to the driver; no
 * placeholder or identifier rewriting happens here.
 */
import { LunoraError } from "@lunora/errors";
import type { SqlExec, SqlRunResult } from "@lunora/sql-store";

import { lazyValue } from "../../../shared/lazy-value";
import toMysqlParams from "./mysql-params";
import type { Mysql2Like, SqlClient } from "./types";

/**
 * The MySQL wire-protocol `CLIENT_FOUND_ROWS` capability flag — part of the protocol spec (same value for MySQL, MariaDB, PlanetScale, Vitess, …), not a `mysql2`-specific constant, so it's safe to hardcode rather than import.
 */
const CLIENT_FOUND_ROWS_FLAG = 0x00_00_00_02;

/**
 * Connections already warned about. `buildMysqlExec` runs per request (the generated `hyperdriveGlobal` thunk),
 * so the "undeterminable" warning is deduplicated per connection, not per construction.
 */
const warnedConnections = new WeakSet<object>();

/** The undocumented driver internals {@link readMysqlClientFlags} probes; all optional. */
type FlagProbeShape = Mysql2Like & {
    config?: { clientFlags?: number };
    pool?: { config?: { connectionConfig?: { clientFlags?: number } } };
};

/**
 * Read the merged client-flags bitmask off a real `mysql2/promise` connection or pool (see {@link Mysql2Client}), trying the single-connection shape first and falling back to the pool's nested shape. Returns `undefined` when neither is present — the driver (or test double) doesn't expose flag introspection.
 */
const readMysqlClientFlags = (connection: Mysql2Client): number | undefined => {
    const probe = connection as FlagProbeShape;
    const direct = probe.config?.clientFlags;

    if (typeof direct === "number") {
        return direct;
    }

    const pooled = probe.pool?.config?.connectionConfig?.clientFlags;

    return typeof pooled === "number" ? pooled : undefined;
};

/**
 * Verify a MySQL connection/pool negotiated `CLIENT_FOUND_ROWS` — once, when
 * `buildMysqlExec`'s loader resolves, never per statement (an extra round trip per
 * query would double the wire traffic for a static property of the connection).
 * Reads the driver's own in-memory client-flags bitmask; no query, no I/O, no
 * write, no permissions required.
 *
 * Determinately **absent** (flag bit unset) throws, naming the flag and the
 * `mysql2` remedy — every time, since a caller that swallowed the first throw
 * must not be allowed to proceed on the second. Determinately **present**
 * returns silently. **Undeterminable** (the connection/pool exposes no flag
 * bitmask at either shape) warns once PER CONNECTION and returns — throwing on
 * "unknown" would break every driver that doesn't expose flag introspection.
 */
const assertFoundRows = (connection: Mysql2Client): void => {
    const clientFlags = readMysqlClientFlags(connection);

    if (clientFlags === undefined) {
        if (warnedConnections.has(connection)) {
            return;
        }

        warnedConnections.add(connection);

        // eslint-disable-next-line no-console -- intentional one-shot operational warning: the driver exposes no flag introspection, so this is the only signal the caller gets.
        console.warn(
            "@lunora/hyperdrive: could not determine whether this MySQL connection negotiated CLIENT_FOUND_ROWS " +
                '(the driver exposes no flag introspection). If it was NOT created with the `CLIENT_FOUND_ROWS` flag (mysql2: `createPool({ flags: ["FOUND_ROWS"] })`), ' +
                "an idempotent patch/replace that rewrites identical values may report 0 affectedRows and raise a spurious OCC ConflictError.",
        );

        return;
    }

    // eslint-disable-next-line no-bitwise -- CLIENT_FOUND_ROWS is a bit field; masking is the correct operation.
    if ((clientFlags & CLIENT_FOUND_ROWS_FLAG) === 0) {
        throw new LunoraError(
            "INTERNAL",
            "@lunora/hyperdrive: this MySQL connection was not created with the `CLIENT_FOUND_ROWS` flag " +
                '(mysql2: `createPool({ flags: ["FOUND_ROWS"] })`). Without it, `affectedRows` counts changed (not matched) rows, ' +
                "so an idempotent patch/replace that rewrites identical values reports 0 and the OCC guard raises a spurious conflict.",
        );
    }
};

/** The `mysql2/promise` pool connection a transaction holds: the exec surface plus the transaction verbs. */
interface MysqlPoolConnectionLike {
    beginTransaction: () => Promise<void>;
    commit: () => Promise<void>;
    /** Close the connection instead of returning it to the pool. */
    destroy: () => void;
    release: () => void;
    rollback: () => Promise<void>;
}

/** A `mysql2/promise` pool: what lets one transaction hold one connection while the pool serves everything else. */
interface MysqlPoolLike {
    getConnection: () => Promise<Mysql2Like & MysqlPoolConnectionLike>;
}

/**
 * Run `work` on one connection taken from `pool`, inside `BEGIN` … `COMMIT`, through the exec `wrap` builds over
 * it. A connection whose rollback failed may still hold the open transaction, so it is destroyed rather than handed
 * back to the pool for the next caller to write into.
 */
const mysqlTransaction = async <T>(pool: MysqlPoolLike, wrap: (held: Mysql2Like) => SqlExec, work: (tx: SqlExec) => Promise<T>): Promise<T> => {
    const held = await pool.getConnection();
    let result: T;

    try {
        await held.beginTransaction();
        result = await work(wrap(held));
        await held.commit();
    } catch (error) {
        try {
            await held.rollback();
            held.release();
        } catch {
            held.destroy();
        }

        throw error;
    }

    held.release();

    return result;
};

const raiseNoTransaction = (needs: string): never => {
    throw new LunoraError(
        "GLOBAL_TRANSACTION_UNSUPPORTED",
        `@lunora/hyperdrive: a .global() write needs ${needs} to commit its row and companions together; the supplied driver cannot open a transaction. Pass ${needs}.`,
    );
};

/**
 * Minimal row-returning client (e.g. `@lunora/hyperdrive`'s `fromPostgresJs`/`fromNodePg`
 * result). Aliases {@link SqlClient} — the exec-facing name is kept so call sites read
 * intent, but the shape is the single source of truth in `./types` (no drift).
 */
export type RowClient = SqlClient;

/**
 * {@link Mysql2Like} plus the fields {@link assertFoundRows}'s `CLIENT_FOUND_ROWS` probe reads. The merged flags
 * sit at `connection.config.clientFlags` on a connection and `pool.pool.config.connectionConfig.clientFlags` on a
 * `mysql2/promise` pool.
 *
 * Neither path is in `mysql2`'s typings, so both fields are `unknown` (spelling them out fails a real
 * `createPool(...)` with TS2345). `global-dialect.test.ts` pins the paths against a real pool: if a release moves
 * them, the probe silently degrades to the warn branch and the OCC guard goes unchecked.
 */
export type Mysql2Client = Mysql2Like & { config?: unknown; pool?: unknown };

/**
 * Wrap a Postgres row-client (from `@lunora/hyperdrive`'s `fromPostgresJs` /
 * `fromNodePg`) as a {@link SqlExec}. The core already renders `$N` placeholders
 * for Postgres, so `all`/`run` forward verbatim. Postgres uses `RETURNING` for
 * OCC (read via `all`), so `run` reports no affected-row count.
 *
 * `batch` dispatches every statement concurrently (`Promise.all`): non-atomic,
 * at-least-once and unordered, so safe only for statements whose effects do not
 * depend on each other (every current caller batches distinct-keyed companion rows).
 *
 * `transaction` is present when `client` has one (`fromPostgresJs`): the
 * store's row + companion writes then run on one reserved connection and
 * commit together.
 */
export const buildPgExec = (client: RowClient): SqlExec => {
    return {
        all: (sql, params) => client.query(sql, params),
        batch: async (statements) => {
            await Promise.all(statements.map((statement) => client.query(statement.sql, statement.params)));
        },
        run: async (sql, params): Promise<SqlRunResult> => {
            await client.query(sql, params);

            // Postgres' OCC goes through `RETURNING` (read via `all`, supportsReturning:true),
            // so the store never consumes `rowsAffected` on the PG path — report 0.
            return { rowsAffected: 0 };
        },
        ...(client.transaction === undefined
            ? {}
            : {
                  transaction: async <T>(work: (tx: SqlExec) => Promise<T>): Promise<T> =>
                      // Called on `client`, not extracted: a driver may implement it as a method that reads `this`.
                      await (client.transaction as NonNullable<RowClient["transaction"]>)(async (tx) => await work(buildPgExec(tx))),
              }),
    };
};

/**
 * Wrap a `mysql2/promise` connection/pool, built by `load` on the first statement,
 * as a {@link SqlExec}. The core already renders backtick identifiers and `?`
 * placeholders for MySQL, so `all`/`run` forward verbatim. MySQL has no
 * `RETURNING`, so `run` surfaces `affectedRows` for the store's affected-rows
 * OCC guard.
 *
 * Statements go over as text with client-side escaping, so the server must not
 * run with `NO_BACKSLASH_ESCAPES` (see {@link Mysql2Like}).
 *
 * **The connection MUST be created with the `CLIENT_FOUND_ROWS` flag**
 * (mysql2: `createPool({ flags: ["FOUND_ROWS"] })`). Without it, `affectedRows`
 * counts *changed* rows, so an idempotent `patch`/`replace` that re-writes the
 * same values reports 0 and the OCC guard raises a spurious conflict. Verified
 * when the loader resolves — see {@link assertFoundRows} — never per statement. A
 * connection without the flag fails that statement and is not kept, so every
 * later statement fails the same way rather than running unguarded.
 *
 * `load` runs on the first statement, not here: `.hyperdriveGlobal`'s `exec(env)`
 * is built with the request's ctx, which can precede the mutation's input-gated
 * span. The `import("mysql2/promise")` inside the loader must start inside that
 * span and finish there, as `buildPgExec(fromPostgresJs(load))` does, so a load
 * begun outside the gate is never awaited inside it.
 *
 * Given a **pool** (anything with `getConnection`), `transaction` takes one
 * connection for the store's row + companion writes, so they commit together.
 * A single connection cannot hold one apart from other writers' statements, so
 * `transaction` is present but rejects with `GLOBAL_TRANSACTION_UNSUPPORTED`: a
 * write to a table with companions fails before it writes anything.
 *
 * `batch` dispatches concurrently, with the same caveats as {@link buildPgExec}'s.
 */
export const buildMysqlExec = (load: () => Mysql2Client | Promise<Mysql2Client>): SqlExec => {
    const connection = lazyValue(async () => {
        const loaded = await load();

        assertFoundRows(loaded);

        return loaded;
    });

    const exec: SqlExec = {
        // Always present: whether the driver is a pool is only known once it is loaded. The store treats a present
        // `transaction` as atomic, so a single connection (which cannot hold one apart from other writers) fails loudly
        // instead of committing a row and its companions separately.
        transaction: async <T>(work: (tx: SqlExec) => Promise<T>): Promise<T> => {
            const driver = await connection();
            const { getConnection } = driver as Partial<MysqlPoolLike>;

            return typeof getConnection === "function"
                ? await mysqlTransaction(driver as unknown as MysqlPoolLike, (held) => buildMysqlExec(() => held), work)
                : raiseNoTransaction("a mysql2 pool (`createPool`)");
        },
        all: async (sql, params) => {
            const driver = await connection();
            const [rows] = await driver.query(sql, toMysqlParams(params));

            // mysql2 returns a `ResultSetHeader`, not an array, for a statement that returns no rows.
            return Array.isArray(rows) ? (rows as Record<string, unknown>[]) : [];
        },
        batch: async (statements) => {
            const driver = await connection();

            await Promise.all(statements.map((statement) => driver.query(statement.sql, toMysqlParams(statement.params))));
        },
        run: async (sql, params): Promise<SqlRunResult> => {
            const driver = await connection();
            const [result] = await driver.query(sql, toMysqlParams(params));

            return { rowsAffected: (result as { affectedRows?: number }).affectedRows ?? 0 };
        },
    };

    return exec;
};
