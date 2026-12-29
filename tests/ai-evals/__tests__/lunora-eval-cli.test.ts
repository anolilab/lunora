import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..", "..", "..");

/**
 * Absolute path to the CLI's built `lunora` bin, read off `@lunora/cli`'s own
 * manifest rather than hard-coded, so a moved entrypoint fails here instead of
 * silently testing nothing.
 */
const lunoraBin = (): string => {
    const manifestPath = fileURLToPath(import.meta.resolve("@lunora/cli/package.json"));
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { bin?: Record<string, string> };
    const relative = manifest.bin?.["lunora"];

    if (relative === undefined) {
        throw new Error("@lunora/cli declares no `lunora` bin");
    }

    return join(dirname(manifestPath), relative);
};

interface EvalJson {
    code: number;
    data: { evals: { average?: number; items?: unknown[]; name?: string; passed?: boolean }[] };
}

/**
 * Shells out to the built binary on plain Node: vitest transforms any `.ts` it
 * is handed, even through a runtime `import()`, so a `runEvalCommand` unit test
 * passes whether or not the command can load an eval file.
 *
 * `ai-chat.eval.ts` is the subject on purpose: it reaches `./sql-readonly` through
 * an extension-less relative import, the hop a bare `import()` dies on.
 */
describe("lunora eval (built binary, plain Node)", () => {
    it("loads and runs an eval file that imports project source through extension-less relative imports", async () => {
        expect.assertions(5);

        const binary = lunoraBin();

        // A missing build is a failure, not a skip: a skipped gate is a green
        // gate that proves nothing. Upstream `@lunora/*` builds are what the
        // vis `test` target's `dependsOn: ["^build"]` arranges.
        expect(existsSync(binary)).toBe(true);

        const { stdout } = await execFileAsync(process.execPath, [binary, "eval", "--dir", "tests/ai-evals", "--format", "json"], {
            cwd: repoRoot,
            maxBuffer: 32 * 1024 * 1024,
        });

        const parsed = JSON.parse(stdout) as EvalJson;

        expect(parsed.code).toBe(0);
        expect(parsed.data.evals).toHaveLength(1);
        expect(parsed.data.evals[0]?.name).toBe("studio-ai-chat");
        // Every case is a behavioural invariant, so the set's own `threshold: 1`
        // is what `passed` was decided against.
        expect(parsed.data.evals[0]?.passed).toBe(true);
    }, 120_000);
});
