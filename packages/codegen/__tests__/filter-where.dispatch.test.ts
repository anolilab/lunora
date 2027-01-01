/** The `where` a lint offers in place of a `.filter()` has to keep the same rows, those with a missing value included. */
import { DatabaseSync } from "node:sqlite";

import type { DatabaseWriterLike, SchemaLike, WhereInput } from "@lunora/shard-engine";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "@lunora/shard-engine";
import { Project, SyntaxKind } from "ts-morph";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import whereOfFilters from "../src/discover/filter-where";
import { sqliteExec } from "./_helpers/sqlite-host";

const optional = (kind: string) => {
    return { _meta: { inner: { kind } }, kind: "optional" };
};

const schema = {
    tables: { rows: { indexes: [], shape: { open: optional("boolean"), size: optional("number"), status: optional("string") } } },
} as unknown as SchemaLike;

const args = { size: 2, status: "open" };

/** Every combination of values, and of none. */
const ROWS = [{ status: "open" }, { status: "archived" }, {}].flatMap((status) =>
    [{ size: 1 }, { size: 2 }, { size: 3 }, {}].flatMap((size) =>
        [{ open: true }, { open: false }, {}].map((open) => {
            return { ...open, ...size, ...status };
        }),
    ),
);

const idsOf = (rows: ReadonlyArray<Record<string, unknown>>): Set<unknown> => new Set(rows.map((row) => row["_id"]));

/** What `source` evaluates to, with the handler's `args` in scope. */
const evaluated = (source: string): unknown =>
    // eslint-disable-next-line @typescript-eslint/no-implied-eval, sonarjs/code-eval -- the text is the test's own
    new Function("args", `return ${source};`)(args);

const whereFor = (predicate: string): string | undefined => {
    const file = new Project({ useInMemoryFileSystem: true }).createSourceFile("query.ts", `reader.filter(${predicate});`);

    return whereOfFilters([file.getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression)]);
};

let sqlite: DatabaseSync;
let database: DatabaseWriterLike;

describe("the where offered for a filter", () => {
    beforeEach(async () => {
        sqlite = new DatabaseSync(":memory:");

        const sql = { exec: sqliteExec(sqlite) } as never;

        runShardMigrations(sql, schema);
        database = createShardContextDatabase({ schema, sql });

        for (const row of ROWS) {
            // eslint-disable-next-line no-await-in-loop -- one database, one row at a time
            await database.insert("rows", row);
        }
    });

    afterEach(() => {
        sqlite.close();
    });

    it.each([
        ['(row) => row.status === "open"', 12],
        ['(row) => row.status !== "archived"', 24],
        ["(row) => row.status === undefined", 12],
        ["(row) => row.status !== undefined", 24],
        ["(row) => row.open === true", 12],
        ["(row) => row.open !== true", 24],
        ["(row) => row.size > 1 && row.size < 3", 9],
        ["(row) => 2 <= row.size", 18],
        ["(row) => row.size >= args.size && row.status === args.status", 6],
        ['(row) => row.status !== "archived" && row.open !== false && row.size !== 1', 12],
    ])("keeps what %s keeps", async (predicate, count) => {
        expect.assertions(2);

        const kept = await database
            .query("rows")
            .filter((row) => (evaluated(predicate) as (row: Record<string, unknown>) => boolean)(row))
            .collect();
        const { page } = await database.findMany("rows", { where: evaluated(`(${String(whereFor(predicate))})`) as WhereInput });

        expect(kept).toHaveLength(count);
        expect(idsOf(page)).toStrictEqual(idsOf(kept));
    });
});
