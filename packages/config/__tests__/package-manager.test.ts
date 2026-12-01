import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import type { PackageManagerProbe } from "../src/package-manager";
import { addArgsFor, detectInstalledManagers, detectPackageManager, execArgsFor, runScriptCommand } from "../src/package-manager";

// Passes through to the real spawn unless a test swaps the implementation, so the probe can be counted.
vi.mock(import("node:child_process"), async (importOriginal) => {
    const actual = await importOriginal();

    const passThrough = actual.spawnSync as unknown as (...arguments_: unknown[]) => { status: number | null };

    return { ...actual, spawnSync: vi.fn<(...arguments_: unknown[]) => { status: number | null }>(passThrough) as unknown as typeof actual.spawnSync };
});

describe(detectInstalledManagers, () => {
    it("keeps INSTALL_PREFERENCE order and drops managers the probe rejects", () => {
        expect.assertions(1);

        const probe: PackageManagerProbe = (manager) => manager === "yarn" || manager === "npm";

        // Preference order is pnpm > bun > yarn > npm; only yarn/npm are "installed".
        expect(detectInstalledManagers(probe)).toStrictEqual(["yarn", "npm"]);
    });

    it("is empty when nothing is installed", () => {
        expect.assertions(1);

        expect(detectInstalledManagers(() => false)).toStrictEqual([]);
    });
});

describe(detectPackageManager, () => {
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it("falls through to the installed-manager probe instead of trusting an unrecognized initiating agent name", () => {
        expect.assertions(1);

        // A directory with no lock file / `packageManager` field anywhere up the
        // tree (outside the repo) so `findPackageManagerSync` cannot resolve —
        // forcing `detectPackageManager` past step 1 into the initiating-manager
        // check.
        const cwd = mkdtempSync(join(tmpdir(), "lunora-cli-detect-pm-"));

        try {
            // An agent name `@visulima/package` cannot map to a known
            // `PackageManager` — previously this flowed straight through via an
            // unchecked cast (`initiating.name as PackageManager`), so
            // `detectPackageManager` would return the literal, un-runnable
            // string "some-unknown-tool" instead of a real package manager.
            vi.stubEnv("npm_config_user_agent", "some-unknown-tool/1.0.0");

            // The sandbox this suite runs in always has pnpm installed (it's the
            // repo's package manager), so the installed-manager probe resolves
            // deterministically to "pnpm" — never the bogus agent name, and never
            // a throw for "nothing installed".
            expect(detectPackageManager(cwd)).toBe("pnpm");
        } finally {
            rmSync(cwd, { force: true, recursive: true });
        }
    });
});

describe("detectPackageManager's PATH probe", () => {
    afterEach(() => {
        vi.unstubAllEnvs();
        vi.mocked(spawnSync).mockReset();
    });

    it("probes with PATH unset when nothing is cached yet", async () => {
        expect.assertions(2);

        // A fresh module instance: the cache starts empty, as in a new process.
        vi.resetModules();

        const fresh = await import("../src/package-manager");
        const cwd = mkdtempSync(join(tmpdir(), "lunora-cli-detect-pm-nopath-"));

        try {
            vi.stubEnv("npm_config_user_agent", "");
            vi.stubEnv("PATH", undefined);
            vi.mocked(spawnSync).mockImplementation((() => {
                return { status: 0 };
            }) as unknown as typeof spawnSync);

            expect(fresh.detectPackageManager(cwd)).toBe("pnpm");
            expect(spawnSync).toHaveBeenCalledWith("pnpm", ["--version"], expect.anything());
        } finally {
            rmSync(cwd, { force: true, recursive: true });
        }
    });

    it("probes again when PATH changes and reuses the answer while it does not", () => {
        expect.assertions(4);

        const cwd = mkdtempSync(join(tmpdir(), "lunora-cli-detect-pm-path-"));

        try {
            // No lock file and no initiating manager, so only the PATH probe can answer.
            vi.stubEnv("npm_config_user_agent", "");
            vi.mocked(spawnSync).mockImplementation((() => {
                return { status: 0 };
            }) as unknown as typeof spawnSync);
            vi.stubEnv("PATH", "/first/bin");

            expect(detectPackageManager(cwd)).toBe("pnpm");

            const afterFirst = vi.mocked(spawnSync).mock.calls.length;

            detectPackageManager(cwd);

            expect(spawnSync).toHaveBeenCalledTimes(afterFirst);

            vi.stubEnv("PATH", "/second/bin");

            expect(detectPackageManager(cwd)).toBe("pnpm");
            expect(vi.mocked(spawnSync).mock.calls.length).toBeGreaterThan(afterFirst);
        } finally {
            rmSync(cwd, { force: true, recursive: true });
        }
    });
});

describe(execArgsFor, () => {
    it("never runs an unrecognized manager string directly — pnpm's exec path is the only fallback shape", () => {
        expect.assertions(1);

        // `isKnownPackageManager` guards `detectPackageManager`'s return value, so
        // `execArgsFor` only ever receives one of the four known managers — this
        // pins the pnpm-default branch's shape as a regression guard for that contract.
        expect(execArgsFor("pnpm", "vitest", ["run"])).toStrictEqual({ args: ["exec", "vitest", "run"], command: "pnpm" });
    });
});

describe(addArgsFor, () => {
    it("renders each manager's add-dependency form", () => {
        expect.assertions(4);

        expect(addArgsFor("pnpm", ["pg"])).toStrictEqual({ args: ["add", "pg"], command: "pnpm" });
        expect(addArgsFor("npm", ["pg"])).toStrictEqual({ args: ["install", "pg"], command: "npm" });
        expect(addArgsFor("yarn", ["pg"])).toStrictEqual({ args: ["add", "pg"], command: "yarn" });
        expect(addArgsFor("bun", ["pg"])).toStrictEqual({ args: ["add", "pg"], command: "bun" });
    });

    it("adds each manager's dev-dependency flag, in its own spelling", () => {
        expect.assertions(4);

        // npm's long form, bun's lowercase -d, pnpm/yarn's -D — a flag that
        // works for one and silently no-ops (or errors) for another is worse
        // than not offering a copy-pastable command at all.
        expect(addArgsFor("pnpm", ["pg"], { dev: true })).toStrictEqual({ args: ["add", "-D", "pg"], command: "pnpm" });
        expect(addArgsFor("npm", ["pg"], { dev: true })).toStrictEqual({ args: ["install", "--save-dev", "pg"], command: "npm" });
        expect(addArgsFor("yarn", ["pg"], { dev: true })).toStrictEqual({ args: ["add", "-D", "pg"], command: "yarn" });
        expect(addArgsFor("bun", ["pg"], { dev: true })).toStrictEqual({ args: ["add", "-d", "pg"], command: "bun" });
    });

    it("adds every requested package, not just the first", () => {
        expect.assertions(1);

        expect(addArgsFor("pnpm", ["pg", "mysql2"])).toStrictEqual({ args: ["add", "pg", "mysql2"], command: "pnpm" });
    });
});

describe(runScriptCommand, () => {
    it("renders each manager's script-run form", () => {
        expect.assertions(3);

        expect(runScriptCommand("npm", "dev")).toBe("npm run dev");
        expect(runScriptCommand("bun", "dev")).toBe("bun run dev");
        expect(runScriptCommand("pnpm", "dev")).toBe("pnpm dev");
    });
});
