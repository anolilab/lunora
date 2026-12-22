import { spawnSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, describe, test } from "vitest";

import createBenchProject from "./fixture";

// Cold-start cost of the plugin: evaluating the module graph behind
// `@lunora/rspack` / `@lunora/rspack/rsbuild` and constructing the plugin, which
// is what every `rspack` / `rsbuild` command pays while loading its config.
//
// Only observable across a fresh process boundary (ESM caches modules within a
// process), so each iteration spawns `node` on a shim importing the BUILT dist —
// run `pnpm --filter "@lunora/rspack..." run build` first. The baseline arm is a
// bare `node` start, so the delta is what this package costs.
const here = dirname(fileURLToPath(import.meta.url));
const dist = resolve(here, "..", "dist");
/** Writes the three shims into `root`: a bare start, and one importing each plugin entry. */
const writeShims = (root: string): { baseline: string; rsbuild: string; rspack: string } => {
    const shim = (name: string, source: string): string => {
        const path = join(root, name);

        writeFileSync(path, source, "utf8");

        return path;
    };

    return {
        baseline: shim("baseline.mjs", ""),
        rsbuild: shim(
            "rsbuild.mjs",
            `import { lunoraRsbuild } from ${JSON.stringify(join(dist, "rsbuild.mjs"))};
lunoraRsbuild({ projectRoot: ${JSON.stringify(root)} });
`,
        ),
        rspack: shim(
            "rspack.mjs",
            `import { lunoraRspack } from ${JSON.stringify(join(dist, "index.mjs"))};
lunoraRspack({ projectRoot: ${JSON.stringify(root)} });
`,
        ),
    };
};

const run = (root: string, path: string): void => {
    const result = spawnSync(process.execPath, [path], { cwd: root, encoding: "utf8" });

    if (result.status !== 0) {
        throw new Error(`${path} exited ${String(result.status)}: ${result.stderr}`);
    }
};

// Skipped under CI/CodSpeed: its instrumentation does not reach a child process,
// so a spawn would pay the instrumented slowdown and measure only the parent's
// wait. Run it locally.
const reduced = process.env["CODSPEED_ENV"] !== undefined || process.env["CI"] === "true";

describe.skipIf(reduced)("plugin cold start (fresh node process)", () => {
    const options = { iterations: 10, time: 0, warmupIterations: 2 };
    // Inside the skipped describe, so a skipped run neither creates the fixture nor needs to remove it.
    let root = "";
    let shims: ReturnType<typeof writeShims>;

    beforeAll(() => {
        root = createBenchProject(0);
        shims = writeShims(root);
    });

    afterAll(() => {
        rmSync(root, { force: true, recursive: true });
    });

    test("baseline: bare node start", async ({ bench }) => {
        await bench("baseline: bare node start", () => {
            run(root, shims.baseline);
        }).run(options);
    });

    test("import @lunora/rspack + lunoraRspack()", async ({ bench }) => {
        await bench("import @lunora/rspack + lunoraRspack()", () => {
            run(root, shims.rspack);
        }).run(options);
    });

    test("import @lunora/rspack/rsbuild + lunoraRsbuild()", async ({ bench }) => {
        await bench("import @lunora/rspack/rsbuild + lunoraRsbuild()", () => {
            run(root, shims.rsbuild);
        }).run(options);
    });
});
