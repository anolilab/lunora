import { DatabaseSync } from "node:sqlite";

import { describe, expect, it } from "vitest";

import { resolveAuthOptions } from "../src/create-auth";
import { STATEMENT_SEPARATOR } from "../src/ddl-replay";
import { compileMigrationsSql, ensureMigrated } from "../src/migrate";

/**
 * The real migrator over a real in-memory SQLite database (no mocks), so the DDL better-auth
 * actually emits is what the idempotency rewrite and the race recovery are checked against.
 *
 * better-auth's `node:sqlite` dialect calls `StatementSync#columns`, which Node 22.15 does not
 * have, so the suite only runs where it exists.
 */

const hasStatementColumns = typeof new DatabaseSync(":memory:").prepare("select 1").columns === "function";

const indexNames = (database: DatabaseSync): string[] =>
    (database.prepare("select name from sqlite_master where type = 'index' and name not like 'sqlite_%' order by name").all() as { name: string }[]).map(
        ({ name }) => name,
    );

const optionsFor = (database: DatabaseSync) =>
    resolveAuthOptions({ database, emailAndPassword: { enabled: true }, secret: "migrate-race-test-secret-x".repeat(2) });

describe.skipIf(!hasStatementColumns)("ensureMigrated against real SQLite", () => {
    it("recovers from a concurrent migration without losing any index", async () => {
        expect.assertions(4);

        const reference = new DatabaseSync(":memory:");

        await ensureMigrated({ options: optionsFor(reference) });

        const expected = indexNames(reference);

        expect(expected.length).toBeGreaterThan(0);

        // Isolate A diffs an empty database. While A is running, isolate B finishes the tables A has
        // not created yet, so A hits "already exists" half-way through.
        const plan = await compileMigrationsSql(optionsFor(new DatabaseSync(":memory:")));
        const statements = plan.split(STATEMENT_SEPARATOR);

        // The simulated race relies on `user` and `session` coming first.
        expect(statements.slice(0, 2).map((statement) => /"(\w+)"/.exec(statement)?.[1])).toStrictEqual(["user", "session"]);

        // B diffed after A created `user` and `session`, so its plan holds only the missing tables and
        // their indexes: A's `session` index is in nobody's plan except A's.
        const planB = statements.slice(2).filter((statement) => !statement.includes('on "session"'));
        const raw = new DatabaseSync(":memory:");
        let raced = false;

        const racing = new Proxy(raw, {
            get(target, property) {
                if (property === "prepare") {
                    return (sql: string) => {
                        if (!raced && sql.startsWith('create table "account"')) {
                            raced = true;

                            for (const statement of planB) {
                                target.exec(statement);
                            }
                        }

                        return target.prepare(sql);
                    };
                }

                const value = Reflect.get(target, property, target) as unknown;

                return typeof value === "function" ? value.bind(target) : value;
            },
        });

        await ensureMigrated({ options: optionsFor(racing) });

        expect(raced).toBe(true);
        expect(indexNames(raw)).toStrictEqual(expected);
    });

    it("adds the columns a table another run created without them", async () => {
        expect.assertions(3);

        const plan = await compileMigrationsSql(optionsFor(new DatabaseSync(":memory:")));
        const [userDdl] = plan.split(STATEMENT_SEPARATOR);

        // Another run, with fewer columns, creates `user` before this run's first statement executes.
        const narrowUser = userDdl?.replace('"image" text, ', "") ?? "";
        const raw = new DatabaseSync(":memory:");
        let raced = false;

        const racing = new Proxy(raw, {
            get(target, property) {
                if (property === "prepare") {
                    return (sql: string) => {
                        if (!raced && sql.startsWith('create table "user"')) {
                            raced = true;
                            target.exec(narrowUser);
                        }

                        return target.prepare(sql);
                    };
                }

                const value = Reflect.get(target, property, target) as unknown;

                return typeof value === "function" ? value.bind(target) : value;
            },
        });

        await ensureMigrated({ options: optionsFor(racing) });

        expect(narrowUser).not.toBe(userDdl);
        expect(raced).toBe(true);
        expect((raw.prepare('pragma table_info("user")').all() as { name: string }[]).map(({ name }) => name)).toContain("image");
    });

    it("lets two concurrent callers both succeed when a column is missing", async () => {
        expect.assertions(2);

        const database = new DatabaseSync(":memory:");
        const options = optionsFor(database);

        await ensureMigrated({ options: optionsFor(database) });

        database.exec('alter table "user" drop column "image"');

        const results = await Promise.allSettled([ensureMigrated({ options }), ensureMigrated({ options })]);

        expect(results.map(({ status }) => status)).toStrictEqual(["fulfilled", "fulfilled"]);
        expect((database.prepare('pragma table_info("user")').all() as { name: string }[]).map(({ name }) => name)).toContain("image");
    });
});

describe.skipIf(!hasStatementColumns)("compileMigrationsSql against real SQLite", () => {
    it("emits SQL that can be applied twice", async () => {
        expect.assertions(2);

        const database = new DatabaseSync(":memory:");
        const sql = await compileMigrationsSql(optionsFor(database));

        expect(sql).toMatch(/create index if not exists "session_userId_idx"/i);

        database.exec(sql);

        expect(() => {
            database.exec(sql);
        }).not.toThrow();
    });
});
