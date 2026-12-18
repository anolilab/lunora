import { PGlite, types } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import type { SqlExec } from "@lunora/sql-store";

import type { RowClient } from "../../src/global-exec";
import { buildPgExec } from "../../src/global-exec";

/**
 * Adapts [`@electric-sql/pglite`](https://pglite.dev) — a real, embedded
 * Postgres engine — to the async {@link SqlExec} the store core consumes, via
 * the package's own {@link buildPgExec} adapter (the core renders `$N`
 * placeholders for Postgres; the adapter forwards them verbatim).
 *
 * Running the generated `INSERT`/`SELECT`/`UPDATE`/DDL against a genuine
 * Postgres (not a string-shape mock) proves the Postgres dialect — column types,
 * `RETURNING`-based OCC, `ON CONFLICT` upserts, `information_schema` probes, and
 * the SQLite-shaped value codec — behaves against a live engine, without an
 * external server. This is the second real-engine gate alongside the D1 suite's
 * `node:sqlite`.
 */
interface PgliteHarness {
    /** The raw row-client the {@link SqlExec} wraps — what `createPostgresGlobalCtxDb` takes. */
    client: RowClient;
    /** Close the embedded database. */
    close: () => Promise<void>;
    /** The {@link SqlExec} the store core / migrations run against. */
    exec: SqlExec;
    /** Raw query escape hatch for assertions on the physical rows. */
    query: (sql: string, parameters?: ReadonlyArray<unknown>) => Promise<Record<string, unknown>[]>;
}

/**
 * `pgvector` is registered unconditionally: PGlite only exposes the `vector` type
 * and its distance operators when the extension module is passed at construction,
 * and gating that behind a flag put a per-suite mode into the one helper every
 * hyperdrive suite goes through — to save a wasm registration nothing measured.
 */
const createPgliteHarness = async (): Promise<PgliteHarness> => {
    // PGlite parses a zone-less `timestamp` with `new Date(text)` (host local time) but serializes a `Date` with
    // `toISOString()` (UTC), so a value read back and sent as a parameter shifts by the host's UTC offset and
    // matches nothing outside UTC. Read it as UTC to make the round trip symmetric on any host timezone.
    const database = new PGlite({
        extensions: { vector },
        parsers: { [types.TIMESTAMP]: (value: string) => new Date(`${value.replace(" ", "T")}Z`) },
    });

    await database.waitReady;

    const rowClientOver = (target: Pick<PGlite, "query">): RowClient => {
        return {
            query: async <Row = Record<string, unknown>>(text: string, parameters?: ReadonlyArray<unknown>): Promise<Row[]> => {
                const result = await target.query(text, parameters as unknown[]);

                return result.rows as Row[];
            },
        };
    };
    // Transactional like `fromPostgresJs`, so the store's row + companion writes commit together here too.
    const rowClient: RowClient = {
        ...rowClientOver(database),
        transaction: async (work) => await database.transaction(async (tx) => await work(rowClientOver(tx))),
    };

    return {
        client: rowClient,
        close: () => database.close(),
        exec: buildPgExec(rowClient),
        query: async (sql, parameters = []) => {
            const result = await database.query(sql, parameters as unknown[]);

            return result.rows as Record<string, unknown>[];
        },
    };
};

export type { PgliteHarness };
export default createPgliteHarness;
