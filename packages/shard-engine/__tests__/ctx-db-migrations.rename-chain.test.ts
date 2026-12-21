import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { SchemaLike } from "../src/ctx-db";
import { applyCdcChanges, createShardCtxDb as createShardContextDatabase, readCdcChanges, runShardMigrations } from "../src/ctx-db";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * A rename chain, `notes` to `memos` to `pages`, is three deploys on one shard. The changelog entries the shard retained
 * from before a rename have to be replayable under the names the last schema holds, though that schema only declares
 * the previous name of each.
 */
const clock = () => 1_700_000_000_000;

const string = (extra: Record<string, unknown> = {}) => {
    return { _meta: { column: { notNull: true, ...extra } }, kind: "string" };
};

const first: SchemaLike = { tables: { notes: { indexes: [], shape: { body: string() } } } };
const second: SchemaLike = { tables: { memos: { indexes: [], renamedFromTable: "notes", shape: { text: string({ renamedFrom: "body" }) } } } };
const third: SchemaLike = { tables: { pages: { indexes: [], renamedFromTable: "memos", shape: { content: string({ renamedFrom: "text" }) } } } };

const tableOnlyFirst: SchemaLike = { tables: { notes: { indexes: [], shape: { body: string() } } } };
const tableOnlyThird: SchemaLike = { tables: { pages: { indexes: [], renamedFromTable: "memos", shape: { body: string() } } } };
const tableOnlySecond: SchemaLike = { tables: { memos: { indexes: [], renamedFromTable: "notes", shape: { body: string() } } } };

const columnOnlyFirst: SchemaLike = { tables: { notes: { indexes: [], shape: { body: string() } } } };
const columnOnlySecond: SchemaLike = { tables: { notes: { indexes: [], shape: { text: string({ renamedFrom: "body" }) } } } };
const columnOnlyThird: SchemaLike = { tables: { notes: { indexes: [], shape: { content: string({ renamedFrom: "text" }) } } } };

let harness: ReturnType<typeof createSqliteExec>;
let replica: ReturnType<typeof createSqliteExec>;

/** One deploy: the shard wakes on `schema`, then a write lands under it. */
const deploy = async (schema: SchemaLike, table: string, fields: Record<string, unknown>): Promise<void> => {
    runShardMigrations(harness.sql, schema, { cdc: true });

    await createShardContextDatabase({ cdc: true, clock, schema, sql: harness.sql }).insert(table, fields);
};

/** A replica that only knows the last schema pulls the shard's retained changelog and replays it. */
const replayOnto = async (schema: SchemaLike, table: string, field: string): Promise<unknown[]> => {
    runShardMigrations(replica.sql, schema, { cdc: true });

    const writer = createShardContextDatabase({ cdc: true, clock, schema, sql: replica.sql });

    await applyCdcChanges(writer, readCdcChanges(harness.sql).changes, schema);

    const rows = await writer.query(table).collect();

    return rows.map((row) => String(row[field])).toSorted((left, right) => left.localeCompare(right));
};

describe("a rename chain on one shard", () => {
    beforeEach(() => {
        harness = createSqliteExec();
        replica = createSqliteExec();
    });

    afterEach(() => {
        harness.close();
        replica.close();
    });

    it("replays entries retained under the first name of a table and column chain onto the last schema", async () => {
        expect.assertions(1);

        await deploy(first, "notes", { body: "under notes" });
        await deploy(second, "memos", { text: "under memos" });
        await deploy(third, "pages", { content: "under pages" });

        await expect(replayOnto(third, "pages", "content")).resolves.toStrictEqual(["under memos", "under notes", "under pages"]);
    });

    it("replays entries retained under the first name of a table-only chain", async () => {
        expect.assertions(1);

        await deploy(tableOnlyFirst, "notes", { body: "under notes" });
        await deploy(tableOnlySecond, "memos", { body: "under memos" });
        await deploy(tableOnlyThird, "pages", { body: "under pages" });

        await expect(replayOnto(tableOnlyThird, "pages", "body")).resolves.toStrictEqual(["under memos", "under notes", "under pages"]);
    });

    it("replays entries retained under the first key of a column-only chain", async () => {
        expect.assertions(1);

        await deploy(columnOnlyFirst, "notes", { body: "under body" });
        await deploy(columnOnlySecond, "notes", { text: "under text" });
        await deploy(columnOnlyThird, "notes", { content: "under content" });

        await expect(replayOnto(columnOnlyThird, "notes", "content")).resolves.toStrictEqual(["under body", "under content", "under text"]);
    });

    it("leaves the log as it is on a cold start that has nothing left to rename", async () => {
        expect.assertions(1);

        await deploy(first, "notes", { body: "under notes" });
        await deploy(second, "memos", { text: "under memos" });

        const recorded = readCdcChanges(harness.sql).changes;

        runShardMigrations(harness.sql, second, { cdc: true });

        expect(readCdcChanges(harness.sql).changes).toStrictEqual(recorded);
    });
});

const bigint = (extra: Record<string, unknown> = {}) => {
    return { _meta: { column: { notNull: true, ...extra } }, kind: "bigint" };
};

/** `count` log entries under `table`, written straight to the log: a million-entry history is not built one insert at a time. */
const bulkLog = (table: string, count: number, doc: string): void => {
    harness.sql.exec(
        `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${String(count)}) INSERT INTO __cdc_log (ts, "table", id, op, doc) SELECT 1, ?, 'bulk-' || i, 'insert', ? FROM n`,
        table,
        doc,
    );
};

const logCount = (where: string): number =>
    harness.sql.exec<{ total: number }>(`SELECT count(*) AS total FROM __cdc_log WHERE ${where}`).toArray()[0]?.total ?? 0;

describe("the changelog rewrite of a rename", () => {
    beforeEach(() => {
        harness = createSqliteExec();
        replica = createSqliteExec();
    });

    afterEach(() => {
        harness.close();
        replica.close();
    });

    it("moves more entries than one chunk holds, table name and field key both", async () => {
        expect.assertions(3);

        await deploy(first, "notes", { body: "a row, so the column rename has an old key to move" });

        bulkLog("notes", 25_000, '{"body":"x"}');

        runShardMigrations(harness.sql, second, { cdc: true });

        expect(logCount(`"table" = 'notes'`)).toBe(0);
        expect(logCount(`"table" = 'memos'`)).toBe(25_001);
        expect(logCount(`"table" = 'memos' AND json_type(doc, '$.text') IS NOT NULL AND json_type(doc, '$.body') IS NULL`)).toBe(25_001);
    });

    it("leaves an entry holding both the old and the new key as recorded", async () => {
        expect.assertions(1);

        const columnFirst: SchemaLike = { tables: { notes: { indexes: [], shape: { body: string() } } } };
        const columnSecond: SchemaLike = { tables: { notes: { indexes: [], shape: { text: string({ renamedFrom: "body" }) } } } };

        await deploy(columnFirst, "notes", { body: "a row" });

        harness.sql.exec(`INSERT INTO __cdc_log (ts, "table", id, op, doc) VALUES (1, 'notes', 'both', 'insert', '{"body":"old","text":"new"}')`);

        runShardMigrations(harness.sql, columnSecond, { cdc: true });

        expect(harness.sql.exec<{ doc: string }>(`SELECT doc FROM __cdc_log WHERE id = 'both'`).toArray()[0]?.doc).toBe('{"body":"old","text":"new"}');
    });

    it("leaves the original values of an entry holding both keys as recorded", async () => {
        expect.assertions(1);

        const one: SchemaLike = { tables: { ledger: { indexes: [], shape: { amount: bigint() } } } };
        const two: SchemaLike = { tables: { ledger: { indexes: [], shape: { total: bigint({ renamedFrom: "amount" }) } } } };
        const both = `{"amount":"1","total":"2","__originals__":{"amount":["$lunora.wire$","bigint","1"],"total":["$lunora.wire$","bigint","2"]}}`;

        await deploy(one, "ledger", { amount: 1n });

        harness.sql.exec(`INSERT INTO __cdc_log (ts, "table", id, op, doc) VALUES (1, 'ledger', 'both', 'insert', ?)`, both);

        runShardMigrations(harness.sql, two, { cdc: true });

        expect(harness.sql.exec<{ doc: string }>(`SELECT doc FROM __cdc_log WHERE id = 'both'`).toArray()[0]?.doc).toBe(both);
    });

    it("keeps a bigint exact through a column chain, replayed under the last name", async () => {
        expect.assertions(1);

        const exact = 9_007_199_254_740_993n;
        const one: SchemaLike = { tables: { ledger: { indexes: [], shape: { amount: bigint() } } } };
        const two: SchemaLike = { tables: { ledger: { indexes: [], shape: { total: bigint({ renamedFrom: "amount" }) } } } };
        const three: SchemaLike = { tables: { ledger: { indexes: [], shape: { sum: bigint({ renamedFrom: "total" }) } } } };

        await deploy(one, "ledger", { amount: exact });
        await deploy(two, "ledger", { total: exact + 1n });
        await deploy(three, "ledger", { sum: exact + 2n });

        runShardMigrations(replica.sql, three, { cdc: true });

        const writer = createShardContextDatabase({ cdc: true, clock, schema: three, sql: replica.sql });

        await applyCdcChanges(writer, readCdcChanges(harness.sql).changes, three);

        const { page } = await writer.findMany("ledger");

        expect(page.map((row) => (row as { sum: bigint }).sum).toSorted((left, right) => (left < right ? -1 : 1))).toStrictEqual([
            exact,
            exact + 1n,
            exact + 2n,
        ]);
    });
});
