import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

const SCRIPT = fileURLToPath(new URL("../scripts/bootstrap-cell.ts", import.meta.url));

/**
 * The per-resource report, with stand-ins for the two CLIs the script runs: `PATH` holds
 * nothing else, so no account and no repository can be reached.
 */
describe("bootstrap:cell", () => {
    let bin: string;

    beforeEach(() => {
        bin = mkdtempSync(join(tmpdir(), "bootstrap-cell-"));
        writeFileSync(join(bin, "gh"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    });

    afterEach(() => {
        rmSync(bin, { force: true, recursive: true });
    });

    it("reports a D1 listing that is not JSON as blocked, and carries on with the rest", () => {
        writeFileSync(join(bin, "pnpm"), '#!/bin/sh\nif [ "$3" = "d1" ]; then echo "a banner, not JSON"; exit 0; fi\necho "refused" >&2\nexit 1\n', {
            mode: 0o755,
        });

        const run = spawnSync(process.execPath, ["--experimental-strip-types", SCRIPT, "staging", "--dry-run", "--repo", "owner/name"], {
            encoding: "utf8",
            env: { PATH: bin },
        });

        expect(run.stdout).toMatch(/d1 \S+: blocked — .*did not print JSON: a banner, not JSON/u);
        expect(run.stdout).toContain("Deploy gate:");
    });
});
