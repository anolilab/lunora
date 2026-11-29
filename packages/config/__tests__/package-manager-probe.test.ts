/**
 * The default "is this manager installed?" probe, isolated in its own file
 * because it needs `node:child_process` mocked — which the sibling suite's
 * `detectPackageManager` test deliberately does not want (it resolves the real
 * pnpm on this machine).
 */
import type { spawnSync as SpawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const spawnSync = vi.fn<(...args: ReadonlyArray<unknown>) => ReturnType<typeof SpawnSync>>(() => ({ status: 0 }) as ReturnType<typeof SpawnSync>);

vi.mock(import("node:child_process"), async (importOriginal) => {
    // Spread the real module: the factory has to satisfy the whole module shape,
    // and other consumers of `node:child_process` in this graph must keep working.
    // `vi.fn<typeof spawnSync>` collapses that four-overload signature to its last
    // member, so the double needs one cast at this seam — never over the assertions.
    return { ...(await importOriginal()), spawnSync: spawnSync as unknown as typeof SpawnSync };
});

const { detectInstalledManagers } = await import("../src/package-manager");

/** Only `installed` answers `--version` successfully. */
const installedOnly = (installed: string) => (command: unknown) => ({ status: command === installed ? 0 : 1 }) as ReturnType<typeof SpawnSync>;

/** A fresh module per test, so no test reads a package manager another test's probe found. */
const freshDetectPackageManager = async () => {
    vi.resetModules();

    const { detectPackageManager } = await import("../src/package-manager");

    return detectPackageManager;
};

describe("the default package-manager probe", () => {
    afterEach(() => {
        spawnSync.mockReset();
    });

    it("spawns each manager through a shell on Windows, where they are .cmd shims", () => {
        expect.assertions(5);

        // Since Node's CVE-2024-27980 hardening, `spawn`/`spawnSync` cannot start a
        // `.cmd` shim directly — and every package-manager CLI on Windows is one.
        // Without `shell`, the probe threw for all four managers and the catch
        // reported `false`: `detectInstalledManagers()` was ALWAYS `[]`, so `init`
        // silently skipped the install prompt and `detectPackageManager` threw for
        // a fresh directory. The repo states the hazard and this exact fix twice in
        // siblings (`post-codegen-hook.ts`, the CLI's `spawn.ts`).
        detectInstalledManagers();

        expect(spawnSync).toHaveBeenCalledTimes(4);

        // Asserted against this platform's own answer rather than a hardcoded
        // `true`: the point is that the option is COMPUTED from the platform at
        // all. It was absent entirely.
        for (const call of spawnSync.mock.calls as unknown as ReadonlyArray<[string, string[], Record<string, unknown>]>) {
            expect(call[2]).toHaveProperty("shell", process.platform === "win32");
        }
    });
});

describe("detectPackageManager's PATH probe", () => {
    let cwd: string;

    beforeEach(() => {
        // No lock file, `packageManager` field or launching manager to read, so
        // detection has to fall through to probing PATH.
        cwd = mkdtempSync(join(tmpdir(), "lunora-detect-pm-probe-"));
        vi.stubEnv("npm_config_user_agent", "");
    });

    afterEach(() => {
        spawnSync.mockReset();
        vi.unstubAllEnvs();
        rmSync(cwd, { force: true, recursive: true });
    });

    it("stops at the first installed manager", async () => {
        expect.assertions(2);

        const detectPackageManager = await freshDetectPackageManager();

        // Every probe is a `<manager> --version` spawn; probing the other three
        // after pnpm answered cost the CLI most of a second per command.
        expect(detectPackageManager(cwd)).toBe("pnpm");
        expect(spawnSync).toHaveBeenCalledTimes(1);
    });

    it("probes PATH once per process, for every directory", async () => {
        expect.assertions(4);

        const detectPackageManager = await freshDetectPackageManager();
        const other = mkdtempSync(join(tmpdir(), "lunora-detect-pm-probe-"));

        spawnSync.mockImplementation(installedOnly("yarn"));

        try {
            expect(detectPackageManager(cwd)).toBe("yarn");
            expect(detectPackageManager(cwd)).toBe("yarn");
            expect(detectPackageManager(other)).toBe("yarn");
            // pnpm, bun, yarn on the first call; nothing after.
            expect(spawnSync).toHaveBeenCalledTimes(3);
        } finally {
            rmSync(other, { force: true, recursive: true });
        }
    });

    it("still reads a lock file written after the probe answered", async () => {
        expect.assertions(3);

        const detectPackageManager = await freshDetectPackageManager();

        expect(detectPackageManager(cwd)).toBe("pnpm");

        // `init` does exactly this: its install offer may pick npm over the
        // probed default, then the CI scaffold re-detects the same directory
        // and must template npm, not the answer from before the install.
        writeFileSync(join(cwd, "package-lock.json"), "{}\n", "utf8");

        expect(detectPackageManager(cwd)).toBe("npm");
        expect(spawnSync).toHaveBeenCalledTimes(1);
    });

    it("probes again after finding nothing installed", async () => {
        expect.assertions(3);

        const detectPackageManager = await freshDetectPackageManager();

        spawnSync.mockImplementation(installedOnly("none"));

        expect(() => detectPackageManager(cwd)).toThrow(/Could not detect a package manager/u);
        expect(() => detectPackageManager(cwd)).toThrow(/Could not detect a package manager/u);
        expect(spawnSync).toHaveBeenCalledTimes(8);
    });
});
