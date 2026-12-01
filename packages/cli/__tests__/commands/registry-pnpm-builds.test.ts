/**
 * `pnpmDeniedBuilds`: a registry item whose dependencies carry an install script
 * pnpm 11 refuses (`ERR_PNPM_IGNORED_BUILDS`) lists it, and `lunora registry add`
 * denies it in the project's own `allowBuilds`, leaving the rest of the file and
 * every other directory alone.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parse } from "yaml";

import { runAddCommand } from "../../src/commands/registry/index";
import type { Logger } from "../../src/util/logger";

const silentLogger = (): Logger => {
    const noop = (): void => {};

    return { error: noop, info: noop, success: noop, warn: noop };
};

let registryRoot: string;
let root: string;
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

const allowBuildsOf = (path: string): Record<string, unknown> => (parse(readFileSync(path, "utf8")) as { allowBuilds: Record<string, unknown> }).allowBuilds;

const SCAFFOLDED = [
    "# pnpm reads its settings from here (the package.json `pnpm` field is no longer read).",
    "allowBuilds:",
    "    # native builds the toolchain needs",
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

        // A parent directory, so a test can give the project an ancestor workspace.
        root = mkdtempSync(join(tmpdir(), "lunora-root-"));
        workdir = join(root, "app");
        mkdirSync(join(workdir, "lunora"), { recursive: true });
        writeFileSync(join(workdir, "package.json"), JSON.stringify({ dependencies: {}, name: "demo" }, undefined, 4), "utf8");
    });

    afterEach(() => {
        rmSync(registryRoot, { force: true, recursive: true });
        rmSync(root, { force: true, recursive: true });
    });

    describe("in a pnpm project", () => {
        beforeEach(() => {
            writeFileSync(join(workdir, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n", "utf8");
        });

        it("denies the build and keeps every comment and entry already there", async () => {
            expect.assertions(4);

            writeFileSync(workspacePath(), SCAFFOLDED, "utf8");

            await expect(addFoo()).resolves.toBe(0);

            const after = readFileSync(workspacePath(), "utf8");

            expect(allowBuildsOf(workspacePath())).toStrictEqual({ "core-js-pure": false, "cpu-features": false, esbuild: true });
            expect(after).toContain("# a trailing comment the user wrote");
            expect(after).toContain("    # native builds the toolchain needs\n    'esbuild': true\n    'cpu-features': false\n");
        });

        it("is a no-op the second time", async () => {
            expect.assertions(1);

            writeFileSync(workspacePath(), SCAFFOLDED, "utf8");
            await addFoo();

            const once = readFileSync(workspacePath(), "utf8");

            await addFoo();

            expect(readFileSync(workspacePath(), "utf8")).toBe(once);
        });

        it("does not duplicate a key the file already lists in quotes", async () => {
            expect.assertions(1);

            const decided = 'allowBuilds:\n    "core-js-pure": true\n';

            writeFileSync(workspacePath(), decided, "utf8");
            await addFoo();

            expect(readFileSync(workspacePath(), "utf8")).toBe(decided);
        });

        it("leaves a version-qualified decision alone and says so", async () => {
            expect.assertions(2);

            const decided = 'allowBuilds:\n    "core-js-pure@3.47.0": true\n';
            const warnings: string[] = [];

            writeFileSync(workspacePath(), decided, "utf8");
            await runAddCommand({
                cwd: workdir,
                from: registryRoot,
                logger: { ...silentLogger(), warn: (message: string) => warnings.push(message) },
                names: ["foo"],
                yes: true,
            });

            expect(readFileSync(workspacePath(), "utf8")).toBe(decided);
            expect(warnings.filter((message) => message.includes('"core-js-pure@3.47.0"'))).toHaveLength(1);
        });

        it("matches a version-qualified scoped key to its package", async () => {
            expect.assertions(1);

            const decided = 'allowBuilds:\n    "@scope/pkg@1": true\n';

            writeItem({ pnpmDeniedBuilds: ["@scope/pkg"] });
            writeFileSync(workspacePath(), decided, "utf8");
            await addFoo();

            expect(readFileSync(workspacePath(), "utf8")).toBe(decided);
        });

        it("writes a scoped name as a key pnpm parses back", async () => {
            expect.assertions(1);

            writeItem({ pnpmDeniedBuilds: ["@scope/native-thing", "core-js-pure"] });
            // Unquoted keys already there: a scoped name copied in that style is not valid YAML.
            writeFileSync(workspacePath(), "allowBuilds:\n    esbuild: true\n", "utf8");
            await addFoo();

            expect(allowBuildsOf(workspacePath())).toStrictEqual({ "@scope/native-thing": false, "core-js-pure": false, esbuild: true });
        });

        it("creates the file when the project has none", async () => {
            expect.assertions(1);

            await addFoo();

            expect(allowBuildsOf(workspacePath())).toStrictEqual({ "core-js-pure": false });
        });

        it("leaves a flow-style allowBuilds alone", async () => {
            expect.assertions(1);

            const flow = "allowBuilds: { esbuild: true }\n";

            writeFileSync(workspacePath(), flow, "utf8");
            await addFoo();

            expect(readFileSync(workspacePath(), "utf8")).toBe(flow);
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

    it("never edits a parent workspace's file", async () => {
        expect.assertions(2);

        const parentWorkspace = join(root, "pnpm-workspace.yaml");

        writeFileSync(parentWorkspace, "packages:\n    - app\n", "utf8");
        writeFileSync(join(root, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n", "utf8");
        await addFoo();

        expect(readFileSync(parentWorkspace, "utf8")).toBe("packages:\n    - app\n");
        // Nor does it make the member a workspace root of its own.
        expect(existsSync(workspacePath())).toBe(false);
    });

    it("leaves an npm project alone even under a pnpm workspace", async () => {
        expect.assertions(2);

        const parentWorkspace = join(root, "pnpm-workspace.yaml");

        writeFileSync(parentWorkspace, "allowBuilds:\n    esbuild: true\n", "utf8");
        writeFileSync(join(workdir, "package-lock.json"), "{}\n", "utf8");

        await expect(addFoo()).resolves.toBe(0);
        expect(readFileSync(parentWorkspace, "utf8")).toBe("allowBuilds:\n    esbuild: true\n");
    });
});
