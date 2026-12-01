/**
 * `pnpmDeniedBuilds`: a registry item whose dependencies carry an install script
 * pnpm 11 refuses (`ERR_PNPM_IGNORED_BUILDS`) lists it, and `lunora registry add`
 * denies it in the project's `allowBuilds` without touching anything else there.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { runAddCommand } from "../../src/commands/registry/index";
import type { Logger } from "../../src/util/logger";

const silentLogger = (): Logger => {
    const noop = (): void => {};

    return { error: noop, info: noop, success: noop, warn: noop };
};

let registryRoot: string;
let workdir: string;

const writeItem = (manifest: Record<string, unknown>): void => {
    mkdirSync(join(registryRoot, "foo"), { recursive: true });
    writeFileSync(join(registryRoot, "foo", "foo.ts"), "export const v = 1;\n", "utf8");
    writeFileSync(
        join(registryRoot, "foo", "registry.json"),
        JSON.stringify({ files: [{ from: "foo.ts", merge: "create-or-skip", to: "lunora/foo/index.ts" }], name: "foo", ...manifest }, undefined, 2),
        "utf8",
    );
};

const addFoo = async (): Promise<number> => {
    const result = await runAddCommand({ cwd: workdir, from: registryRoot, logger: silentLogger(), names: ["foo"], yes: true });

    return result.code;
};

const workspacePath = (): string => join(workdir, "pnpm-workspace.yaml");

const SCAFFOLDED = [
    "# pnpm reads its settings from here (the package.json `pnpm` field is no longer read).",
    "allowBuilds:",
    "    'esbuild': true",
    "    'cpu-features': false",
    "",
    "# a trailing comment the user wrote",
    "",
].join("\n");

describe("lunora registry add — pnpmDeniedBuilds", () => {
    beforeEach(() => {
        registryRoot = mkdtempSync(join(tmpdir(), "lunora-reg-"));
        writeItem({ pnpmDeniedBuilds: ["core-js-pure"] });

        workdir = mkdtempSync(join(tmpdir(), "lunora-proj-"));
        mkdirSync(join(workdir, "lunora"), { recursive: true });
        writeFileSync(join(workdir, "package.json"), JSON.stringify({ dependencies: {}, name: "demo" }, undefined, 4), "utf8");
    });

    afterEach(() => {
        rmSync(registryRoot, { force: true, recursive: true });
        rmSync(workdir, { force: true, recursive: true });
    });

    it("denies the build in an existing allowBuilds block, once, keeping every other line", async () => {
        expect.assertions(4);

        writeFileSync(workspacePath(), SCAFFOLDED, "utf8");

        await expect(addFoo()).resolves.toBe(0);

        await addFoo();

        const after = readFileSync(workspacePath(), "utf8");

        expect(after.match(/'core-js-pure': false/gu)).toHaveLength(1);
        // Inserted inside the block, so pnpm reads it as an allowBuilds key.
        expect(after).toMatch(/allowBuilds:\n(?: {4}.*\n)*? {4}'core-js-pure': false\n/u);
        expect(SCAFFOLDED.split("\n").every((line) => after.split("\n").includes(line))).toBe(true);
    });

    it("leaves a build the project already decided on alone", async () => {
        expect.assertions(1);

        const decided = "allowBuilds:\n    core-js-pure: true\n";

        writeFileSync(workspacePath(), decided, "utf8");
        await addFoo();

        expect(readFileSync(workspacePath(), "utf8")).toBe(decided);
    });

    it("adds an allowBuilds block to a pnpm-workspace.yaml that has none", async () => {
        expect.assertions(2);

        writeFileSync(workspacePath(), "packages: []\n", "utf8");
        await addFoo();

        const after = readFileSync(workspacePath(), "utf8");

        expect(after.startsWith("packages: []\n")).toBe(true);
        expect(after).toMatch(/\nallowBuilds:\n(?: {4}#.*\n)? {4}'core-js-pure': false\n/u);
    });

    it("writes nothing for an npm project", async () => {
        expect.assertions(2);

        writeFileSync(join(workdir, "package-lock.json"), "{}\n", "utf8");

        await expect(addFoo()).resolves.toBe(0);
        expect(existsSync(workspacePath())).toBe(false);
    });

    it("rejects a package name that is not a plain npm name", async () => {
        expect.assertions(3);

        writeItem({ pnpmDeniedBuilds: ["evil': true\n    'x"] });
        writeFileSync(workspacePath(), SCAFFOLDED, "utf8");

        const errors: string[] = [];
        const result = await runAddCommand({
            cwd: workdir,
            from: registryRoot,
            logger: { ...silentLogger(), error: (message: string) => errors.push(message) },
            names: ["foo"],
            yes: true,
        });

        expect(result.code).toBe(1);
        expect(errors.join("\n")).toMatch(/pnpmDeniedBuilds/u);
        expect(readFileSync(workspacePath(), "utf8")).toBe(SCAFFOLDED);
    });
});
