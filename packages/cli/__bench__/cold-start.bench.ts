import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, test } from "vitest";

// Cold-start cost of the built `lunora` bin — what users actually run.
//
// Cold start is only observable across a fresh process boundary (ESM caches
// modules within a process), so each iteration spawns plain node on
// `dist/bin.mjs` and times it end-to-end, next to `node -e 0` as the floor.
//
//   - `--version` should cost about as much as the floor: the bin answers it
//     from package.json before loading the command framework.
//   - `--help` pays for cerebro plus every command's metadata. Command handlers
//     are dynamic imports inside each `execute`, and `@lunora/config/cli` must
//     stay free of codegen/ts-morph (pinned by config's cli-entry-graph test) —
//     either regression shows up here as a jump of 100 ms or more.
//
// COLUMNS/LINES stand in for a TTY: with stdout piped, cerebro otherwise spawns
// `tput` twice to size its help tables, which a real terminal never does.
const here = dirname(fileURLToPath(import.meta.url));
const packageRoot = resolve(here, "..");
const builtBin = join(packageRoot, "dist", "bin.mjs");

if (!existsSync(builtBin)) {
    throw new Error(`cold-start bench needs a built CLI — run \`pnpm --filter @lunora/cli run build:prod\` first (missing ${builtBin})`);
}

const runNode = (arguments_: ReadonlyArray<string>): void => {
    const result = spawnSync(process.execPath, arguments_, { cwd: packageRoot, env: { ...process.env, COLUMNS: "120", LINES: "40" }, stdio: "ignore" });

    if (result.status !== 0) {
        throw new Error(`node ${arguments_.join(" ")} exited ${String(result.status)}`);
    }
};

// Skipped under CI/CodSpeed: its instrumentation does not reach a child process,
// so a spawn would pay the instrumented slowdown and measure only the parent's
// wait. Run it locally.
const reduced = process.env["CODSPEED_ENV"] !== undefined || process.env["CI"] === "true";

describe.skipIf(reduced)("built lunora bin cold start", () => {
    test("node -e 0 (floor)", async ({ bench }) => {
        await bench("node -e 0 (floor)", () => {
            runNode(["-e", "0"]);
        }).run({ iterations: 20, time: 0, warmupIterations: 3 });
    });

    test("lunora --version", async ({ bench }) => {
        await bench("lunora --version", () => {
            runNode([builtBin, "--version"]);
        }).run({ iterations: 20, time: 0, warmupIterations: 3 });
    });

    test("lunora --help", async ({ bench }) => {
        await bench("lunora --help", () => {
            runNode([builtBin, "--help"]);
        }).run({ iterations: 20, time: 0, warmupIterations: 3 });
    });
});
