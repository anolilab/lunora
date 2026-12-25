import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it, vi } from "vitest";

import { runEvalCommand } from "../../src/commands/eval/handler";
import type { Logger } from "../../src/util/logger";

const failures = vi.hoisted(() => {
    return { remaining: 1 };
});

vi.mock(import("jiti"), async (importOriginal) => {
    const original = await importOriginal();

    return {
        ...original,
        createJiti: ((...arguments_: Parameters<typeof original.createJiti>) => {
            if (failures.remaining > 0) {
                failures.remaining -= 1;

                throw new Error("jiti failed to initialise");
            }

            return original.createJiti(...arguments_);
        }) as typeof original.createJiti,
    };
});

const fixtureRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures");

const silentLogger: Logger = { error: () => 0, info: () => 0, success: () => 0, warn: () => 0 };

vi.setConfig({ testTimeout: 60_000 });

describe("lunora eval loader", () => {
    it("retries after a failed load instead of replaying the rejection for the rest of the process", async () => {
        expect.assertions(3);

        const cwd = join(fixtureRoot, "eval-sample");
        const first = await runEvalCommand({ cwd, logger: silentLogger });
        const second = await runEvalCommand({ cwd, logger: silentLogger });

        expect(first.code).not.toBe(0);
        expect(second.code).toBe(0);
        expect(second.evals[0]?.passed).toBe(true);
    });
});
