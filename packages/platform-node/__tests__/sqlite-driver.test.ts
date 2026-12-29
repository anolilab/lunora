import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type BetterSqlite3 from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, expectTypeOf, it } from "vitest";

import Database from "#sqlite";

import type { SqliteDatabase } from "../src/drivers/sqlite-types";
import { createNodeShardHost } from "../src/node-shard-host";

/**
 * What the host relies on from the connection, whichever driver `#sqlite` resolves to. The suite runs on Node and on Bun, so a
 * case here is where the two drivers are held to one behaviour.
 */
describe("the sqlite driver", () => {
    let directory: string;

    beforeEach(() => {
        directory = mkdtempSync(join(tmpdir(), "lunora-sqlite-driver-"));
    });

    afterEach(() => {
        rmSync(directory, { force: true, recursive: true });
    });

    it("reads a missing row as undefined and a BLOB as a Buffer", () => {
        expect.assertions(3);

        const database = new Database(":memory:");

        database.exec("CREATE TABLE t (id INTEGER PRIMARY KEY, body BLOB)");
        database.prepare("INSERT INTO t (id, body) VALUES (1, ?)").run(Buffer.from("hi"));

        const select = database.prepare<[number], { body: Buffer }>("SELECT body FROM t WHERE id = ?");

        expect(select.get(2)).toBeUndefined();
        expect(select.get(1)?.body).toStrictEqual(Buffer.from("hi"));
        expect(select.all(1)[0]?.body).toBeInstanceOf(Buffer);

        database.close();
    });

    it("refuses a missing bind and a string holding a second statement", () => {
        expect.assertions(4);

        const database = new Database(":memory:");

        database.exec("CREATE TABLE t (a, b)");

        expect(() => database.prepare("SELECT ? AS a, ? AS b").all(1)).toThrow(Error);
        expect(() => database.prepare("SELECT 1; DELETE FROM t")).toThrow("more than one statement");
        // A semicolon in a literal or a comment, a trailing one, and a trigger's own body are all one statement.
        expect(database.prepare("SELECT ';' AS a, \"a\" AS b FROM (SELECT 1 AS a); -- done; really").all()).toStrictEqual([{ a: ";", b: 1 }]);
        expect(() => {
            database.prepare("CREATE TRIGGER g AFTER INSERT ON t BEGIN DELETE FROM t WHERE a = 1; DELETE FROM t WHERE a = 2; END").run();
        }).not.toThrow();

        database.close();
    });

    it.each(["CREATE TABLE a (x); SELECT '", 'SELECT 1; SELECT "a', "SELECT 1; SELECT [a", "SELECT 1; /* a */ `"])(
        "refuses a second statement that leaves a quote open: %s",
        (source) => {
            expect.assertions(1);

            const database = new Database(":memory:");

            expect(() => database.prepare(source)).toThrow("more than one statement");

            database.close();
        },
    );

    it.each(["SELECT 1; /* open", "SELECT 1 /* open; x", "SELECT ';' /* open", "SELECT 1; -- open"])(
        "takes a comment left open at the end as the end: %s",
        (source) => {
            expect.assertions(1);

            const database = new Database(":memory:");

            expect(() => database.prepare(source)).not.toThrow();

            database.close();
        },
    );

    it("finds where a trigger ends, whatever comments and CASE it holds", () => {
        expect.assertions(6);

        const database = new Database(":memory:");

        database.exec("CREATE TABLE t (a)");

        for (const [index, source] of [
            "/* one */ CREATE -- two\n TEMP /* three */ TRIGGER g0 AFTER INSERT ON t BEGIN SELECT 1; END;",
            "create trigger g1 after insert on t begin select case when 1 then 2 end; select ';END;'; end ; -- done; really",
            "CREATE TEMPORARY TRIGGER g2 AFTER INSERT ON t BEGIN SELECT 1; END",
        ].entries()) {
            database.prepare(source).run();

            expect(
                database
                    .prepare("SELECT count(*) AS n FROM (SELECT name FROM sqlite_master UNION SELECT name FROM temp.sqlite_master) WHERE name = ?")
                    .get(`g${String(index)}`),
            ).toStrictEqual({ n: 1 });
        }

        const trailing = "CREATE TRIGGER g3 AFTER INSERT ON t BEGIN SELECT 1; END; INSERT INTO t VALUES (2)";

        expect(() => database.prepare(trailing)).toThrow("more than one statement");
        expect(() => database.prepare(`/* c */ ${trailing}`)).toThrow("more than one statement");
        expect(database.prepare("SELECT a FROM t").all()).toStrictEqual([]);

        database.close();
    });

    it("streams positional rows that keep columns sharing a name, and stops where the caller does", () => {
        expect.assertions(4);

        const database = new Database(":memory:");
        const rows = (sql: string, ...parameters: unknown[]): unknown[][] => {
            const statement = database.prepare<unknown[], unknown[]>(sql);

            statement.raw(true);

            return [...statement.iterate(...parameters)];
        };

        expect(rows("SELECT ? AS id, 2 AS id, x'01' AS b;", 1)).toStrictEqual([[1, 2, Buffer.from([1])]]);
        expect(rows('SELECT 1 AS b, 2 AS "0"')).toStrictEqual([[1, 2]]);
        expect(rows("EXPLAIN QUERY PLAN SELECT 1")[0]?.at(-1)).toBe("SCAN CONSTANT ROW");

        const endless = database.prepare<[], number[]>("WITH RECURSIVE c(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM c) SELECT n AS id, n AS id FROM c");

        endless.raw(true);

        for (const [n] of endless.iterate()) {
            if (n === 3) {
                break;
            }
        }

        expect(() => database.close()).not.toThrow();
    });

    it("reads positional rows with all and get as well, until switched back", () => {
        expect.assertions(4);

        const database = new Database(":memory:");
        const statement = database.prepare<[number]>("SELECT value AS id, value * 2 AS id FROM (SELECT 1 AS value UNION SELECT 2) WHERE value > ?");

        statement.raw(true);

        expect(statement.all(0)).toStrictEqual([
            [1, 2],
            [2, 4],
        ]);
        expect(statement.get(0)).toStrictEqual([1, 2]);
        expect(statement.get(2)).toBeUndefined();

        statement.raw(false);

        expect(statement.get(1)).toStrictEqual({ id: 4 });

        database.close();
    });

    it("takes a better-sqlite3 connection an app opened itself", () => {
        expect.assertions(0);

        expectTypeOf<BetterSqlite3.Database>().toExtend<SqliteDatabase>();
    });

    it("commits after an EXPLAIN of a write", () => {
        expect.assertions(1);

        const database = new Database(":memory:");

        database.exec("CREATE TABLE t (a INTEGER PRIMARY KEY)");
        database.prepare("EXPLAIN QUERY PLAN DELETE FROM t WHERE a = 1").all();
        database.transaction(() => database.prepare("INSERT INTO t (a) VALUES (1)").run())();

        expect(database.prepare("SELECT a FROM t").all()).toStrictEqual([{ a: 1 }]);

        database.close();
    });

    it("rolls a failed transaction back, and a nested one only to where it began", () => {
        expect.assertions(4);

        const database = new Database(":memory:");

        database.exec("CREATE TABLE t (a INTEGER)");

        const insert = database.prepare<[number]>("INSERT INTO t (a) VALUES (?)");
        const failing = database.transaction((value: number) => {
            insert.run(value);

            throw new Error("no");
        });

        expect(() => failing(1)).toThrow("no");
        expect(database.inTransaction).toBe(false);

        database
            .transaction(() => {
                insert.run(2);

                expect(() => failing(3)).toThrow("no");
            })
            .immediate();

        expect(database.prepare("SELECT a FROM t").all()).toStrictEqual([{ a: 2 }]);

        database.close();
    });

    it("refuses an async transaction and rolls back what it wrote", () => {
        expect.assertions(2);

        const database = new Database(":memory:");

        database.exec("CREATE TABLE t (a INTEGER)");

        expect(() =>
            database.transaction(async () => {
                database.exec("INSERT INTO t VALUES (1)");
            })(),
        ).toThrow("Transaction function cannot return a promise");
        expect(database.prepare("SELECT a FROM t").all()).toStrictEqual([]);

        database.close();
    });

    it("refuses to close from inside an SQL function, and stays usable", () => {
        expect.assertions(4);

        const database = new Database(":memory:");
        let refusal: unknown;

        database.function("shut", (value: number) => {
            try {
                database.close();
            } catch (error) {
                refusal = error;
            }

            return value;
        });

        expect(database.prepare("SELECT shut(7) AS a").get()).toStrictEqual({ a: 7 });
        expect(refusal).toStrictEqual(new TypeError("This database connection is busy executing a query"));
        expect(database.prepare("SELECT 1 AS a").get()).toStrictEqual({ a: 1 });

        database.close();

        expect(database.open).toBe(false);
    });

    it("refuses to close while a statement is iterated, then releases the file and its WAL", () => {
        expect.assertions(5);

        const path = join(directory, "a.sqlite3");
        const database = new Database(path);

        database.pragma("journal_mode = WAL");
        database.exec("CREATE TABLE t (a); INSERT INTO t VALUES (1), (2)");

        const select = database.prepare("SELECT a FROM t");
        const rows = select.iterate();

        rows.next();

        expect(() => database.close()).toThrow("busy");

        rows.return?.();
        database.transaction(() => select.all())();
        database.close();

        expect(database.open).toBe(false);
        expect(() => select.all()).toThrow("not open");
        expect(() => database.prepare("SELECT 1")).toThrow("not open");
        expect(readdirSync(directory)).toStrictEqual(["a.sqlite3"]);
    });

    it("opens a closed WAL database read-only, and writes nothing through it", () => {
        expect.assertions(3);

        const path = join(directory, "a.sqlite3");
        const writer = new Database(path);

        writer.pragma("journal_mode = WAL");
        writer.exec("CREATE TABLE t (a); INSERT INTO t VALUES (1)");
        writer.close();

        const reader = new Database(path, { fileMustExist: true, readonly: true });

        expect(reader.prepare("SELECT a FROM t").all()).toStrictEqual([{ a: 1 }]);
        expect(() => reader.exec("INSERT INTO t VALUES (2)")).toThrow(/readonly/u);

        reader.close();

        expect(() => new Database(join(directory, "missing.sqlite3"), { fileMustExist: true })).toThrow("unable to open database file");
    });

    it("gives a shard file the same durability on every runtime and platform", () => {
        expect.assertions(3);

        const { database, dispose, host } = createNodeShardHost({ path: join(directory, "shard.sqlite3") });

        try {
            // Read after a write: better-sqlite3 applies its build's own default only once the schema has loaded.
            host.sql.exec("CREATE TABLE t (a)");
            host.sql.exec("INSERT INTO t VALUES (1)");

            expect(database.pragma("journal_mode", { simple: true })).toBe("wal");
            // 1 is NORMAL.
            expect(database.pragma("synchronous", { simple: true })).toBe(1);
            expect(database.pragma("wal_autocheckpoint", { simple: true })).toBe(4000);
        } finally {
            dispose();
        }
    });

    it("says so when the directory does not exist", () => {
        expect.assertions(1);
        expect(() => new Database(join(directory, "no", "such", "a.sqlite3"))).toThrow("the directory does not exist");
    });

    it("enforces foreign keys, as the host's Node connection always has", () => {
        expect.assertions(2);

        const database = new Database(":memory:");

        database.exec("CREATE TABLE p (id INTEGER PRIMARY KEY); CREATE TABLE c (p INTEGER REFERENCES p (id))");

        expect(database.pragma("foreign_keys", { simple: true })).toBe(1);
        expect(() => database.prepare("INSERT INTO c (p) VALUES (1)").run()).toThrow(expect.objectContaining({ code: "SQLITE_CONSTRAINT_FOREIGNKEY" }));

        database.close();
    });

    it("waits for a lock another process holds instead of failing at once", async () => {
        expect.assertions(3);

        const path = join(directory, "a.sqlite3");
        const database = new Database(path);

        database.pragma("journal_mode = WAL");
        database.exec("CREATE TABLE t (a)");

        // The insert below passes without the wait too, when this process is slow to reach it.
        expect(database.pragma("busy_timeout", { simple: true })).toBe(5000);

        // The other process says when it holds the lock and keeps it 300 ms longer. The message is written synchronously, since the
        // sleep after it would hold back a buffered one.
        const child = spawn(
            process.execPath,
            [
                "-e",
                `const D = require(${JSON.stringify(createRequire(import.meta.url).resolve("better-sqlite3"))});
                 const d = new D(${JSON.stringify(path)}); d.exec("BEGIN IMMEDIATE; INSERT INTO t VALUES (1)"); require("node:fs").writeSync(1, "held");
                 Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300); d.exec("COMMIT"); d.close();`,
            ],
            { stdio: ["ignore", "pipe", "inherit"] },
        );

        await new Promise((resolve) => {
            child.stdout.once("data", resolve);
        });

        expect(() => database.prepare("INSERT INTO t VALUES (2)").run()).not.toThrow();
        expect(database.prepare("SELECT a FROM t ORDER BY a").all()).toStrictEqual([{ a: 1 }, { a: 2 }]);

        database.close();
    });
});
