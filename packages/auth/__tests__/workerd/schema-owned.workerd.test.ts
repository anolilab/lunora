import { runD1GlobalTableMigrationsOnce } from "@lunora/d1";
import type { TableDefinition } from "@lunora/server";
import { defineSchema, defineTable } from "@lunora/server";
import { v } from "@lunora/values";
import { env } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";

import { lunoraD1Adapter } from "../../src/adapter";
import type { LunoraAuthOptions } from "../../src/create-auth";
import { createAuth, resolveAuthOptions } from "../../src/create-auth";
import { createMigrationAuth, ensureMigrated } from "../../src/migrate";
import authTables from "../../src/schema";
import { authTableOwnership, createSchemaOwnedAuth } from "../../src/schema-owned";

/**
 * An app whose Lunora schema declares the auth tables, against a real D1 binding. What the generated `.auth()` runs for
 * such an app is `createSchemaOwnedAuth`, in the order it does there: the schema provisions first, then the data
 * steps, then the instance. A cold isolate is modelled by a new binding object and a new options object, the two keys
 * every once-per-isolate memo hangs on; the database underneath is the same one.
 *
 * Each test owns a table-name prefix rather than a database: D1 storage is shared across the tests of a file.
 */

// test-only credential for an in-memory better-auth instance, never a real secret
const PASSWORD = "correct-horse-battery-staple"; // secret-scanner:allow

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

/** A new binding object over the same database: what a cold isolate gets from the platform. */
const coldBinding = (): D1Database =>
    ({
        batch: (statements: D1PreparedStatement[]) => env.TEST_DB.batch(statements),
        prepare: (query: string) => env.TEST_DB.prepare(query),
    }) as unknown as D1Database;

/** The schema an app declares: every auth table `.global()`, `account` carrying an app column `issuer`. */
const schemaFor = (options: LunoraAuthOptions, withIssuer: boolean) => {
    const tables = authTables(resolveAuthOptions(options));
    const account = tables[options.account?.modelName ?? "account"] as TableDefinition;
    const declared: Record<string, TableDefinition> = {};

    for (const [name, table] of Object.entries(tables)) {
        declared[name] =
            withIssuer && table === account
                ? defineTable({ ...table.shape, issuer: v.optional(v.string()) })
                      .externallyManaged()
                      .global()
                : (table as unknown as { global: () => TableDefinition }).global();
    }

    return defineSchema(declared);
};

const ddl = async (table: string): Promise<string> => {
    const row = await env.TEST_DB.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").bind(table).first<{ sql: string }>();

    return row?.sql ?? "";
};

/** What one cold isolate runs for a schema-owned app. */
const initIsolate = async (options: LunoraAuthOptions, schema: ReturnType<typeof schemaFor>) => {
    const binding = coldBinding();

    const auth = await createSchemaOwnedAuth(
        binding,
        { ...options },
        {
            provision: (exec) => runD1GlobalTableMigrationsOnce(binding, exec, schema as never),
            schema,
        },
    );

    if (auth === null) {
        throw new Error("the schema does not own the auth tables");
    }

    return auth;
};

describe("a schema-owned auth app on D1 in workerd", () => {
    it("keeps an app column and its values across cold isolates", async () => {
        expect.assertions(4);

        vi.spyOn(console, "error").mockImplementation(() => {});

        const options = optionsFor("owned_a");
        const schema = schemaFor(options, true);

        expect(authTableOwnership(options, schema)).toStrictEqual({ kind: "schema" });

        const first = await initIsolate(options, schema);
        const { user } = await first.api.signUpEmail({ body: { email: "ada@example.com", name: "Ada", password: PASSWORD } });

        await env.TEST_DB.prepare(`UPDATE "owned_a_account" SET "issuer" = ? WHERE "userId" = ?`).bind("https://issuer.example", user.id).run();

        // Two more cold isolates: the cleanup a migrator-owned app runs must not run here.
        await initIsolate(options, schema);
        await initIsolate(options, schema);

        await expect(ddl("owned_a_account")).resolves.toMatch(/"issuer"/u);

        const row = await env.TEST_DB.prepare(`SELECT "issuer" AS issuer FROM "owned_a_account" WHERE "userId" = ?`).bind(user.id).first<{ issuer: string }>();

        expect(row?.issuer).toBe("https://issuer.example");
        await expect(ddl("owned_a_user")).resolves.toMatch(/"_creationTime"/u);
    });

    it("gives the schema's table shapes when the first event on a fresh database is a cron", async () => {
        expect.assertions(4);

        vi.spyOn(console, "error").mockImplementation(() => {});

        const options = optionsFor("owned_b");
        const schema = schemaFor(options, false);

        // The generated `scheduled` entry awaits the same init a request does, and nothing has touched the database yet.
        await initIsolate(options, schema);

        const user = await ddl("owned_b_user");

        expect(user).toMatch(/"_creationTime"/u);
        // The schema's column type for a date, not the migrator's `date`.
        expect(user).toMatch(/"createdAt" REAL/u);
        expect(user).not.toMatch(/"createdAt" date/u);
        await expect(ddl("owned_b_rateLimit")).resolves.toMatch(/"_creationTime"/u);
    });

    it("leaves an app whose schema declares no auth table on better-auth's migrator, as before", async () => {
        expect.assertions(5);

        vi.spyOn(console, "error").mockImplementation(() => {});

        const options = optionsFor("migrated_c");

        expect(authTableOwnership(options, defineSchema({}))).toStrictEqual({ kind: "migrator" });

        // The migrator takes the platform's own binding: it recognises a D1 database by its class.
        const requestAuth = createAuth({ ...options, database: lunoraD1Adapter(env.TEST_DB) });

        await ensureMigrated(createMigrationAuth({ ...options, database: env.TEST_DB as never }));

        const { user } = await requestAuth.api.signUpEmail({ body: { email: "grace@example.com", name: "Grace", password: PASSWORD } });

        expect(user.email).toBe("grace@example.com");
        // better-auth's shape: no Lunora framework column, a `date` column type.
        await expect(ddl("migrated_c_user")).resolves.not.toMatch(/"_creationTime"/u);
        await expect(ddl("migrated_c_user")).resolves.toMatch(/"createdAt" date/u);
        await expect(ddl("migrated_c_account")).resolves.toMatch(/"accountId"/u);
    });
});
