import type { ChildProcess } from "node:child_process";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { processStartedAt, readDevServerState, writeDevServerState } from "@lunora/config";
import type { ConfigEnv, Plugin, UserConfig, ViteDevServer } from "vite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import devStatePlugin from "../src/dev-state-plugin";
import type { ResolvedLunoraPluginOptions } from "../src/types";

/** When set, the next claim reports that other starts kept claiming the record. */
let contendNextClaim: true | undefined;

vi.mock(import("@lunora/config"), async (importOriginal) => {
    const actual = await importOriginal();

    return {
        ...actual,
        claimDevServerState: (...arguments_: Parameters<typeof actual.claimDevServerState>) => {
            if (contendNextClaim === true) {
                contendNextClaim = undefined;

                return { contended: true, ok: false };
            }

            return actual.claimDevServerState(...arguments_);
        },
    };
});

/** A controllable mock of the ViteDevServer subset the plugin touches. */
interface MockServer {
    close: () => void;
    /** How often the plugin closed the dev server itself. */
    closedByPlugin: () => number;
    errors: string[];
    listen: () => void;
    server: ViteDevServer;
    warnings: string[];
}

const createMockServer = (url = "http://localhost:5173/"): MockServer => {
    const listeners = new Map<string, (() => void)[]>();
    const warnings: string[] = [];
    const errors: string[] = [];
    let closedByPlugin = 0;

    const httpServer = {
        address: () => {
            return { address: "127.0.0.1", family: "IPv4", port: 5173 };
        },
        once: (event: string, callback: () => void) => {
            listeners.set(event, [...(listeners.get(event) ?? []), callback]);
        },
    };

    const server = {
        close: async () => {
            closedByPlugin += 1;
        },
        config: {
            mode: "development",
            root: process.cwd(),
            logger: {
                error: (message: string) => {
                    errors.push(message);
                },
                warn: (message: string) => {
                    warnings.push(message);
                },
            },
        },
        httpServer,
        printUrls: () => {},
        resolvedUrls: { local: [url], network: [] },
    } as unknown as ViteDevServer;

    return {
        close: () => {
            for (const callback of listeners.get("close") ?? []) {
                callback();
            }
        },
        closedByPlugin: () => closedByPlugin,
        errors,
        listen: () => {
            for (const callback of listeners.get("listening") ?? []) {
                callback();
            }
        },
        server,
        warnings,
    };
};

/** Run the plugin's config hook, as Vite does while it resolves the server's config. */
const resolveConfig = (plugin: Plugin, server: ViteDevServer): void => {
    // The plugin's `config` is a plain, synchronous function.
    const configHook = plugin.config as ((config: UserConfig, environment: ConfigEnv) => void) | undefined;

    configHook?.call(plugin as never, { root: server.config.root }, { command: "serve", mode: server.config.mode });
};

/** Run the plugin's configureServer + its returned post hook against the mock. */
const configureServer = (plugin: Plugin, server: ViteDevServer): void => {
    const hook = plugin.configureServer;
    const fn = typeof hook === "function" ? hook : hook?.handler;
    const post = fn?.call(plugin as never, server) as (() => void) | undefined;

    post?.();
};

/** Resolve the config, then configure the server, as `vite dev` starts. */
const configure = (plugin: Plugin, server: ViteDevServer): void => {
    resolveConfig(plugin, server);
    configureServer(plugin, server);
};

const options = (root: string): ResolvedLunoraPluginOptions => ({ projectRoot: root }) as ResolvedLunoraPluginOptions;

describe("devStatePlugin", () => {
    // Stands in for another dev server. The runner's parent will not do: a record must carry its process's start time.
    let otherProcess: ChildProcess;
    let other: { pid: number; startedAt: string };

    beforeAll(async () => {
        const startedAt = new Date().toISOString();

        otherProcess = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
        await once(otherProcess, "spawn");

        if (otherProcess.pid === undefined) {
            throw new Error("the stand-in process did not start");
        }

        other = { pid: otherProcess.pid, startedAt };
    });

    let workdir: string;

    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-vite-dev-state-"));
        vi.stubEnv("LUNORA_DEV_DAEMON", "");
        vi.stubEnv("LUNORA_DEV_HANDOFF_PID", "");
        vi.stubEnv("LUNORA_DEV_LOG_FILE", "");
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        rmSync(workdir, { force: true, recursive: true });
    });

    afterAll(() => {
        otherProcess.kill("SIGKILL");
    });

    it("records the SQL bindings its worker reaches off this machine, and none when it cannot tell", () => {
        expect.assertions(2);

        const reporting = createMockServer();

        configure(
            devStatePlugin(options(workdir), () => {
                return { devVariablesDirectory: workdir, externalSql: ["DB (D1)"] };
            }),
            reporting.server,
        );
        reporting.server.printUrls();

        expect(readDevServerState(workdir)?.externalSql).toStrictEqual(["DB (D1)"]);

        reporting.close();

        const silent = createMockServer();

        configure(devStatePlugin(options(workdir)), silent.server);
        silent.server.printUrls();

        expect(readDevServerState(workdir)?.externalSql).toBeUndefined();

        silent.close();
    });

    it("records the SQL as unknown when the worker's config changed between startup and listening", () => {
        expect.assertions(1);

        const readings = [["DB (D1)"], []];
        const mock = createMockServer();

        configure(
            devStatePlugin(options(workdir), () => {
                return { devVariablesDirectory: workdir, externalSql: readings.shift() };
            }),
            mock.server,
        );
        mock.server.printUrls();

        expect(readDevServerState(workdir)?.externalSql).toBeUndefined();

        mock.close();
    });

    it("records the SQL as unknown when the worker's config was rewritten during startup, even back to the same bindings", () => {
        expect.assertions(1);

        const stamps = ["1", "2"];
        const mock = createMockServer();

        configure(
            devStatePlugin(options(workdir), () => {
                return { configStamp: stamps.shift(), devVariablesDirectory: workdir, externalSql: [] };
            }),
            mock.server,
        );
        mock.server.printUrls();

        expect(readDevServerState(workdir)?.externalSql).toBeUndefined();

        mock.close();
    });

    it("takes the startup reading before the Cloudflare plugin loads the config, so an edit before configureServer counts", () => {
        expect.assertions(1);

        let edited = false;
        const mock = createMockServer();
        const plugin = devStatePlugin(options(workdir), () => {
            return { devVariablesDirectory: workdir, externalSql: edited ? [] : ["DB (D1)"] };
        });

        resolveConfig(plugin, mock.server);
        // Remote when the Cloudflare plugin loaded it, local from configureServer on: the worker runs the remote binding.
        edited = true;
        configureServer(plugin, mock.server);
        mock.server.printUrls();

        expect(readDevServerState(workdir)?.externalSql).toBeUndefined();

        mock.close();
    });

    it("records where its worker loads its dev vars, under the environment the Vite mode selects", () => {
        expect.assertions(2);

        const nested = join(workdir, "config");
        const mock = createMockServer();

        // eslint-disable-next-line no-secrets/no-secrets -- a wrangler environment name, not a secret
        writeFileSync(join(workdir, ".env.staging"), "CLOUDFLARE_ENV=staging\n", "utf8");
        Object.assign(mock.server.config, { mode: "staging", root: workdir });
        configure(
            devStatePlugin(options(workdir), ({ environment }) => {
                return { devVariablesDirectory: nested, externalSql: environment === "staging" ? [] : undefined };
            }),
            mock.server,
        );
        mock.server.printUrls();

        expect(readDevServerState(workdir)?.devVariables).toStrictEqual({ directory: nested, environment: "staging" });
        expect(readDevServerState(workdir)?.externalSql).toStrictEqual([]);

        mock.close();
    });

    it("hands the worker reader Vite's root and the config the plugin's config-path variable names", () => {
        expect.assertions(1);

        const mock = createMockServer();
        const site = join(workdir, "site");
        const read = vi.fn<() => { devVariablesDirectory: string; externalSql: string[] }>(() => {
            return { devVariablesDirectory: site, externalSql: [] };
        });

        mkdirSync(site);
        // eslint-disable-next-line no-secrets/no-secrets -- a config file name in an environment variable, not a secret
        writeFileSync(join(site, ".env.staging"), "CLOUDFLARE_VITE_WRANGLER_CONFIG_PATH=wrangler.staging.jsonc\n", "utf8");
        Object.assign(mock.server.config, { mode: "staging", root: site });
        configure(devStatePlugin(options(workdir), read), mock.server);
        mock.server.printUrls();

        expect(read).toHaveBeenCalledWith({ environment: undefined, root: site, wranglerConfigPath: "wrangler.staging.jsonc" });

        mock.close();
    });

    it("only applies in serve mode", () => {
        expect.assertions(1);

        expect(devStatePlugin(options(workdir)).apply).toBe("serve");
    });

    it("records the resolved URL + pid via the printUrls wrap and clears on close", () => {
        expect.assertions(5);

        const mock = createMockServer();

        configure(devStatePlugin(options(workdir)), mock.server);

        // The record is written when Vite prints its banner (printUrls).
        mock.server.printUrls();

        const state = readDevServerState(workdir);

        expect(state?.mode).toBe("vite");
        expect(state?.pid).toBe(process.pid);
        // Trailing slash trimmed so consumers can append paths.
        expect(state?.url).toBe("http://localhost:5173");
        // The process's start, not the time of writing: Vite re-records itself on every in-process restart.
        expect(state?.startedAt).toBe(processStartedAt());

        mock.close();

        expect(readDevServerState(workdir)).toBeUndefined();
    });

    it("keeps the tunnel URL across a restart, which clears the record before the new server claims it", () => {
        expect.assertions(2);

        const tunnelUrl = "https://quiet-marble-otter.trycloudflare.com";
        const first = createMockServer();

        configure(devStatePlugin(options(workdir)), first.server);
        first.server.printUrls();
        // `lunora dev --tunnel` patches the URL into Vite's record.
        writeDevServerState(workdir, { ...readDevServerState(workdir)!, tunnelUrl });

        // `server.restart()`: a fresh plugin instance configures the new server,
        // then the old server closes, then the new one prints its URLs.
        const second = createMockServer();

        configure(devStatePlugin(options(workdir)), second.server);
        first.close();

        expect(readDevServerState(workdir)).toBeUndefined();

        second.server.printUrls();

        expect(readDevServerState(workdir)?.tunnelUrl).toBe(tunnelUrl);

        second.close();
    });

    it("records the daemon marker + log file from the detach env", () => {
        expect.assertions(2);

        vi.stubEnv("LUNORA_DEV_DAEMON", "1");
        vi.stubEnv("LUNORA_DEV_LOG_FILE", join(workdir, ".lunora", "dev.log"));

        const mock = createMockServer();

        configure(devStatePlugin(options(workdir)), mock.server);
        mock.server.printUrls();

        const state = readDevServerState(workdir);

        expect(state?.background).toBe(true);
        expect(state?.logFile).toBe(join(workdir, ".lunora", "dev.log"));
    });

    it("falls back to the listening event when printUrls never fires", async () => {
        expect.assertions(1);

        const mock = createMockServer();

        configure(devStatePlugin(options(workdir)), mock.server);
        mock.listen();

        // The listening fallback records on a macrotask hop.
        await new Promise((resolve) => {
            setTimeout(resolve, 5);
        });

        expect(readDevServerState(workdir)?.mode).toBe("vite");
    });

    it("never clobbers another live server's record", () => {
        expect.assertions(3);

        // A record owned by a different, live process.
        writeDevServerState(workdir, { mode: "cli", pid: other.pid, startedAt: other.startedAt, url: "http://localhost:8787" });

        const mock = createMockServer();

        configure(devStatePlugin(options(workdir)), mock.server);
        mock.server.printUrls();

        expect(readDevServerState(workdir)?.pid).toBe(other.pid);
        expect(mock.warnings.some((line) => line.includes("already recorded"))).toBe(true);

        // Close must not remove the other server's record either.
        mock.close();

        expect(readDevServerState(workdir)?.pid).toBe(other.pid);
    });

    it("middleware mode (no httpServer): buildEnd clears the record via the pending-close fallback", () => {
        expect.assertions(2);

        // `server.middlewareMode: true` forces `server.httpServer` to `null`, so
        // there is no "close" event to register against — the plugin falls back
        // to `pendingMiddlewareClears`, keyed by the "client" Environment and
        // fired from the `buildEnd` hook (see the map in dev-state-plugin.ts).
        const clientEnvironment = {};
        const server = {
            config: { logger: { warn: () => {} } },
            environments: { client: clientEnvironment },
            printUrls: () => {},
            resolvedUrls: { local: ["http://localhost:5173/"], network: [] },
        } as unknown as ViteDevServer;

        const plugin = devStatePlugin(options(workdir));

        configure(plugin, server);

        // Middleware mode has no httpServer "listening" event to fall back to —
        // the printUrls wrap is the only record trigger available here.
        server.printUrls();

        expect(readDevServerState(workdir)?.mode).toBe("vite");

        (plugin.buildEnd as (this: { environment: unknown }) => void).call({ environment: clientEnvironment });

        expect(readDevServerState(workdir)).toBeUndefined();
    });

    it("closes a background server it could not record, so the launcher sees the start fail", () => {
        expect.assertions(3);

        vi.stubEnv("LUNORA_DEV_DAEMON", "1");
        contendNextClaim = true;

        const mock = createMockServer();

        configure(devStatePlugin(options(workdir)), mock.server);
        mock.server.printUrls();

        expect(mock.errors.some((line) => line.includes("could not record this dev server"))).toBe(true);
        expect(mock.closedByPlugin()).toBe(1);
        expect(readDevServerState(workdir)).toBeUndefined();
    });

    it("supersedes the parent CLI's provisional record named via LUNORA_DEV_HANDOFF_PID", () => {
        expect.assertions(4);

        // The parent CLI (posed by a live stand-in process) claimed a
        // provisional record before spawning Vite and handed its PID down.
        writeDevServerState(workdir, { mode: "cli", pid: other.pid, startedAt: other.startedAt, url: "http://localhost:5173" });
        vi.stubEnv("LUNORA_DEV_HANDOFF_PID", String(other.pid));
        vi.stubEnv("LUNORA_DEV_LAUNCHER_PID", "4242");

        const mock = createMockServer();

        configure(devStatePlugin(options(workdir)), mock.server);
        mock.server.printUrls();

        // The provisional record is replaced with the authoritative one, which names its launcher.
        const state = readDevServerState(workdir);

        expect(state?.pid).toBe(process.pid);
        expect(state?.mode).toBe("vite");
        expect(state?.launcherPid).toBe(4242);
        expect(mock.warnings).toHaveLength(0);
    });
});
