import { DatabaseSync } from "node:sqlite";

import { runD1GlobalTableMigrations, runD1GlobalTableMigrationsOnce } from "@lunora/d1";
import type { TableDefinition } from "@lunora/server";
import { defineSchema, defineTable } from "@lunora/server";
import { v } from "@lunora/values";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { LunoraAuthOptions } from "../src/create-auth";
import { resolveAuthOptions } from "../src/create-auth";
import { admin } from "../src/plugins";
import authTables from "../src/schema";
import { authTableOwnership, createSchemaOwnedAuth, declaredAuthTables } from "../src/schema-owned";
import type { SqlExecutor } from "../src/sql-store";

const options: LunoraAuthOptions = {
    baseURL: "http://localhost:3000",
    emailAndPassword: { enabled: true },
    plugins: [admin()],
    secret: "lunora-schema-owned-secret-lunora-schema-owned-secret",
};

// test-only credential for an in-memory better-auth instance, never a real secret
const PASSWORD = "correct-horse-battery-staple"; // secret-scanner:allow

type Tables = Record<string, TableDefinition>;

const asGlobal = (tables: Tables, backend?: "hyperdrive"): Tables =>
    Object.fromEntries(
        Object.entries(tables).map(([name, table]) => [
            name,
            (table as unknown as { global: (settings?: { backend: string }) => TableDefinition }).global(backend === undefined ? undefined : { backend }),
        ]),
    );

// `.global()` marks a table in place, so each schema gets tables of its own.
const fresh = (): Tables => authTables(resolveAuthOptions(options));
const schema = defineSchema(asGlobal(fresh()));

/** A D1 binding over a real `node:sqlite` database: statements execute, so a missing table fails as it does on D1. */
const fakeD1 = (database: DatabaseSync) => {
    const statement = (query: string, values: unknown[] = []) => {
        return {
            all: async (): Promise<{ results: Record<string, unknown>[] }> => {
                return { results: database.prepare(query).all(...(values as never[])) };
            },
            bind: (...bound: unknown[]) => statement(query, bound),
            query,
            run: async (): Promise<void> => {
                database.prepare(query).run(...(values as never[]));
            },
            values,
        };
    };

    return {
        batch: async (statements: { query: string; values: unknown[] }[]): Promise<void> => {
            database.exec("BEGIN");

            try {
                for (const { query, values } of statements) {
                    database.prepare(query).run(...(values as never[]));
                }

                database.exec("COMMIT");
            } catch (error) {
                database.exec("ROLLBACK");

                throw error;
            }
        },
        prepare: (query: string) => statement(query),
    };
};

describe("declaredAuthTables", () => {
    const declared = defineSchema({
        ...asGlobal(fresh()),
        profiles: defineTable({ name: v.string() }).global(),
        // Lives in the shards, where the auth tables never are.
        verification: defineTable({ code: v.string() }),
    });

    it("lists the auth tables the schema serves as .global(), and no other table", () => {
        expect.assertions(1);

        expect(new Set(declaredAuthTables(declared, options))).toStrictEqual(new Set(["account", "rateLimit", "session", "user"]));
    });

    it("lists a renamed auth table under its former name too, which a replayed change still carries", () => {
        expect.assertions(1);

        const { user, ...rest } = asGlobal(fresh());
        const renamed = (user as unknown as { renamedFrom: (name: string) => TableDefinition }).renamedFrom("people");

        expect(declaredAuthTables(defineSchema({ ...rest, user: renamed }), options)).toContain("people");
    });

    it("lists every .global() table when auth has no options to tell them apart by", () => {
        expect.assertions(1);

        expect(new Set(declaredAuthTables(declared, null))).toStrictEqual(new Set(["account", "profiles", "rateLimit", "session", "user"]));
    });
});

describe("authTableOwnership", () => {
    it("is `schema` when every table and column the resolved options need is a D1 .global() table", () => {
        expect.assertions(1);

        expect(authTableOwnership(options, defineSchema(asGlobal(fresh())))).toStrictEqual({ kind: "schema" });
    });

    it("refuses an auth table declared in a named database, which would be split from the one the adapter uses", () => {
        expect.assertions(2);

        const named = Object.fromEntries(
            Object.entries(fresh()).map(([name, table]) => [
                name,
                (table as unknown as { global: (settings: { database: string }) => TableDefinition }).global({ database: "audit" }),
            ]),
        );

        expect(() => authTableOwnership(options, defineSchema(named))).toThrow(/global_database_auth_table/u);
        expect(() => authTableOwnership(options, defineSchema(named))).toThrow(expect.objectContaining({ code: "MISCONFIGURED" }));
    });

    it("leaves a table of a named database alone when auth does not need it", () => {
        expect.assertions(1);

        const unrelated = defineSchema({ audit_log: defineTable({ note: v.string() }).global({ database: "audit" }) });

        expect(() => authTableOwnership(options, unrelated)).not.toThrow();
    });

    it("is `migrator` when the schema declares none of them", () => {
        expect.assertions(1);

        expect(authTableOwnership(options, defineSchema({}))).toStrictEqual({ kind: "migrator" });
    });

    it("is `mixed`, naming the missing tables, when only some are declared", () => {
        expect.assertions(1);

        const withoutRateLimit = Object.fromEntries(Object.entries(fresh()).filter(([name]) => name !== "rateLimit"));

        expect(authTableOwnership(options, defineSchema(asGlobal(withoutRateLimit)))).toStrictEqual({ kind: "mixed", missing: ["rateLimit"] });
    });

    it("is `mixed`, naming table.column, when every table is declared but a column the options need is not", () => {
        expect.assertions(2);

        // The schema was declared without the admin plugin's columns; the options now run it.
        const plain = { ...options, plugins: [] };
        const ownership = authTableOwnership({ ...options, plugins: [admin()] }, defineSchema(asGlobal(authTables(resolveAuthOptions(plain)))));

        expect(ownership.kind).toBe("mixed");
        expect(ownership).toMatchObject({ missing: expect.arrayContaining(["user.role", "user.banned", "session.impersonatedBy"]) });
    });

    it("does not count a table that is not a D1 .global() table", () => {
        expect.assertions(2);

        expect(authTableOwnership(options, defineSchema(fresh())).kind).toBe("migrator");
        expect(authTableOwnership(options, defineSchema(asGlobal(fresh(), "hyperdrive"))).kind).toBe("migrator");
    });

    it("drops the rate-limit table from the needed set when rate limiting is off", () => {
        expect.assertions(1);

        const withoutRateLimit = { ...options, rateLimit: { enabled: false } } satisfies LunoraAuthOptions;

        expect(authTableOwnership(withoutRateLimit, defineSchema(asGlobal(authTables(resolveAuthOptions(withoutRateLimit)))))).toStrictEqual({
            kind: "schema",
        });
    });

    it("leaves a plugin table the app manages itself (`disableMigration`) out of the comparison", () => {
        expect.assertions(1);

        const selfManaged = {
            id: "self-managed",
            schema: { selfManaged: { disableMigration: true, fields: { label: { required: false, type: "string" as const } } } },
        };
        const withTable = { ...options, plugins: [selfManaged] } satisfies LunoraAuthOptions;

        // The schema declares the core tables only; `selfManaged` is the app's own storage.
        expect(authTableOwnership(withTable, defineSchema(asGlobal(fresh())))).toStrictEqual({ kind: "schema" });
    });
});

describe("createSchemaOwnedAuth", () => {
    let database: DatabaseSync;
    let d1: ReturnType<typeof fakeD1>;
    let provision: ReturnType<typeof vi.fn<(executor: SqlExecutor) => Promise<void>>>;

    const columnsOf = (table: string): string[] =>
        (database.prepare(`SELECT name FROM pragma_table_info('${table}')`).all() as { name: string }[]).map((row) => row.name);

    beforeEach(() => {
        database = new DatabaseSync(":memory:");
        d1 = fakeD1(database);
        provision = vi.fn<(executor: SqlExecutor) => Promise<void>>(async (executor) => runD1GlobalTableMigrations(executor, schema as never));
        vi.spyOn(console, "error").mockImplementation(() => {});
    });

    afterEach(() => {
        vi.restoreAllMocks();
        database.close();
    });

    it("creates the tables with the schema's shapes, with no better-auth migrator, and serves a sign-up", async () => {
        expect.assertions(4);

        const auth = await createSchemaOwnedAuth(d1, options, { provision, schema });
        const { user } = await auth!.api.signUpEmail({ body: { email: "ada@example.com", name: "Ada", password: PASSWORD } });

        expect(user.email).toBe("ada@example.com");
        // The schema's own framework column: better-auth's migrator never creates it.
        expect(columnsOf("user")).toContain("_creationTime");
        expect(columnsOf("rateLimit")).toContain("_creationTime");
        // One sweep for the data steps and the adapter's statements together.
        expect(provision).toHaveBeenCalledTimes(1);
    });

    it("is not held by an earlier call whose provisioning sweep belongs to a request that has ended", async () => {
        // The whole chain: `createSchemaOwnedAuth` -> `provision` -> the shared sweep. A first call that is cancelled
        // mid-sweep must not leave every later call in the isolate failing on the sweep it left behind.
        expect.assertions(2);

        let release: (error: unknown) => void = () => {};
        const gate = new Promise<never>((_resolve, reject) => {
            release = reject;
        });
        let reached: () => void = () => {};
        const stopped = new Promise<void>((resolve) => {
            reached = resolve;
        });
        const sweep = (hang: boolean) => async (executor: SqlExecutor) =>
            runD1GlobalTableMigrationsOnce(
                d1,
                hang
                    ? {
                          ...executor,
                          all: async (query, parameters) => {
                              reached();
                              await gate;

                              return executor.all(query, parameters);
                          },
                      }
                    : executor,
                schema as never,
            );

        createSchemaOwnedAuth(d1, options, { provision: sweep(true), schema }).catch(() => {});

        await stopped;

        const later = createSchemaOwnedAuth(d1, options, { provision: sweep(false), schema });

        release(new Error("This promise was created by a request that has since ended, so it can never settle."));

        const auth = await later;
        const { user } = await auth!.api.signUpEmail({ body: { email: "ada@example.com", name: "Ada", password: PASSWORD } });

        expect(auth).not.toBeNull();
        expect(user.email).toBe("ada@example.com");
    });

    it("passes the backfill switches through to the data steps", async () => {
        expect.assertions(2);

        database.exec(
            'CREATE TABLE "user" ("id" text PRIMARY KEY NOT NULL, "name" text, "email" text NOT NULL, "emailVerified" integer, "image" text, "createdAt" real, "updatedAt" real, "emailCanonical" text, "_creationTime" real)',
        );
        database.exec(`INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt") VALUES ('u1', 'A', 'Ada@Example.com', 0, 1, 1)`);

        await createSchemaOwnedAuth(d1, options, { backfills: { canonicalEmail: false }, provision, schema });

        expect(database.prepare('SELECT "emailCanonical" AS c FROM "user"').get()).toEqual({ c: null });

        const second = new DatabaseSync(":memory:");

        try {
            second.exec(
                'CREATE TABLE "user" ("id" text PRIMARY KEY NOT NULL, "name" text, "email" text NOT NULL, "emailVerified" integer, "image" text, "createdAt" real, "updatedAt" real, "emailCanonical" text, "_creationTime" real)',
            );
            second.exec(`INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt") VALUES ('u1', 'A', 'Ada@Example.com', 0, 1, 1)`);

            await createSchemaOwnedAuth(fakeD1(second), options, { provision, schema });

            expect(second.prepare('SELECT "emailCanonical" AS c FROM "user"').get()).toEqual({ c: "ada@example.com" });
        } finally {
            second.close();
        }
    });

    it("returns null, provisions nothing and logs nothing when the schema declares none of the tables", async () => {
        expect.assertions(3);

        const error = vi.spyOn(console, "error").mockImplementation(() => {});

        await expect(createSchemaOwnedAuth(d1, options, { provision, schema: defineSchema({}) })).resolves.toBeNull();
        expect(provision).not.toHaveBeenCalled();
        expect(error).not.toHaveBeenCalled();
    });

    it("returns null and names what is missing when a column the options need is not declared", async () => {
        expect.assertions(3);

        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        const plain = { ...options, plugins: [] };
        const partial = defineSchema(asGlobal(authTables(resolveAuthOptions(plain))));

        await expect(createSchemaOwnedAuth(d1, options, { provision, schema: partial })).resolves.toBeNull();
        expect(provision).not.toHaveBeenCalled();
        expect(String(error.mock.calls[0]?.[0])).toMatch(/Missing: .*user\.role.*authTables\(resolveAuthOptions\(options\)\)/u);
    });

    it("names what is missing once per options object, however often it is called", async () => {
        expect.assertions(3);

        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        // Its own options object: an earlier test may have reported `options` already.
        const own = { ...options };
        const partial = defineSchema(asGlobal(authTables(resolveAuthOptions({ ...options, plugins: [] }))));

        await createSchemaOwnedAuth(d1, own, { provision, schema: partial });
        await createSchemaOwnedAuth(d1, own, { provision, schema: partial });

        expect(error).toHaveBeenCalledTimes(1);

        // A different options object is a different app init, and reports on its own.
        await createSchemaOwnedAuth(d1, { ...own }, { provision, schema: partial });

        expect(error).toHaveBeenCalledTimes(2);
        expect(provision).not.toHaveBeenCalled();
    });

    it("runs no provisioning and logs once when the schema's tables are served from another binding", async () => {
        expect.assertions(4);

        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        const own = { ...options };
        const settings = { provision, schema, schemaBinding: {} };

        await expect(createSchemaOwnedAuth(d1, own, settings)).resolves.toBeNull();
        await expect(createSchemaOwnedAuth(d1, own, settings)).resolves.toBeNull();

        expect(provision).not.toHaveBeenCalled();
        expect(String(error.mock.calls[0]?.[0])).toMatch(/different D1 binding.*\.global\(\)/u);
    });

    it("takes the schema path when the schema binding is the auth binding", async () => {
        expect.assertions(1);

        await expect(createSchemaOwnedAuth(d1, { ...options }, { provision, schema, schemaBinding: d1 })).resolves.not.toBeNull();
    });

    it("gives an app with no .global() binding its own message, once", async () => {
        expect.assertions(4);

        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        const own = { ...options };

        const settings = { provision, schema, schemaBinding: null };

        await expect(createSchemaOwnedAuth(d1, own, settings)).resolves.toBeNull();
        await expect(createSchemaOwnedAuth(d1, own, settings)).resolves.toBeNull();

        expect(error).toHaveBeenCalledTimes(1);
        expect(String(error.mock.calls[0]?.[0])).toMatch(/no \.global\(\) D1 binding is declared/u);
    });

    it("keeps the mismatch message for a real mismatch, and logs each kind once per options object across repeated calls", async () => {
        expect.assertions(3);

        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        const own = { ...options };
        const mixed = { ...options, plugins: [admin()] };
        const partial = defineSchema(asGlobal(authTables(resolveAuthOptions({ ...options, plugins: [] }))));

        for (let call = 0; call < 3; call += 1) {
            // eslint-disable-next-line no-await-in-loop -- sequential calls, as a hand mount makes them per request
            await createSchemaOwnedAuth(d1, own, { provision, schema, schemaBinding: {} });
            // eslint-disable-next-line no-await-in-loop -- see above
            await createSchemaOwnedAuth(d1, mixed, { provision, schema: partial });
        }

        const messages = error.mock.calls.map((call) => String(call[0]));

        expect(messages.filter((message) => /different D1 binding/u.test(message))).toHaveLength(1);
        expect(messages.filter((message) => /only some of what/u.test(message))).toHaveLength(1);
        expect(messages.some((message) => /no \.global\(\)/u.test(message))).toBe(false);
    });

    describe("an extra column on an auth table", () => {
        /** The schema with `user` carrying one more column, built from the declared tables. */
        const withUserColumn = (column: unknown) => {
            const tables = fresh();
            const user = tables["user"] as TableDefinition;

            tables["user"] = defineTable({ ...user.shape, tenantId: column as never }).externallyManaged();

            return defineSchema(asGlobal(tables));
        };

        it("names a required column better-auth cannot fill, once, and stays on the schema path", async () => {
            expect.assertions(4);

            const error = vi.spyOn(console, "error").mockImplementation(() => {});
            const own = { ...options };
            const extra = withUserColumn(v.string());

            await expect(createSchemaOwnedAuth(d1, own, { provision, schema: extra })).resolves.not.toBeNull();

            await createSchemaOwnedAuth(d1, own, { provision, schema: extra });

            expect(error).toHaveBeenCalledTimes(1);
            expect(String(error.mock.calls[0]?.[0])).toMatch(/cannot fill: user\.tenantId.*optional or nullable/u);
            expect(provision).toHaveBeenCalledTimes(1);
        });

        it.each([
            ["optional", v.optional(v.string())],
            ["nullable", v.string().nullable()],
            ["`v.any()`", v.any()],
            ["a union with `v.null()`", v.union(v.string(), v.null())],
            ["a validator with no column flags (provisioning adds no NOT NULL)", { kind: "string" }],
        ])("is accepted without a message when it is %s", async (_label, column) => {
            expect.assertions(1);

            const error = vi.spyOn(console, "error").mockImplementation(() => {});

            await createSchemaOwnedAuth(d1, { ...options }, { provision, schema: withUserColumn(column) });

            expect(error).not.toHaveBeenCalled();
        });

        it.each([
            ["a literal `.default(...)`", v.string().default("none")],
            ["a JS-only `$defaultFn`", v.string().$defaultFn(() => "none")],
        ])("still names it with %s, since provisioning writes no SQL default", async (_label, column) => {
            expect.assertions(2);

            const error = vi.spyOn(console, "error").mockImplementation(() => {});

            await createSchemaOwnedAuth(d1, { ...options }, { provision, schema: withUserColumn(column) });

            expect(error).toHaveBeenCalledTimes(1);
            expect(String(error.mock.calls[0]?.[0])).toContain("user.tenantId");
        });
    });
});
