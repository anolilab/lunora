import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { readDevServerState, writeDevServerState } from "@lunora/config";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DevOptions } from "../../src/commands/dev/index";
import { EXIT_CODE } from "../../src/util/exit-code";
import { runExecute } from "../helpers/execute";

const deployHandler = vi.hoisted(() => {
    return { evaluated: false, provisionBindings: vi.fn<() => Promise<void>>(async () => {}) };
});

// The factory runs when something evaluates the deploy handler module, so `evaluated` records a load
// even when nothing calls into it.
vi.mock(import("../../src/commands/deploy/handler"), () => {
    deployHandler.evaluated = true;

    return { provisionBindings: deployHandler.provisionBindings };
});

const { execute } = await import("../../src/commands/dev/handler");

let workdir: string;

describe("lunora dev and the deploy handler", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-cli-dev-deploy-load-"));
        // Under a detected AI agent the start takes the background path, which has its own live-record
        // check; the foreground start is the one under test.
        vi.stubEnv("LUNORA_AGENT_MODE", "0");
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        rmSync(workdir, { force: true, recursive: true });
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
        // Another live process (the runner's parent) holds the project; port 1 refuses, so the
        // incumbent is reported as recorded but not answering.
        writeDevServerState(workdir, { mode: "cli", pid: process.ppid, url: "http://127.0.0.1:1" });

        const outcome = await runExecute<DevOptions>(execute, { commandName: "dev", cwd: workdir, options: {} });

        expect(outcome.code).toBe(EXIT_CODE.UNAVAILABLE);
        expect(deployHandler.provisionBindings).not.toHaveBeenCalled();
        expect(deployHandler.evaluated).toBe(false);
        // The early check only reads: the incumbent's record is untouched.
        expect(readDevServerState(workdir)?.pid).toBe(process.ppid);
    });
});
