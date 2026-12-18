import { DatabaseSync } from "node:sqlite";

import type { SchemaFinding } from "@better-auth/core/db/internal";
import { createSchemaCheck, SchemaMismatchError } from "@better-auth/core/db/internal";
import { LunoraError } from "@lunora/errors";
import { getMigrations } from "better-auth/db/migration";
import { describe, expect, it, vi } from "vitest";

import { resolveAuthOptions } from "../src/create-auth";
import { inviteOnly } from "../src/invite-only";
import { compileMigrationsSql, createMigrationAuth, ensureMigrated } from "../src/migrate";
import { materialiseAuthSchema } from "./helpers/sqlite-auth-db";

vi.mock(import("better-auth/db/migration"), () => {
    return { getMigrations: vi.fn<typeof getMigrations>() };
});

const mockGetMigrations = vi.mocked(getMigrations);

const makeMigrations = (runMigrations = vi.fn<() => Promise<void>>(async () => {})) => {
    return { compileMigrations: vi.fn<() => Promise<string>>(async () => "SQL"), runMigrations };
};

/**
 * A non-D1 database for the paths that only need `ensureMigrated` to finish: `node:sqlite`, which
 * better-auth's Kysely adapter drives, holding the `user` table the (mocked) migrator would create.
 */
const sqliteWithUsers = (): DatabaseSync => {
    const database = new DatabaseSync(":memory:");

    database.exec(`CREATE TABLE "user" ("id" text NOT NULL PRIMARY KEY, "email" text NOT NULL UNIQUE, "emailCanonical" text UNIQUE)`);

    return database;
};

/** A better-auth adapter factory — a function, which is precisely what the Kysely migrator cannot drive. */
const customAdapter = (): { id: string } => {
    return { id: "lunora" };
};

/**
 * A D1 binding backed by a real `node:sqlite` database.
 *
 * It executes, rather than recording strings. A stub that only collects the SQL handed to
 * `prepare` passes whether or not the cleanup actually works: it cannot tell a `DROP
 * COLUMN` that succeeds from one that fails on a leftover index, cannot show the probe
 * distinguishing a present column from an absent one, and cannot catch a batch that leaves
 * the table half-migrated. Those are exactly the failures this path has.
 *
 * `run` / `all` prepare lazily so a bad statement throws at execution, as it does on D1,
 * rather than at `prepare`.
 */
const fakeD1 = (setup: (database: DatabaseSync) => void = () => {}) => {
    const database = new DatabaseSync(":memory:");

    setup(database);
    // What the (mocked) migrator leaves for the canonical-email backfill when a test seeds no `user` table.
    database.exec(`CREATE TABLE IF NOT EXISTS "user" ("id" text NOT NULL PRIMARY KEY, "email" text NOT NULL UNIQUE, "emailCanonical" text UNIQUE)`);

    const statement = (query: string, values: unknown[] = []) => {
        return {
            all: async (): Promise<{ results: unknown[] }> => {
                return { results: database.prepare(query).all(...(values as never[])) };
            },
            bind: (...bound: unknown[]) => statement(query, bound),
            query,
            run: async (): Promise<void> => {
                database.prepare(query).run(...(values as never[]));
            },
        };
    };

    return {
        batch: async (statements: { query: string }[]): Promise<void> => {
            database.exec("BEGIN");

            try {
                for (const { query } of statements) {
                    database.prepare(query).run();
                }

                database.exec("COMMIT");
            } catch (error) {
                database.exec("ROLLBACK");

                throw error;
            }
        },
        columns: (table: string): string[] =>
            database
                .prepare(`SELECT name FROM pragma_table_info(?)`)
                .all(table)
                .map((row) => String((row as { name: unknown }).name)),
        indexNames: (): string[] =>
            database
                .prepare(`SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%'`)
                .all()
                .map((row) => String((row as { name: unknown }).name)),
        prepare: (query: string) => statement(query),
        rows: (query: string): unknown[] =>
            database
                .prepare(query)
                .all()
                .map((row) => {
                    return { ...row };
                }),
    };
};

/** The `account` table as better-auth 1.7.0-1.7.2 created it: `issuer` NOT NULL plus its unique index. */
const seedLegacyAccount =
    (indexColumns = `"issuer", "accountId"`, indexName = "account_issuer_accountId_uidx") =>
    (database: DatabaseSync): void => {
        database.exec(
            `CREATE TABLE "account" ("id" text NOT NULL PRIMARY KEY, "providerId" text NOT NULL, "issuer" text NOT NULL, "accountId" text NOT NULL, "userId" text NOT NULL)`,
        );
        database.exec(`CREATE UNIQUE INDEX "${indexName}" ON "account" (${indexColumns})`);
    };

describe("ensureMigrated", () => {
    it("runs the schema step once, then skips it on the warm path", async () => {
        expect.assertions(2);

        const runMigrations = vi.fn<() => Promise<void>>(async () => {});

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations(runMigrations) as never);

        const options = { database: sqliteWithUsers() };

        await ensureMigrated({ options });
        await ensureMigrated({ options });
        await ensureMigrated({ options });

        expect(mockGetMigrations).toHaveBeenCalledTimes(1);
        expect(runMigrations).toHaveBeenCalledTimes(1);
    });

    it("does not share an in-flight run between concurrent callers", async () => {
        // A promise created by one request can only settle inside that request on Workers, so
        // concurrent callers each run their own idempotent check.
        expect.assertions(2);

        const runMigrations = vi.fn<() => Promise<void>>(async () => {});

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations(runMigrations) as never);

        const options = { database: sqliteWithUsers() };

        await Promise.all([ensureMigrated({ options }), ensureMigrated({ options })]);

        expect(mockGetMigrations).toHaveBeenCalledTimes(2);
        expect(runMigrations).toHaveBeenCalledTimes(2);
    });

    it("is not poisoned by a first request whose migration never settles", async () => {
        // Models a cancelled cold-start request: the run it started neither resolves nor rejects.
        // A later request with the same options must still complete instead of awaiting it.
        expect.assertions(2);

        const runMigrations = vi.fn<() => Promise<void>>(async () => {});

        mockGetMigrations.mockReset();
        mockGetMigrations.mockImplementationOnce(() => new Promise<never>(() => {}));
        mockGetMigrations.mockResolvedValue(makeMigrations(runMigrations) as never);

        const options = { database: sqliteWithUsers() };

        ensureMigrated({ options }).catch(() => {});

        await ensureMigrated({ options });

        expect(mockGetMigrations).toHaveBeenCalledTimes(2);
        expect(runMigrations).toHaveBeenCalledTimes(1);
    });

    it("retries on the next call after a failed run", async () => {
        expect.assertions(2);

        mockGetMigrations.mockReset();
        mockGetMigrations.mockRejectedValueOnce(new Error("boom"));
        mockGetMigrations.mockResolvedValue(makeMigrations() as never);

        const options = { database: sqliteWithUsers() };

        await expect(ensureMigrated({ options })).rejects.toThrow("boom");

        await ensureMigrated({ options });

        expect(mockGetMigrations).toHaveBeenCalledTimes(2);
    });

    it("does not skip the schema step for a distinct options object", async () => {
        // The `WeakSet` is keyed by the `options` reference, so two distinct option objects, even
        // targeting the same DB, each run the step. This pins the documented behaviour so a caller
        // that builds `createAuth({...})` per request knows the diff re-runs.
        expect.assertions(1);

        const runMigrations = vi.fn<() => Promise<void>>(async () => {});

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations(runMigrations) as never);

        const database = sqliteWithUsers();

        await ensureMigrated({ options: { database } });
        await ensureMigrated({ options: { database } });

        expect(mockGetMigrations).toHaveBeenCalledTimes(2);
    });

    it("re-applies its own plan with IF NOT EXISTS when another run wins the race", async () => {
        expect.assertions(3);

        const database = sqliteWithUsers();
        const exec = vi.spyOn(database, "exec");
        const runMigrations = vi
            .fn<() => Promise<void>>()
            .mockRejectedValueOnce(new Error("D1_ERROR: table user already exists: SQLITE_ERROR"))
            .mockResolvedValue(undefined);
        const compileMigrations = vi.fn<() => Promise<string>>(
            async () => 'create table "session" ("id" text);\n\ncreate index "session_userId_idx" on "session" ("id");',
        );

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue({ compileMigrations, runMigrations } as never);

        const options = { database };

        await ensureMigrated({ options });

        expect(exec.mock.calls.map(([sql]) => sql)).toStrictEqual([
            'create table if not exists "session" ("id" text)',
            'create index if not exists "session_userId_idx" on "session" ("id");',
        ]);
        // The plan is re-applied from the SAME diff (a re-diff alone drops the indexes of tables the
        // other run already created), then diffed once more for the columns a narrower table lacks.
        expect(mockGetMigrations).toHaveBeenCalledTimes(2);

        await ensureMigrated({ options });

        expect(mockGetMigrations).toHaveBeenCalledTimes(2);
    });

    it("replays through the D1 binding when the database is one", async () => {
        expect.assertions(2);

        const d1 = fakeD1();
        const prepare = vi.spyOn(d1, "prepare");
        const runMigrations = vi
            .fn<() => Promise<void>>()
            .mockRejectedValueOnce(new Error("D1_ERROR: table session already exists"))
            .mockResolvedValue(undefined);
        const compileMigrations = vi.fn<() => Promise<string>>(
            async () => 'create table "session" ("id" text);\n\ncreate index "session_userId_idx" on "session" ("id");',
        );

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue({ compileMigrations, runMigrations } as never);

        await ensureMigrated({ options: { database: d1 } });

        expect(prepare.mock.calls.map(([sql]) => sql).filter((sql) => sql.includes("session"))).toStrictEqual([
            'create table if not exists "session" ("id" text)',
            'create index if not exists "session_userId_idx" on "session" ("id");',
        ]);
        expect(d1.indexNames()).toContain("session_userId_idx");
    });

    it("recovers from a concurrent add-column and skips statements that are already applied", async () => {
        expect.assertions(2);

        const database = sqliteWithUsers();
        const exec = vi.spyOn(database, "exec").mockImplementationOnce(() => {
            throw new Error("D1_ERROR: duplicate column name: image: SQLITE_ERROR");
        });
        const runMigrations = vi.fn<() => Promise<void>>().mockRejectedValueOnce(new Error("duplicate column name: image")).mockResolvedValue(undefined);
        const compileMigrations = vi.fn<() => Promise<string>>(
            async () => 'alter table "user" add column "image" text;\n\ncreate index "user_image_idx" on "user" ("id");',
        );

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue({ compileMigrations, runMigrations } as never);

        await ensureMigrated({ options: { database } });

        expect(exec).toHaveBeenCalledTimes(2);
        expect(exec).toHaveBeenLastCalledWith('create index if not exists "user_image_idx" on "user" ("id");');
    });

    it("recognises an already-exists error wrapped in a cause", async () => {
        expect.assertions(1);

        const database = sqliteWithUsers();
        const exec = vi.spyOn(database, "exec").mockImplementation(() => {});
        const runMigrations = vi
            .fn<() => Promise<void>>()
            .mockRejectedValueOnce(new Error("Failed query", { cause: new Error("table user already exists") }))
            .mockResolvedValue(undefined);

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations(runMigrations) as never);

        await ensureMigrated({ options: { database } });

        expect(exec).toHaveBeenCalledWith("SQL");
    });

    it("still fails when a replayed statement fails for another reason", async () => {
        expect.assertions(1);

        const database = sqliteWithUsers();

        vi.spyOn(database, "exec").mockImplementation(() => {
            throw new Error("D1_ERROR: no such table: user");
        });

        const runMigrations = vi.fn<() => Promise<void>>().mockRejectedValue(new Error("table user already exists"));

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations(runMigrations) as never);

        await expect(ensureMigrated({ options: { database } })).rejects.toThrow("no such table");
    });

    it("rethrows an already-exists error when the database has no way to run a statement", async () => {
        expect.assertions(1);

        const runMigrations = vi.fn<() => Promise<void>>().mockRejectedValue(new Error("index x already exists"));

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations(runMigrations) as never);

        await expect(ensureMigrated({ options: { database: { dialect: {} } } })).rejects.toThrow("already exists");
    });

    it("does not re-apply for unrelated migration errors", async () => {
        expect.assertions(2);

        const database = sqliteWithUsers();
        const exec = vi.spyOn(database, "exec");
        const runMigrations = vi.fn<() => Promise<void>>().mockRejectedValue(new Error("D1_ERROR: no such table"));

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations(runMigrations) as never);

        await expect(ensureMigrated({ options: { database } })).rejects.toThrow("no such table");

        expect(exec).not.toHaveBeenCalled();
    });

    it("createMigrationAuth accepts a raw database and hands its options to ensureMigrated", async () => {
        expect.assertions(2);

        const runMigrations = vi.fn<() => Promise<void>>(async () => {});

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations(runMigrations) as never);

        // A raw non-D1 database, with the `user` table the (mocked) migrator would have left for the backfill to read.
        const database = new DatabaseSync(":memory:");

        database.exec(`CREATE TABLE "user" ("id" text NOT NULL PRIMARY KEY, "email" text NOT NULL UNIQUE, "emailCanonical" text UNIQUE)`);

        const auth = createMigrationAuth({ database: database as never, secret: "s".repeat(32) });

        await ensureMigrated(auth);

        expect(runMigrations).toHaveBeenCalledTimes(1);
        expect(auth.options.rateLimit?.storage).toBe("database");
    });

    it("throws — and never reaches better-auth's migrator — for a custom adapter", async () => {
        // better-auth's own guard for a non-kysely `database` calls
        // `process.exit(1)`, which in a Workers isolate kills every route after a
        // single 500. Reject before handing it over.
        expect.assertions(2);

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations() as never);

        const options = { database: customAdapter };

        await expect(ensureMigrated({ options })).rejects.toThrow(/custom adapter/u);

        expect(mockGetMigrations).not.toHaveBeenCalled();
    });

    it("throws for an absent `database`, which exits the isolate exactly like an adapter does", async () => {
        // `createKyselyAdapter` answers `{ kysely: null }` for ANY unrecognised
        // `database`, not only functions — an absent one included — and
        // `getMigrations` process.exits on that. Verified against better-auth
        // 1.7.1: `getMigrations({ database: undefined })` kills the process.
        expect.assertions(2);

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations() as never);

        await expect(ensureMigrated({ options: {} })).rejects.toThrow(/no `database`/u);

        expect(mockGetMigrations).not.toHaveBeenCalled();
    });

    it("drops the reverted `account.issuer` column, and its index, on a D1 database", async () => {
        // better-auth 1.7.0 required this column and 1.7.3 reverted it, and upstream's
        // migrator does not remove it — so without this step `runMigrations()` reports
        // success and every later sign-up dies on `NOT NULL constraint failed`.
        expect.assertions(2);

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations() as never);

        const database = fakeD1(seedLegacyAccount());

        await ensureMigrated({ options: { database } });

        expect(database.columns("account")).not.toContain("issuer");
        expect(database.indexNames()).toStrictEqual([]);
    });

    it("keeps an `account.issuer` column the app's schema declares, and its values, when the migrator runs", async () => {
        // A schema that declares only SOME auth tables or columns falls back to the migrator, which must not
        // judge the column by the options alone.
        expect.assertions(3);

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations() as never);

        const database = fakeD1((sqlite) => {
            seedLegacyAccount()(sqlite);
            sqlite.exec(
                `INSERT INTO "account" ("id", "providerId", "issuer", "accountId", "userId") VALUES ('a1', 'github', 'https://issuer.example', 'acc', 'u1')`,
            );
        });
        const schema = { tables: { account: { shape: { accountId: {}, issuer: {}, providerId: {}, userId: {} } } } };

        await ensureMigrated({ options: { database } }, { schema });

        expect(database.columns("account")).toContain("issuer");
        expect(database.indexNames()).toStrictEqual(["account_issuer_accountId_uidx"]);
        expect(database.rows('SELECT "issuer" AS issuer FROM "account"')).toStrictEqual([{ issuer: "https://issuer.example" }]);
    });

    it("still drops a stray `issuer` when the schema declares no auth table at all", async () => {
        // An app whose auth tables the migrator owns: its schema holds other tables only, and says nothing about `account`.
        expect.assertions(1);

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations() as never);

        const database = fakeD1(seedLegacyAccount());

        await ensureMigrated({ options: { database } }, { schema: { tables: { todos: { shape: { title: {} } } } } });

        expect(database.columns("account")).not.toContain("issuer");
    });

    it("keeps a declared `account.issuer` when the schema is served from another binding, and says so once", async () => {
        expect.assertions(5);

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations() as never);

        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        const database = fakeD1(seedLegacyAccount());
        const options = { database };
        const schema = { tables: { account: { shape: { accountId: {}, issuer: {}, providerId: {}, userId: {} } } } };
        const settings = { schema, schemaDatabase: { name: "app-db" } };

        await ensureMigrated({ options }, settings);
        await ensureMigrated({ options }, settings);

        expect(database.columns("account")).toContain("issuer");

        const kept = error.mock.calls.map((call) => String(call[0])).filter((message) => /different binding objects/u.test(message));

        expect(kept).toHaveLength(1);
        expect(kept[0]).toMatch(/account\.issuer/u);

        // The same database, or none given, says nothing.
        error.mockClear();
        await ensureMigrated({ options: { database: fakeD1(seedLegacyAccount()) } }, { schema });

        expect(error.mock.calls.some((call) => /different binding objects/u.test(String(call[0])))).toBe(false);

        // No `.global()` binding resolved (`null`): nothing to point the auth binding at, so no mismatch line either.
        error.mockClear();
        await ensureMigrated({ options: { database: fakeD1(seedLegacyAccount()) } }, { schema, schemaDatabase: null });

        expect(error.mock.calls.some((call) => /different binding objects/u.test(String(call[0])))).toBe(false);
    });

    it("still drops the stray column when the schema leaves it out", async () => {
        expect.assertions(1);

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations() as never);

        const database = fakeD1(seedLegacyAccount());

        await ensureMigrated({ options: { database } }, { schema: { tables: { account: { shape: { accountId: {}, providerId: {}, userId: {} } } } } });

        expect(database.columns("account")).not.toContain("issuer");
    });

    it("finds the index under the name a renamed field gave it", async () => {
        // better-auth names an index after the PHYSICAL columns, so `account.fields.accountId`
        // changes it. A name reconstructed from the default fields misses this index, and the
        // `DROP COLUMN` then fails because SQLite refuses to drop an indexed column.
        expect.assertions(1);

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations() as never);

        const database = fakeD1(seedLegacyAccount(`"issuer", "accountId"`, "account_issuer_provider_account_id_uidx"));

        await ensureMigrated({ options: { database } });

        expect(database.columns("account")).not.toContain("issuer");
    });

    it("drops a second index on the column that one guessed name would leave behind", async () => {
        expect.assertions(2);

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations() as never);

        const database = fakeD1((sqlite) => {
            seedLegacyAccount()(sqlite);
            sqlite.exec(`CREATE INDEX "account_issuer_idx" ON "account" ("issuer")`);
        });

        await ensureMigrated({ options: { database } });

        expect(database.columns("account")).not.toContain("issuer");
        expect(database.indexNames()).toStrictEqual([]);
    });

    it("never drops an `issuer` column the app declared itself", async () => {
        // `account.additionalFields.issuer` is the app's column, not the reverted one.
        // Dropping it destroys their data — and on the DO path the additive step re-adds it
        // every cold start, so the two would fight forever.
        expect.assertions(1);

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations() as never);

        const database = fakeD1(seedLegacyAccount());

        await ensureMigrated({
            options: { account: { additionalFields: { issuer: { required: true, type: "string" } } }, database },
        });

        expect(database.columns("account")).toContain("issuer");
    });

    it("leaves a table alone whose DDL merely mentions the word", async () => {
        // `sqlite_master.sql` is the verbatim CREATE TABLE text, so a comment, a CHECK
        // literal or a `REFERENCES issuer(...)` clause all contain "issuer" without there
        // being such a column. Matching those would run a DROP COLUMN that fails forever,
        // because the text never changes. The probe asks the database instead.
        expect.assertions(2);

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations() as never);

        const database = fakeD1((sqlite) => {
            sqlite.exec(`CREATE TABLE "issuer" ("id" text NOT NULL PRIMARY KEY)`);
            sqlite.exec(
                `CREATE TABLE "account" ( -- issuer removed in 1.7.3\n "id" text NOT NULL PRIMARY KEY, "issuerRef" text REFERENCES "issuer"("id"), "providerId" text CHECK ("providerId" <> 'issuer'))`,
            );
        });

        await expect(ensureMigrated({ options: { database } })).resolves.toBeUndefined();

        expect(database.columns("account")).toStrictEqual(["id", "issuerRef", "providerId"]);
    });

    it("does nothing when the account table does not exist yet", async () => {
        expect.assertions(1);

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations() as never);

        const database = fakeD1();

        await expect(ensureMigrated({ options: { database } })).resolves.toBeUndefined();
    });

    it("fills `user.emailCanonical` on rows the migrator added the column to, leaving a pre-existing duplicate empty", async () => {
        // The migrator adds the column and its unique index like any field; the value needs
        // Unicode lowercasing SQLite lacks, so ensureMigrated computes it. Two rows that the old
        // byte-exact index let in cannot both get it: which account keeps the address is not a
        // migration's call.
        expect.assertions(2);

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations() as never);

        const database = fakeD1((sqlite) => {
            // What the migrator leaves behind: the column added, nullable, under a unique index.
            sqlite.exec(`CREATE TABLE "user" ("id" text NOT NULL PRIMARY KEY, "email" text NOT NULL UNIQUE, "emailCanonical" text)`);
            sqlite.exec(`CREATE UNIQUE INDEX "user_emailCanonical_uidx" ON "user" ("emailCanonical")`);
            sqlite.exec(
                `INSERT INTO "user" ("id", "email") VALUES ('first', 'ÉLISE@example.com'), ('twin', 'élise@example.com'), ('other', 'Other@Example.com')`,
            );
        });
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

        await ensureMigrated({ options: resolveAuthOptions({ database, secret: "x".repeat(32) }) });

        const rows = await database.prepare(`SELECT "id", "emailCanonical" FROM "user" ORDER BY "id"`).all();

        expect(
            rows.results.map((row) => {
                return { ...(row as object) };
            }),
        ).toStrictEqual([
            { emailCanonical: "élise@example.com", id: "first" },
            { emailCanonical: "other@example.com", id: "other" },
            { emailCanonical: null, id: "twin" },
        ]);
        expect(warn).toHaveBeenCalledWith(
            expect.stringContaining("1 user row(s) share an address"),
            expect.objectContaining({ rows: [{ heldBy: "first", id: "twin" }] }),
        );

        warn.mockRestore();
    });

    it("runs a bounded backfill pass per call that never rejects it, each call resuming where the last stopped", async () => {
        // The generated worker awaits this ahead of every route, sharing D1's per-invocation query limit.
        expect.assertions(4);

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations() as never);

        const database = fakeD1((sqlite) => {
            sqlite.exec(`CREATE TABLE "user" ("id" text NOT NULL PRIMARY KEY, "email" text NOT NULL UNIQUE, "emailCanonical" text UNIQUE)`);

            const insert = sqlite.prepare(`INSERT INTO "user" ("id", "email") VALUES (?, ?)`);

            for (let index = 0; index < 1001; index += 1) {
                insert.run(`u${String(index)}`, `User${String(index)}@Example.com`);
            }
        });
        const options = resolveAuthOptions({ database, secret: "x".repeat(32) });
        const unfilled = async (): Promise<unknown> => {
            const { results } = await database.prepare(`SELECT COUNT(*) AS "n" FROM "user" WHERE "emailCanonical" IS NULL`).all();

            return { ...(results[0] as object) };
        };
        const { prepare } = database;
        let reads = 0;

        database.prepare = (query: string) => {
            const page = query.startsWith(`SELECT rowid AS "rid"`);

            reads += page ? 1 : 0;

            if (page && reads === 3) {
                throw new Error("Too many API requests by single worker invocation.");
            }

            return prepare(query);
        };

        const error = vi.spyOn(console, "error").mockImplementation(() => {});

        // Cut short on its third page: the request still gets its auth, and the two pages it wrote stay written.
        await expect(ensureMigrated({ options })).resolves.toBeUndefined();
        await expect(unfilled()).resolves.toStrictEqual({ n: 601 });

        // One bounded pass a call.
        await ensureMigrated({ options });

        await expect(unfilled()).resolves.toStrictEqual({ n: 0 });

        const later = vi.spyOn(database, "prepare");

        await ensureMigrated({ options });

        expect(later).not.toHaveBeenCalled();

        error.mockRestore();
    });

    it("rewrites decomposed invitation addresses through better-auth's adapter on a database that is not D1", async () => {
        expect.assertions(1);

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations() as never);

        const database = sqliteWithUsers();

        database.exec(
            `CREATE TABLE "signUpInvitation" ("id" text NOT NULL PRIMARY KEY, "email" text NOT NULL UNIQUE, "tokenHash" text, "invitedBy" text, "acceptedAt" date, "createdAt" date NOT NULL, "expiresAt" date NOT NULL)`,
        );
        database
            .prepare(`INSERT INTO "signUpInvitation" ("id", "email", "createdAt", "expiresAt") VALUES ('i', ?, '2026-01-01', '2099-01-01')`)
            .run("élise@example.com");

        await ensureMigrated({ options: resolveAuthOptions({ database: database as never, plugins: [inviteOnly()], secret: "x".repeat(32) }) });

        expect(
            database
                .prepare(`SELECT "email" FROM "signUpInvitation"`)
                .all()
                .map((row) => (row as { email: string }).email),
        ).toStrictEqual(["élise@example.com"]);
    });

    it("migrates raw options to the schema an instance writes, canonical column and backfill included", async () => {
        expect.assertions(1);

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations() as never);

        const database = fakeD1((sqlite) => {
            sqlite.exec(`CREATE TABLE "user" ("id" text NOT NULL PRIMARY KEY, "email" text NOT NULL UNIQUE, "emailCanonical" text UNIQUE)`);
            sqlite.exec(`INSERT INTO "user" ("id", "email") VALUES ('legacy', 'Legacy@Example.com')`);
        });

        // Not through `resolveAuthOptions`: `{ options }` is a supported call shape.
        await ensureMigrated({ options: { database, secret: "x".repeat(32) } });

        const { results } = await database.prepare(`SELECT "emailCanonical" FROM "user"`).all();

        expect(results.map((row) => (row as { emailCanonical: unknown }).emailCanonical)).toStrictEqual(["legacy@example.com"]);
    });

    it("fills `user.emailCanonical` through better-auth's adapter on a database that is not D1", async () => {
        expect.assertions(2);

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations() as never);

        // `node:sqlite` stands in for any Kysely dialect: it has no `batch`, so it is not taken for D1.
        const database = new DatabaseSync(":memory:");

        database.exec(
            `CREATE TABLE "user" ("id" text NOT NULL PRIMARY KEY, "name" text NOT NULL, "email" text NOT NULL UNIQUE, "emailVerified" integer NOT NULL, "image" text, "createdAt" date NOT NULL, "updatedAt" date NOT NULL, "emailCanonical" text UNIQUE)`,
        );

        const insert = database.prepare(`INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt") VALUES (?, ?, ?, 0, 'x', 'x')`);

        for (const [id, email] of [
            ["first", "ÉLISE@example.com"],
            ["twin", "élise@example.com"],
            ["other", "Other@Example.com"],
        ] as const) {
            insert.run(id, id, email);
        }

        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

        await ensureMigrated({ options: resolveAuthOptions({ database: database as never, secret: "x".repeat(32) }) });

        expect(
            database
                .prepare(`SELECT "id", "emailCanonical" FROM "user" ORDER BY "id"`)
                .all()
                .map((row) => {
                    return { ...row };
                }),
        ).toStrictEqual([
            { emailCanonical: "élise@example.com", id: "first" },
            { emailCanonical: "other@example.com", id: "other" },
            { emailCanonical: null, id: "twin" },
        ]);
        expect(warn).toHaveBeenCalledWith(
            expect.stringContaining("1 user row(s) share an address"),
            expect.objectContaining({ rows: [{ heldBy: "first", id: "twin" }] }),
        );

        warn.mockRestore();
    });

    it("rewrites sign-up invitation addresses stored before they were NFC-normalised", async () => {
        expect.assertions(1);

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations() as never);

        const database = fakeD1((sqlite) => {
            sqlite.exec(`CREATE TABLE "user" ("id" text NOT NULL PRIMARY KEY, "email" text NOT NULL UNIQUE, "emailCanonical" text UNIQUE)`);
            sqlite.exec(
                `CREATE TABLE "signUpInvitation" ("id" text NOT NULL PRIMARY KEY, "email" text NOT NULL UNIQUE, "createdAt" integer NOT NULL, "expiresAt" integer NOT NULL)`,
            );
            // `é` as `e` + combining acute: trimmed and lowercased, as invitations were stored before.
            sqlite.exec(`INSERT INTO "signUpInvitation" VALUES ('i', 'e' || char(769) || 'lise@example.com', 1, 2)`);
        });

        await ensureMigrated({ options: resolveAuthOptions({ database, plugins: [inviteOnly()], secret: "x".repeat(32) }) });

        const rows = await database.prepare(`SELECT "email" FROM "signUpInvitation"`).all();

        expect(rows.results.map((row) => (row as { email: string }).email)).toStrictEqual(["\u00E9lise@example.com"]);
    });

    it("invalidates a schema verdict cached for this database, so the migration's fix is seen", async () => {
        // `lunoraD1Adapter` caches its verdict per database — a mismatch is kept and
        // rethrown without asking the store again. `ensureMigrated` is the thing that
        // can make that verdict wrong, so it bumps the revision better-auth keys the
        // cache on. Both instances name the SAME raw binding (`lunoraD1Adapter(env.DB)`
        // for requests, `createAuth({ database: env.DB })` for migrating), which is what
        // makes one invalidate the other.
        expect.assertions(3);

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations() as never);

        const database = fakeD1();
        let findings: SchemaFinding[] = [{ kind: "missing-table", table: "apikey" }];
        const find = vi.fn<() => Promise<SchemaFinding[]>>(async () => findings);
        const check = createSchemaCheck(find, "database", database);

        await expect(check()).rejects.toThrow(SchemaMismatchError);
        // Cached: the store is not asked a second time.
        await expect(check()).rejects.toThrow(SchemaMismatchError);

        findings = [];

        await ensureMigrated({ options: { database } });

        await check();

        expect(find).toHaveBeenCalledTimes(2);
    });

    it("leaves a non-D1 database alone, since the remedy there is to relax the constraint", async () => {
        // Postgres/MySQL keep the column and drop only the NOT NULL; dropping it is the
        // SQLite-specific answer, and D1 is the only SQLite `database` shape here.
        expect.assertions(1);

        mockGetMigrations.mockReset();

        const runMigrations = vi.fn<() => Promise<void>>(async () => {});

        mockGetMigrations.mockResolvedValue(makeMigrations(runMigrations) as never);

        await ensureMigrated({ options: { database: sqliteWithUsers() } });

        expect(runMigrations).toHaveBeenCalledTimes(1);
    });

    it("carries a non-internal code, so the guidance survives the wire", async () => {
        // `INTERNAL` is `internal: true`, and `toErrorBody` replaces an internal
        // code's message with "Internal error". This error exists only to tell a
        // developer what to do instead, so redacting it defeats the guard.
        expect.assertions(2);

        mockGetMigrations.mockReset();

        const error = await ensureMigrated({ options: { database: customAdapter } }).catch((error_: unknown) => error_);

        expect(error).toBeInstanceOf(LunoraError);
        expect((error as LunoraError).code).toBe("AUTH_MIGRATOR_UNSUPPORTED");
    });
});

describe("compileMigrationsSql", () => {
    it("throws for a custom adapter instead of exiting the isolate", async () => {
        expect.assertions(2);

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations() as never);

        await expect(compileMigrationsSql({ database: customAdapter })).rejects.toThrow(/custom adapter/u);

        expect(mockGetMigrations).not.toHaveBeenCalled();
    });

    it("throws for an absent `database` rather than exiting the isolate", async () => {
        // The published recipe for this used to be `database: undefined`
        // ("schema-only, no live DB"), which has never worked — better-auth needs
        // a Kysely-drivable database to introspect against.
        expect.assertions(2);

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations() as never);

        await expect(compileMigrationsSql({})).rejects.toThrow(/no `database`/u);

        expect(mockGetMigrations).not.toHaveBeenCalled();
    });

    it("compiles from the resolved options (so the rateLimit table is included) and returns compileMigrations()'s result", async () => {
        expect.assertions(3);

        const compileMigrations = vi.fn<() => Promise<string>>(async () => "CREATE TABLE user (...)");

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue({ compileMigrations, runMigrations: vi.fn<() => Promise<void>>(async () => {}) } as never);

        const options = { database: { db: {} } };

        const sql = await compileMigrationsSql(options);

        // Routed through `resolveAuthOptions`, so migrations are compiled from the
        // SAME resolved shape the worker runs with — the default-on durable rate
        // limiter's `rateLimit` table is therefore present in the migration.
        expect(mockGetMigrations).toHaveBeenCalledWith(expect.objectContaining({ rateLimit: expect.objectContaining({ enabled: true, storage: "database" }) }));
        expect(compileMigrations).toHaveBeenCalledTimes(1);
        expect(sql).toBe("CREATE TABLE user (...)");
    });

    it("emits idempotent CREATE TABLE / CREATE INDEX for double-quoted dialects", async () => {
        expect.assertions(1);

        const compileMigrations = vi.fn<() => Promise<string>>(
            async () =>
                'create table "user" ("id" text primary key not null);\n\n' +
                'create index "session_userId_idx" on "session" ("userId");\n\n' +
                'create unique index "user_email_uidx" on "user" ("email");\n\n' +
                'create table if not exists "kept" ("id" text);',
        );

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue({ compileMigrations, runMigrations: vi.fn<() => Promise<void>>(async () => {}) } as never);

        await expect(compileMigrationsSql({ database: { db: {} } })).resolves.toBe(
            'create table if not exists "user" ("id" text primary key not null);\n\n' +
                'create index if not exists "session_userId_idx" on "session" ("userId");\n\n' +
                'create unique index if not exists "user_email_uidx" on "user" ("email");\n\n' +
                'create table if not exists "kept" ("id" text);',
        );
    });

    it("leaves backtick-quoted (MySQL) DDL untouched", async () => {
        expect.assertions(1);

        const ddl = "create index `session_userId_idx` on `session` (`userId`);";

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue({
            compileMigrations: vi.fn<() => Promise<string>>(async () => ddl),
            runMigrations: vi.fn<() => Promise<void>>(async () => {}),
        } as never);

        await expect(compileMigrationsSql({ database: { db: {} } })).resolves.toBe(ddl);
    });
});

describe("ensureMigrated — stored ISO dates on D1", () => {
    it("holds a concurrent caller until the conversion has finished", async () => {
        expect.assertions(1);

        mockGetMigrations.mockReset();
        mockGetMigrations.mockResolvedValue(makeMigrations() as never);

        const legacy = "2020-01-01T00:00:00.123Z";
        const raw = { secret: "x".repeat(32) };
        const database = fakeD1((sqlite) => {
            materialiseAuthSchema(sqlite, raw);
            sqlite
                .prepare(`INSERT INTO "verification" ("id", "identifier", "value", "expiresAt", "createdAt", "updatedAt") VALUES ('v1', 'i', 'x', ?, ?, ?)`)
                .run(legacy, legacy, legacy);
        });
        const options = resolveAuthOptions({ ...raw, database });

        // The second caller arrives while the first is converting; it must not return before the rows are numbers.
        const first = ensureMigrated({ options });

        await ensureMigrated({ options });

        const { results } = await database.prepare(`SELECT "expiresAt" FROM "verification" WHERE "id" = 'v1'`).all();

        expect({ ...(results[0] as object) }).toStrictEqual({ expiresAt: Date.parse(legacy) });

        await first;
    });
});
