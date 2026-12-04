import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { validateWranglerProject } from "../src/cloudflare/wrangler-project";
import { activeWranglerEnvironment } from "../src/local-worker-env";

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
        vi.unstubAllEnvs();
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

    it("names .dev.vars and its precedence over .env in a dev front-end's warning only", () => {
        expect.assertions(4);

        const devWarning = validateWranglerProject({ includeLocalEnv: true, projectRoot: root }).report.warnings.find((line) => line.includes(ORIGIN_VAR));
        const deployWarning = validateWranglerProject({ projectRoot: root }).report.warnings.find((line) => line.includes(ORIGIN_VAR));

        expect(devWarning).toContain(".dev.vars");
        expect(devWarning).toContain("takes precedence over .env");
        expect(devWarning).toContain("wrangler secret put");
        expect(deployWarning).not.toContain(".dev.vars");
    });

    it("reads the .dev.vars.<env> of the environment it validates, not CLOUDFLARE_ENV", () => {
        expect.assertions(3);

        writeFileSync(join(root, ".dev.vars.staging"), `${ORIGIN_VAR}="http://localhost:5173"\n`);
        writeFileSync(
            join(root, "wrangler.jsonc"),
            JSON.stringify({
                compatibility_date: "2026-01-01",
                env: {
                    staging: {
                        durable_objects: {
                            bindings: [
                                { class_name: "ShardDO", name: "SHARD" },
                                { class_name: "SchedulerDO", name: "SCHEDULER" },
                            ],
                        },
                    },
                },
                main: "src/index.ts",
                migrations: [{ new_sqlite_classes: ["ShardDO", "SchedulerDO"], tag: "v1" }],
            }),
        );

        const stagingWarnings = (): string[] =>
            validateWranglerProject({ environment: "staging", includeLocalEnv: true, projectRoot: root }).report.warnings.filter((line) =>
                line.includes(ORIGIN_VAR),
            );

        vi.stubEnv("CLOUDFLARE_ENV", "");

        expect(stagingWarnings()).toEqual([]);

        // A different active environment must not change which env's files the report reads.
        vi.stubEnv("CLOUDFLARE_ENV", "production");

        expect(stagingWarnings()).toEqual([]);

        vi.unstubAllEnvs();

        expect(stagingWarnings()).toEqual([]);
    });

    describe("a merged LunoraDO app", () => {
        beforeEach(() => {
            mkdirSync(join(root, "lunora", "_generated"), { recursive: true });
            writeFileSync(join(root, "lunora", "_generated", "durableObjects.ts"), "export {};\n");
            writeFileSync(join(root, "lunora", "_generated", "scheduler.ts"), "export {};\n");
            writeFileSync(
                join(root, "wrangler.jsonc"),
                JSON.stringify({
                    compatibility_date: "2026-01-01",
                    durable_objects: { bindings: [{ class_name: "LunoraDO", name: "SHARD" }] },
                    main: "virtual:lunora/worker",
                    migrations: [{ new_sqlite_classes: ["LunoraDO"], tag: "v1" }],
                }),
            );
        });

        it("warns, naming the merged host, when no dev front-end is asking", () => {
            expect.assertions(2);

            writeFileSync(join(root, ".dev.vars"), `${ORIGIN_VAR}="http://localhost:5173"\n`);

            const warnings = originWarnings();

            expect(warnings).toHaveLength(1);
            expect(warnings[0]).toContain("the merged LunoraDO hosts the scheduler");
        });

        it("stays silent for a dev front-end when .dev.vars sets the var", () => {
            expect.assertions(1);

            writeFileSync(join(root, ".dev.vars"), `${ORIGIN_VAR}="http://localhost:5173"\n`);

            expect(originWarnings(true)).toEqual([]);
        });

        it("still warns for a dev front-end when nothing local sets the var", () => {
            expect.assertions(1);

            expect(originWarnings(true)).toHaveLength(1);
        });
    });
});

describe(activeWranglerEnvironment, () => {
    it("reads CLOUDFLARE_ENV, treating an empty or missing value as no environment", () => {
        expect.assertions(3);

        expect(activeWranglerEnvironment({ CLOUDFLARE_ENV: "staging" })).toBe("staging");
        expect(activeWranglerEnvironment({ CLOUDFLARE_ENV: "" })).toBeUndefined();
        expect(activeWranglerEnvironment({})).toBeUndefined();
    });
});
