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
 * Which party creates the auth tables is decided inside the emitted `initAuth`. The text assertions pin what is emitted
 * for which app; the rest bundle the emitted `app.ts` with recording stubs (the way wrangler bundles a Worker) and
 * run it, so the order of provisioning, data steps and instance construction is observed rather than read.
 */

interface Trace {
    calls: string[];
    ownership: { kind: "migrator" | "mixed" | "schema"; undeclared?: string[] };
}

const scratch = mkdtempSync(join(tmpdir(), "lunora-emit-app-auth-ownership-"));

// eslint-disable-next-line no-secrets/no-secrets -- an export name, not a credential
const HANDLE_DISCOVERY = "handleAuthDiscoveryRequest";

const FIXED_STUBS: Record<string, string> = {
    "./authModule.js": `
        const trace = () => globalThis.lunoraAuthTrace;
        export const authTableOwnership = () => trace().ownership;
        export const createSchemaOwnedAuth = async (binding, options, settings) => {
            trace().calls.push("schema-owned:" + JSON.stringify(settings.backfills ?? null) + ":" + options.marker);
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
        export const effectiveCookieCache = () => ({});
        export const ${HANDLE_DISCOVERY} = async () => undefined;
        export const handleAuthRequest = async () => undefined;
        export const resolveSessionIdentity = async () => null;
    `,
    "@lunora/auth/migrate": `
        export const createMigrationAuth = (options) => { globalThis.lunoraAuthTrace.calls.push("migration-auth"); return { options }; };
        export const ensureMigrated = async (auth, backfills) => { globalThis.lunoraAuthTrace.calls.push("ensureMigrated:" + JSON.stringify(backfills ?? null)); };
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
                ? `export const ${name} = async (scope, exec, schema) => { globalThis.lunoraAuthTrace.calls.push("provision"); };`
                : `export const ${name} = () => {};`,
        )
        .join("\n");
    const runtimeStub = `
        ${namesImportedFrom(source, "@lunora/runtime")
            .filter((name) => !["createWorker", "memoizeIdentity", "resolveLogArchiveFromEnv"].includes(name))
            .map((name) => `export const ${name} = () => {};`)
            .join("\n")}
        export const createWorker = (options) => ({ fetch: async () => new Response("ok"), scheduled: async () => {}, serverQuery: async () => new Response("ok") });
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

const load = async (source: string, ownership?: Trace["ownership"]): Promise<{ defineApp: () => any; trace: Trace }> => {
    const trace: Trace = { calls: [], ownership: ownership ?? { kind: "migrator" } };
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
            expect.assertions(6);

            const withGlobal = emitApp({ ...baseOptions, hasAuth: true, hasGlobal: true });
            const withoutGlobal = emitApp({ ...baseOptions, hasAuth: true });

            expect(withGlobal).toContain("authTableOwnership(resolvedOptions, schema)");
            expect(withGlobal).toContain("createSchemaOwnedAuth(binding, resolvedOptions");
            expect(withGlobal).toContain(PROVISION_ONCE);
            expect(withoutGlobal).not.toContain("authTableOwnership");
            expect(withoutGlobal).not.toContain("createSchemaOwnedAuth");
            expect(withoutGlobal).not.toContain(PROVISION_ONCE);
        });

        it("keeps `@lunora/auth/migrate` behind a dynamic import in the schema-capable output too", () => {
            expect.assertions(2);

            const output = emitApp({ ...baseOptions, hasAuth: true, hasGlobal: true });

            expect(output).toContain('await import("@lunora/auth/migrate")');
            expect(output).not.toContain('from "@lunora/auth/migrate"');
        });

        it("awaits the declaration's options once and builds every instance from that object", () => {
            expect.assertions(4);

            const output = emitApp({ ...baseOptions, hasAuth: true });

            expect(output).toContain("options: (env: Env) => LunoraAuthOptions | Promise<LunoraAuthOptions>;");
            expect(output.match(/this\.authDeclaration\.options\(env\)/gu)).toHaveLength(1);
            expect(output).toContain("const resolvedOptions = await this.authDeclaration.options(env);");
            expect(output).toContain("backfills?: { canonicalEmail?: boolean; invitationEmail?: boolean };");
        });

        it("exports the ownership helpers from the auth module only for a .global() app", () => {
            expect.assertions(4);

            expect(emitAuthModule(true, true)).toContain("authTableOwnership");
            expect(emitAuthModule(true, true)).toContain("createSchemaOwnedAuth");
            expect(emitAuthModule(true)).not.toContain("createSchemaOwnedAuth");
            expect(emitAuthModule(false, true)).toBe("");
        });

        it("emits getAuth on the composed app only with .auth()", () => {
            expect.assertions(3);

            const withAuth = emitApp({ ...baseOptions, hasAuth: true });

            expect(withAuth).toContain("getAuth: (env: unknown) => Promise<LunoraAuth | null>;");
            expect(withAuth).toContain("getAuth: async (env: unknown): Promise<LunoraAuth | null> => {");
            expect(emitApp(baseOptions)).not.toContain("Promise<LunoraAuth | null>");
        });

        it("leaves an app without auth free of every auth-ownership artifact", () => {
            expect.assertions(1);

            const output = emitApp({ ...baseOptions, hasGlobal: true });

            expect(output).not.toMatch(/authTableOwnership|createSchemaOwnedAuth|runD1GlobalTableMigrationsOnce|authOptions|resolvedOptions/u);
        });
    });

    describe("emitted code, run", () => {
        const source = emitApp({ ...baseOptions, hasAuth: true, hasGlobal: true });
        const declare = (overrides: Record<string, unknown> = {}) => {
            return {
                d1: () => {
                    return {};
                },
                options: async () => {
                    return { marker: "async" };
                },
                ...overrides,
            };
        };

        it("provisions from the schema, runs no migrator and serves the instance through getAuth when every auth table is declared", async () => {
            expect.assertions(4);

            const { defineApp, trace } = await load(source, { kind: "schema" });
            const app = defineApp()
                .shard(() => namespace)
                .auth(declare({ backfills: { canonicalEmail: false } }))
                .build();
            const auth = await app.getAuth({});

            expect(auth).toMatchObject({ instance: "schema", options: { marker: "async" } });
            expect(trace.calls).toStrictEqual(['schema-owned:{"canonicalEmail":false}:async', "provision"]);
            expect(trace.calls).not.toContain("ensureMigrated:null");
            await expect(app.getAuth({})).resolves.toBe(auth);
        });

        it("runs a first cron event through the same single-flighted init, so the schema provisions before anything else", async () => {
            expect.assertions(2);

            const { defineApp, trace } = await load(source, { kind: "schema" });
            const app = defineApp()
                .shard(() => namespace)
                .auth(declare())
                .build();

            await app.scheduled({ cron: "* * * * *", scheduledTime: 0 }, {}, context);

            expect(trace.calls[0]).toMatch(/^schema-owned/u);
            expect(trace.calls.some((call) => call.startsWith("ensureMigrated") || call === "createAuth")).toBe(false);
        });

        it("runs the migrator path unchanged when the schema declares no auth table", async () => {
            expect.assertions(3);

            const { defineApp, trace } = await load(source, { kind: "migrator" });
            const app = defineApp()
                .shard(() => namespace)
                .auth(declare({ backfills: { invitationEmail: false } }))
                .build();
            const auth = await app.getAuth({});

            expect(auth).toMatchObject({ instance: "migrator", options: { marker: "async" } });
            // Constructed before the migration, assigned after it.
            expect(trace.calls).toStrictEqual(["createAuth", "migration-auth", 'ensureMigrated:{"invitationEmail":false}']);
            expect(trace.calls).not.toContain("provision");
        });

        it("runs the migrator and names the undeclared tables once when only some are declared", async () => {
            expect.assertions(3);

            const error = vi.spyOn(console, "error").mockImplementation(() => {});
            const { defineApp, trace } = await load(source, { kind: "mixed", undeclared: ["rateLimit"] });
            const app = defineApp()
                .shard(() => namespace)
                .auth(declare())
                .build();

            await app.getAuth({});
            await app.getAuth({});

            expect(trace.calls).toContain("ensureMigrated:null");
            expect(error).toHaveBeenCalledTimes(1);
            expect(String(error.mock.calls[0]?.[0])).toMatch(/authTables\(resolveAuthOptions\(options\)\).*Not declared: rateLimit/u);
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

            const { defineApp } = await load(source, { kind: "schema" });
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
