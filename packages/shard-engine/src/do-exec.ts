/**
 * The DO store's tiny exec layer: run a SQL statement (string or composable
 * drizzle {@link SQL}) through the workerd `SqlStorage` surface.
 *
 * Shared by `ctx-db.ts` and its sibling modules (`ctx-db-rank-page`,
 * `ctx-db-cdc`, `ctx-db-idempotency`) so the `.exec` indirection and the
 * render-then-run bridge live in one place rather than being copied per file.
 * The `SqlExec`/`SqlCursor` shapes are owned by `ctx-db.ts`; we import them
 * type-only (erased at runtime, so no import cycle).
 */

import type { SQL } from "drizzle-orm";
import { sql as dsql } from "drizzle-orm";

import type { SqlCursor, SqlExec } from "./ctx-db";
import { renderSql } from "./drizzle";
import runSql from "./run-sql";

/** Render a composable drizzle {@link SQL} for the DO's SQLite store and run it through the sync {@link runSql} cursor. */
export const runDrizzle = <Row = Record<string, unknown>>(exec: SqlExec, query: SQL): SqlCursor<Row> => {
    const { params, sql: text } = renderSql("sqlite", query);

    return runSql<Row>(exec, text, ...params);
};

/** Run statements in order on the DO's SQLite — a Durable Object runs one event at a time, so nothing lands between them. */
export const runAll = (exec: SqlExec, queries: ReadonlyArray<SQL>): void => {
    for (const query of queries) {
        runDrizzle(exec, query);
    }
};

/**
 * Add each column an existing table lacks, `definition` being its raw DDL after the name: `CREATE TABLE IF NOT
 * EXISTS` never reshapes a table. Pragma-checked rather than blindly ALTERed, because migrators run on every cold
 * start and an ALTER raising "duplicate column" is a failed statement per wake.
 */
export const addMissingColumns = (exec: SqlExec, table: string, columns: Readonly<Record<string, string>>): void => {
    const existing = new Set(
        runDrizzle<{ name: string }>(exec, dsql`PRAGMA table_info(${dsql.identifier(table)})`)
            .toArray()
            .map((column) => column.name),
    );

    for (const [name, definition] of Object.entries(columns)) {
        if (!existing.has(name)) {
            runDrizzle(exec, dsql`ALTER TABLE ${dsql.identifier(table)} ADD COLUMN ${dsql.identifier(name)} ${dsql.raw(definition)}`);
        }
    }
};

/** A string value or SQL NULL for an absent column. */
export const orNull = (value: string | undefined): null | string =>
    // eslint-disable-next-line unicorn/no-null -- SQL NULL is the correct value for an absent column.
    value ?? null;

/** Parse a JSON TEXT column back to its value, tolerating null/garbage (returns undefined). */
export const decodeJsonColumn = (value: null | string | undefined): unknown => {
    if (value === null || value === undefined || value === "") {
        return undefined;
    }

    try {
        return JSON.parse(value) as unknown;
    } catch {
        return undefined;
    }
};
