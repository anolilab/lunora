import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DevOptions } from "../../src/commands/dev/index";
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
    });

    afterEach(() => {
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
});
