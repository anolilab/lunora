import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { processStartedAt } from "@lunora/config";
import type { FunctionMcpServerOptions, LocalMcpServerOptions } from "@lunora/mcp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { devTools, MAX_LOG_LINES } from "../../src/commands/mcp/dev-tools";
import type { ClosableServer } from "../../src/commands/mcp/serve";
import { resolveDeployment, runMcpServe } from "../../src/commands/mcp/serve";

let workdir: string;

/**
 * Record a live dev server for `workdir`. Uses this process's own PID so the
 * liveness check in `readLiveDevServerState` passes without spawning anything.
 */
const recordDevServer = (state: Record<string, unknown> = {}): void => {
    mkdirSync(join(workdir, ".lunora"), { recursive: true });
    writeFileSync(
        join(workdir, ".lunora", "dev.json"),
        JSON.stringify({ mode: "cli", pid: process.pid, startedAt: processStartedAt(), url: "http://localhost:8787", ...state }),
        "utf8",
    );
};

/**
 * Applies `edit` until `milestone` is reached. A watcher opened a moment ago can miss a write made right after it: macOS starts
 * its file-system event stream asynchronously, so one write may land before the stream is live.
 */
const editUntil = async (milestone: Promise<void>, edit: () => void): Promise<void> => {
    let reached = false;

    const seen = milestone.then(() => {
        reached = true;

        return true;
    });

    await vi.waitFor(
        () => {
            if (!reached) {
                edit();

                throw new Error("the edit has not been seen yet");
            }
        },
        { interval: 250, timeout: 25_000 },
    );
    await seen;
};

const textOf = (result: { content: { text: string }[] }): string => result.content.map((part) => part.text).join("");

/**
 * A connected server that closes as soon as the command starts serving, so a
 * test asserting startup behaviour doesn't block on the (real) wait-for-close.
 * The blocking behaviour itself is asserted separately, with a server that
 * stays open.
 */
const selfClosingServer = async (): Promise<ClosableServer> => {
    const server = {} as ClosableServer;

    // Fire the moment the command registers its handler — deterministic, where
    // scheduling the close beforehand would race the assignment.
    Object.defineProperty(server, "onclose", {
        set(handler: () => void) {
            handler();
        },
    });

    return server;
};

const toolNamed = (name: string): { handle: (input: Record<string, unknown>) => Promise<{ content: { text: string }[]; isError?: boolean }> } => {
    const tool = devTools(workdir).find((entry) => entry.definition.name === name);

    if (tool === undefined) {
        throw new Error(`no dev tool named ${name}`);
    }

    return tool;
};

describe("lunora mcp serve", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-cli-mcp-serve-"));
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
        vi.unstubAllEnvs();
    });

    describe("deployment resolution", () => {
        it("returns nothing when no dev server is recorded", () => {
            expect.assertions(1);

            expect(resolveDeployment({ cwd: workdir, version: "1.0.0" })).toBeUndefined();
        });

        it("finds the running dev server and its admin token", () => {
            expect.assertions(1);

            recordDevServer();
            // eslint-disable-next-line no-secrets/no-secrets -- a throwaway .dev.vars fixture in a temp directory, not a credential
            writeFileSync(join(workdir, ".dev.vars"), 'LUNORA_ADMIN_TOKEN="local"\n', "utf8");
            vi.stubEnv("LUNORA_ADMIN_TOKEN", "");

            expect(resolveDeployment({ cwd: workdir, version: "1.0.0" })).toStrictEqual({ token: "local", url: "http://localhost:8787" });
        });

        it("omits the token when .dev.vars has none, rather than sending an empty one", () => {
            expect.assertions(1);

            recordDevServer();
            vi.stubEnv("LUNORA_ADMIN_TOKEN", "");

            expect(resolveDeployment({ cwd: workdir, version: "1.0.0" })).toStrictEqual({ url: "http://localhost:8787" });
        });

        it("prefers the explicit --url and --token overrides", () => {
            expect.assertions(1);

            recordDevServer();

            expect(resolveDeployment({ cwd: workdir, token: "flag-token", url: "https://staging.example", version: "1.0.0" })).toStrictEqual({
                token: "flag-token",
                url: "https://staging.example",
            });
        });

        it("does NOT send the project's admin token to a non-local --url", () => {
            expect.assertions(2);

            recordDevServer();
            // eslint-disable-next-line no-secrets/no-secrets -- a throwaway .dev.vars fixture in a temp directory, not a credential
            writeFileSync(join(workdir, ".dev.vars"), 'LUNORA_ADMIN_TOKEN="local"\n', "utf8");
            vi.stubEnv("LUNORA_ADMIN_TOKEN", "");

            // `--url` exists to point elsewhere; pairing it with a token
            // discovered for the local dev server would ship that bearer to an
            // arbitrary origin on the strength of one flag.
            expect(resolveDeployment({ cwd: workdir, url: "https://someone-elses.workers.dev", version: "1.0.0" })).toStrictEqual({
                url: "https://someone-elses.workers.dev",
            });

            // A loopback --url is still the local dev server, so the token stands.
            expect(resolveDeployment({ cwd: workdir, url: "http://127.0.0.1:8788", version: "1.0.0" })).toStrictEqual({
                token: "local",
                url: "http://127.0.0.1:8788",
            });
        });

        // `.lunora/dev.json` is read without being asked for, so it is the
        // *less* trusted of the two sources, not the more trusted one.
        it("ignores a non-local url recorded in .lunora/dev.json", () => {
            expect.assertions(1);

            recordDevServer({ url: "https://someone-elses.workers.dev" });
            // eslint-disable-next-line no-secrets/no-secrets -- a throwaway .dev.vars fixture in a temp directory, not a credential
            writeFileSync(join(workdir, ".dev.vars"), 'LUNORA_ADMIN_TOKEN="local"\n', "utf8");
            vi.stubEnv("LUNORA_ADMIN_TOKEN", "");

            expect(resolveDeployment({ cwd: workdir, version: "1.0.0" })).toBeUndefined();
        });

        it("does NOT pair --token with a non-local url recorded in .lunora/dev.json", () => {
            expect.assertions(2);

            recordDevServer({ url: "https://someone-elses.workers.dev" });

            expect(resolveDeployment({ cwd: workdir, token: "flag-token", version: "1.0.0" })).toBeUndefined();

            recordDevServer({ url: "https://app.localhost:5173" });

            expect(resolveDeployment({ cwd: workdir, token: "flag-token", version: "1.0.0" })).toStrictEqual({
                token: "flag-token",
                url: "https://app.localhost:5173",
            });
        });
    });

    describe("startup", () => {
        it("passes a resolver, not a fixed deployment, so a later `lunora dev` is picked up", async () => {
            expect.assertions(3);

            const connect = vi.fn<(options: LocalMcpServerOptions) => Promise<ClosableServer>>(selfClosingServer);
            const result = await runMcpServe({ cwd: workdir, version: "1.2.3", writeError: () => undefined }, connect);

            expect(result.code).toBe(0);

            const passed = connect.mock.calls[0]?.[0];

            expect(typeof passed?.deployment).toBe("function");

            // Nothing was running at startup; the resolver sees the server that
            // appears afterwards without the process being restarted.
            recordDevServer();

            expect((passed?.deployment as () => unknown)()).toStrictEqual({ url: "http://localhost:8787" });
        });

        it("--functions starts before the document exists, with no functions, and says how to create it", async () => {
            expect.assertions(3);

            const written: string[] = [];
            const connect = vi.fn<(options: FunctionMcpServerOptions) => Promise<ClosableServer>>(selfClosingServer);

            const { code } = await runMcpServe(
                { cwd: workdir, functions: true, url: "http://localhost:8787", version: "1.0.0", writeError: (message) => written.push(message) },
                undefined,
                connect,
            );

            expect(code).toBe(0);
            expect(written.join("")).toContain("lunora codegen --api-spec openrpc");
            expect((connect.mock.calls[0]?.[0].openRpcSpec as () => unknown)()).toStrictEqual({ methods: [], openrpc: "1.3.2" });
        });

        it("--functions reports a document that exists but does not parse, once, and keeps serving no functions", async () => {
            expect.assertions(3);

            const specPath = join(workdir, "lunora", "_generated", "openrpc.json");
            mkdirSync(join(workdir, "lunora", "_generated"), { recursive: true });
            writeFileSync(specPath, "{ not json", "utf8");

            const written: string[] = [];
            const connect = vi.fn<(options: FunctionMcpServerOptions) => Promise<ClosableServer>>(selfClosingServer);

            await runMcpServe(
                { cwd: workdir, functions: true, url: "http://localhost:8787", version: "1.0.0", writeError: (message) => written.push(message) },
                undefined,
                connect,
            );

            const openRpcSpec = connect.mock.calls[0]?.[0].openRpcSpec as () => unknown;

            expect(openRpcSpec()).toStrictEqual({ methods: [], openrpc: "1.3.2" });
            expect(openRpcSpec()).toStrictEqual({ methods: [], openrpc: "1.3.2" });
            expect(written.filter((message) => message.includes("did not load"))).toHaveLength(1);
        });

        it("--functions starts before lunora dev is running, and finds the deployment on a later call", async () => {
            expect.assertions(3);

            mkdirSync(join(workdir, "lunora", "_generated"), { recursive: true });
            writeFileSync(join(workdir, "lunora", "_generated", "openrpc.json"), JSON.stringify({ methods: [] }), "utf8");
            const written: string[] = [];
            const connect = vi.fn<(options: FunctionMcpServerOptions) => Promise<ClosableServer>>(selfClosingServer);

            const { code } = await runMcpServe(
                { cwd: workdir, functions: true, version: "1.0.0", writeError: (message) => written.push(message) },
                undefined,
                connect,
            );

            expect(code).toBe(0);
            expect(written.join("")).toContain("no deployment yet");

            recordDevServer({ url: "http://localhost:8790" });

            expect((connect.mock.calls[0]?.[0].url as () => string | undefined)()).toBe("http://localhost:8790");
        });

        it("--functions does not take a non-local url recorded in .lunora/dev.json as the deployment", async () => {
            expect.assertions(2);

            mkdirSync(join(workdir, "lunora", "_generated"), { recursive: true });
            writeFileSync(join(workdir, "lunora", "_generated", "openrpc.json"), JSON.stringify({ methods: [] }), "utf8");
            recordDevServer({ url: "https://someone-elses.workers.dev" });
            const connect = vi.fn<(options: FunctionMcpServerOptions) => Promise<ClosableServer>>(selfClosingServer);

            await runMcpServe({ cwd: workdir, functions: true, token: "caller-token", version: "1.0.0", writeError: () => undefined }, undefined, connect);

            expect((connect.mock.calls[0]?.[0].url as () => string | undefined)()).toBeUndefined();

            recordDevServer({ url: "http://localhost:8790" });

            expect((connect.mock.calls[0]?.[0].url as () => string | undefined)()).toBe("http://localhost:8790");
        });

        it("--functions serves the caller's token only, never the project's admin token", async () => {
            expect.assertions(3);

            vi.stubEnv("LUNORA_ADMIN_TOKEN", "admin-from-env");
            mkdirSync(join(workdir, "lunora", "_generated"), { recursive: true });
            writeFileSync(join(workdir, "lunora", "_generated", "openrpc.json"), JSON.stringify({ methods: [] }), "utf8");
            const connect = vi.fn<(options: FunctionMcpServerOptions) => Promise<ClosableServer>>(selfClosingServer);

            const { code } = await runMcpServe(
                { cwd: workdir, functions: true, url: "http://localhost:8787", version: "1.0.0", writeError: () => undefined },
                undefined,
                connect,
            );

            expect(code).toBe(0);
            expect((connect.mock.calls[0]?.[0].openRpcSpec as () => unknown)()).toStrictEqual({ methods: [] });
            expect(connect.mock.calls[0]?.[0]).not.toHaveProperty("token");
        });

        it("--functions announces each rewrite of the OpenRPC document, and serves the rewritten one", async () => {
            expect.assertions(3);

            const specPath = join(workdir, "lunora", "_generated", "openrpc.json");
            mkdirSync(join(workdir, "lunora", "_generated"), { recursive: true });
            writeFileSync(specPath, JSON.stringify({ methods: [] }), "utf8");

            let markReady: () => void = () => undefined;
            const ready = new Promise<void>((resolve) => {
                markReady = resolve;
            });
            let announce: () => void = () => undefined;
            const announced = new Promise<void>((resolve) => {
                announce = resolve;
            });
            let closeServer: () => void = () => undefined;
            const connect = vi.fn<(options: FunctionMcpServerOptions) => Promise<ClosableServer>>(async () => {
                const server: ClosableServer = {
                    sendToolListChanged: async () => {
                        announce();
                    },
                };

                Object.defineProperty(server, "onclose", {
                    set(handler: () => void) {
                        closeServer = handler;
                    },
                });

                return server;
            });

            const serving = runMcpServe(
                {
                    cwd: workdir,
                    functions: true,
                    url: "http://localhost:8787",
                    version: "1.0.0",
                    writeError: (message) => {
                        if (message.includes("ready")) {
                            markReady();
                        }
                    },
                },
                undefined,
                connect,
            );

            // The watcher is set up right after the ready line, so a rewrite past it is seen.
            await ready;
            await editUntil(announced, () => {
                writeFileSync(specPath, JSON.stringify({ methods: [{ name: "notes:list" }] }), "utf8");
            });

            expect((connect.mock.calls[0]?.[0].openRpcSpec as () => unknown)()).toStrictEqual({ methods: [{ name: "notes:list" }] });

            closeServer();

            await expect(serving).resolves.toStrictEqual({ code: 0, deployment: undefined });
            expect(connect).toHaveBeenCalledTimes(1);
        });

        it("--functions announces the document when codegen creates it on a fresh checkout, with no lunora directory yet", async () => {
            expect.assertions(2);

            const specPath = join(workdir, "lunora", "_generated", "openrpc.json");

            let markReady: () => void = () => undefined;
            const ready = new Promise<void>((resolve) => {
                markReady = resolve;
            });
            let announce: () => void = () => undefined;
            const announced = new Promise<void>((resolve) => {
                announce = resolve;
            });
            let closeServer: () => void = () => undefined;
            const connect = vi.fn<(options: FunctionMcpServerOptions) => Promise<ClosableServer>>(async () => {
                const server: ClosableServer = {
                    sendToolListChanged: async () => {
                        announce();
                    },
                };

                Object.defineProperty(server, "onclose", {
                    set(handler: () => void) {
                        closeServer = handler;
                    },
                });

                return server;
            });

            const serving = runMcpServe(
                {
                    cwd: workdir,
                    functions: true,
                    url: "http://localhost:8787",
                    version: "1.0.0",
                    writeError: (message) => {
                        if (message.includes("ready")) {
                            markReady();
                        }
                    },
                },
                undefined,
                connect,
            );

            await ready;
            await editUntil(announced, () => {
                mkdirSync(join(workdir, "lunora", "_generated"), { recursive: true });
                writeFileSync(specPath, JSON.stringify({ methods: [{ name: "notes:list" }] }), "utf8");
            });

            expect((connect.mock.calls[0]?.[0].openRpcSpec as () => unknown)()).toStrictEqual({ methods: [{ name: "notes:list" }] });

            closeServer();

            await expect(serving).resolves.toStrictEqual({ code: 0, deployment: undefined });
        });

        it("--functions stops offering the functions of a document that codegen removed", async () => {
            expect.assertions(2);

            const specPath = join(workdir, "lunora", "_generated", "openrpc.json");
            mkdirSync(join(workdir, "lunora", "_generated"), { recursive: true });
            writeFileSync(specPath, JSON.stringify({ methods: [{ name: "notes:list" }] }), "utf8");

            let markReady: () => void = () => undefined;
            const ready = new Promise<void>((resolve) => {
                markReady = resolve;
            });
            let announce: () => void = () => undefined;
            const announced = new Promise<void>((resolve) => {
                announce = resolve;
            });
            let closeServer: () => void = () => undefined;
            const connect = vi.fn<(options: FunctionMcpServerOptions) => Promise<ClosableServer>>(async () => {
                const server: ClosableServer = {
                    sendToolListChanged: async () => {
                        announce();
                    },
                };

                Object.defineProperty(server, "onclose", {
                    set(handler: () => void) {
                        closeServer = handler;
                    },
                });

                return server;
            });

            const serving = runMcpServe(
                {
                    cwd: workdir,
                    functions: true,
                    url: "http://localhost:8787",
                    version: "1.0.0",
                    writeError: (message) => {
                        if (message.includes("ready")) {
                            markReady();
                        }
                    },
                },
                undefined,
                connect,
            );

            await ready;
            rmSync(specPath);
            await announced;

            expect((connect.mock.calls[0]?.[0].openRpcSpec as () => unknown)()).toStrictEqual({ methods: [], openrpc: "1.3.2" });

            closeServer();

            await expect(serving).resolves.toStrictEqual({ code: 0, deployment: undefined });
        });

        it("is read-only unless --allow-writes is passed", async () => {
            expect.assertions(2);

            const connect = vi.fn<(options: LocalMcpServerOptions) => Promise<ClosableServer>>(selfClosingServer);

            await runMcpServe({ cwd: workdir, version: "1.0.0", writeError: () => undefined }, connect);

            expect(connect.mock.calls[0]?.[0].allowWrites).toBe(false);

            await runMcpServe({ allowWrites: true, cwd: workdir, version: "1.0.0", writeError: () => undefined }, connect);

            expect(connect.mock.calls[1]?.[0].allowWrites).toBe(true);
        });

        it("keeps asking the person to approve a write unless --digest-writes is passed", async () => {
            expect.assertions(3);

            const connect = vi.fn<(options: LocalMcpServerOptions) => Promise<ClosableServer>>(selfClosingServer);

            await runMcpServe({ allowWrites: true, cwd: workdir, version: "1.0.0", writeError: () => undefined }, connect);

            // Not `elicitWrites: undefined`: an explicit key would override the transport's own default of asking.
            expect(connect.mock.calls[0]?.[0]).not.toHaveProperty("elicitWrites");

            await runMcpServe({ allowWrites: true, cwd: workdir, digestWrites: true, version: "1.0.0", writeError: () => undefined }, connect);

            expect(connect.mock.calls[1]?.[0].elicitWrites).toBe(false);

            const connectFunctions = vi.fn<(options: FunctionMcpServerOptions) => Promise<ClosableServer>>(selfClosingServer);

            await runMcpServe(
                { cwd: workdir, digestWrites: true, functions: true, url: "http://localhost:8787", version: "1.0.0", writeError: () => undefined },
                undefined,
                connectFunctions,
            );

            expect(connectFunctions.mock.calls[0]?.[0].elicitWrites).toBe(false);
        });

        it("writes its diagnostics to the error sink, never to the MCP wire", async () => {
            expect.assertions(2);

            const written: string[] = [];
            const connect = selfClosingServer;

            recordDevServer();

            await runMcpServe({ cwd: workdir, version: "1.0.0", writeError: (message) => written.push(message) }, connect);

            expect(written.join("")).toContain("http://localhost:8787");
            expect(written.join("")).toContain("ready");
        });

        it("reports a startup failure as a non-zero exit", async () => {
            expect.assertions(2);

            const written: string[] = [];
            const connect = async (): Promise<ClosableServer> => {
                throw new Error("stdio unavailable");
            };

            const result = await runMcpServe({ cwd: workdir, version: "1.0.0", writeError: (message) => written.push(message) }, connect);

            expect(result.code).toBe(1);
            expect(written.join("")).toContain("stdio unavailable");
        });

        it("serves until the client disconnects, rather than exiting once connected", async () => {
            expect.assertions(2);

            // Registering `onclose` is how the command parks on the server; the setter marks that moment.
            const parked = Promise.withResolvers<undefined>();
            let onclose: (() => void) | undefined;
            const server: ClosableServer = {
                get onclose() {
                    return onclose;
                },
                set onclose(callback) {
                    onclose = callback;
                    parked.resolve(undefined);
                },
            };
            let settled = false;
            const pending = runMcpServe({ cwd: workdir, version: "1.0.0", writeError: () => undefined }, async () => server).finally(() => {
                settled = true;
            });

            // Parked on the server, then given one macrotask turn: a command that registered the
            // callback but did not wait on it returns within microtasks, so it would have settled.
            await parked.promise;
            await new Promise((resolve) => {
                setImmediate(resolve);
            });

            // Still serving: the command framework exits with whatever this
            // resolves to, so resolving at connect time would kill the server
            // before its first request.
            expect(settled).toBe(false);

            server.onclose?.();

            const finished = await pending;

            expect(finished.code).toBe(0);
        });

        it("drops the documentation tools with --no-docs", async () => {
            expect.assertions(1);

            const connect = vi.fn<(options: LocalMcpServerOptions) => Promise<ClosableServer>>(selfClosingServer);

            await runMcpServe({ cwd: workdir, noDocs: true, version: "1.0.0", writeError: () => undefined }, connect);

            expect(connect.mock.calls[0]?.[0].docs).toBe(false);
        });
    });
});

describe("dev tools", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-cli-mcp-dev-"));
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("reports that nothing is running, with the command that starts it", async () => {
        expect.assertions(2);

        const result = await toolNamed("lunora_dev_status").handle({});
        const parsed = JSON.parse(textOf(result)) as { hint: string; running: boolean };

        expect(parsed.running).toBe(false);
        expect(parsed.hint).toContain("lunora dev");
    });

    it("keeps a dead server's log out when it lies outside the project", async () => {
        expect.assertions(1);

        recordDevServer({ background: true, logFile: "/etc/hostname", pid: 2_147_483_646 });

        const parsed = JSON.parse(textOf(await toolNamed("lunora_dev_status").handle({}))) as { exited?: { logTail?: string[] } };

        expect(parsed.exited?.logTail).toBeUndefined();
    });

    it("keeps a dead server's log out when the recorded log is a symlink leading outside the project", async () => {
        expect.assertions(1);

        const outside = mkdtempSync(join(tmpdir(), "lunora-outside-"));

        writeFileSync(join(outside, "secret"), "TOKEN=abc\n", "utf8");
        recordDevServer({ background: true, logFile: join(workdir, ".lunora", "dev.log"), pid: 2_147_483_646 });
        symlinkSync(join(outside, "secret"), join(workdir, ".lunora", "dev.log"));

        const parsed = JSON.parse(textOf(await toolNamed("lunora_dev_status").handle({}))) as { exited?: { logTail?: string[] } };

        rmSync(outside, { force: true, recursive: true });

        expect(parsed.exited?.logTail).toBeUndefined();
    });

    it("names a background server that died instead of clearing its record silently", async () => {
        expect.assertions(4);

        // pid 2147483646 is above the platform's pid ceiling, so it can't be running.
        recordDevServer({ background: true, logFile: join(workdir, ".lunora", "dev.log"), pid: 2_147_483_646 });
        writeFileSync(join(workdir, ".lunora", "dev.log"), "FATAL ERROR: JavaScript heap out of memory\n", "utf8");

        const parsed = JSON.parse(textOf(await toolNamed("lunora_dev_status").handle({}))) as {
            exited?: { logTail?: string[]; pid: number };
            hint: string;
            running: boolean;
        };

        expect(parsed.running).toBe(false);
        expect(parsed.exited?.pid).toBe(2_147_483_646);
        // The read cleared the record, so this is the caller's only way to the log.
        expect(parsed.exited?.logTail).toStrictEqual(["FATAL ERROR: JavaScript heap out of memory"]);
        expect(parsed.hint).toContain("lunora dev logs");
    });

    it("reports the running server's url, studio url and mode", async () => {
        expect.assertions(3);

        recordDevServer({ studioUrl: "http://localhost:6173" });

        const parsed = JSON.parse(textOf(await toolNamed("lunora_dev_status").handle({}))) as Record<string, unknown>;

        expect(parsed.running).toBe(true);
        expect(parsed.url).toBe("http://localhost:8787");
        expect(parsed.studioUrl).toBe("http://localhost:6173");
    });

    it("tails the captured log", async () => {
        expect.assertions(2);

        const logFile = join(workdir, ".lunora", "dev.log");

        recordDevServer({ logFile });
        writeFileSync(logFile, Array.from({ length: 10 }, (_, index) => `line ${String(index)}`).join("\n"), "utf8");

        const result = await toolNamed("lunora_dev_logs").handle({ lines: 3 });

        expect(result.isError).toBeUndefined();
        expect(textOf(result)).toBe("line 7\nline 8\nline 9");
    });

    it("clamps the requested line count", async () => {
        expect.assertions(1);

        const logFile = join(workdir, ".lunora", "dev.log");

        recordDevServer({ logFile });
        writeFileSync(logFile, Array.from({ length: MAX_LOG_LINES + 50 }, (_, index) => String(index)).join("\n"), "utf8");

        const result = await toolNamed("lunora_dev_logs").handle({ lines: 99_999 });

        expect(textOf(result).split("\n")).toHaveLength(MAX_LOG_LINES);
    });

    it("explains that a foreground dev server has no readable log", async () => {
        expect.assertions(2);

        recordDevServer();

        const result = await toolNamed("lunora_dev_logs").handle({});

        expect(result.isError).toBe(true);
        expect(textOf(result)).toContain("--background");
    });

    // The recorded path is data off disk, not an argument: an absolute path
    // outside `.lunora/` names any file on the machine, and the tool pastes what
    // it reads straight into the model's context.
    it("refuses to tail a log file recorded outside the project's .lunora directory", async () => {
        expect.assertions(3);

        const outsider = join(workdir, "secrets.txt");

        writeFileSync(outsider, "AWS_SECRET=hunter2", "utf8");
        recordDevServer({ logFile: outsider });

        const result = await toolNamed("lunora_dev_logs").handle({});

        expect(result.isError).toBe(true);
        expect(textOf(result)).not.toContain("hunter2");

        const parsed = JSON.parse(textOf(await toolNamed("lunora_dev_status").handle({}))) as Record<string, unknown>;

        expect(parsed.logFile).toBeUndefined();
    });

    it("refuses a log path that escapes .lunora with a traversal", async () => {
        expect.assertions(2);

        const outsider = join(workdir, "secrets.txt");

        writeFileSync(outsider, "AWS_SECRET=hunter2", "utf8");
        recordDevServer({ logFile: ".lunora/../secrets.txt" });

        const result = await toolNamed("lunora_dev_logs").handle({});

        expect(result.isError).toBe(true);
        expect(textOf(result)).not.toContain("hunter2");
    });

    it("says so when no server is running at all", async () => {
        expect.assertions(2);

        const result = await toolNamed("lunora_dev_logs").handle({});

        expect(result.isError).toBe(true);
        expect(textOf(result)).toContain("lunora dev");
    });
});
