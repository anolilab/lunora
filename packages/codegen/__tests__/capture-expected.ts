import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { runCodegen } from "../src/index";
import { GOLDEN_FIXTURES, GOLDEN_OUTPUTS, makeFixtureWorkdir } from "./golden-fixtures";

const here = dirname(fileURLToPath(import.meta.url));

for (const [fixture, goldenDirectory, only] of GOLDEN_FIXTURES) {
    const fixtureRoot = join(here, "fixtures", fixture);
    const workdir = makeFixtureWorkdir(fixtureRoot);

    // `lint: false` keeps `LUNORA_ADVISORIES` empty in the captured fixture so the
    // snapshot stays decoupled from advisor behaviour — matches the snapshot test.
    const result = runCodegen({ lint: false, projectRoot: workdir, wranglerQueueProducers: [] });
    const expectedDirectory = join(fixtureRoot, goldenDirectory);

    mkdirSync(expectedDirectory, { recursive: true });

    for (const [file, key] of GOLDEN_OUTPUTS.filter(([name]) => only === undefined || only.includes(name))) {
        const payload = result.generated[key];

        if (typeof payload !== "string") {
            throw new TypeError(`Golden output ${key} must be a string`);
        }

        writeFileSync(join(expectedDirectory, file), payload, "utf8");
    }

    // `live.ts` exists only for a project that declares a live stream, so it is captured on top of the shared outputs.
    if (result.generated.live !== "") {
        writeFileSync(join(expectedDirectory, "live.ts"), result.generated.live, "utf8");
    }

    // The workdir lives under `__tests__/fixtures` (see `makeFixtureWorkdir`), so
    // leaving it behind would show up as an untracked tree in the repo.
    rmSync(workdir, { force: true, recursive: true });

    // eslint-disable-next-line no-console -- the test captures what the plugin writes to the console
    console.log("Wrote expected fixtures to", expectedDirectory);
}
