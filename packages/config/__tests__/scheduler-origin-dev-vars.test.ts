import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { validateWranglerProject } from "../src/cloudflare/wrangler-project";
import { activeWranglerEnvironment } from "../src/local-worker-env";

const ORIGIN_VAR = "LUNORA_ORIGIN_URL";

describe("scheduler origin check against the local dev env", () => {
    let root: string;

    const baseBindings = {
        durable_objects: {
            bindings: [
                { class_name: "ShardDO", name: "SHARD" },
                { class_name: "SchedulerDO", name: "SCHEDULER" },
            ],
        },
    };

    const writeWrangler = (extra: Record<string, unknown>): void => {
        writeFileSync(
            join(root, "wrangler.jsonc"),
            JSON.stringify({
                compatibility_date: "2026-01-01",
                ...baseBindings,
                main: "src/index.ts",
                migrations: [{ new_sqlite_classes: ["ShardDO", "SchedulerDO"], tag: "v1" }],
                ...extra,
            }),
        );
    };

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "lunora-origin-"));
        writeWrangler({});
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

    it("names .dev.vars and its precedence over .env in a dev front-end's definitive warning", () => {
        expect.assertions(4);

        const devWarning = validateWranglerProject({ includeLocalEnv: true, projectRoot: root }).report.warnings.find((line) => line.includes(ORIGIN_VAR));

        expect(devWarning).toContain(".dev.vars");
        expect(devWarning).toContain("takes precedence over .env");
        expect(devWarning).toContain("wrangler secret put");
        expect(devWarning).toContain("is unset or empty in the local dev env");
    });

    it("words the warning as a prompt to check, not a verdict, when no local env was resolved", () => {
        expect.assertions(5);

        const deployWarning = validateWranglerProject({ projectRoot: root }).report.warnings.find((line) => line.includes(ORIGIN_VAR));

        expect(deployWarning).not.toContain(".dev.vars");
        expect(deployWarning).not.toContain("is unset");
        expect(deployWarning).toContain("is not set in the wrangler config");
        expect(deployWarning).toContain("Unless it is set as a secret or in the dashboard");
        expect(deployWarning).toContain("ORIGIN_NOT_CONFIGURED");
    });

    it("warns when .dev.vars blanks a var the wrangler config sets", () => {
        expect.assertions(2);

        writeFileSync(join(root, ".dev.vars"), `${ORIGIN_VAR}=""\n`);
        writeWrangler({ vars: { [ORIGIN_VAR]: "https://app.example" } });

        expect(originWarnings(true)).toHaveLength(1);
        // Without the local env the config's own var still satisfies the check.
        expect(originWarnings()).toEqual([]);
    });

    it("counts a wrangler var the local files do not override", () => {
        expect.assertions(1);

        writeFileSync(join(root, ".dev.vars"), "OTHER=1\n");
        writeWrangler({ vars: { [ORIGIN_VAR]: "https://app.example" } });

        expect(originWarnings(true)).toEqual([]);
    });

    it("reports a local file it cannot read, naming it, instead of treating it as absent", () => {
        expect.assertions(3);

        mkdirSync(join(root, ".dev.vars"));

        const { warnings } = validateWranglerProject({ includeLocalEnv: true, projectRoot: root }).report;
        const unreadable = warnings.filter((line) => line.includes("could not read"));

        expect(unreadable).toHaveLength(1);
        expect(unreadable[0]).toContain(".dev.vars");
        // Falls back to the config-only check rather than going silent.
        expect(warnings.filter((line) => line.includes("is not set in the wrangler config"))).toHaveLength(1);
    });

    it("falls back silently to the config-only check on a malformed CLOUDFLARE_ flag", () => {
        expect.assertions(2);

        vi.stubEnv("CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV", "maybe");

        const { warnings } = validateWranglerProject({ includeLocalEnv: true, projectRoot: root }).report;

        expect(warnings.filter((line) => line.includes("could not read"))).toEqual([]);
        expect(warnings.filter((line) => line.includes(ORIGIN_VAR))).toHaveLength(1);
    });

    it("names the .dev.vars.<env> file wrangler reads for the environment", () => {
        expect.assertions(2);

        writeWrangler({ env: { staging: { ...baseBindings } } });
        writeFileSync(join(root, ".dev.vars.staging"), "OTHER=1\n");

        const warning = validateWranglerProject({ environment: "staging", includeLocalEnv: true, projectRoot: root }).report.warnings.find((line) =>
            line.includes(ORIGIN_VAR),
        );

        expect(warning).toContain("in .dev.vars.staging");
        expect(warning).not.toContain("takes precedence over .env");
    });

    it("says to list the var in secrets.required when a secrets block would drop it", () => {
        expect.assertions(3);

        writeWrangler({ secrets: { required: ["AUTH_SECRET"] } });
        writeFileSync(join(root, ".dev.vars"), `${ORIGIN_VAR}="http://localhost:5173"\n`);

        const warning = validateWranglerProject({ includeLocalEnv: true, projectRoot: root }).report.warnings.find((line) => line.includes(ORIGIN_VAR));

        expect(warning).toContain("add LUNORA_ORIGIN_URL to secrets.required");

        writeWrangler({ secrets: { required: ["AUTH_SECRET", ORIGIN_VAR] } });

        expect(originWarnings(true)).toEqual([]);

        writeWrangler({});

        expect(originWarnings(true)).toEqual([]);
    });

    it("reads the local env beside localConfigPath", () => {
        expect.assertions(2);

        mkdirSync(join(root, "other"));
        writeFileSync(join(root, "other", ".dev.vars"), `${ORIGIN_VAR}="http://localhost:5173"\n`);

        expect(originWarnings(true)).toHaveLength(1);

        const { warnings } = validateWranglerProject({
            includeLocalEnv: true,
            localConfigPath: join(root, "other", "wrangler.jsonc"),
            projectRoot: root,
        }).report;

        expect(warnings.filter((line) => line.includes(ORIGIN_VAR))).toEqual([]);
    });

    it("takes the vars of the config at localConfigPath, which the worker boots with", () => {
        expect.assertions(1);

        mkdirSync(join(root, "other"));
        writeFileSync(join(root, "other", "wrangler.jsonc"), JSON.stringify({ vars: { [ORIGIN_VAR]: "https://app.example.com" } }));

        const { warnings } = validateWranglerProject({
            includeLocalEnv: true,
            localConfigPath: join(root, "other", "wrangler.jsonc"),
            projectRoot: root,
        }).report;

        expect(warnings.filter((line) => line.includes(ORIGIN_VAR))).toStrictEqual([]);
    });

    it("warns, naming the file, when the config at localConfigPath does not parse", () => {
        expect.assertions(2);

        mkdirSync(join(root, "other"));
        writeFileSync(join(root, "other", "wrangler.jsonc"), "{ not json");

        const { warnings } = validateWranglerProject({
            includeLocalEnv: true,
            localConfigPath: join(root, "other", "wrangler.jsonc"),
            projectRoot: root,
        }).report;
        const unparsed = warnings.filter((line) => line.includes("could not parse"));

        expect(unparsed).toHaveLength(1);
        expect(unparsed[0]).toContain(join(root, "other", "wrangler.jsonc"));
    });

    it("does not crash on a null env map", () => {
        expect.assertions(1);

        vi.stubEnv("CLOUDFLARE_ENV", "staging");
        writeWrangler({ env: null });

        expect(() => validateWranglerProject({ includeLocalEnv: true, projectRoot: root })).not.toThrow();
    });

    it("reads the local env of localEnvironment over CLOUDFLARE_ENV", () => {
        expect.assertions(2);

        writeWrangler({ env: { staging: { ...baseBindings } } });
        writeFileSync(join(root, ".dev.vars.staging"), `${ORIGIN_VAR}="http://localhost:5173"\n`);
        vi.stubEnv("CLOUDFLARE_ENV", "");

        expect(originWarnings(true)).toHaveLength(1);

        const { warnings } = validateWranglerProject({ includeLocalEnv: true, localEnvironment: "staging", projectRoot: root }).report;

        expect(warnings.filter((line) => line.includes(ORIGIN_VAR))).toEqual([]);
    });

    it("falls back to the top level when CLOUDFLARE_ENV names no env block", () => {
        expect.assertions(2);

        vi.stubEnv("CLOUDFLARE_ENV", "ghost");
        writeFileSync(join(root, ".dev.vars"), `${ORIGIN_VAR}="http://localhost:5173"\n`);

        const { report } = validateWranglerProject({ includeLocalEnv: true, projectRoot: root });

        // A stray variable must not stop the dev server: the top level and its `.dev.vars` are checked instead.
        expect(report.errors.filter((line) => line.includes("ghost"))).toStrictEqual([]);
        expect(report.warnings.filter((line) => line.includes(ORIGIN_VAR))).toStrictEqual([]);
    });

    it.each([
        ["an inherited key", "constructor", { env: {} }],
        ["a null env block", "broken", { env: { broken: null } }],
    ])("falls back to the top level when CLOUDFLARE_ENV names %s", (_label, name, extra) => {
        expect.assertions(1);

        vi.stubEnv("CLOUDFLARE_ENV", name);
        writeWrangler(extra);

        const { report } = validateWranglerProject({ includeLocalEnv: true, projectRoot: root });

        expect(report.errors.filter((line) => line.includes(name))).toStrictEqual([]);
    });

    it("validates the environment the dev worker runs with, not the top level", () => {
        expect.assertions(1);

        // The top level carries the origin; the staging worker the dev front-end starts does not.
        writeWrangler({ env: { staging: { ...baseBindings } }, vars: { [ORIGIN_VAR]: "https://app.example.com" } });

        const { warnings } = validateWranglerProject({ includeLocalEnv: true, localEnvironment: "staging", projectRoot: root }).report;

        expect(warnings.filter((line) => line.includes(ORIGIN_VAR))).toStrictEqual([expect.stringContaining(`env.staging.vars.${ORIGIN_VAR}`)]);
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
