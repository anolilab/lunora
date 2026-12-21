import type { SchemaLike, ValidatorLike } from "@lunora/shard-engine";
import { applyCdcChanges } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createSqlCtxDb, readSqlCdcChanges } from "../src/ctx-db";
import type { SqlCtxExec } from "../src/sql-exec";
import { createSqliteBatchHarness, createSqliteHarness, makeSqliteDialect } from "./_helpers/sqlite";

/**
 * A rename chain, `notes` to `memos` to `pages`, is three deploys on one `.global()` store. The changelog entries it
 * retained from before a rename have to be replayable under the names the last schema holds, though that schema only
 * declares the previous name of each.
 */
const dialect = makeSqliteDialect();

const column = (kind: string, extra: Record<string, unknown> = {}): ValidatorLike => {
    return { _meta: { column: { notNull: true, ...extra } }, kind };
};

const table = (name: string, shape: Record<string, ValidatorLike>, extra: Record<string, unknown> = {}): SchemaLike =>
    ({ tables: { [name]: { indexes: [], shape, shardMode: { kind: "global" }, ...extra } } }) as never;

const first = table("notes", { body: column("string") });
const second = table("memos", { text: column("string", { renamedFrom: "body" }) }, { renamedFromTable: "notes" });
const third = table("pages", { content: column("string", { renamedFrom: "text" }) }, { renamedFromTable: "memos" });

const columnSecond = table("notes", { text: column("string", { renamedFrom: "body" }) });
const columnThird = table("notes", { content: column("string", { renamedFrom: "text" }) });

interface Harness {
    close: () => void;
    exec: SqlCtxExec;
}

const routes: [string, () => Harness][] = [
    ["statement by statement", createSqliteHarness],
    ["batched", createSqliteBatchHarness],
];

describe.each(routes)("a rename chain on one global store (%s)", (_route, makeHarness) => {
    let store: Harness;
    let replica: Harness;

    beforeEach(() => {
        store = makeHarness();
        replica = makeHarness();
    });

    afterEach(() => {
        store.close();
        replica.close();
    });

    const deploy = async (schema: SchemaLike, tableName: string, fields: Record<string, unknown>): Promise<void> => {
        await createSqlCtxDb({ cdc: true, clock: () => 1, dialect, exec: store.exec, schema }).insert(tableName, fields);
    };

    /** A replica that only knows the last schema pulls the store's retained changelog and replays it. */
    const replayOnto = async (schema: SchemaLike, tableName: string, field: string): Promise<unknown[]> => {
        const writer = createSqlCtxDb({ cdc: true, clock: () => 1, dialect, exec: replica.exec, schema });
        const { changes } = await readSqlCdcChanges(store.exec, {}, dialect);

        await applyCdcChanges(writer, changes, schema);

        const { page: rows } = await writer.findMany(tableName);

        return rows.map((row) => String(row[field])).toSorted((left, right) => left.localeCompare(right));
    };

    it("replays entries retained under the first name of a table and column chain onto the last schema", async () => {
        expect.assertions(1);

        await deploy(first, "notes", { body: "under notes" });
        await deploy(second, "memos", { text: "under memos" });
        await deploy(third, "pages", { content: "under pages" });

        await expect(replayOnto(third, "pages", "content")).resolves.toStrictEqual(["under memos", "under notes", "under pages"]);
    });

    it("replays entries retained under the first key of a column-only chain", async () => {
        expect.assertions(1);

        await deploy(first, "notes", { body: "under body" });
        await deploy(columnSecond, "notes", { text: "under text" });
        await deploy(columnThird, "notes", { content: "under content" });

        await expect(replayOnto(columnThird, "notes", "content")).resolves.toStrictEqual(["under body", "under content", "under text"]);
    });

    /** `count` log entries under `tableName`, written straight to the log: a long history is not built one insert at a time. */
    const bulkLog = async (tableName: string, count: number, document: string): Promise<void> => {
        await store.exec.run(
            `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${String(count)}) INSERT INTO __cdc_log (ts, "table", id, op, doc) SELECT 1, ?, 'bulk-' || i, 'insert', ? FROM n`,
            [tableName, document],
        );
    };

    const logCount = async (where: string): Promise<number> => {
        const rows = await store.exec.all(`SELECT count(*) AS total FROM __cdc_log WHERE ${where}`, []);

        return Number(rows[0]?.["total"] ?? 0);
    };

    it("moves more entries than one chunk holds onto the new table name", async () => {
        expect.assertions(2);

        await deploy(first, "notes", { body: "a row" });
        await bulkLog("notes", 25_000, '{"body":"x"}');

        await deploy(second, "memos", { text: "another" });

        await expect(logCount(`"table" = 'notes'`)).resolves.toBe(0);
        await expect(logCount(`"table" = 'memos'`)).resolves.toBe(25_002);
    });

    it("rewrites the field key of at most one pass's worth of entries, and leaves the rest as recorded", async () => {
        expect.assertions(2);

        await deploy(first, "notes", { body: "a row" });
        await bulkLog("notes", 10_100, '{"body":"x"}');

        await deploy(columnSecond, "notes", { text: "another" });

        await expect(logCount(`"table" = 'notes' AND doc LIKE '%"text"%'`)).resolves.toBe(10_001);
        await expect(logCount(`"table" = 'notes' AND doc LIKE '%"body"%'`)).resolves.toBe(101);
    });

    it("leaves an entry holding both the old and the new key as recorded", async () => {
        expect.assertions(1);

        await deploy(first, "notes", { body: "a row" });
        await store.exec.run(`INSERT INTO __cdc_log (ts, "table", id, op, doc) VALUES (1, 'notes', 'both', 'insert', '{"body":"old","text":"new"}')`, []);

        await deploy(columnSecond, "notes", { text: "another" });

        const rows = await store.exec.all(`SELECT doc FROM __cdc_log WHERE id = 'both'`, []);

        expect(rows[0]?.["doc"]).toBe('{"body":"old","text":"new"}');
    });

    it("keeps a bigint exact through a column chain, replayed under the last name", async () => {
        expect.assertions(1);

        const exact = 9_007_199_254_740_993n;
        const one = table("ledger", { amount: column("bigint") });
        const two = table("ledger", { total: column("bigint", { renamedFrom: "amount" }) });
        const three = table("ledger", { sum: column("bigint", { renamedFrom: "total" }) });

        await deploy(one, "ledger", { amount: exact });
        await deploy(two, "ledger", { total: exact + 1n });
        await deploy(three, "ledger", { sum: exact + 2n });

        const writer = createSqlCtxDb({ cdc: true, clock: () => 1, dialect, exec: replica.exec, schema: three });
        const { changes } = await readSqlCdcChanges(store.exec, {}, dialect);

        await applyCdcChanges(writer, changes, three);

        const { page } = await writer.findMany("ledger");

        expect(page.map((row) => (row as { sum: bigint }).sum).toSorted((left, right) => (left < right ? -1 : 1))).toStrictEqual([
            exact,
            exact + 1n,
            exact + 2n,
        ]);
    });

    it("logs a failing changelog probe and still renames the table", async () => {
        expect.assertions(3);

        await deploy(first, "notes", { body: "a row" });

        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const failing: SqlCtxExec = {
            ...store.exec,
            all: (query, parameters) =>
                query.includes("sqlite_master") && parameters.includes("__cdc_log")
                    ? Promise.reject(new Error("probe lost"))
                    : store.exec.all(query, parameters),
        };

        await createSqlCtxDb({ cdc: true, clock: () => 1, dialect, exec: failing, schema: second }).insert("memos", { text: "after" });

        expect(warn).toHaveBeenCalledWith(expect.stringContaining('could not rewrite the changelog entries of table "notes"'), expect.any(Error));
        await expect(store.exec.all(`SELECT count(*) AS total FROM memos`, []).then((rows) => Number(rows[0]?.["total"]))).resolves.toBe(2);
        await expect(logCount(`"table" = 'notes'`)).resolves.toBe(1);

        warn.mockRestore();
    });

    it("never undoes an entry another isolate changed after this one read it", async () => {
        expect.assertions(1);

        await deploy(first, "notes", { body: "a row" });
        await store.exec.run(`INSERT INTO __cdc_log (ts, "table", id, op, doc) VALUES (1, 'notes', 'raced', 'insert', '{"body":"x","other":1}')`, []);

        // What this pass read, and then a later deploy's pass changed under it.
        let raced = false;
        const racing: SqlCtxExec = {
            ...store.exec,
            all: async (query, parameters) => {
                const rows = await store.exec.all(query, parameters);

                if (query.includes("doc LIKE") && !raced) {
                    raced = true;

                    await store.exec.run(`UPDATE __cdc_log SET doc = '{"text":"x","other":2}' WHERE id = 'raced'`, []);
                }

                return rows;
            },
        };

        await createSqlCtxDb({ cdc: true, clock: () => 1, dialect, exec: racing, schema: columnSecond }).insert("notes", { text: "another" });

        const rows = await store.exec.all(`SELECT doc FROM __cdc_log WHERE id = 'raced'`, []);

        expect(rows[0]?.["doc"]).toBe('{"text":"x","other":2}');
    });

    it("rewrites the field key of entries a failed table rewrite left under the old table name, and moves them on the next pass", async () => {
        expect.assertions(4);

        await deploy(first, "notes", { body: "a row" });

        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        let failed = false;
        const failing: SqlCtxExec = {
            ...store.exec,
            run: (query, parameters) => {
                if (!failed && query.includes('SET "table"')) {
                    failed = true;

                    return Promise.reject(new Error("update lost"));
                }

                return store.exec.run(query, parameters);
            },
        };

        await createSqlCtxDb({ cdc: true, clock: () => 1, dialect, exec: failing, schema: second }).insert("memos", { text: "after" });

        expect(warn).toHaveBeenCalledWith(expect.stringContaining('could not rewrite the changelog entries of table "notes"'), expect.any(Error));
        // The column's old key is gone from the entry although its table name is not moved yet: the next pass cannot find the old column.
        await expect(logCount(`"table" = 'notes' AND doc LIKE '%"text"%' AND doc NOT LIKE '%"body"%'`)).resolves.toBe(1);

        await createSqlCtxDb({ cdc: true, clock: () => 1, dialect, exec: store.exec, schema: second }).insert("memos", { text: "again" });

        await expect(logCount(`"table" = 'notes'`)).resolves.toBe(0);
        await expect(logCount(`"table" = 'memos' AND doc LIKE '%"text"%' AND doc NOT LIKE '%"body"%'`)).resolves.toBe(3);

        warn.mockRestore();
    });

    it("rewrites an entry another isolate changed in a different key after this one read it", async () => {
        expect.assertions(1);

        await deploy(first, "notes", { body: "a row" });
        await store.exec.run(`INSERT INTO __cdc_log (ts, "table", id, op, doc) VALUES (1, 'notes', 'raced', 'insert', '{"body":"x","other":1}')`, []);

        // What this pass read, and then another rename's rewrite changed under it: not this key, so the entry still has to move.
        let raced = false;
        const racing: SqlCtxExec = {
            ...store.exec,
            all: async (query, parameters) => {
                const rows = await store.exec.all(query, parameters);

                if (query.includes("doc LIKE") && !raced) {
                    raced = true;

                    await store.exec.run(`UPDATE __cdc_log SET doc = '{"body":"x","other":2}' WHERE id = 'raced'`, []);
                }

                return rows;
            },
        };

        await createSqlCtxDb({ cdc: true, clock: () => 1, dialect, exec: racing, schema: columnSecond }).insert("notes", { text: "another" });

        const rows = await store.exec.all(`SELECT doc FROM __cdc_log WHERE id = 'raced'`, []);

        expect(rows[0]?.["doc"]).toBe('{"text":"x","other":2}');
    });

    it("warns, naming the column and the count, when an entry keeps changing through every attempt", async () => {
        expect.assertions(2);

        await deploy(first, "notes", { body: "a row" });
        await store.exec.run(`INSERT INTO __cdc_log (ts, "table", id, op, doc) VALUES (1, 'notes', 'busy', 'insert', '{"body":"x","other":0}')`, []);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        let writes = 0;
        // A writer that changes the entry after every read of it, in a key other than the one being renamed.
        const busy: SqlCtxExec = {
            ...store.exec,
            all: async (query, parameters) => {
                const rows = await store.exec.all(query, parameters);

                if (query.includes("doc LIKE")) {
                    writes += 1;

                    await store.exec.run(`UPDATE __cdc_log SET doc = '{"body":"x","other":${String(writes)}}' WHERE id = 'busy'`, []);
                }

                return rows;
            },
        };

        await createSqlCtxDb({ cdc: true, clock: () => 1, dialect, exec: busy, schema: columnSecond }).insert("notes", { text: "another" });

        expect(warn).toHaveBeenCalledWith(expect.stringContaining('1 changelog entries of column "notes.body" kept changing'));
        await expect(logCount(`id = 'busy' AND doc LIKE '%"body"%'`)).resolves.toBe(1);

        warn.mockRestore();
    });

    it("logs a failing changelog probe on a column rename and still renames the column", async () => {
        expect.assertions(3);

        await deploy(first, "notes", { body: "a row" });

        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const failing: SqlCtxExec = {
            ...store.exec,
            all: (query, parameters) =>
                query.includes("sqlite_master") && parameters.includes("__cdc_log")
                    ? Promise.reject(new Error("probe lost"))
                    : store.exec.all(query, parameters),
        };

        await createSqlCtxDb({ cdc: true, clock: () => 1, dialect, exec: failing, schema: columnSecond }).insert("notes", { text: "after" });

        expect(warn).toHaveBeenCalledWith(expect.stringContaining('could not rewrite the changelog entries of column "notes.body"'), expect.any(Error));
        await expect(store.exec.all(`SELECT count(*) AS total FROM notes WHERE text IS NOT NULL`, []).then((rows) => Number(rows[0]?.["total"]))).resolves.toBe(
            2,
        );
        await expect(logCount(`"table" = 'notes' AND doc LIKE '%"body"%'`)).resolves.toBe(1);

        warn.mockRestore();
    });
});
