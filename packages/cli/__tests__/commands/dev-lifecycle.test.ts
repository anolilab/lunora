import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
    claimDevServerState,
    clearDevServerState,
    DEV_LOG_FILE,
    processStartedAt,
    readDevServerState,
    readLiveDevServerState,
    writeDevServerState,
} from "@lunora/config";
import { CLOUDFLARE_CLI_CONFIG_WARNING_ENV } from "@lunora/config/cloudflare";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { answerExistingServer } from "../../src/commands/dev/existing-server";
import type { DevOptions } from "../../src/commands/dev/index";
import { runDevBackground, runDevLogs, runDevStatus, startBackground } from "../../src/commands/dev/lifecycle";
import runDevStop from "../../src/commands/dev/stop";
import { devHeapNodeOptions } from "../../src/util/dev-heap";
import { EXIT_CODE } from "../../src/util/exit-code";
import type { Logger } from "../../src/util/logger";
import type { OtherProcess } from "../helpers/live-process";
import { startOtherProcess } from "../helpers/live-process";

interface RecordingLogger {
    lines: { level: string; message: string }[];
    logger: Logger;
}

const recordingLogger = (): RecordingLogger => {
    const lines: { level: string; message: string }[] = [];
    const push = (level: string) => (message: string) => lines.push({ level, message });

    return {
        lines,
        logger: { error: push("error"), info: push("info"), success: push("success"), warn: push("warn") },
    };
};

let workdir: string;

describe("lunora dev lifecycle", () => {
    /** Stands in for another dev server already holding the project. */
    let other: OtherProcess;

    beforeAll(async () => {
        other = await startOtherProcess();
    });

    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-cli-dev-lifecycle-"));
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
        rmSync(workdir, { force: true, recursive: true });
    });

    afterAll(() => {
        other.stop();
    });

    describe("runDevStop", () => {
        it("is idempotent: stopping with nothing running succeeds silently", async () => {
            expect.assertions(2);

            const { lines, logger } = recordingLogger();

            const result = await runDevStop({ cwd: workdir, json: false, logger });

            expect(result.code).toBe(0);
            expect(lines.some((line) => line.message.includes("No dev server running"))).toBe(true);
        });

        it("reports a dead background server it finds instead of only saying nothing runs", async () => {
            expect.assertions(3);

            mkdirSync(join(workdir, ".lunora"), { recursive: true });
            writeFileSync(join(workdir, DEV_LOG_FILE), "FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory\n", "utf8");
            writeDevServerState(workdir, { background: true, mode: "cli", pid: 2_147_483_646, startedAt: processStartedAt(), url: "http://localhost:8788" });

            const { lines, logger } = recordingLogger();

            await runDevStop({ cwd: workdir, json: false, logger });

            expect(lines.some((line) => line.level === "warn" && line.message.includes("(pid 2147483646) is no longer running"))).toBe(true);
            expect(lines.some((line) => line.message.includes("NODE_OPTIONS=--max-old-space-size"))).toBe(true);
            expect(readDevServerState(workdir)).toBeUndefined();
        });

        it("names a server that claimed the record while it cleared a dead one", async () => {
            expect.assertions(2);

            writeDevServerState(workdir, { background: true, mode: "cli", pid: 2_147_483_646, startedAt: processStartedAt(), url: "http://localhost:8788" });

            const { lines, logger } = recordingLogger();

            await runDevStop({
                // The liveness check is the moment another start claims the record.
                alive: () => {
                    writeDevServerState(workdir, {
                        background: true,
                        mode: "cli",
                        pid: process.pid,
                        startedAt: processStartedAt(),
                        url: "http://localhost:8789",
                    });

                    return false;
                },
                cwd: workdir,
                json: false,
                logger,
            });

            expect(lines.some((line) => line.level === "warn" && line.message.includes(`(pid ${String(process.pid)}) while this stop ran`))).toBe(true);
            expect(readDevServerState(workdir)?.pid).toBe(process.pid);
        });

        it("names a dead background server in its --json document", async () => {
            expect.assertions(1);

            mkdirSync(join(workdir, ".lunora"), { recursive: true });
            writeFileSync(join(workdir, DEV_LOG_FILE), "FATAL ERROR: heap out of memory\n", "utf8");
            writeDevServerState(workdir, { background: true, mode: "cli", pid: 2_147_483_646, startedAt: processStartedAt(), url: "http://localhost:8788" });

            const chunks: string[] = [];

            vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
                chunks.push(String(chunk));

                return true;
            });

            await runDevStop({ cwd: workdir, json: true, logger: recordingLogger().logger });

            expect(JSON.parse(chunks.join(""))).toStrictEqual({
                exited: { logTail: ["FATAL ERROR: heap out of memory"], pid: 2_147_483_646, url: "http://localhost:8788" },
                running: false,
                stopped: false,
            });
        });

        it("sIGTERMs the recorded pid and clears the state record", async () => {
            expect.assertions(4);

            writeDevServerState(workdir, { mode: "cli", pid: 4242, startedAt: processStartedAt(), url: "http://localhost:8787" });

            const signals: { pid: number; signal: string }[] = [];
            let dead = false;
            const { lines, logger } = recordingLogger();

            const result = await runDevStop({
                alive: () => !dead,
                cwd: workdir,
                json: false,
                logger,
                pollIntervalMs: 1,
                signal: (pid, signal) => {
                    signals.push({ pid, signal });
                    dead = true;
                },
            });

            expect(result.code).toBe(0);
            expect(signals).toStrictEqual([{ pid: 4242, signal: "SIGTERM" }]);
            expect(readDevServerState(workdir)).toBeUndefined();
            expect(lines.map((line) => line.message)).toStrictEqual([
                "Stopping dev server at http://localhost:8787 (pid 4242)…",
                "Stopped dev server (pid 4242).",
            ]);
        });

        it("signals nothing for a record without startedAt, even when its pid is alive", async () => {
            expect.assertions(3);

            // A live pid that this record cannot prove it started: the real liveness check decides, not a stub.
            mkdirSync(join(workdir, ".lunora"), { recursive: true });
            writeFileSync(
                join(workdir, ".lunora", "dev.json"),
                JSON.stringify({ background: true, mode: "cli", pid: process.pid, url: "http://localhost:8787" }),
            );

            const signals: { pid: number; signal: string }[] = [];

            const result = await runDevStop({
                cwd: workdir,
                json: false,
                logger: recordingLogger().logger,
                pollIntervalMs: 1,
                signal: (pid, signal) => {
                    signals.push({ pid, signal });
                },
                stopGraceMs: 5,
            });

            expect(result.code).toBe(0);
            expect(signals).toHaveLength(0);
            expect(readDevServerState(workdir)).toBeUndefined();
        });

        it("signals nothing for a record whose startedAt lies in the future", async () => {
            expect.assertions(2);

            writeDevServerState(workdir, {
                mode: "cli",
                pid: process.pid,
                startedAt: new Date(Date.now() + 3_600_000).toISOString(),
                url: "http://localhost:8787",
            });

            const signals: { pid: number; signal: string }[] = [];

            const result = await runDevStop({
                cwd: workdir,
                json: false,
                logger: recordingLogger().logger,
                pollIntervalMs: 1,
                signal: (pid, signal) => {
                    signals.push({ pid, signal });
                },
                stopGraceMs: 5,
            });

            expect(result.code).toBe(0);
            expect(signals).toHaveLength(0);
        });

        it("escalates a BACKGROUND record to a process-group SIGKILL when SIGTERM stalls", async () => {
            expect.assertions(2);

            // Only a background (detached) record may be group-killed — its
            // group holds nothing but our own children.
            writeDevServerState(workdir, { background: true, mode: "cli", pid: 4242, startedAt: processStartedAt(), url: "http://localhost:8787" });

            const signals: { pid: number; signal: string }[] = [];

            const result = await runDevStop({
                // Alive until the SIGKILL lands — the post-force-kill check must
                // observe the death or stop now reports failure.
                alive: () => !signals.some((sent) => sent.signal === "SIGKILL"),
                cwd: workdir,
                json: false,
                logger: recordingLogger().logger,
                pollIntervalMs: 1,
                signal: (pid, signal) => {
                    signals.push({ pid, signal });
                },
                stopGraceMs: 5,
            });

            expect(result.code).toBe(0);
            // SIGTERM first, then the group SIGKILL (negative pid — the pgid
            // lookup on the fake pid fails and falls back to the recorded pid).
            expect(signals).toStrictEqual([
                { pid: 4242, signal: "SIGTERM" },
                { pid: -4242, signal: "SIGKILL" },
            ]);
        });

        it("escalates a FOREGROUND record with a single-pid SIGKILL only", async () => {
            expect.assertions(1);

            // A foreground CLI may share its process group with the user's
            // shell job — group-killing it could fell innocent processes.
            writeDevServerState(workdir, { mode: "cli", pid: 4242, startedAt: processStartedAt(), url: "http://localhost:8787" });

            const signals: { pid: number; signal: string }[] = [];

            await runDevStop({
                alive: () => !signals.some((sent) => sent.signal === "SIGKILL"),
                cwd: workdir,
                json: false,
                logger: recordingLogger().logger,
                pollIntervalMs: 1,
                signal: (pid, signal) => {
                    signals.push({ pid, signal });
                },
                stopGraceMs: 5,
            });

            expect(signals).toStrictEqual([
                { pid: 4242, signal: "SIGTERM" },
                { pid: 4242, signal: "SIGKILL" },
            ]);
        });

        it("clears a stale record (dead pid) without signalling anything", async () => {
            expect.assertions(2);

            writeDevServerState(workdir, { mode: "cli", pid: 4242, startedAt: processStartedAt(), url: "http://localhost:8787" });

            const signals: number[] = [];

            await runDevStop({
                alive: () => false,
                cwd: workdir,
                json: false,
                logger: recordingLogger().logger,
                signal: (pid) => {
                    signals.push(pid);
                },
            });

            expect(signals).toHaveLength(0);
            expect(readDevServerState(workdir)).toBeUndefined();
        });

        it("leaves a record another server claimed after the stale read", async () => {
            expect.assertions(1);

            writeDevServerState(workdir, { mode: "cli", pid: 4242, startedAt: processStartedAt(), url: "http://localhost:8787" });

            await runDevStop({
                // The observed record is dead — but by clear time a NEW server
                // has re-claimed the file. The pid-guarded clear must not
                // delete that fresh record.
                alive: () => {
                    writeDevServerState(workdir, { mode: "cli", pid: 5353, startedAt: processStartedAt(), url: "http://localhost:8788" });

                    return false;
                },
                cwd: workdir,
                json: false,
                logger: recordingLogger().logger,
                signal: () => {},
            });

            expect(readDevServerState(workdir)?.pid).toBe(5353);
        });
    });

    describe("runDevStatus", () => {
        it("reports not-running when there is no live record", () => {
            expect.assertions(2);

            const { lines, logger } = recordingLogger();

            const result = runDevStatus({ cwd: workdir, json: false, logger });

            expect(result.code).toBe(0);
            expect(lines.some((line) => line.message.includes("No dev server running"))).toBe(true);
        });

        it("reports a dead background server with the end of its log, then clears the record", () => {
            expect.assertions(4);

            mkdirSync(join(workdir, ".lunora"), { recursive: true });
            writeFileSync(
                join(workdir, DEV_LOG_FILE),
                "starting wrangler dev + studio\nFATAL ERROR: Ineffective mark-compacts near heap limit Allocation failed - JavaScript heap out of memory\n",
                "utf8",
            );
            // pid 2147483646 is above the platform's pid ceiling, so it can't be running.
            writeDevServerState(workdir, { background: true, mode: "cli", pid: 2_147_483_646, startedAt: processStartedAt(), url: "http://localhost:8788" });

            const { lines, logger } = recordingLogger();

            runDevStatus({ cwd: workdir, json: false, logger });

            expect(lines.some((line) => line.level === "warn" && line.message.includes("(pid 2147483646) is no longer running"))).toBe(true);
            expect(lines.some((line) => line.message.includes("FATAL ERROR: Ineffective mark-compacts"))).toBe(true);
            expect(lines.some((line) => line.message.includes("NODE_OPTIONS=--max-old-space-size"))).toBe(true);
            expect(readDevServerState(workdir)).toBeUndefined();
        });

        it("reports a dead placeholder as a start that ended, with the end of its log", () => {
            expect.assertions(4);

            mkdirSync(join(workdir, ".lunora"), { recursive: true });
            writeFileSync(join(workdir, DEV_LOG_FILE), "FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory\n", "utf8");
            // The shape the ready timeout leaves: the placeholder re-pointed at a detached child that died
            // before its server recorded itself.
            writeDevServerState(workdir, {
                background: true,
                mode: "cli",
                pid: 2_147_483_646,
                provisional: true,
                startedAt: processStartedAt(),
                url: "http://localhost:8788",
            });

            const { lines, logger } = recordingLogger();

            runDevStatus({ cwd: workdir, json: false, logger });

            expect(lines.some((line) => line.level === "warn" && line.message.includes("(pid 2147483646) ended before its server recorded itself"))).toBe(true);
            expect(lines.some((line) => line.message.includes("is no longer running"))).toBe(false);
            expect(lines.some((line) => line.message.includes("NODE_OPTIONS=--max-old-space-size"))).toBe(true);
            expect(readDevServerState(workdir)).toBeUndefined();
        });

        it("still reports a dead background server after a command that cannot report it read the record", () => {
            expect.assertions(2);

            writeDevServerState(workdir, { background: true, mode: "cli", pid: 2_147_483_646, startedAt: processStartedAt(), url: "http://localhost:8788" });

            // `lunora view`, the logs command and the MCP server's URL lookup read the record this way first.
            expect(readLiveDevServerState(workdir)).toBeUndefined();

            const { lines, logger } = recordingLogger();

            runDevStatus({ cwd: workdir, json: false, logger });

            expect(lines.some((line) => line.level === "warn" && line.message.includes("(pid 2147483646) is no longer running"))).toBe(true);
        });

        it("names a launcher's placeholder record as launching", () => {
            expect.assertions(2);

            writeDevServerState(workdir, {
                background: true,
                mode: "cli",
                pid: process.pid,
                provisional: true,
                startedAt: processStartedAt(),
                url: "http://localhost:8787",
            });

            const { lines, logger } = recordingLogger();

            runDevStatus({ cwd: workdir, json: false, logger });

            expect(lines.some((line) => line.message.includes("launching"))).toBe(true);
            expect(lines.some((line) => line.message.includes("launcher's placeholder"))).toBe(true);
        });

        it("reports URL, pid, uptime, and background for a live record", () => {
            expect.assertions(3);

            writeDevServerState(workdir, { background: true, mode: "cli", pid: process.pid, startedAt: processStartedAt(), url: "http://localhost:8787" });

            const { lines, logger } = recordingLogger();

            runDevStatus({ cwd: workdir, json: false, logger });

            const banner = lines.find((line) => line.message.includes("Dev server running at http://localhost:8787"));

            expect(banner?.message).toContain(`pid ${String(process.pid)}`);
            expect(banner?.message).toContain("uptime");
            expect(banner?.message).toContain("background");
        });

        it("prints a machine-readable document with --json", () => {
            expect.assertions(2);

            writeDevServerState(workdir, { mode: "vite", pid: process.pid, startedAt: processStartedAt(), url: "http://localhost:5173" });

            const chunks: string[] = [];
            const stdoutSpy = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
                chunks.push(String(chunk));

                return true;
            });

            runDevStatus({ cwd: workdir, json: true, logger: recordingLogger().logger });
            stdoutSpy.mockRestore();

            const parsed = JSON.parse(chunks.join("")) as { mode: string; running: boolean };

            expect(parsed.running).toBe(true);
            expect(parsed.mode).toBe("vite");
        });
    });

    describe("runDevLogs", () => {
        it("is forgiving when no log exists yet", () => {
            expect.assertions(2);

            const { lines, logger } = recordingLogger();

            const result = runDevLogs({ cwd: workdir, logger });

            expect(result.code).toBe(0);
            expect(lines.some((line) => line.message.includes("No dev server logs"))).toBe(true);
        });

        it("prints the trailing lines of the capture log", () => {
            expect.assertions(1);

            const logPath = join(workdir, DEV_LOG_FILE);

            mkdirSync(join(workdir, ".lunora"), { recursive: true });
            writeFileSync(logPath, "one\ntwo\nthree\n", "utf8");

            const chunks: string[] = [];
            const stdoutSpy = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
                chunks.push(String(chunk));

                return true;
            });

            runDevLogs({ cwd: workdir, lines: 2, logger: recordingLogger().logger });
            stdoutSpy.mockRestore();

            expect(chunks.join("")).toBe("two\nthree\n");
        });
    });

    describe("startBackground", () => {
        it("fails, starting nothing, when it cannot record the server", async () => {
            expect.assertions(3);

            // A file where the `.lunora` directory belongs: no record can be written under it.
            writeFileSync(join(workdir, ".lunora"), "");

            let spawned = false;
            const { lines, logger } = recordingLogger();

            const result = await startBackground({
                cwd: workdir,
                jsonLogs: false,
                logger,
                options: {} as DevOptions,
                remote: false,
                run: () => {
                    spawned = true;

                    return Promise.resolve({ code: 0 });
                },
            });

            expect(result.code).toBe(EXIT_CODE.FAILURE);
            expect(spawned).toBe(false);
            expect(lines.some((line) => line.level === "error" && line.message.includes("Could not record the dev server"))).toBe(true);
        });

        it("claims a provisional record, hands its pid to the child, and clears after", async () => {
            expect.assertions(4);

            let envSeen: Record<string, string | undefined> | undefined;
            let pidDuringRun: number | undefined;

            const result = await startBackground({
                cwd: workdir,
                jsonLogs: false,
                logger: recordingLogger().logger,
                options: {} as DevOptions,
                remote: false,
                run: (options) => {
                    envSeen = options.env;
                    // The provisional record is already claimed when the child spawns.
                    pidDuringRun = readDevServerState(workdir)?.pid;

                    return Promise.resolve({ code: 0 });
                },
            });

            expect(result.code).toBe(0);
            expect(pidDuringRun).toBe(process.pid);
            expect(envSeen?.LUNORA_DEV_HANDOFF_PID).toBe(String(process.pid));
            // No child superseded it, so the provisional record is gone.
            expect(readDevServerState(workdir)).toBeUndefined();
        });

        it("warns about a cloudflare.config.ts in this terminal and claims the guard before spawning the child", async () => {
            expect.assertions(3);

            vi.stubEnv(CLOUDFLARE_CLI_CONFIG_WARNING_ENV, "");
            writeFileSync(join(workdir, "cloudflare.config.ts"), "export default {};\n", "utf8");

            const { lines, logger } = recordingLogger();
            let claimedAtSpawn: string | undefined;

            try {
                await startBackground({
                    cwd: workdir,
                    jsonLogs: false,
                    logger,
                    options: {} as DevOptions,
                    remote: false,
                    run: () => {
                        // The detached child inherits process.env at spawn time.
                        claimedAtSpawn = process.env[CLOUDFLARE_CLI_CONFIG_WARNING_ENV];

                        return Promise.resolve({ code: 0 });
                    },
                });
            } finally {
                vi.unstubAllEnvs();
            }

            const warnings = lines.filter((line) => line.level === "warn" && line.message.includes("cloudflare.config.ts"));

            expect(warnings).toHaveLength(1);
            expect(warnings[0]?.message).toContain("https://github.com/anolilab/lunora/issues/964");
            expect(claimedAtSpawn).toBe("1");
        });

        it("forwards --remote to the daemon only when the flag asked for it, so a default stays a default", async () => {
            expect.assertions(2);

            const seen: ReadonlyArray<string>[] = [];
            const start = async (options: DevOptions): Promise<void> => {
                await startBackground({
                    cwd: workdir,
                    jsonLogs: false,
                    logger: recordingLogger().logger,
                    options,
                    // Resolved remote in both cases: from LUNORA_REMOTE or the config in the first, from --remote in the second.
                    remote: true,
                    run: (runOptions) => {
                        seen.push(runOptions.command.args);

                        return Promise.resolve({ code: 0 });
                    },
                });
                clearDevServerState(workdir, process.pid);
            };

            await start({ target: "node" } as DevOptions);
            await start({ remote: true, target: "node" } as DevOptions);

            // The daemon re-reads the default itself; forwarded as --remote, --target node would refuse it as explicit.
            expect(seen[0]).not.toContain("--remote");
            expect(seen[1]).toContain("--remote");
        });

        it("starts the daemon, not the Vite dev script, for a Vite project that targets node", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, "package.json"), JSON.stringify({ dependencies: { "@lunora/vite": "1.0.0" }, name: "app" }), "utf8");

            let args: ReadonlyArray<string> | undefined;

            await startBackground({
                cwd: workdir,
                jsonLogs: false,
                logger: recordingLogger().logger,
                options: { target: "node" } as DevOptions,
                remote: false,
                run: (options) => {
                    args = options.command.args;

                    return Promise.resolve({ code: 0 });
                },
            });

            // `lunora dev` serves the Node target itself; the Vite dev script would serve the app on workerd.
            expect(args).toContain("--target");
            expect(args?.[(args.indexOf("--target") ?? 0) + 1]).toBe("node");
        });

        it("forwards --target to the daemon", async () => {
            expect.assertions(2);

            let args: ReadonlyArray<string> | undefined;

            await startBackground({
                cwd: workdir,
                jsonLogs: false,
                logger: recordingLogger().logger,
                options: { target: "aws" } as DevOptions,
                remote: false,
                run: (options) => {
                    args = options.command.args;

                    return Promise.resolve({ code: 0 });
                },
            });

            // The daemon is a fresh process that re-parses argv, so a flag not
            // forwarded here is silently dropped — and `--background` is the
            // automatic path when an AI agent runs `lunora dev`, which made this
            // the default way to lose the flag.
            expect(args).toContain("--target");
            expect(args?.[(args.indexOf("--target") ?? 0) + 1]).toBe("aws");
        });

        it.each([
            ["vite", { "@lunora/vite": "1.0.0" }],
            ["wrangler", {}],
        ])("forwards lazy functions only when enabled for %s", async (flavor, dependencies) => {
            expect.assertions(4);

            writeFileSync(join(workdir, "package.json"), JSON.stringify({ dependencies, name: "app" }), "utf8");

            const seen: ReadonlyArray<string>[] = [];
            const environments: (Record<string, string | undefined> | undefined)[] = [];
            const run = (options: { command: { args: ReadonlyArray<string> }; env?: Record<string, string | undefined> }): Promise<{ code: number }> => {
                seen.push(options.command.args);
                environments.push(options.env);

                return Promise.resolve({ code: 0 });
            };

            await startBackground({
                cwd: workdir,
                jsonLogs: false,
                logger: recordingLogger().logger,
                options: { lazyFunctions: true } as DevOptions,
                remote: false,
                run,
            });

            clearDevServerState(workdir, process.pid);

            await startBackground({
                cwd: workdir,
                jsonLogs: false,
                logger: recordingLogger().logger,
                options: {} as DevOptions,
                remote: false,
                run,
            });

            expect(environments[0]?.LUNORA_LAZY_FUNCTIONS).toBe(flavor === "vite" ? "1" : undefined);
            expect(environments[1]?.LUNORA_LAZY_FUNCTIONS).toBeUndefined();
            expect(seen[0]?.includes("--lazy-functions")).toBe(flavor === "wrangler");
            expect(seen[1]).not.toContain("--lazy-functions");
        });

        it.each([
            ["vite", { "@lunora/vite": "1.0.0" }],
            ["wrangler", {}],
        ])("forwards the lazy environment opt-in to the %s background child", async (flavor, dependencies) => {
            expect.assertions(2);

            vi.stubEnv("LUNORA_LAZY_FUNCTIONS", " True ");
            writeFileSync(join(workdir, "package.json"), JSON.stringify({ dependencies, name: "app" }));
            await startBackground({
                cwd: workdir,
                jsonLogs: false,
                logger: recordingLogger().logger,
                options: {} as DevOptions,
                remote: false,
                run: (options) => {
                    expect(options.env?.LUNORA_LAZY_FUNCTIONS).toBe(flavor === "vite" ? "1" : undefined);
                    expect(options.command.args.includes("--lazy-functions")).toBe(flavor === "wrangler");

                    return Promise.resolve({ code: 0 });
                },
            });
        });

        it("forwards --inspector-port to the daemon, and omits it when unset", async () => {
            expect.assertions(3);

            const seen: ReadonlyArray<string>[] = [];

            const run = (options: { command: { args: ReadonlyArray<string> } }): Promise<{ code: number }> => {
                seen.push(options.command.args);

                return Promise.resolve({ code: 0 });
            };

            await startBackground({
                cwd: workdir,
                jsonLogs: false,
                logger: recordingLogger().logger,
                options: { inspectorPort: 9235 } as DevOptions,
                remote: false,
                run,
            });

            clearDevServerState(workdir, process.pid);

            await startBackground({ cwd: workdir, jsonLogs: false, logger: recordingLogger().logger, options: {} as DevOptions, remote: false, run });

            // The daemon re-parses argv, so the flag has to be spelled out here —
            // `--background` is the automatic path for an AI agent, which makes
            // this the default way the pinned inspector port gets lost.
            expect(seen[0]).toContain("--inspector-port");
            expect(seen[0]?.[(seen[0]?.indexOf("--inspector-port") ?? 0) + 1]).toBe("9235");
            expect(seen[1]).not.toContain("--inspector-port");
        });

        it("forwards --no-codegen to the vite child as LUNORA_CODEGEN=0", async () => {
            expect.assertions(2);

            // The vite branch spawns the framework dev script directly — not the
            // daemon — so `daemonArguments`' forwarding never applies to it, and
            // the flag reaches `@lunora/vite` (which owns the watch there) only
            // as env. Without it, `_generated/**` kept being rewritten on save.
            writeFileSync(join(workdir, "package.json"), JSON.stringify({ dependencies: { "@lunora/vite": "1.0.0" }, name: "app" }), "utf8");

            const seen: (Record<string, string | undefined> | undefined)[] = [];

            const run = (options: { env?: Record<string, string | undefined> }): Promise<{ code: number }> => {
                seen.push(options.env);

                return Promise.resolve({ code: 0 });
            };

            await startBackground({
                cwd: workdir,
                jsonLogs: false,
                logger: recordingLogger().logger,
                options: { codegen: false } as DevOptions,
                remote: false,
                run,
            });

            clearDevServerState(workdir, process.pid);

            await startBackground({ cwd: workdir, jsonLogs: false, logger: recordingLogger().logger, options: {} as DevOptions, remote: false, run });

            expect(seen[0]?.LUNORA_CODEGEN).toBe("0");
            expect(seen[1]?.LUNORA_CODEGEN).toBeUndefined();
        });

        it("omits --target when none was given", async () => {
            expect.assertions(1);

            let args: ReadonlyArray<string> | undefined;

            await startBackground({
                cwd: workdir,
                jsonLogs: false,
                logger: recordingLogger().logger,
                options: {} as DevOptions,
                remote: false,
                run: (options) => {
                    args = options.command.args;

                    return Promise.resolve({ code: 0 });
                },
            });

            // Absent, not empty-string: the daemon re-reads `lunora.config.ts`, so
            // passing `--target ""` would override a project setting with junk.
            expect(args).not.toContain("--target");
        });

        it("loses the claim to a live incumbent and reports it without spawning", async () => {
            expect.assertions(4);

            // A live record owned by a different process.
            writeDevServerState(workdir, { mode: "cli", pid: other.pid, startedAt: other.startedAt, url: "http://localhost:8787" });

            let spawned = false;
            const { lines, logger } = recordingLogger();

            const result = await startBackground({
                cwd: workdir,
                jsonLogs: false,
                logger,
                options: {} as DevOptions,
                probe: async () => true,
                remote: false,
                run: () => {
                    spawned = true;

                    return Promise.resolve({ code: 0 });
                },
            });

            expect(result.code).toBe(0);
            expect(spawned).toBe(false);
            expect(lines.some((line) => line.message.includes("already running"))).toBe(true);
            // The incumbent's record is untouched.
            expect(readDevServerState(workdir)?.pid).toBe(other.pid);
        });

        it("does not call a live incumbent that never answers 'already running'", async () => {
            expect.assertions(3);

            writeDevServerState(workdir, { mode: "cli", pid: other.pid, startedAt: other.startedAt, url: "http://localhost:8788" });

            let spawned = false;
            const { lines, logger } = recordingLogger();

            const result = await startBackground({
                cwd: workdir,
                jsonLogs: false,
                logger,
                options: {} as DevOptions,
                probe: async () => false,
                remote: false,
                run: () => {
                    spawned = true;

                    return Promise.resolve({ code: 0 });
                },
            });

            expect(result.code).toBe(EXIT_CODE.UNAVAILABLE);
            expect(spawned).toBe(false);
            expect(lines.some((line) => line.message.includes("has not answered there yet"))).toBe(true);
        });

        it("retries a server that has answered before, so one missed probe is not a failed start", async () => {
            expect.assertions(2);

            writeDevServerState(workdir, {
                mode: "cli",
                pid: other.pid,
                readyAt: new Date().toISOString(),
                startedAt: other.startedAt,
                url: "http://localhost:8787",
            });

            let attempts = 0;

            const result = await startBackground({
                cwd: workdir,
                jsonLogs: false,
                logger: recordingLogger().logger,
                options: {} as DevOptions,
                probe: async () => {
                    attempts += 1;

                    return attempts === 2;
                },
                remote: false,
                run: () => Promise.resolve({ code: 0 }),
            });

            expect(result.code).toBe(0);
            expect(attempts).toBe(2);
        });

        it("pauses between probe attempts, so a reload's closed port does not use them all up", async () => {
            expect.assertions(2);

            const events: string[] = [];
            const code = await answerExistingServer(
                recordingLogger().logger,
                { mode: "cli", pid: other.pid, readyAt: new Date().toISOString(), startedAt: other.startedAt, url: "http://localhost:8787" },
                async () => {
                    events.push("probe");

                    return events.length > 1;
                },
                async (ms) => {
                    events.push(`pause ${String(ms)}`);
                },
            );

            expect(code).toBe(0);
            expect(events).toStrictEqual(["probe", "pause 500", "probe"]);
        });

        it("reports a launcher's provisional record as a start in progress, whatever answers on its guessed URL", async () => {
            expect.assertions(2);

            writeDevServerState(workdir, {
                background: true,
                mode: "cli",
                pid: other.pid,
                provisional: true,
                startedAt: other.startedAt,
                url: "http://localhost:8787",
            });

            const { lines, logger } = recordingLogger();

            const result = await startBackground({
                cwd: workdir,
                jsonLogs: false,
                logger,
                options: {} as DevOptions,
                probe: async () => true,
                remote: false,
                run: () => Promise.resolve({ code: 0 }),
            });

            expect(result.code).toBe(EXIT_CODE.UNAVAILABLE);
            expect(lines.some((line) => line.message.includes("start is in progress"))).toBe(true);
        });

        it("marks its own claim as provisional until the server records itself", async () => {
            expect.assertions(1);

            let provisional: boolean | undefined;

            await startBackground({
                cwd: workdir,
                jsonLogs: false,
                logger: recordingLogger().logger,
                options: {} as DevOptions,
                remote: false,
                run: () => {
                    const record = readDevServerState(workdir);

                    provisional = record?.provisional === true && record.launcherPid === process.pid;

                    return Promise.resolve({ code: 0 });
                },
            });

            expect(provisional).toBe(true);
        });

        it("writes no placeholder for an Rsbuild project, whose plugin never replaces the record", async () => {
            expect.assertions(1);

            writeFileSync(join(workdir, "package.json"), JSON.stringify({ devDependencies: { "@lunora/rspack": "workspace:*" }, name: "app" }), "utf8");

            let provisional: boolean | undefined;

            await startBackground({
                cwd: workdir,
                jsonLogs: false,
                logger: recordingLogger().logger,
                options: {} as DevOptions,
                remote: false,
                run: () => {
                    provisional = readDevServerState(workdir)?.provisional;

                    return Promise.resolve({ code: 0 });
                },
            });

            expect(provisional).toBeUndefined();
        });
    });

    describe("runDevBackground", () => {
        it("spawns a real detached child through the default spawner (integration)", async () => {
            expect.assertions(4);

            const posix = process.platform !== "win32";

            // No spawnDetached stub — the REAL default spawner runs. The child
            // plays the daemon: logs a line, writes its own state record (as the
            // wrangler daemon / vite plugin would), and stays alive past the wait.
            const script = [
                "const fs = require('node:fs');",
                "console.log('child-alive');",
                "fs.mkdirSync('.lunora', { recursive: true });",
                "fs.writeFileSync('.lunora/dev.json', JSON.stringify({ mode: 'cli', pid: process.pid, startedAt: new Date().toISOString(), url: 'http://localhost:1' }));",
                "setTimeout(() => {}, 30_000);",
            ].join(" ");

            const result = await runDevBackground({
                command: { args: ["-e", script], command: process.execPath },
                cwd: workdir,
                json: false,
                logger: recordingLogger().logger,
                pollIntervalMs: 25,
                probe: async () => true,
                readyTimeoutMs: 15_000,
            });

            const state = readDevServerState(workdir);

            try {
                expect(result.code).toBe(0);
                expect(state?.pid).toBeGreaterThan(0);

                // The capture log received the child's stdout — created 0600 on
                // POSIX (dev output can echo secrets).
                const logPath = join(workdir, DEV_LOG_FILE);

                expect(readFileSync(logPath, "utf8")).toContain("child-alive");

                // eslint-disable-next-line no-bitwise -- extract the permission bits from st_mode
                const mode = statSync(logPath).mode & 0o777;

                // Windows has no POSIX permission bits — assert 0600 only there.
                expect(posix ? mode : 0o600).toBe(0o600);
            } finally {
                if (state !== undefined) {
                    try {
                        process.kill(state.pid, "SIGKILL");
                    } catch {
                        /* already gone */
                    }
                }
            }
        }, 20_000);

        it("refuses a capture log the checkout made a symlink, before truncating its target or spawning", async () => {
            expect.assertions(2);

            const outside = mkdtempSync(join(tmpdir(), "lunora-dev-outside-"));
            const victim = join(outside, "victim");

            try {
                writeFileSync(victim, "keep\n", "utf8");
                mkdirSync(join(workdir, ".lunora"), { recursive: true });
                symlinkSync(victim, join(workdir, DEV_LOG_FILE));

                await expect(
                    runDevBackground({
                        command: { args: ["-e", ""], command: process.execPath },
                        cwd: workdir,
                        json: false,
                        logger: recordingLogger().logger,
                        pollIntervalMs: 1,
                        probe: async () => false,
                        readyTimeoutMs: 2000,
                    }),
                ).rejects.toThrow("is a symlink");
                expect(readFileSync(victim, "utf8")).toBe("keep\n");
            } finally {
                rmSync(outside, { force: true, recursive: true });
            }
        });

        it("blocks until the state record + probe confirm readiness, then prints URL and pid", async () => {
            expect.assertions(4);

            const { lines, logger } = recordingLogger();

            const result = await runDevBackground({
                command: { args: ["dev"], command: "lunora" },
                cwd: workdir,
                json: false,
                logger,
                pollIntervalMs: 1,
                probe: async () => true,
                readyTimeoutMs: 2000,
                spawnDetached: () => {
                    // The "daemon" writes its state record shortly after spawn.
                    setTimeout(() => {
                        writeDevServerState(workdir, {
                            background: true,
                            mode: "cli",
                            pid: other.pid,
                            startedAt: other.startedAt,
                            studioUrl: "http://127.0.0.1:6173",
                            url: "http://localhost:8787",
                        });
                    }, 5);

                    return { exited: new Promise<number>(() => {}), pid: other.pid };
                },
            });

            expect(result.code).toBe(0);

            const banner = lines.find((line) => line.message.includes("Dev server running at http://localhost:8787"));

            expect(banner?.message).toContain(`pid ${String(other.pid)}`);
            expect(lines.some((line) => line.message.includes("lunora dev stop"))).toBe(true);
            expect(lines.some((line) => line.message.includes("lunora dev logs"))).toBe(true);
        });

        it("gives the detached server a raised heap limit through NODE_OPTIONS", async () => {
            expect.assertions(1);

            vi.stubEnv("NODE_OPTIONS", "--enable-source-maps");

            let nodeOptions: string | undefined;
            const { logger } = recordingLogger();

            await runDevBackground({
                command: { args: ["dev"], command: "lunora" },
                cwd: workdir,
                json: false,
                logger,
                pollIntervalMs: 1,
                probe: async () => false,
                readyTimeoutMs: 2000,
                spawnDetached: ({ env }) => {
                    nodeOptions = env["NODE_OPTIONS"];

                    return { exited: Promise.resolve(1), pid: 999_999 };
                },
            });

            // What the helper decides depends on this machine's memory and heap; the wiring is what is under test.
            expect(nodeOptions).toBe(devHeapNodeOptions("--enable-source-maps") ?? "--enable-source-maps");
        });

        it("surfaces the log tail and fails when the daemon dies before readiness", async () => {
            expect.assertions(3);

            mkdirSync(join(workdir, ".lunora"), { recursive: true });
            writeFileSync(join(workdir, DEV_LOG_FILE), "Error: port already in use\n", "utf8");

            const { lines, logger } = recordingLogger();

            const result = await runDevBackground({
                command: { args: ["dev"], command: "lunora" },
                cwd: workdir,
                json: false,
                logger,
                pollIntervalMs: 1,
                probe: async () => false,
                readyTimeoutMs: 2000,
                spawnDetached: () => {
                    return { exited: Promise.resolve(7), pid: 999_999 };
                },
            });

            expect(result.code).toBe(7);
            expect(lines.some((line) => line.level === "error" && line.message.includes("exited before becoming ready"))).toBe(true);
            expect(lines.some((line) => line.message.includes("port already in use"))).toBe(true);
        });

        it("removes the record of a server that died before ready under a pid other than the spawned one", async () => {
            expect.assertions(2);

            const { logger } = recordingLogger();

            const result = await runDevBackground({
                command: { args: ["dev"], command: "lunora" },
                cwd: workdir,
                json: false,
                logger,
                pollIntervalMs: 1,
                probe: async () => false,
                readyTimeoutMs: 2000,
                spawnDetached: () => {
                    // A Vite server records its own pid, not the package-manager wrapper's the launcher spawned.
                    writeDevServerState(workdir, {
                        background: true,
                        launcherPid: process.pid,
                        mode: "vite",
                        pid: 2_147_483_646,
                        startedAt: processStartedAt(),
                        url: "http://localhost:5173",
                    });

                    return { exited: Promise.resolve(1), pid: 999_999 };
                },
            });

            expect(result.code).toBe(1);
            // The launcher printed this crash; a record left behind would make the next `status` print it again.
            expect(readDevServerState(workdir)).toBeUndefined();
        });

        it("keeps a dead record another launch left, whose crash it has not reported", async () => {
            expect.assertions(1);

            const { logger } = recordingLogger();

            await runDevBackground({
                command: { args: ["dev"], command: "lunora" },
                cwd: workdir,
                json: false,
                logger,
                pollIntervalMs: 1,
                probe: async () => false,
                readyTimeoutMs: 2000,
                spawnDetached: () => {
                    writeDevServerState(workdir, {
                        background: true,
                        launcherPid: 12_345,
                        mode: "vite",
                        pid: 2_147_483_646,
                        startedAt: processStartedAt(),
                        url: "http://localhost:5173",
                    });

                    return { exited: Promise.resolve(1), pid: 999_999 };
                },
            });

            expect(readDevServerState(workdir)?.launcherPid).toBe(12_345);
        });

        it("times out with an actionable hint when readiness is never confirmed", async () => {
            expect.assertions(3);

            const { lines, logger } = recordingLogger();

            const result = await runDevBackground({
                command: { args: ["dev"], command: "lunora" },
                cwd: workdir,
                json: false,
                logger,
                pollIntervalMs: 1,
                probe: async () => false,
                readyTimeoutMs: 25,
                spawnDetached: () => {
                    return { exited: new Promise<number>(() => {}), pid: 999_999 };
                },
            });

            expect(result.code).toBe(EXIT_CODE.UNAVAILABLE);
            expect(lines.some((line) => line.level === "warn" && line.message.includes("lunora dev logs"))).toBe(true);
            // The child's pid is surfaced in the warning so an agent (or human)
            // knows which process to inspect without a separate `dev status`.
            expect(lines.some((line) => line.level === "warn" && line.message.includes("(pid 999999)"))).toBe(true);
        });

        it("hands the provisional record to the detached child when the ready wait times out", async () => {
            expect.assertions(4);

            // Simulate the parent's own provisional claim, as `startBackground`
            // does before spawning the detached child.
            claimDevServerState(workdir, {
                background: true,
                mode: "cli",
                pid: process.pid,
                startedAt: processStartedAt(),
                url: "http://localhost:8787",
            });

            const { lines, logger } = recordingLogger();
            const beforeSpawn = Date.now();

            const result = await runDevBackground({
                command: { args: ["dev"], command: "lunora" },
                cwd: workdir,
                json: false,
                logger,
                pollIntervalMs: 1,
                probe: async () => false,
                readyTimeoutMs: 25,
                spawnDetached: () => {
                    return { exited: new Promise<number>(() => {}), pid: 4242 };
                },
            });

            expect(result.code).toBe(EXIT_CODE.UNAVAILABLE);
            // The record now points at the detached child, not the parent that
            // is about to return — `dev status`/`stop`/`logs` can still find
            // and signal it instead of reporting "No dev server running".
            expect(readDevServerState(workdir)?.pid).toBe(4242);
            // Stamped with the child's start, which the parent's start time would not match.
            expect(Date.parse(readDevServerState(workdir)?.startedAt ?? "")).toBeGreaterThanOrEqual(beforeSpawn);
            expect(lines.some((line) => line.level === "warn" && line.message.includes("(pid 4242)"))).toBe(true);
        });

        it("does not clobber the child's own authoritative record when it supersedes before the timeout fires", async () => {
            expect.assertions(3);

            claimDevServerState(workdir, {
                background: true,
                mode: "cli",
                pid: process.pid,
                startedAt: processStartedAt(),
                url: "http://localhost:8787",
            });

            const result = await runDevBackground({
                command: { args: ["dev"], command: "lunora" },
                cwd: workdir,
                json: false,
                logger: recordingLogger().logger,
                pollIntervalMs: 1,
                // The probe never confirms ready — but the "child" independently
                // supersedes the record with its authoritative info first, as the
                // vite dev-state plugin / wrangler daemon would.
                probe: async () => false,
                readyTimeoutMs: 25,
                spawnDetached: () => {
                    // `pid: other.pid` — a genuinely alive pid, like the other
                    // "child writes its own record"
                    // tests in this file use. A fake pid would itself read as
                    // stale/dead and be ignored by `readLiveDevServerState`'s
                    // own staleness check inside the poll loop, unrelated to
                    // (and masking) the behaviour under test here.
                    writeDevServerState(workdir, {
                        background: true,
                        mode: "cli",
                        pid: other.pid,
                        startedAt: other.startedAt,
                        studioUrl: "http://127.0.0.1:6173",
                        url: "http://localhost:9001",
                    });

                    return { exited: new Promise<number>(() => {}), pid: other.pid };
                },
            });

            expect(result.code).toBe(EXIT_CODE.UNAVAILABLE);

            const state = readDevServerState(workdir);

            // The child's own authoritative record survives untouched — the
            // parent's timeout handoff must not overwrite its real URL.
            expect(state?.pid).toBe(other.pid);
            expect(state?.url).toBe("http://localhost:9001");
        });

        it("guards the exited-branch clear when the spawn failed before a pid was ever assigned", async () => {
            expect.assertions(2);

            // A pre-existing record owned by a totally different (but genuinely
            // alive — see the note above) process — an unguarded
            // `clearDevServerState(cwd, undefined)` would delete it.
            writeDevServerState(workdir, { mode: "cli", pid: other.pid, startedAt: other.startedAt, url: "http://localhost:9999" });

            const result = await runDevBackground({
                command: { args: ["dev"], command: "lunora" },
                cwd: workdir,
                json: false,
                logger: recordingLogger().logger,
                pollIntervalMs: 1,
                probe: async () => false,
                readyTimeoutMs: 2000,
                spawnDetached: () => {
                    return { exited: Promise.resolve(1), pid: undefined };
                },
            });

            expect(result.code).toBe(1);
            expect(readDevServerState(workdir)?.pid).toBe(other.pid);
        });

        it("escalates a Windows record via `taskkill` instead of a POSIX process-group signal", async () => {
            expect.assertions(2);

            writeDevServerState(workdir, { background: true, mode: "cli", pid: 4242, startedAt: processStartedAt(), url: "http://localhost:8787" });

            const spawnCalls: unknown[][] = [];
            const signals: { pid: number; signal: string }[] = [];

            await runDevStop({
                alive: () => spawnCalls.length === 0,
                cwd: workdir,
                json: false,
                logger: recordingLogger().logger,
                platform: "win32",
                pollIntervalMs: 1,
                signal: (pid, signal) => {
                    signals.push({ pid, signal });
                },
                spawnSyncImpl: (command, args, options) => {
                    spawnCalls.push([command, args, options]);

                    return { status: 0 };
                },
                stopGraceMs: 5,
            });

            expect(spawnCalls).toStrictEqual([["taskkill", ["/pid", "4242", "/T", "/F"], { stdio: "ignore" }]]);
            // The initial graceful SIGTERM still goes through `signal` — only
            // the stalled-shutdown escalation itself is taskkill's job on win32.
            expect(signals).toStrictEqual([{ pid: 4242, signal: "SIGTERM" }]);
        });

        it("escalates a background record with a POSIX process-group SIGKILL regardless of host platform", async () => {
            expect.assertions(1);

            writeDevServerState(workdir, { background: true, mode: "cli", pid: 4242, startedAt: processStartedAt(), url: "http://localhost:8787" });

            const signals: { pid: number; signal: string }[] = [];

            await runDevStop({
                alive: () => !signals.some((sent) => sent.signal === "SIGKILL"),
                cwd: workdir,
                json: false,
                logger: recordingLogger().logger,
                platform: "linux",
                pollIntervalMs: 1,
                signal: (pid, signal) => {
                    signals.push({ pid, signal });
                },
                spawnSyncImpl: (): never => {
                    throw new Error("spawnSyncImpl must not be invoked on POSIX");
                },
                stopGraceMs: 5,
            });

            // SIGTERM first, then the group SIGKILL (negative pid — the pgid
            // lookup on the fake pid fails and falls back to the recorded pid).
            expect(signals).toStrictEqual([
                { pid: 4242, signal: "SIGTERM" },
                { pid: -4242, signal: "SIGKILL" },
            ]);
        });

        it("keeps the record and reports failure when the force-kill does not land", async () => {
            expect.assertions(4);

            writeDevServerState(workdir, { background: true, mode: "cli", pid: 4242, startedAt: processStartedAt(), url: "http://localhost:8787" });

            const spawnCalls: unknown[][] = [];
            const { lines, logger } = recordingLogger();

            const result = await runDevStop({
                // Never dies — models a win32 `taskkill` that exits non-zero
                // while the target process survives.
                alive: () => true,
                cwd: workdir,
                json: false,
                logger,
                platform: "win32",
                pollIntervalMs: 1,
                signal: () => {
                    /* graceful SIGTERM attempt — irrelevant here */
                },
                spawnSyncImpl: (command, args, options) => {
                    spawnCalls.push([command, args, options]);

                    return { status: 1 };
                },
                stopGraceMs: 5,
            });

            expect(result.code).toBe(1);
            // The taskkill escalation was attempted exactly once...
            expect(spawnCalls).toHaveLength(1);
            // ...and the record survives so a retry can still target the server.
            expect(readDevServerState(workdir)?.pid).toBe(4242);
            expect(lines.some((line) => line.level === "error" && line.message.includes("survived the force-kill"))).toBe(true);
        });
    });
});
