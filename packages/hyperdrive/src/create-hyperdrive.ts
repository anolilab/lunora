import { LunoraError } from "@lunora/errors";

import { lazyValue } from "../../../shared/lazy-value";
import toMysqlParams from "./mysql-params";
import type { HyperdriveConnection, HyperdriveLike, Mysql2Like, NodePgLike, PostgresJsLike, SqlClient } from "./types";

/** Which generation of prepared plans a client's statements belong to; shared by the client and its transactions. */
interface PlanGeneration {
    current: () => number;
    /** Leave `generation` behind. Queries that failed together on it move on by one generation, not one each. */
    retire: (generation: number) => void;
}

const createPlanGeneration = (): PlanGeneration => {
    let current = 0;

    return {
        current: () => current,
        retire: (generation) => {
            current = Math.max(current, generation + 1);
        },
    };
};

/**
 * Postgres' refusal to run a prepared statement whose result columns changed since it was planned. The routine name is
 * checked first: the message is translated by the server's `lc_messages`.
 */
const isStalePlan = (error: unknown): boolean => {
    const { code, message, routine } = error as { code?: unknown; message?: unknown; routine?: unknown };

    return code === "0A000" && (routine === "RevalidateCachedQuery" || (typeof message === "string" && message.includes("cached plan must not change")));
};

/**
 * The client behind {@link fromPostgresJs}, over a shared {@link PlanGeneration}. postgres.js names a prepared statement by its text and
 * re-plans one Postgres calls stale only when a column TYPE changed, so a renamed column under an unchanged `SELECT *`
 * fails on that connection for as long as it lives. A comment that changes with the generation makes it a new
 * statement. Nothing ran when the refusal arrives, so running a write again is safe; inside a transaction the refusal has
 * aborted it, so the caller sees the error once and its next attempt plans afresh.
 */
const wrapPostgresJs = (load: () => Promise<PostgresJsLike> | PostgresJsLike, plans: PlanGeneration, inTransaction: boolean): SqlClient => {
    const client = lazyValue(load);
    const send = async (text: string, params: ReadonlyArray<unknown>): Promise<unknown> => {
        const driver = await client();
        const generation = plans.current();

        return await driver.unsafe(generation === 0 ? text : `${text} /* plan ${String(generation)} */`, params, { prepare: true });
    };

    return {
        dbSystem: "postgresql",
        query: async <Row = Record<string, unknown>>(text: string, params: ReadonlyArray<unknown> = []): Promise<Row[]> => {
            const generation = plans.current();

            try {
                return (await send(text, params)) as Row[];
            } catch (error) {
                if (!isStalePlan(error)) {
                    throw error;
                }

                plans.retire(generation);

                if (inTransaction) {
                    throw error;
                }

                return (await send(text, params)) as Row[];
            }
        },
        // Always present: whether the driver has `begin` is only known once it is loaded. The store treats a present
        // `transaction` as atomic, so a driver without `begin` fails loudly instead of committing statement by statement.
        transaction: async <T>(work: (tx: SqlClient) => Promise<T>): Promise<T> => {
            const { begin } = await client();

            if (begin === undefined) {
                throw new LunoraError(
                    "GLOBAL_TRANSACTION_UNSUPPORTED",
                    "@lunora/hyperdrive: the postgres.js client has no `begin()`, so a .global() write cannot commit its row and companions together. Pass a postgres.js client that has `begin()`.",
                );
            }

            // `begin` hands back what `work` resolved to.
            return (await begin(async (tx) => await work(wrapPostgresJs(() => tx, plans, true)))) as T;
        },
    };
};

/**
 * Surface a Cloudflare Hyperdrive binding as a connection ready to feed a
 * user-supplied SQL driver.
 *
 * `@lunora/hyperdrive` deliberately **bundles no driver** — `postgres`, `pg` and
 * `mysql2` are heavy and the choice is the user's (they are `optional`
 * `peerDependencies`, never `dependencies`). This factory's only job is to lift
 * the binding's connection details out; the user constructs their own driver
 * from `connectionString` and wraps it with one of the {@link fromPostgresJs} /
 * {@link fromNodePg} / {@link fromMysql2} adapters to get a {@link SqlClient}.
 * The adapters take a LOADER, not a driver: it runs on the first query, so the
 * driver's `import()` keeps it out of the Worker's startup graph (a static
 * `import postgres from "postgres"` in the entry is evaluated by every isolate
 * before its first event).
 * @example
 * ```ts
 * import { createHyperdrive, fromPostgresJs } from "@lunora/hyperdrive";
 *
 * // Wire the client once, on the app builder — called per shard construction,
 * // not per request. `ctx.sql` is emitted `readonly`; it is never assigned.
 * const app = defineApp<Env>()
 *     .shard((env) => env.SHARD)
 *     .hyperdrive((env) =>
 *         fromPostgresJs(async () => {
 *             const { default: postgres } = await import("postgres");
 *
 *             return postgres(createHyperdrive(env.HYPERDRIVE).connectionString, { fetch_types: false, max: 5 });
 *         }),
 *     )
 *     .build();
 *
 * // Then, inside an action (never a query/mutation):
 * const rows = await ctx.sql.query("select id from users where org = $1", [orgId]);
 * ```
 * @remarks
 * Hyperdrive talks to an **external** database Lunora has no visibility into.
 * Queries through `ctx.sql` are non-deterministic (action-only — enforced by the
 * `hyperdrive_outside_action` advisor lint) and external writes are NOT tracked
 * by Lunora live queries: subscriptions will not re-run when external rows
 * change. Use Hyperdrive to *integrate* an existing DB from an action; if you
 * want that data to be reactive, write a projection of it into a `defineSchema`
 * DO/D1 table.
 * @param binding The `env.HYPERDRIVE` binding (or a structural double).
 * @returns The raw `connectionString` plus the discrete connection parts.
 */
export const createHyperdrive = (binding: HyperdriveLike): { config: HyperdriveConnection; connectionString: string } => {
    return {
        // Read on access, not up front: a host may refuse its discrete fields when they
        // cannot carry what the URL does (`@lunora/platform-node`'s binding for a URL
        // that requires TLS), and the `connectionString` path must not trip on that.
        get config(): HyperdriveConnection {
            return {
                database: binding.database,
                host: binding.host,
                password: binding.password,
                port: binding.port,
                user: binding.user,
            };
        },
        connectionString: binding.connectionString,
    };
};

/**
 * Wrap a `postgres` (postgres.js) client, built by `load` on the first query
 * and reused, as a {@link SqlClient}. A failed load rejects that query and the
 * next one retries.
 *
 * Uses the driver's `.unsafe(text, params)` escape hatch so the caller supplies
 * a plain SQL string with `$1, $2, …` placeholders and a positional params
 * array. postgres.js's `.unsafe` resolves to a row array.
 *
 * `prepare: true` because `.unsafe` defaults to `prepare: false`, which
 * Cloudflare warns against: under Hyperdrive's transaction pooling unnamed
 * statements can hang or fail intermittently, and each one costs a Describe
 * round trip before it executes. A client built with `prepare: false` still
 * wins. Prepared reads are cacheable by Hyperdrive, so a `.global()` store's
 * config must have caching disabled (see `@lunora/hyperdrive/global`).
 */
export const fromPostgresJs = (load: () => Promise<PostgresJsLike> | PostgresJsLike): SqlClient => wrapPostgresJs(load, createPlanGeneration(), false);

/**
 * Wrap a `pg` (node-postgres) `Client` or `Pool`, built by `load` on the first
 * query, as a {@link SqlClient}. `load` may `await client.connect()` before
 * returning.
 *
 * node-postgres returns a result object whose `rows` field holds the row array.
 */
export const fromNodePg = (load: () => Promise<NodePgLike> | NodePgLike): SqlClient => {
    const client = lazyValue(load);

    return {
        dbSystem: "postgresql",
        query: async <Row = Record<string, unknown>>(text: string, params: ReadonlyArray<unknown> = []): Promise<Row[]> => {
            const driver = await client();
            const result = await driver.query(text, params);

            return result.rows as Row[];
        },
    };
};

/**
 * Wrap a `mysql2/promise` connection or pool, built by `load` on the first
 * query, as a {@link SqlClient}.
 *
 * Use `?` placeholders (MySQL positional syntax). `mysql2`'s `query` resolves
 * to a `[rows, fields]` tuple; the adapter returns the first element. For a
 * non-`SELECT` (DML), `mysql2` yields a `ResultSetHeader` object rather than a
 * row array, so the adapter normalises that to `[]` — matching the empty-array
 * contract the postgres.js / node-postgres adapters already honour.
 */
export const fromMysql2 = (load: () => Promise<Mysql2Like> | Mysql2Like): SqlClient => {
    const connection = lazyValue(load);

    return {
        dbSystem: "mysql",
        query: async <Row = Record<string, unknown>>(text: string, params: ReadonlyArray<unknown> = []): Promise<Row[]> => {
            const driver = await connection();
            const [rows] = await driver.query(text, toMysqlParams(params));

            return Array.isArray(rows) ? (rows as Row[]) : [];
        },
    };
};
