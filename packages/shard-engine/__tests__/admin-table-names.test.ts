/**
 * Table names the admin export and import take off the wire. A name that is a member of `Object.prototype`
 * (`constructor`, `__proto__`, `toString`) must read as an unknown table, not resolve to that member: an
 * append import is not one transaction, so a batch that throws partway leaves its earlier rows written.
 */
import { DatabaseSync } from "node:sqlite";

import { v } from "@lunora/values";
import { describe, expect, it } from "vitest";

import type { SqlExec } from "../src";
import { createShardCtxDb, runShardMigrations } from "../src";
import { exportShardRows, importShardRows } from "../src/admin-export-import";
import { buildReprojectionMigration } from "../src/reprojection-backfill";

const schema = { tables: { notes: { indexes: [], shape: { body: v.string() } } } };

const PROTOTYPE_NAMES = ["constructor", "__proto__", "toString", "hasOwnProperty"];

const fresh = () => {
    const database = new DatabaseSync(":memory:");
    const sql: SqlExec = {
        exec: <Row>(query: string, ...params: unknown[]) => {
            const rows = database.prepare(query).all(...(params as never[])) as Row[];

            return { one: () => rows[0] as Row, [Symbol.iterator]: () => rows[Symbol.iterator](), toArray: () => rows };
        },
    };

    runShardMigrations(sql, schema);

    return createShardCtxDb({ clock: () => 1, schema, sql });
};

const bodies = async (writer: Parameters<typeof importShardRows>[0]): Promise<string[]> => {
    const { page } = await (writer as any).findMany("notes", { limit: 10 });

    return page.map((row: { body: string }) => row.body);
};

describe("admin import and export of prototype-key table names", () => {
    it("control: an unknown table is a per-row error and the rest of the batch lands", async () => {
        expect.hasAssertions();

        const writer = fresh();
        const result = await importShardRows(writer, schema, {
            rows: [
                { doc: {}, table: "nope" },
                { doc: { body: "ok" }, table: "notes" },
            ],
        });

        expect(result.errors).toHaveLength(1);
        expect(result.inserted).toStrictEqual({ notes: 1 });
    });

    it.each(PROTOTYPE_NAMES)("answers a row naming %s with a per-row error and still writes the valid rows around it", async (name) => {
        expect.hasAssertions();

        const writer = fresh();
        const result = await importShardRows(writer, schema, {
            rows: [
                { doc: { body: "before" }, table: "notes" },
                { doc: {}, table: name },
                { doc: { body: "after" }, table: "notes" },
            ],
        });

        expect(result.errors).toMatchObject([{ line: 2, table: name }]);
        expect(result.inserted).toStrictEqual({ notes: 2 });

        const stored = await bodies(writer);

        expect(stored.toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["after", "before"]);
    });

    it.each(PROTOTYPE_NAMES)("answers a delete row naming %s with a per-row error", async (name) => {
        expect.hasAssertions();

        const writer = fresh();
        const result = await importShardRows(writer, schema, { deletes: true, rows: [{ doc: { _id: "x" }, op: "delete", table: name }] });

        expect(result.errors).toMatchObject([{ code: "BAD_ROW", table: name }]);
    });

    it.each(PROTOTYPE_NAMES)("a dry run reports a row naming %s without throwing", async (name) => {
        expect.hasAssertions();

        const writer = fresh();
        const result = await importShardRows(writer, schema, { dryRun: true, rows: [{ doc: {}, table: name }] });

        expect(result.errors).toHaveLength(1);
    });

    it.each(PROTOTYPE_NAMES)("a replace scope naming %s is empty, not the prototype member", async (name) => {
        expect.hasAssertions();

        const writer = fresh();
        const result = await importShardRows(writer, schema as never, { replaceTables: [name], rows: [] }).catch((error: unknown) => error);

        expect(result).not.toBeInstanceOf(TypeError);
    });

    it.each(PROTOTYPE_NAMES)("exports nothing for a requested table named %s", async (name) => {
        expect.hasAssertions();

        const rows: unknown[] = [];

        for await (const row of exportShardRows(fresh(), schema, { tables: [name] })) {
            rows.push(row);
        }

        expect(rows).toStrictEqual([]);
    });

    it.each(PROTOTYPE_NAMES)("finds no re-projection migration for an id naming %s", (name) => {
        expect.hasAssertions();

        expect(
            buildReprojectionMigration(
                `__lunora_reproject__${name}`,
                schema as never,
                {
                    exec: () => {
                        return { toArray: () => [] };
                    },
                } as never,
            ),
        ).toBeUndefined();
    });
});
