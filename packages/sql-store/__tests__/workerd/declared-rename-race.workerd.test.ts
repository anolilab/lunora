/**
 * The drop of the empty side of a declared table rename, against a **real** D1 binding in workerd. The drop and the rename go
 * out as one `batch` that opens with a statement meant to abort it when the table holds a row. That abort leans on SQLite
 * raising from `abs(-9223372036854775808)` only for a populated table and on D1 rolling a failed batch back, and
 * `node:sqlite` is not a stand-in for either on workerd's build.
 *
 * Each test owns its table names: D1 storage is shared across the tests in this file.
 */
import type { SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import type { SqlCtxExec } from "../../src/ctx-db";
import { runSqlGlobalTableMigrations } from "../../src/ctx-db-global-provisioning";
import { d1Dialect, d1Exec } from "./_helpers/d1";

const text = (renamedFrom?: string): ValidatorLike => {
    return { _meta: { column: { notNull: true, ...(renamedFrom === undefined ? {} : { renamedFrom }) } }, kind: "string" };
};

const schemaOf = (table: string, shape: Record<string, ValidatorLike>, extra: Record<string, unknown> = {}): SchemaLike =>
    ({ tables: { [table]: { indexes: [], shape, shardMode: { kind: "global" }, ...extra } } }) as unknown as SchemaLike;

/** D1's own ordered, transactional `batch`, as `@lunora/d1`'s exec hands it to the store. */
const batchingExec: SqlCtxExec = {
    ...d1Exec,
    batch: async (statements) => {
        await env.DB.batch(statements.map((statement) => env.DB.prepare(statement.sql).bind(...statement.params)));
    },
};

const idsOf = async (table: string): Promise<string[]> => {
    const rows = await d1Exec.all(`SELECT id FROM "${table}"`, []);

    return rows.map((row) => String(row["id"]));
};

const insert = async (table: string, id: string, columns: Record<string, string>): Promise<void> => {
    const names = ["id", "_creationTime", ...Object.keys(columns)].map((name) => `"${name}"`).join(", ");
    const marks = Array.from({ length: Object.keys(columns).length + 2 })
        .fill("?")
        .join(", ");

    await d1Exec.run(`INSERT INTO "${table}" (${names}) VALUES (${marks})`, [id, 1, ...Object.values(columns)]);
};

describe("a declared table rename that replaces an empty table, on D1", () => {
    it("carries the rows over when the empty table stays empty", async () => {
        expect.assertions(2);

        const [source, target] = ["race_ok_notes", "race_ok_memos"];

        await runSqlGlobalTableMigrations(batchingExec, schemaOf(source, { body: text() }), d1Dialect);
        await insert(source, "n1", { body: "kept" });
        await runSqlGlobalTableMigrations(batchingExec, schemaOf(target, { text: text() }), d1Dialect);
        await runSqlGlobalTableMigrations(batchingExec, schemaOf(target, { text: text("body") }, { renamedFromTable: source }), d1Dialect);

        await expect(idsOf(target)).resolves.toStrictEqual(["n1"]);
        await expect(d1Exec.all(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`, [source])).resolves.toHaveLength(0);
    });

    it("rolls the whole batch back, and keeps the row, when the other release inserts after the probe", async () => {
        expect.assertions(4);

        const [source, target] = ["race_late_notes", "race_late_memos"] as [string, string];

        await runSqlGlobalTableMigrations(batchingExec, schemaOf(source, { body: text() }), d1Dialect);
        await insert(source, "n1", { body: "kept" });
        await runSqlGlobalTableMigrations(batchingExec, schemaOf(target, { text: text() }), d1Dialect);

        // The probe has answered "empty"; the other release's insert lands before the batch is sent.
        let inserted = false;
        const racing: SqlCtxExec = {
            ...batchingExec,
            all: async (query, parameters) => {
                const rows = await d1Exec.all(query, parameters);
                const due = !inserted && query.includes(`FROM "${target}" LIMIT 1`);

                inserted ||= due;
                await (due ? insert(target, "late", { text: "late" }) : undefined);

                return rows;
            },
        };

        await expect(runSqlGlobalTableMigrations(racing, schemaOf(target, { text: text("body") }, { renamedFromTable: source }), d1Dialect)).rejects.toThrow(
            new RegExp(`"${target}" gained rows after it was found empty`, "u"),
        );
        expect(inserted).toBe(true);
        await expect(idsOf(target)).resolves.toStrictEqual(["late"]);
        await expect(idsOf(source)).resolves.toStrictEqual(["n1"]);
    });
});
