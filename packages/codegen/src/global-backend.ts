/**
 * Which backend a `.global()` table lives on, asked as a predicate rather than
 * re-derived per call site.
 *
 * The two facts drive different wiring everywhere they are read — the D1 flavour
 * needs the `DB` binding, `@lunora/d1` and the app's `.global({ d1 })` chain; the
 * Hyperdrive flavour needs the `HYPERDRIVE` binding, `@lunora/hyperdrive` and
 * `.hyperdriveGlobal(...)` — and codegen, the CLI and `@lunora/config` all have
 * to agree on which table is which, or a project is told to add a binding it
 * does not need and blocked for missing a chain it should never write.
 *
 * The correctness detail worth centralising: the D1 side reads `!== "hyperdrive"`
 * rather than `=== "d1"`, because {@link TableIR.globalBackend} is optional and
 * hand-built IR may omit it. Discovery normalises it (`globalBackend: shardMode
 * === "global" ? (accumulator.globalBackend ?? "d1") : undefined`), so the two
 * forms agree on discovered schemas and only the negative form is right for the
 * rest.
 */
import { compareCodeUnits } from "../../../shared/compare-code-units";
import { DEFAULT_GLOBAL_DATABASE } from "../../../shared/global-database";
import type { TableIR } from "./ir";

/** A `.global()` table backed by D1 — the default when no `backend` is named. */
const isD1GlobalTable = (table: TableIR): boolean => table.shardMode === "global" && table.globalBackend !== "hyperdrive";

/** A `.global({ backend: "hyperdrive" })` table — Postgres/MySQL via Cloudflare Hyperdrive. */
const isHyperdriveGlobalTable = (table: TableIR): boolean => table.shardMode === "global" && table.globalBackend === "hyperdrive";

/** The D1 database a `.global()` table lives in: its `database` option, or the default database. */
const globalDatabaseOf = (table: TableIR): string => table.globalDatabase ?? DEFAULT_GLOBAL_DATABASE;

/** Every named (non-default) database a schema's D1 `.global()` tables use, sorted so emitted unions and maps are stable. */
const namedGlobalDatabases = (tables: ReadonlyArray<TableIR>): string[] =>
    [
        ...new Set(
            tables.filter((table) => isD1GlobalTable(table) && globalDatabaseOf(table) !== DEFAULT_GLOBAL_DATABASE).map((table) => globalDatabaseOf(table)),
        ),
    ].toSorted(compareCodeUnits);

export { globalDatabaseOf, isD1GlobalTable, isHyperdriveGlobalTable, namedGlobalDatabases };

export { DEFAULT_GLOBAL_DATABASE } from "../../../shared/global-database";
