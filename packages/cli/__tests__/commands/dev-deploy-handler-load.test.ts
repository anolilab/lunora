import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { readDevServerState, writeDevServerState } from "@lunora/config";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { DevOptions } from "../../src/commands/dev/index";
import { EXIT_CODE } from "../../src/util/exit-code";
import { runExecute } from "../helpers/execute";
import type { OtherProcess } from "../helpers/live-process";
import { startOtherProcess } from "../helpers/live-process";

const deployHandler = vi.hoisted(() => {
    return { evaluated: false, provisionBindings: vi.fn<() => Promise<void>>(async () => {}) };
});

// The factory runs when something evaluates the deploy handler module, so `evaluated` records a load
// even when nothing calls into it.
vi.mock(import("../../src/commands/deploy/handler"), () => {
    deployHandler.evaluated = true;

    return { provisionBindings: deployHandler.provisionBindings };
});

const targetResolver = vi.hoisted(() => {
    return { calls: 0 };
});

// Counts the calls and still resolves: the codegen-backed config read behind it is what a second start
// that only answers the incumbent must not pay for.
vi.mock(import("../../src/util/deploy-target-resolve"), async (importOriginal) => {
    const actual = await importOriginal();

    return {
        ...actual,
        resolveDevTargetOrError: (...arguments_: Parameters<typeof actual.resolveDevTargetOrError>) => {
            targetResolver.calls += 1;

            return actual.resolveDevTargetOrError(...arguments_);
        },
    };
});

const missingNode = vi.hoisted(() => {
    return { reason: undefined as string | undefined };
});

// What the lookup answers on a machine with Bun alone, which the one running this suite is not.
vi.mock(import("../../src/util/workerd-node"), async (importOriginal) => {
    return { ...(await importOriginal()), missingNodeForWorkerd: () => missingNode.reason };
});

const { execute, runDevCommand } = await import("../../src/commands/dev/handler");

let workdir: string;

describe("lunora dev and the deploy handler", () => {
    /** Stands in for another dev server already holding the project. */
    let other: OtherProcess;

    beforeAll(async () => {
        other = await startOtherProcess();
    });

    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-cli-dev-deploy-load-"));
        // Under a detected AI agent the start takes the background path, which has its own live-record
        // check; the foreground start is the one under test.
        vi.stubEnv("LUNORA_AGENT_MODE", "0");
        targetResolver.calls = 0;
        missingNode.reason = undefined;
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        rmSync(workdir, { force: true, recursive: true });
    });

    afterAll(() => {
        other.stop();
    });

    // The deploy handler's graph is about as large as the rest of `lunora dev`'s; `dev status` only reads
    // `.lunora/dev.json`, so it must not pay for it.
    it("answers `dev status` without loading the deploy handler", async () => {
        expect.assertions(2);

        const outcome = await runExecute<DevOptions>(execute, { argument: ["status"], commandName: "dev", cwd: workdir, options: {} });

        expect(outcome.code).toBe(0);
        expect(deployHandler.evaluated).toBe(false);
    });

    it("answers a second start from the live record before scanning bindings", async () => {
        expect.assertions(4);

        writeFileSync(join(workdir, "wrangler.jsonc"), `{ "name": "app", "main": "lunora/server.ts" }\n`);
        // Another live process holds the project; port 1 refuses, so the
        // incumbent is reported as recorded but not answering.
        writeDevServerState(workdir, { mode: "cli", pid: other.pid, startedAt: other.startedAt, url: "http://127.0.0.1:1" });

        const outcome = await runExecute<DevOptions>(execute, { commandName: "dev", cwd: workdir, options: {} });

        expect(outcome.code).toBe(EXIT_CODE.UNAVAILABLE);
        expect(deployHandler.provisionBindings).not.toHaveBeenCalled();
        expect(deployHandler.evaluated).toBe(false);
        // The early check only reads: the incumbent's record is untouched.
        expect(readDevServerState(workdir)?.pid).toBe(other.pid);
    });

    it.each([{ background: false }, { background: true }])(
        "answers a running server without asking for Node, and asks before starting one (%o)",
        async (options) => {
            expect.assertions(3);

            writeFileSync(join(workdir, "wrangler.jsonc"), `{ "name": "app", "main": "lunora/server.ts" }\n`);
            writeDevServerState(workdir, { mode: "cli", pid: other.pid, startedAt: other.startedAt, url: "http://127.0.0.1:1" });
            missingNode.reason = "no Node.js was found";

            await expect(runExecute<DevOptions>(execute, { commandName: "dev", cwd: workdir, options })).resolves.toMatchObject({
                code: EXIT_CODE.UNAVAILABLE,
            });

            rmSync(join(workdir, ".lunora"), { recursive: true });

            await expect(runExecute<DevOptions>(execute, { commandName: "dev", cwd: workdir, options })).resolves.toMatchObject({
                code: EXIT_CODE.MISSING_DEPENDENCY,
            });
            expect(readDevServerState(workdir)).toBeUndefined();
        },
    );

    it("provisions the bindings before the --remote-data sidecar copies wrangler.dev.jsonc", async () => {
        expect.assertions(1);

        const order: string[] = [];

        deployHandler.provisionBindings.mockImplementationOnce(async () => {
            order.push("provision");
        });

        await runDevCommand({
            codegen: false,
            cwd: workdir,
            flavor: "framework-worker",
            logger: { error: () => {}, info: () => {}, success: () => {}, warn: () => {} },
            materializeDev: () => {
                order.push("copy");

                return { cleanup: () => {}, configPath: join(workdir, "wrangler.sidecar-tmp.jsonc"), remoteBindings: [], withheld: [] };
            },
            remoteData: "staging",
            startRemoteData: async () => {
                return {
                    ackUrl: "http://127.0.0.1:1/ack",
                    close: async () => {},
                    environment: "staging",
                    origin: "https://app-staging.example.workers.dev",
                    persistDirectory: join(workdir, ".lunora", "remote-data", "staging"),
                    vars: {},
                    waitForAck: async () => true,
                    writes: false,
                };
            },
            startWorker: () => {
                return { exited: Promise.resolve(0), kill: () => {} };
            },
        });

        expect(order).toStrictEqual(["provision", "copy"]);
    });

    describe("beside a running server", () => {
        const holdProject = (): void => {
            writeFileSync(join(workdir, "wrangler.jsonc"), `{ "name": "app", "main": "lunora/server.ts" }\n`);
            // Another live process holds the project; port 1 refuses.
            writeDevServerState(workdir, { mode: "cli", pid: other.pid, startedAt: other.startedAt, url: "http://127.0.0.1:1" });
        };

        // `--format json` puts the thrown message in the envelope, where the two runs can be compared.
        const startWith = async (options: Partial<DevOptions>) =>
            runExecute<DevOptions & { format: string }>(execute, { commandName: "dev", cwd: workdir, options: { format: "json", ...options } });

        it.each([
            ["an invalid --api-spec", { apiSpec: "yaml" }],
            ["an unknown --target", { target: "no-such-target" }],
        ] satisfies [string, Partial<DevOptions>][])("rejects %s as it does without one", async (_label, options) => {
            expect.assertions(4);

            writeFileSync(join(workdir, "wrangler.jsonc"), `{ "name": "app", "main": "lunora/server.ts" }\n`);

            const alone = await startWith(options);

            holdProject();

            const beside = await startWith(options);

            expect(alone.code).not.toBe(0);
            expect(alone.document?.error).toBeDefined();
            expect(beside.code).toBe(alone.code);
            expect(beside.document?.error).toBe(alone.document?.error);
        });

        it("answers a valid start without resolving the deploy target", async () => {
            expect.assertions(2);

            holdProject();

            const outcome = await startWith({ apiSpec: "openapi" });

            expect(outcome.code).toBe(EXIT_CODE.UNAVAILABLE);
            expect(targetResolver.calls).toBe(0);
        });
    });
});
