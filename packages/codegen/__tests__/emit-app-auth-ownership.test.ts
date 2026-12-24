import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import type { Plugin } from "esbuild";
import { build } from "esbuild";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { emitApp, emitAuthModule } from "../src/emit-app";
import baseOptions from "./emit-app-options";

/**
 * What the emitted `initAuth` does with the answer of `createSchemaOwnedAuth` (an instance, or `null` for "the migrator
 * owns the tables"; the decision itself is tested in `@lunora/auth`). The text assertions pin what is emitted for which
 * app; the rest bundle the emitted `app.ts` with recording stubs (the way wrangler bundles a Worker) and run it.
 */

interface Trace {
    calls: string[];

    /** Held by a failing `ensureMigrated` call until the test opens it, so the failure lands after another request's init finished. */
    failureGate?: Promise<void>;

    /** Make the first `ensureMigrated` neither resolve nor reject: a cold-start request cancelled mid-migration. */
    hangFirstMigration?: boolean;

    /** The outcome of each `ensureMigrated` call, in order: it resolves at once, or fails once `failureGate` opens. */
    migrationOutcomes?: ("fail-late" | "ok")[];

    /** Whether the stubbed `createSchemaOwnedAuth` builds an instance (the schema owns the tables) or answers `null`. */
    owned: boolean;

    /** Each scope the provisioning was asked for, and the binding the declaration's `d1` handed out. */
    scopes: unknown[];

    /** The options the last worker was built with. */
    workerOptions?: { globalAuthTables?: string[] };
}

const scratch = mkdtempSync(join(tmpdir(), "lunora-emit-app-auth-ownership-"));

// eslint-disable-next-line no-secrets/no-secrets -- an export name, not a credential
const HANDLE_DISCOVERY = "handleAuthDiscoveryRequest";

const FIXED_STUBS: Record<string, string> = {
    "./authModule.js": `
        const trace = () => globalThis.lunoraAuthTrace;
        export const createSchemaOwnedAuth = async (binding, options, settings) => {
            trace().calls.push("schema-owned:" + JSON.stringify(settings.backfills ?? null) + ":" + options.marker);
            if (!trace().owned) return null;
            if (settings.schemaBinding !== undefined && settings.schemaBinding !== binding) { trace().calls.push("binding-mismatch"); return null; }
            await settings.provision({});
            return { instance: "schema", options };
        };
        export const createAuth = (options) => { trace().calls.push("createAuth"); return { instance: "migrator", options }; };
        export const lunoraD1Adapter = () => ({});
        export const authDiscoveryPathsFor = () => [];
        export const createDoAuthWiring = () => ({ auditReader: "a", authHandler: "h", discoveryHandler: "d", resolveIdentity: async () => null });
        export const createAuthAdmin = () => ({});
        export const createAuthAuditReader = () => ({});
        export const createAuthAuditWriter = () => ({});
        export const createSqlAuthDataPort = () => ({});
        export const authCanonicalEmailColumn = () => undefined;
        export const authCredentialColumns = () => ({});
        export const authCredentialTableNames = () => [];
        export const authTableNames = () => [];
        export const d1Executor = () => ({});
        export const declaredAuthTables = (schema, options) => [options === null ? "every-global-table" : "auth-tables-of-" + options.marker];
        export const apiKeyCredentialHeaders = () => ["x-api-key"];
        export const effectiveCookieCache = () => ({});
        export const ${HANDLE_DISCOVERY} = async () => undefined;
        export const handleAuthRequest = async () => undefined;
        export const resolveSessionIdentity = async () => null;
    `,
    "@lunora/auth/migrate": `
        export const createMigrationAuth = (options) => { globalThis.lunoraAuthTrace.calls.push("migration-auth"); return { options }; };
        export const ensureMigrated = async (auth, settings) => {
            const trace = globalThis.lunoraAuthTrace;
            trace.calls.push("ensureMigrated:" + JSON.stringify(settings.backfills ?? null) + ":" + (settings.schema === undefined ? "no-schema" : "schema"));
            if (trace.hangFirstMigration) { trace.hangFirstMigration = false; await new Promise(() => {}); }
            if (trace.migrationOutcomes?.shift() === "fail-late") { await trace.failureGate; throw new Error("transient"); }
        };
    `,
    "@lunora/d1": "",
    "@lunora/runtime": "",
};

/** The names `source` imports from `path`, so a bundled stub can satisfy the emitted import list. */
const namesImportedFrom = (source: string, path: string): string[] =>
    source
        .split("\n")
        .filter((line) => line.startsWith("import ") && line.endsWith(`from "${path}";`) && line.includes("{"))
        .flatMap((line) => line.slice(line.indexOf("{") + 1, line.indexOf("}")).split(","))
        .map((name) => name.trim().split(" as ")[0] ?? "")
        .filter((name) => name !== "");

// eslint-disable-next-line no-secrets/no-secrets -- an export name, not a credential
const PROVISION_ONCE = "runD1GlobalTableMigrationsOnce";

const stubsFor = (source: string): Plugin => {
    const d1Stub = namesImportedFrom(source, "@lunora/d1")
        .map((name) =>
            name === PROVISION_ONCE
                ? `export const ${name} = async (scope, exec, schema) => { globalThis.lunoraAuthTrace.scopes.push(scope); };`
                : `export const ${name} = () => {};`,
        )
        .join("\n");
    const runtimeStub = `
        ${namesImportedFrom(source, "@lunora/runtime")
            .filter((name) => !["createWorker", "memoizeIdentity", "resolveLogArchiveFromEnv"].includes(name))
            .map((name) => `export const ${name} = () => {};`)
            .join("\n")}
        export const createWorker = (options) => (globalThis.lunoraAuthTrace.workerOptions = options, { fetch: async () => new Response("ok"), scheduled: async () => {}, serverQuery: async () => new Response("ok") });
        export const memoizeIdentity = (resolve) => resolve;
        export const resolveLogArchiveFromEnv = () => undefined;
    `;
    const stubs: Record<string, string> = {
        ...FIXED_STUBS,
        "../schema.js": "export default { tables: {} };",
        "./crons.js": "export const LUNORA_CRONS = [];",
        "./functions.js": "export const LUNORA_FUNCTIONS = {};",
        "./shard.js": "export const createShardDO = () => class ShardDO {};",
        "@lunora/d1": d1Stub,
        "@lunora/runtime": runtimeStub,
    };

    return {
        name: "generated-app-stubs",
        setup(pluginBuild) {
            pluginBuild.onResolve({ filter: /.*/ }, (arguments_) => (arguments_.path in stubs ? { namespace: "stub", path: arguments_.path } : undefined));
            pluginBuild.onLoad({ filter: /.*/, namespace: "stub" }, (arguments_) => {
                return { contents: stubs[arguments_.path], loader: "js" };
            });
        },
    };
};

const load = async (source: string, owned = false): Promise<{ defineApp: () => any; trace: Trace }> => {
    const trace: Trace = { calls: [], owned, scopes: [] };
    const outfile = join(scratch, `app-${randomUUID()}.mjs`);

    (globalThis as { lunoraAuthTrace?: Trace }).lunoraAuthTrace = trace;

    await build({
        bundle: true,
        format: "esm",
        logLevel: "silent",
        outfile,
        platform: "neutral",
        plugins: [stubsFor(source)],
        stdin: { contents: source, loader: "ts", resolveDir: scratch },
    });

    const module = (await import(pathToFileURL(outfile).href)) as { defineApp: () => any };

    return { defineApp: module.defineApp, trace };
};

const namespace = {
    get: () => {
        return {};
    },
    idFromName: () => {
        return {};
    },
};
const context = { waitUntil: () => {} };

describe("emitApp — which party owns the auth tables", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    afterAll(() => {
        rmSync(scratch, { force: true, recursive: true });
        delete (globalThis as { lunoraAuthTrace?: Trace }).lunoraAuthTrace;
    });

    describe("emitted text", () => {
        it("emits the schema branch only for an app with D1 .global() tables", () => {
            expect.assertions(4);

            const withGlobal = emitApp({ ...baseOptions, hasAuth: true, hasGlobal: true });
            const withoutGlobal = emitApp({ ...baseOptions, hasAuth: true });

            expect(withGlobal).toContain("createSchemaOwnedAuth(binding, resolvedOptions");
            expect(withGlobal).toContain(PROVISION_ONCE);
            expect(withoutGlobal).not.toContain("createSchemaOwnedAuth");
            expect(withoutGlobal).not.toContain(PROVISION_ONCE);
        });

        it("keeps `@lunora/auth/migrate` behind a dynamic import in the schema-capable output too", () => {
            expect.assertions(2);

            const output = emitApp({ ...baseOptions, hasAuth: true, hasGlobal: true });

            expect(output).toContain('await import("@lunora/auth/migrate")');
            expect(output).not.toContain('from "@lunora/auth/migrate"');
        });

        it("awaits the declaration's options once and types the backfills with the exported type", () => {
            expect.assertions(4);

            const output = emitApp({ ...baseOptions, hasAuth: true });

            expect(output).toContain("options: (env: Env) => LunoraAuthOptions | Promise<LunoraAuthOptions>;");
            expect(output.match(/this\.authDeclaration\.options\(env\)/gu)).toHaveLength(1);
            expect(output).toContain("backfills?: AuthBackfills;");
            expect(output).toContain("AuthBackfills,");
        });

        it("exports the schema-owned helper from the auth module only for a .global() app", () => {
            expect.assertions(3);

            expect(emitAuthModule(true, true)).toContain("createSchemaOwnedAuth");
            expect(emitAuthModule(true, false)).not.toContain("createSchemaOwnedAuth");
            expect(emitAuthModule(false, true)).toBe("");
        });

        it("emits getAuth on the composed app only with .auth(), and reads the instance through one other name internally", () => {
            expect.assertions(4);

            const withAuth = emitApp({ ...baseOptions, hasAuth: true });

            expect(withAuth).toContain("getAuth: (env: unknown) => Promise<LunoraAuth | null>;");
            expect(withAuth).toContain("getAuth: async (env: unknown): Promise<LunoraAuth | null> => {");
            expect(withAuth.match(/\bgetAuth\b/gu)?.length).toBeLessThan(6);
            expect(emitApp(baseOptions)).not.toContain("Promise<LunoraAuth | null>");
        });

        it("leaves an app without auth free of every auth-ownership artifact", () => {
            expect.assertions(1);

            const output = emitApp({ ...baseOptions, hasGlobal: true });

            expect(output).not.toMatch(/createSchemaOwnedAuth|runD1GlobalTableMigrationsOnce|authOptions|resolvedOptions/u);
        });

        it("scopes the ctx-db's provisioning to the global declaration's binding", () => {
            expect.assertions(1);

            expect(emitApp({ ...baseOptions, hasAuth: true, hasGlobal: true })).toContain("provisionScope: database,");
        });

        it("provisions through the retrying, metered ctx-db executor, scoped to the binding", () => {
            expect.assertions(2);

            const output = emitApp({ ...baseOptions, hasAuth: true, hasGlobal: true });

            expect(output).toContain(`${PROVISION_ONCE}(binding, buildExec(binding), schema as unknown as D1CtxDbOptions["schema"])`);
            expect(output).not.toContain(`exec) => ${PROVISION_ONCE}`);
        });
    });

    describe("emitted code, run", () => {
        const source = emitApp({ ...baseOptions, hasAuth: true, hasGlobal: true });
        const binding = {};
        const declare = (overrides: Record<string, unknown> = {}) => {
            return {
                d1: () => binding,
                options: async () => {
                    return { marker: "async" };
                },
                ...overrides,
            };
        };

        it("serves the schema-owned instance through getAuth, with no migrator, and scopes provisioning to the declared binding", async () => {
            expect.assertions(5);

            const { defineApp, trace } = await load(source, true);
            const app = defineApp()
                .shard(() => namespace)
                .global({ d1: () => binding })
                .auth(declare({ backfills: { canonicalEmail: false } }))
                .build();
            const auth = await app.getAuth({});

            expect(auth).toMatchObject({ instance: "schema", options: { marker: "async" } });
            expect(trace.calls).toStrictEqual(['schema-owned:{"canonicalEmail":false}:async']);
            // The scope the auth path provisions under is the binding the ctx-db scopes its own sweep to.
            expect(trace.scopes).toHaveLength(1);
            expect(trace.scopes[0]).toBe(binding);
            await expect(app.getAuth({})).resolves.toBe(auth);
        });

        it("names the schema's auth tables to the worker, and every global table when auth did not initialise", async () => {
            expect.assertions(3);

            vi.spyOn(console, "error").mockImplementation(() => undefined);

            const workerTables = async (overrides: Record<string, unknown>) => {
                const { defineApp, trace } = await load(source, true);
                const app = defineApp()
                    .shard(() => namespace)
                    .global({ d1: () => binding })
                    .auth(declare(overrides))
                    .build();

                await app.scheduled({ cron: "* * * * *" }, {}, context);

                return trace.workerOptions?.globalAuthTables;
            };

            await expect(workerTables({})).resolves.toStrictEqual(["auth-tables-of-async"]);
            await expect(
                workerTables({
                    options: async () => {
                        throw new Error("no secret");
                    },
                }),
            ).resolves.toStrictEqual(["every-global-table"]);
            // In a Durable Object the auth tables are not the schema's, so a `.global()` table of the same name is the app's own.
            await expect(workerTables({ d1: undefined, internalSecret: () => "internal", namespace: () => namespace })).resolves.toBeUndefined();
        });

        it("hands the `.global()` binding to the helper, which owns the tables only when it is the auth binding", async () => {
            expect.assertions(4);

            const { defineApp, trace } = await load(source, true);
            const app = defineApp()
                .shard(() => namespace)
                .global({ d1: () => binding })
                .auth(declare())
                .build();

            await expect(app.getAuth({})).resolves.toMatchObject({ instance: "schema" });
            expect(trace.calls).not.toContain("binding-mismatch");
            expect(trace.scopes[0]).toBe(binding);
            expect(trace.calls).toHaveLength(1);
        });

        it("takes the schema path when `.auth()` declares no d1 and uses the `.global()` binding", async () => {
            expect.assertions(3);

            const { defineApp, trace } = await load(source, true);
            const app = defineApp()
                .shard(() => namespace)
                .global({ d1: () => binding })
                .auth(declare({ d1: undefined }))
                .build();

            await expect(app.getAuth({})).resolves.toMatchObject({ instance: "schema" });
            expect(trace.calls).not.toContain("binding-mismatch");
            expect(trace.scopes[0]).toBe(binding);
        });

        it("takes the schema path, and provisions under one scope, when the `.global()` selector builds a new wrapper on every call", async () => {
            expect.assertions(4);

            const { defineApp, trace } = await load(source, true);
            const env = {};
            let built = 0;
            const app = defineApp()
                .shard(() => namespace)
                .global({
                    d1: () => {
                        built += 1;

                        return { wrapped: binding };
                    },
                })
                .auth(declare({ d1: undefined }))
                .build();

            await Promise.all([app.getAuth(env), app.scheduled({ cron: "* * * * *", scheduledTime: 0 }, env, context), app.getAuth(env)]);

            expect(trace.calls).not.toContain("binding-mismatch");
            // Each concurrent reader runs its own init (none shares an in-flight one), and the provisioning helper dedupes per
            // scope: what matters is that they all hand it the SAME scope object, not one per reader.
            expect(new Set(trace.scopes).size).toBe(1);
            expect(trace.scopes[0]).toHaveProperty("wrapped", binding);
            // Resolved once for this env, however many readers there were.
            expect(built).toBe(1);
        });

        it("is not held by an earlier request whose init never settles", async () => {
            // A request cancelled mid cold start leaves its init neither resolved nor rejected, and on Workers the
            // later requests of the isolate must not wait on it.
            expect.assertions(2);

            const { defineApp, trace } = await load(source, false);
            const env = {};
            const app = defineApp()
                .shard(() => namespace)
                .global({ d1: () => binding })
                .auth(declare())
                .build();

            trace.hangFirstMigration = true;
            app.getAuth(env).catch(() => {});

            await expect(app.getAuth(env)).resolves.toMatchObject({ instance: "migrator" });
            expect(trace.calls.filter((call) => call.startsWith("ensureMigrated"))).toHaveLength(2);
        });

        it("does not fail a request whose init errored after another request's init finished", async () => {
            expect.assertions(2);

            const { defineApp, trace } = await load(source, false);
            const env = {};
            const app = defineApp()
                .shard(() => namespace)
                .global({ d1: () => binding })
                .auth(declare())
                .build();

            let openGate = (): void => {};

            trace.failureGate = new Promise<void>((resolve) => {
                openGate = resolve;
            });
            trace.migrationOutcomes = ["ok", "fail-late"];

            const first = app.getAuth(env);
            const second = app.getAuth(env);

            // The request whose init succeeds settles first; only then does the other one's init fail.
            await Promise.race([first, second]);
            openGate();

            const results = await Promise.allSettled([first, second]);

            expect(results.map(({ status }) => status)).toStrictEqual(["fulfilled", "fulfilled"]);
            expect(trace.calls.filter((call) => call.startsWith("ensureMigrated"))).toHaveLength(2);
        });

        it("uses the new binding when `.global()` is redeclared and the app rebuilt for the same env", async () => {
            expect.assertions(3);

            const { defineApp, trace } = await load(source, true);
            const env = {};
            const first = { name: "first" };
            const second = { name: "second" };
            const builder = defineApp()
                .shard(() => namespace)
                .global({ d1: () => first })
                .auth(declare({ d1: undefined }));

            await builder.build().getAuth(env);

            builder.global({ d1: () => second });
            await builder.build().getAuth(env);

            expect(trace.scopes).toHaveLength(2);
            expect(trace.scopes[0]).toBe(first);
            expect(trace.scopes[1]).toBe(second);
        });

        it("runs a scheduled event without auth, and names the missing binding, when the `.global()` binding is undefined", async () => {
            expect.assertions(3);

            const error = vi.spyOn(console, "error").mockImplementation(() => {});
            const { defineApp, trace } = await load(source, true);
            const app = defineApp()
                .shard(() => namespace)
                .global({ d1: () => undefined as never })
                .auth(declare({ d1: undefined }))
                .build();

            await expect(app.scheduled({ cron: "* * * * *", scheduledTime: 0 }, {}, context)).resolves.toBeUndefined();

            expect(trace.calls).toStrictEqual([]);
            expect(error.mock.calls.flat().join(" ")).toMatch(/auth D1 binding resolved to undefined/u);
        });

        it("rejects `.auth()` with no d1, no namespace and no `.global()`, naming the way out", async () => {
            expect.assertions(2);

            const { defineApp } = await load(source, true);
            const withoutGlobal = defineApp()
                .shard(() => namespace)
                .auth(declare({ d1: undefined }));

            // `.global({ d1 })` may still come after `.auth()`, so the check waits for the build.
            expect(() => withoutGlobal.build()).toThrow(/needs `d1`.*`\.global\(\{ d1 \}\)`/u);

            // An app with no D1 `.global()` tables has nothing to fall back to, so `.auth()` itself says so.
            const plain = await load(emitApp({ ...baseOptions, hasAuth: true }), true);

            expect(() =>
                plain.defineApp().auth({
                    options: () => {
                        return {};
                    },
                }),
            ).toThrow(/needs `d1`/u);
        });

        it("runs the migrator when `.auth()` and `.global()` use different D1 bindings", async () => {
            expect.assertions(3);

            const { defineApp, trace } = await load(source, true);
            const app = defineApp()
                .shard(() => namespace)
                .global({
                    d1: () => {
                        return { name: "app-db" };
                    },
                })
                .auth(declare())
                .build();

            await expect(app.getAuth({})).resolves.toMatchObject({ instance: "migrator" });
            expect(trace.calls).toContain("binding-mismatch");
            // Nothing was provisioned over the auth binding.
            expect(trace.scopes).toStrictEqual([]);
        });

        it("emits the global declaration's binding as the schema binding", () => {
            expect.assertions(1);

            expect(source).toContain("schemaBinding: this.resolveGlobalD1(env) ?? null,");
        });

        it("builds a first cron event's auth through the same single-flighted init", async () => {
            expect.assertions(2);

            const { defineApp, trace } = await load(source, true);
            const app = defineApp()
                .shard(() => namespace)
                .global({ d1: () => binding })
                .auth(declare())
                .build();

            await app.scheduled({ cron: "* * * * *", scheduledTime: 0 }, {}, context);

            expect(trace.calls[0]).toMatch(/^schema-owned/u);
            expect(trace.calls.some((call) => call.startsWith("ensureMigrated") || call === "createAuth")).toBe(false);
        });

        it("runs the migrator path, constructing before the migration, and tells it the schema when the schema is in the auth database", async () => {
            expect.assertions(3);

            const { defineApp, trace } = await load(source, false);
            const app = defineApp()
                .shard(() => namespace)
                .global({ d1: () => binding })
                .auth(declare({ backfills: { invitationEmail: false } }))
                .build();
            const auth = await app.getAuth({});

            expect(auth).toMatchObject({ instance: "migrator", options: { marker: "async" } });
            expect(trace.calls).toStrictEqual([
                'schema-owned:{"invitationEmail":false}:async',
                "createAuth",
                "migration-auth",
                'ensureMigrated:{"invitationEmail":false}:schema',
            ]);
            expect(trace.scopes).toStrictEqual([]);
        });

        it("hands the migrator the schema with the `.global()` database, so a declared issuer is kept whatever the binding", async () => {
            expect.assertions(3);

            const other = await load(source, false);
            const differentBinding = other
                .defineApp()
                .shard(() => namespace)
                .global({
                    d1: () => {
                        return { name: "app-db" };
                    },
                })
                .auth(declare())
                .build();

            await differentBinding.getAuth({});

            expect(other.trace.calls.at(-1)).toBe("ensureMigrated:null:schema");

            const none = await load(source, false);
            const noGlobal = none
                .defineApp()
                .shard(() => namespace)
                .auth(declare())
                .build();

            await noGlobal.getAuth({});

            expect(none.trace.calls.at(-1)).toBe("ensureMigrated:null:schema");
            expect(source).toContain("schemaDatabase: this.resolveGlobalD1(env) ?? null");
        });

        it("returns null from getAuth in Durable Object mode", async () => {
            expect.assertions(2);

            const { defineApp, trace } = await load(source);
            const app = defineApp()
                .shard(() => namespace)
                .auth({
                    internalSecret: () => "s",
                    namespace: () => namespace,
                    options: async () => {
                        return { marker: "do" };
                    },
                })
                .build();

            await expect(app.getAuth({})).resolves.toBeNull();
            expect(trace.calls).toStrictEqual([]);
        });

        it("rejects getAuth when the options callback rejects, and a later call retries", async () => {
            expect.assertions(2);

            const { defineApp } = await load(source, true);
            let attempts = 0;
            const app = defineApp()
                .shard(() => namespace)
                .auth(
                    declare({
                        options: async () => {
                            attempts += 1;

                            if (attempts === 1) {
                                throw new Error("options failed");
                            }

                            return { marker: "retry" };
                        },
                    }),
                )
                .build();

            await expect(app.getAuth({})).rejects.toThrow("options failed");
            await expect(app.getAuth({})).resolves.toMatchObject({ options: { marker: "retry" } });
        });
    });
});
