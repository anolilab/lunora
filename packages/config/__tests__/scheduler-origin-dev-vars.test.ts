import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { validateWranglerProject } from "../src/cloudflare/wrangler-project";

const ORIGIN_VAR = "LUNORA_ORIGIN_URL";

describe("scheduler origin check against the local dev env", () => {
    let root: string;

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "lunora-origin-"));
        writeFileSync(
            join(root, "wrangler.jsonc"),
            JSON.stringify({
                compatibility_date: "2026-01-01",
                durable_objects: {
                    bindings: [
                        { class_name: "ShardDO", name: "SHARD" },
                        { class_name: "SchedulerDO", name: "SCHEDULER" },
                    ],
                },
                main: "src/index.ts",
                migrations: [{ new_sqlite_classes: ["ShardDO", "SchedulerDO"], tag: "v1" }],
            }),
        );
    });

    afterEach(() => {
        rmSync(root, { force: true, recursive: true });
    });

    const originWarnings = (includeLocalEnv?: boolean): string[] =>
        validateWranglerProject({ includeLocalEnv, projectRoot: root }).report.warnings.filter((line) => line.includes(ORIGIN_VAR));

    it("warns when the var is only in .dev.vars and the caller is not a dev front-end", () => {
        expect.assertions(1);

        writeFileSync(join(root, ".dev.vars"), `${ORIGIN_VAR}="http://localhost:5173"\n`);

        // A deploy ships neither file, so `doctor` / `deploy` must keep warning.
        expect(originWarnings()).toHaveLength(1);
    });

    it("stays silent for a dev front-end when .dev.vars sets the var", () => {
        expect.assertions(1);

        writeFileSync(join(root, ".dev.vars"), `${ORIGIN_VAR}="http://localhost:5173"\n`);

        expect(originWarnings(true)).toEqual([]);
    });

    it("stays silent for a dev front-end when .env sets it and no .dev.vars exists", () => {
        expect.assertions(1);

        writeFileSync(join(root, ".env"), `${ORIGIN_VAR}=http://localhost:5173\n`);

        expect(originWarnings(true)).toEqual([]);
    });

    it("ignores .env once a .dev.vars exists, as wrangler does", () => {
        expect.assertions(1);

        writeFileSync(join(root, ".dev.vars"), "OTHER=1\n");
        writeFileSync(join(root, ".env"), `${ORIGIN_VAR}=http://localhost:5173\n`);

        expect(originWarnings(true)).toHaveLength(1);
    });

    it("still warns for a dev front-end when no local file sets the var", () => {
        expect.assertions(1);

        expect(originWarnings(true)).toHaveLength(1);
    });
});
