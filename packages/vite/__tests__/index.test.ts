import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";

import type { Plugin } from "vite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { lunora, resolveOverlayOption, VERSION } from "../src/index";
import { lunoraSolutionFinder, lunoraSolutionFinders } from "../src/solution-finders";
import type { LunoraPluginOptions } from "../src/types";

const { startLocalHyperdrive } = vi.hoisted(() => {
    return { startLocalHyperdrive: vi.fn<typeof import("@lunora/config/cloudflare").startLocalHyperdrive>() };
});

vi.mock(import("@lunora/config/cloudflare"), async (importOriginal) => {
    const actual = await importOriginal();

    startLocalHyperdrive.mockImplementation(actual.startLocalHyperdrive);

    return { ...actual, startLocalHyperdrive };
});

let workdir: string;

const SCHEMA = `import { defineSchema, defineTable, v } from "@lunora/server";

export const schema = defineSchema({
    messages: defineTable({
        channelId: v.id("channels"),
        text: v.string(),
    }).shardBy("channelId"),
});
`;

/** The same schema plus a `.global()` table, which implies the D1 binding Lunora provisions itself. */
const SCHEMA_WITH_GLOBAL = `import { defineSchema, defineTable, v } from "@lunora/server";

export const schema = defineSchema({
    messages: defineTable({
        channelId: v.id("channels"),
        text: v.string(),
    }).shardBy("channelId"),

    users: defineTable({
        email: v.string(),
    }).global(),
});
`;

const VALID_WRANGLER = `{
    "name": "lunora-app",
    "compatibility_date": "2026-04-07",
    "compatibility_flags": ["web_socket_auto_reply_to_close"],
    "durable_objects": {
        "bindings": [{ "name": "SHARD", "class_name": "ShardDO" }]
    }
}
`;

describe("index", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-vite-index-"));
        mkdirSync(join(workdir, "lunora"), { recursive: true });
        writeFileSync(join(workdir, "lunora", "schema.ts"), SCHEMA, "utf8");
        writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
        rmSync(workdir, { force: true, recursive: true });
    });

    describe("lunora()", () => {
        it.each([
            [false, "", false],
            [true, "", true],
            [false, "1", true],
        ])("generates with codegen.lazyFunctions=%s in lunora.config and child environment=%s", (configured, environment, expected) => {
            expect.assertions(2);

            vi.stubEnv("LUNORA_LAZY_FUNCTIONS", environment);

            writeFileSync(join(workdir, "lunora.config.ts"), `export default { codegen: { lazyFunctions: ${String(configured)} } };\n`, "utf8");

            writeFileSync(
                join(workdir, "lunora", "messages.ts"),
                'import { query } from "@lunora/server";\nexport const list = query({ handler: async () => [] });\n',
                "utf8",
            );

            const plugin = lunora({ cloudflare: false, overlay: false, projectRoot: workdir, validateWrangler: false }).find(
                (entry) => entry.name === "lunora:codegen",
            );
            (plugin?.configResolved as (this: unknown, config: { root: string }) => void).call(undefined, { root: workdir });

            const functions = readFileSync(join(workdir, "lunora", "_generated", "functions.ts"), "utf8");

            expect(functions.includes("export const LUNORA_FUNCTION_MANIFEST")).toBe(expected);
            expect(functions.includes('import * as lunora_messages_0 from "../messages.js"')).toBe(!expected);
        });

        it("records the remote D1 binding of the temp config remote bindings inject, which the project's own declares local", async () => {
            expect.assertions(2);

            vi.stubEnv("LUNORA_REMOTE", "1");
            writeFileSync(
                join(workdir, "wrangler.jsonc"),
                JSON.stringify({ ...JSON.parse(VALID_WRANGLER), d1_databases: [{ binding: "DB", database_id: "db-id", database_name: "app" }] }),
                "utf8",
            );

            const plugins = lunora({ overlay: false, projectRoot: workdir, validateWrangler: false });
            const remote = plugins.find((plugin) => plugin.name === "lunora:remote-bindings");
            const devState = plugins.find((plugin) => plugin.name === "lunora:dev-state");

            (remote?.config as (this: unknown, config: object, env: object) => void).call(undefined, {}, { command: "serve", mode: "development" });
            (devState?.config as (this: unknown, config: object, env: object) => void).call(
                undefined,
                { root: workdir },
                { command: "serve", mode: "development" },
            );

            const server = {
                config: { logger: { error: () => {}, warn: () => {} }, mode: "development", root: workdir },
                httpServer: { address: () => undefined, once: () => {} },
                printUrls: () => {},
                resolvedUrls: { local: ["http://localhost:5173/"], network: [] },
            };
            const post = (devState?.configureServer as (this: unknown, server: object) => (() => void) | undefined).call(undefined, server);

            post?.();
            server.printUrls();

            try {
                const record = JSON.parse(readFileSync(join(workdir, ".lunora", "dev.json"), "utf8"));

                expect(record.externalSql).toStrictEqual(["DB (D1)"]);
                // The temp config is written beside the project's own, so the worker still reads the project's `.dev.vars`.
                expect(record.devVariables).toStrictEqual({ directory: workdir });
            } finally {
                (remote?.buildEnd as (this: unknown) => void).call(undefined);
            }
        });

        it("cannot tell the SQL bindings when a later plugin moved Vite's root after the Cloudflare plugin resolved its config", () => {
            expect.assertions(3);

            const recordFor = (cloudflareRoot: string): Record<string, unknown> => {
                rmSync(join(workdir, ".lunora"), { force: true, recursive: true });

                const plugins = lunora({ overlay: false, projectRoot: workdir, validateWrangler: false });
                const rootPlugin = plugins.find((plugin) => plugin.name === "lunora:cloudflare-root");
                const devState = plugins.find((plugin) => plugin.name === "lunora:dev-state");

                // Both read the config Vite started from: the dev-state plugin before the Cloudflare plugin, this one after it.
                (devState?.config as (this: unknown, config: object, env: object) => void).call(
                    undefined,
                    { root: cloudflareRoot },
                    { command: "serve", mode: "development" },
                );
                (rootPlugin?.config as (this: unknown, config: object) => void).call(undefined, { root: cloudflareRoot });

                const server = {
                    config: { logger: { error: () => {}, warn: () => {} }, mode: "development", root: workdir },
                    httpServer: { address: () => undefined, once: () => {} },
                    printUrls: () => {},
                    resolvedUrls: { local: ["http://localhost:5173/"], network: [] },
                };
                const post = (devState?.configureServer as (this: unknown, server: object) => (() => void) | undefined).call(undefined, server);

                post?.();
                server.printUrls();

                return JSON.parse(readFileSync(join(workdir, ".lunora", "dev.json"), "utf8"));
            };

            expect(recordFor(workdir).externalSql).toStrictEqual([]);
            expect(recordFor(join(workdir, "site")).externalSql).toBeUndefined();
            // A Windows root: `resolve` keeps its backslashes, while Vite's `config.root` has forward slashes.
            expect(recordFor(`${dirname(workdir)}\\${basename(workdir)}`).externalSql).toStrictEqual([]);
        });

        it("rejects wranglerConfigPath unless the project brings its own Cloudflare plugin", () => {
            expect.assertions(3);

            expect(() => lunora({ overlay: false, projectRoot: workdir, validateWrangler: false, wranglerConfigPath: "wrangler.custom.jsonc" })).toThrow(
                "pass `cloudflare: { configPath }`",
            );
            // An empty path names no config.
            expect(() => lunora({ overlay: false, projectRoot: workdir, validateWrangler: false, wranglerConfigPath: "" })).not.toThrow();
            expect(() =>
                lunora({ cloudflare: false, overlay: false, projectRoot: workdir, validateWrangler: false, wranglerConfigPath: "wrangler.custom.jsonc" }),
            ).not.toThrow();
        });

        it.each(["wrangler.toml", "./wrangler.toml/", "Wrangler.TOML"])(
            "rejects a TOML wranglerConfigPath (%s), which Lunora cannot read",
            (wranglerConfigPath) => {
                expect.assertions(1);

                expect(() => lunora({ cloudflare: false, overlay: false, projectRoot: workdir, validateWrangler: false, wranglerConfigPath })).toThrow(
                    "does not read wrangler.toml",
                );
            },
        );

        it("offers no remote copy of the default config to a project that runs its own wranglerConfigPath", () => {
            expect.assertions(3);

            vi.stubEnv("LUNORA_REMOTE", "1");
            writeFileSync(
                join(workdir, "wrangler.jsonc"),
                VALID_WRANGLER.replace('"durable_objects"', '"kv_namespaces": [{ "binding": "CACHE", "id": "abc" }],\n    "durable_objects"'),
                "utf8",
            );

            const info = vi.spyOn(console, "info").mockImplementation(() => {});
            const remote = (wranglerConfigPath?: string): Plugin | undefined =>
                lunora({ cloudflare: false, overlay: false, projectRoot: workdir, validateWrangler: false, wranglerConfigPath }).find(
                    (plugin) => plugin.name === "lunora:remote-bindings",
                );
            const serve = (plugin: Plugin | undefined): void => {
                const hook = plugin?.config;

                // eslint-disable-next-line @typescript-eslint/no-floating-promises -- the remote plugin's config hook is synchronous
                (typeof hook === "function" ? hook : hook?.handler)?.call({} as never, {} as never, { command: "serve", mode: "development" } as never);
                // Disposes the materialized temp config.
                (plugin?.buildEnd as (() => void) | undefined)?.();
            };
            const announced = (): boolean => info.mock.calls.some(([line]) => String(line).includes("are materialized at"));

            serve(remote());

            expect(announced()).toBe(true);

            info.mockClear();
            serve(remote("wrangler.local.jsonc"));

            expect(announced()).toBe(false);

            info.mockClear();
            // An empty path names no config, as for every other reader of it.
            serve(remote(""));

            expect(announced()).toBe(true);
        });

        it("starts local Hyperdrive from a relative wranglerConfigPath under Vite's root, as the Cloudflare plugin reads it", async () => {
            expect.assertions(1);

            startLocalHyperdrive.mockResolvedValueOnce(undefined);

            const plugins = lunora({
                cloudflare: false,
                overlay: false,
                projectRoot: workdir,
                validateWrangler: false,
                wranglerConfigPath: "wrangler.local.jsonc",
            });

            const runConfig = async (name: string): Promise<void> => {
                const hook = plugins.find((plugin) => plugin.name === name)?.config;

                await (typeof hook === "function" ? hook : hook?.handler)?.call({} as never, { root: join(workdir, "app") }, {
                    command: "serve",
                    mode: "development",
                } as never);
            };

            await runConfig("lunora:local-hyperdrive");

            expect(startLocalHyperdrive).toHaveBeenCalledWith(expect.objectContaining({ wranglerConfigPath: join(workdir, "app", "wrangler.local.jsonc") }));
        });

        it("marks the dev-vars file beside a relative wranglerConfigPath under the root Vite resolved, not the configured one", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, ".dev.vars"), "AUTH_SECRET=\n", "utf8");
            mkdirSync(join(workdir, "app"));
            writeFileSync(join(workdir, "app", "wrangler.custom.jsonc"), '{ "name": "app" }\n', "utf8");
            writeFileSync(join(workdir, "app", ".dev.vars"), "AUTH_SECRET=\n", "utf8");
            vi.spyOn(console, "info").mockImplementation(() => {});
            vi.spyOn(console, "warn").mockImplementation(() => {});

            const plugins = lunora({
                cloudflare: false,
                overlay: false,
                projectRoot: workdir,
                validateWrangler: false,
                wranglerConfigPath: "wrangler.custom.jsonc",
            });

            const devVariables = plugins.find((plugin) => plugin.name === "lunora:dev-vars");
            const configHook = devVariables?.config;

            // No `root` in the user config: a later plugin's `config` hook moves it to `app`.
            await (typeof configHook === "function" ? configHook : configHook?.handler)?.call({} as never, {}, {
                command: "serve",
                mode: "development",
            } as never);

            const resolvedHook = devVariables?.configResolved;

            await (typeof resolvedHook === "function" ? resolvedHook : resolvedHook?.handler)?.call({} as never, { root: join(workdir, "app") } as never);

            expect(readFileSync(join(workdir, "app", ".dev.vars"), "utf8")).toMatch(/WORKER_ENV="development"/u);
            expect(readFileSync(join(workdir, ".dev.vars"), "utf8")).not.toContain("WORKER_ENV");
        });

        it("starts the local Hyperdrive database for a project that brings its own Cloudflare plugin too", () => {
            expect.assertions(2);

            const bringYourOwn = lunora({ cloudflare: false, overlay: false, projectRoot: workdir, validateWrangler: false }).map((plugin) => plugin.name);
            const lunorasOwn = lunora({ overlay: false, projectRoot: workdir, validateWrangler: false }).map((plugin) => plugin.name);

            expect(bringYourOwn.filter((name) => name === "lunora:local-hyperdrive")).toHaveLength(1);
            expect(lunorasOwn.filter((name) => name === "lunora:local-hyperdrive")).toHaveLength(1);
        });

        it("returns an array of plugins including the lunora internals and cloudflare", async () => {
            expect.hasAssertions();

            const plugins = lunora({ overlay: false, projectRoot: workdir, validateWrangler: true });

            expect(Array.isArray(plugins)).toBe(true);

            const names = plugins.map((plugin) => plugin.name);

            expect(names).toContain("lunora:codegen");
            expect(names).toContain("lunora:wrangler-validator");
            // The cloudflare plugin contributes at least one plugin to the array.
            expect(names.some((name) => name.includes("cloudflare"))).toBe(true);
        });

        it("excludes the cloudflare plugin when cloudflare is false", async () => {
            expect.hasAssertions();

            const plugins = lunora({ cloudflare: false, overlay: false, projectRoot: workdir, validateWrangler: false });

            const names = plugins.map((plugin) => plugin.name);

            expect(names).toContain("lunora:codegen");
            expect(names.some((name) => name.includes("cloudflare"))).toBe(false);
        });

        it("keeps the host-independent dev plugins on the BYO path", async () => {
            expect.hasAssertions();

            // `cloudflare: false` says only that the PROJECT adds the Cloudflare
            // plugin (the shipped vinext default) — it still runs a dev worker and
            // its containers. Gating these on the option left that path with no
            // container logs at all.
            const plugins = lunora({ cloudflare: false, overlay: false, projectRoot: workdir, validateWrangler: false });

            expect(plugins.map((plugin) => plugin.name)).toContain("lunora:container-logs");
        });

        it("excludes the wrangler validator when validateWrangler is false", async () => {
            expect.hasAssertions();

            const plugins = lunora({ cloudflare: false, overlay: false, projectRoot: workdir, validateWrangler: false });

            const names = plugins.map((plugin) => plugin.name);

            expect(names).not.toContain("lunora:wrangler-validator");
        });

        it("provisions the bindings the schema implies even when validateWrangler is false", async () => {
            expect.assertions(2);

            // Provisioning is not validation: `@cloudflare/vite-plugin` parses
            // `wrangler.jsonc` in its own `config` hook and builds the miniflare
            // worker from that parsed object, so a binding written later never
            // reaches the worker that boots. Registering the reconcile with the
            // validator meant `validateWrangler: false` — an option whose name
            // promises only that checks are skipped — brought back the exact
            // missing-`env.DB` boot this fixed.
            writeFileSync(join(workdir, "lunora", "schema.ts"), SCHEMA_WITH_GLOBAL, "utf8");

            const plugins = lunora({ cloudflare: false, overlay: false, projectRoot: workdir, validateWrangler: false });

            expect(plugins.map((plugin) => plugin.name)).toContain("lunora:bindings-provision");

            for (const plugin of plugins) {
                const hook = plugin.config;
                const run = typeof hook === "function" ? hook : hook?.handler;

                // eslint-disable-next-line no-await-in-loop -- Vite runs `config` hooks in registration order, one at a time
                await run?.call({} as never, {} as never, { command: "serve", mode: "development" } as never);
            }

            expect(readFileSync(join(workdir, "wrangler.jsonc"), "utf8")).toMatch(/d1_databases/u);
        });

        it("includes the overlay plugin when overlay is true", async () => {
            expect.assertions(1);

            const plugins = lunora({ cloudflare: false, overlay: true, projectRoot: workdir, validateWrangler: false });

            // Either the real overlay (whatever name it carries) or our no-op injector
            // should be present — but the array length must be strictly greater than the
            // codegen-only case.
            const minimal = lunora({ cloudflare: false, overlay: false, projectRoot: workdir, validateWrangler: false });

            expect(plugins.length).toBeGreaterThan(minimal.length);
        });

        it("leaves out the overlay docs bridge when the overlay's client forwarding is off", () => {
            expect.assertions(4);

            vi.spyOn(console, "warn").mockImplementation(() => undefined);

            const hasBridge = (overlay: LunoraPluginOptions["overlay"]): boolean =>
                lunora({ cloudflare: false, overlay, projectRoot: workdir, validateWrangler: false }).some((plugin) => plugin.name === "lunora:overlay-docs");

            expect(hasBridge(true)).toBe(true);
            expect(hasBridge({ forwardConsole: false })).toBe(false);
            // The deprecated flag wins over forwardConsole, as it does inside the overlay.
            expect(hasBridge({ forwardConsole: true, logClientRuntimeError: false })).toBe(false);
            expect(hasBridge({ forwardConsole: false, logClientRuntimeError: true })).toBe(true);
        });
    });

    describe("vERSION", () => {
        it("reflects the real package.json version, not the old hardcoded 0.0.0", () => {
            expect.assertions(2);

            const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };

            expect(VERSION).not.toBe("0.0.0");
            expect(VERSION).toBe(manifest.version);
        });
    });

    describe("resolveOverlayOption", () => {
        const userFinder = { handle: async () => undefined, name: "user", priority: 100 };

        it("returns false when overlay is disabled", () => {
            expect.assertions(1);

            expect(resolveOverlayOption(false)).toBe(false);
        });

        it("injects Lunora's finders for the default (true/undefined) overlay", () => {
            expect.assertions(2);

            for (const overlay of [true, undefined] as const) {
                const resolved = resolveOverlayOption(overlay);

                expect(resolved === false ? [] : resolved.solutionFinders).toContain(lunoraSolutionFinder);
            }
        });

        it("prepends Lunora's finders before a user's, keeping both", () => {
            expect.assertions(3);

            const resolved = resolveOverlayOption({ solutionFinders: [userFinder] });
            const finders = resolved === false ? [] : (resolved.solutionFinders ?? []);

            expect(finders).toHaveLength(lunoraSolutionFinders.length + 1);
            // Lunora is first, so at an equal priority it wins the overlay's stable
            // sort — a user must use a strictly higher priority to outrank it.
            expect(finders[0]).toBe(lunoraSolutionFinder);
            expect(finders.at(-2)).toMatchObject({ name: "user", priority: 100 });
        });

        it("defaults forwardedConsoleMethods but lets a partial user object override it", () => {
            expect.assertions(2);

            const defaulted = resolveOverlayOption({ solutionFinders: [] });
            const overridden = resolveOverlayOption({ forwardedConsoleMethods: ["error"] });

            expect(defaulted === false ? undefined : defaulted.forwardedConsoleMethods).toStrictEqual(["error", "warn"]);
            expect(overridden === false ? undefined : overridden.forwardedConsoleMethods).toStrictEqual(["error"]);
        });

        it("keeps the default when the user explicitly passes an undefined forwardedConsoleMethods", () => {
            expect.assertions(1);

            // An explicit `undefined` must not erase the default via the spread.
            const resolved = resolveOverlayOption({ forwardedConsoleMethods: undefined });

            expect(resolved === false ? undefined : resolved.forwardedConsoleMethods).toStrictEqual(["error", "warn"]);
        });
    });
});
