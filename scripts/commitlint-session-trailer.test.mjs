/**
 * The repo's commitlint config rejects a commit whose message carries a
 * `Claude-Session:` trailer, and accepts one that only mentions it in prose.
 *
 * Run: node --test scripts/commitlint-session-trailer.test.mjs
 */

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const rootDir = join(dirname(fileURLToPath(import.meta.url)), "..");

// `@commitlint/load` and `@commitlint/lint` are dependencies of `@commitlint/cli`, not of
// this repo, so pnpm's strict node_modules hides them from the root. Resolve them from the
// CLI, as scripts/check-pr-title-types.js does.
const fromCli = async (name) => {
    const require = createRequire(import.meta.url);
    const cliManifest = join(dirname(require.resolve("@commitlint/cli/package.json")), "package.json");
    const module_ = await import(pathToFileURL(createRequire(cliManifest).resolve(name)).href);

    return module_.default?.default ?? module_.default;
};

const load = await fromCli("@commitlint/load");
const lint = await fromCli("@commitlint/lint");
const { parserPreset, plugins, rules } = await load({}, { cwd: rootDir });

const check = (message) => lint(message, rules, { parserOpts: parserPreset?.parserOpts, plugins });

const subject = "fix(runtime): keep the cursor across reconnects";

test("a message without the trailer passes", async () => {
    const result = await check(`${subject}\n\nCo-Authored-By: Someone <someone@example.com>\n`);

    assert.deepEqual(result.errors, []);
});

test("a Claude-Session trailer is rejected", async () => {
    const result = await check(`${subject}\n\nCo-Authored-By: Someone <someone@example.com>\nClaude-Session: https://example.com/session_0000\n`);

    assert.deepEqual(
        result.errors.map((error) => error.name),
        ["no-session-trailer"],
    );
});

test("the trailer is matched regardless of case", async () => {
    const result = await check(`${subject}\n\nclaude-session: https://example.com/session_0000\n`);

    assert.deepEqual(
        result.errors.map((error) => error.name),
        ["no-session-trailer"],
    );
});

test("naming the trailer mid-sentence passes", async () => {
    const result = await check(`${subject}\n\nThe commit-msg hook now rejects a Claude-Session: trailer line.\n`);

    assert.deepEqual(result.errors, []);
});
