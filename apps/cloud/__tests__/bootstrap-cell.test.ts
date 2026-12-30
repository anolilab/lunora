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

    /** A dry run of staging against a `pnpm` that answers `wrangler` with `script`, a shell `case` body over its arguments. */
    const dryRun = (script: string): string => {
        writeFileSync(join(bin, "pnpm"), `#!/bin/sh\nshift 2\ncase "$*" in\n${script}\nesac\n`, { mode: 0o755 });

        return spawnSync(process.execPath, ["--experimental-strip-types", SCRIPT, "staging", "--dry-run", "--repo", "owner/name"], {
            encoding: "utf8",
            env: { PATH: bin },
        }).stdout;
    };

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

    it("asks about the cell's own account, whichever ones the login can see", () => {
        const stdout = dryRun(
            '"dispatch-namespace list") echo "$CLOUDFLARE_ACCOUNT_ID is-the-account lunora-staging";;\n*) echo "$CLOUDFLARE_ACCOUNT_ID" >&2; exit 1;;',
        );

        expect(stdout).toContain("dispatch namespace lunora-staging: exists");
        expect(stdout).toMatch(/r2 lunora-cloud-releases-staging: blocked — [\da-f]{32}\n/u);
    });

    it("reports why Cloudflare refused, not the warning or the request line before it", () => {
        const stdout = dryRun(
            String.raw`*) printf "[WARN] a pnpm setting is deprecated\n✘ [ERROR] A request to the Cloudflare API (/r2/buckets) failed.\n\n  Please enable R2 [code: 10042]\n" >&2; exit 1;;`,
        );

        expect(stdout).toContain("r2 lunora-cloud-releases-staging: blocked — Please enable R2 [code: 10042]");
        expect(stdout).toContain("dispatch namespace lunora-staging: blocked — Please enable R2 [code: 10042]");
    });

    it("names a pipeline the setup accepts, and finds the stream it creates", () => {
        const missing = dryRun('"pipelines streams list") echo "No streams found.";;\n*) exit 1;;');

        expect(missing).toMatch(/pipeline stream lunora-cloud-telemetry-staging: create by hand .* naming the pipeline lunora_cloud_telemetry_staging,/u);

        const created = dryRun('"pipelines streams list") echo "│ lunora_cloud_telemetry_staging_stream │";;\n*) exit 1;;');

        expect(created).toMatch(/pipeline stream lunora_cloud_telemetry_staging_stream: exists — set .* to its id/u);
    });
});
