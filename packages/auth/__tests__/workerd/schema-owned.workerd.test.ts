import { getAuthTables } from "better-auth/db";
import { env } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";

import { prepareAuthData } from "../../src/auth-data";
import type { LunoraAuthOptions } from "../../src/create-auth";
import { resolveAuthOptions } from "../../src/create-auth";
import { authTableOwnership, createSchemaOwnedAuth } from "../../src/schema-owned";
import type { SqlExecutor } from "../../src/sql-store";
import { d1Executor } from "../../src/sql-store";

/**
 * The data steps of a schema-owned auth app against a real D1 binding. What the generated `.auth()` runs for such an
 * app is `createSchemaOwnedAuth`: the schema provisions the tables first, then the data steps, then the instance. A
 * cold isolate is modelled by a new binding object and a new options object, the two keys every once-per-isolate memo
 * hangs on; the database underneath is the same one.
 *
 * What is left out is deliberate. The instance (`createAuth`) and the `.global()` sweep (`@lunora/d1`, which the Node
 * suite runs) need none of D1's behaviour here, and importing them makes this file's module graph heavy enough that
 * the pool's snapshot for the largest other file crosses the 32 MiB WebSocket message limit, which kills the worker
 * ("Message is too large"). The tables are created by a small stand-in provision with the columns the schema declares.
 *
 * Each test owns a table-name prefix rather than a database: D1 storage is shared across the tests of a file.
 */

const optionsFor = (prefix: string): LunoraAuthOptions => {
    return {
        account: { modelName: `${prefix}_account` },
        baseURL: "http://localhost:3000",
        emailAndPassword: { enabled: true },
        rateLimit: { modelName: `${prefix}_rateLimit` },
        secret: "lunora-workerd-schema-owned-secret-lunora-workerd-xx",
        session: { modelName: `${prefix}_session` },
        user: { modelName: `${prefix}_user` },
        verification: { modelName: `${prefix}_verification` },
    };
};

const COLUMN_TYPES: Record<string, string> = { boolean: "INTEGER", date: "REAL", number: "REAL", string: "TEXT" };

interface DeclaredTable {
    columns: string[];
    ddl: string;
}

/** The tables the schema declares, as a `.global()` provisioning gives them: `id`, `_creationTime`, a typed column per field. */
const declaredTables = (options: LunoraAuthOptions, accountIssuer: boolean): Record<string, DeclaredTable> => {
    const declared: Record<string, DeclaredTable> = {};

    for (const table of Object.values(getAuthTables(resolveAuthOptions(options)))) {
        const fields = Object.entries(table.fields).map(([key, field]) => {
            return { name: field.fieldName ?? key, type: COLUMN_TYPES[String(field.type)] ?? "TEXT" };
        });

        if (accountIssuer && table.modelName === options.account?.modelName) {
            fields.push({ name: "issuer", type: "TEXT" });
        }

        const columns = [`"id" TEXT NOT NULL PRIMARY KEY`, `"_creationTime" REAL NOT NULL`, ...fields.map((field) => `"${field.name}" ${field.type}`)];

        declared[table.modelName] = {
            columns: ["id", "_creationTime", ...fields.map((field) => field.name)],
            ddl: `CREATE TABLE IF NOT EXISTS "${table.modelName}" (${columns.join(", ")})`,
        };
    }

    return declared;
};

/** The schema as `prepareAuthData` and the ownership check read it. */
const schemaOf = (declared: Record<string, DeclaredTable>) => {
    return {
        tables: Object.fromEntries(
            Object.entries(declared).map(([name, table]) => [
                name,
                {
                    shape: Object.fromEntries(table.columns.filter((column) => column !== "id" && column !== "_creationTime").map((column) => [column, {}])),
                    shardMode: { kind: "global" },
                },
            ]),
        ),
    };
};

const ddl = async (table: string): Promise<string> => {
    const row = await env.TEST_DB.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").bind(table).first<{ sql: string }>();

    return row?.sql ?? "";
};

/** What one cold isolate runs before it builds the instance: provision from the schema, then the data steps. Returns the statements in the order they ran. */
const initIsolate = async (options: LunoraAuthOptions, declared: Record<string, DeclaredTable>): Promise<string[]> => {
    const statements: string[] = [];
    const binding = {
        batch: (batch: D1PreparedStatement[]) => env.TEST_DB.batch(batch),
        prepare: (query: string) => {
            statements.push(query);

            return env.TEST_DB.prepare(query);
        },
    } as unknown as D1Database;
    const provision = async (executor: SqlExecutor): Promise<void> => {
        for (const table of Object.values(declared)) {
            // eslint-disable-next-line no-await-in-loop -- tables are created one after another, like the sequential sweep
            await executor.run(table.ddl, []);
        }
    };

    await prepareAuthData(d1Executor(binding), { ...options }, { provision, schema: schemaOf(declared) });

    return statements;
};

describe("a schema-owned auth app on D1 in workerd", () => {
    it("keeps an app column and its values across cold isolates", async () => {
        expect.assertions(4);

        const options = optionsFor("owned_a");
        const declared = declaredTables(options, true);

        expect(authTableOwnership(options, schemaOf(declared))).toStrictEqual({ kind: "schema" });

        await initIsolate(options, declared);
        await env.TEST_DB.prepare(
            `INSERT INTO "owned_a_user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt", "_creationTime") VALUES ('u1', 'Ada', 'ada@example.com', 0, 1, 1, 1)`,
        ).run();
        await env.TEST_DB.prepare(
            `INSERT INTO "owned_a_account" ("id", "accountId", "providerId", "userId", "createdAt", "updatedAt", "issuer", "_creationTime") VALUES ('a1', 'acc', 'github', 'u1', 1, 1, ?, 1)`,
        )
            .bind("https://issuer.example")
            .run();

        // Two more cold isolates: the cleanup a migrator-owned app runs must not run here.
        await initIsolate(options, declared);
        await initIsolate(options, declared);

        await expect(ddl("owned_a_account")).resolves.toMatch(/"issuer"/u);

        const row = await env.TEST_DB.prepare(`SELECT "issuer" AS issuer FROM "owned_a_account" WHERE "userId" = ?`).bind("u1").first<{ issuer: string }>();

        expect(row?.issuer).toBe("https://issuer.example");
        await expect(ddl("owned_a_user")).resolves.toMatch(/"_creationTime"/u);
    });

    it("creates the tables from the schema before anything else reads them when the first event is a cron", async () => {
        expect.assertions(4);

        const options = optionsFor("owned_b");
        const declared = declaredTables(options, false);

        // The generated `scheduled` entry awaits the same init a request does, and nothing has touched the database yet.
        const statements = await initIsolate(options, declared);

        expect(statements[0]).toMatch(/^CREATE TABLE IF NOT EXISTS/u);

        const user = await ddl("owned_b_user");

        expect(user).toMatch(/"_creationTime"/u);
        // The schema's column type for a date, not the migrator's `date`.
        expect(user).toMatch(/"createdAt" REAL/u);
        expect(user).not.toMatch(/"createdAt" date/u);
    });

    it("leaves an app whose schema declares no auth table to better-auth's migrator, touching nothing", async () => {
        expect.assertions(4);

        const options = optionsFor("migrated_c");
        const provision = vi.fn<() => Promise<void>>(async () => {});
        const empty = { tables: {} };

        expect(authTableOwnership(options, empty)).toStrictEqual({ kind: "migrator" });
        await expect(createSchemaOwnedAuth(env.TEST_DB, options, { provision, schema: empty })).resolves.toBeNull();
        expect(provision).not.toHaveBeenCalled();
        // The migrator's own behaviour on D1 is covered by the legacy-issuer and convert-dates suites.
        await expect(ddl("migrated_c_user")).resolves.toBe("");
    });
});
