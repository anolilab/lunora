import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import readSchemaDirectory from "../src/read-schema-directory";

const viteConfig = (plugin: string): string =>
    `import { defineConfig } from "vite";\nimport { lunora } from "@lunora/vite";\n\nconst options = { schemaDir: "backend" };\n\nexport default defineConfig({ plugins: [${plugin}] });\n`;

describe(readSchemaDirectory, () => {
    let root: string;

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "lunora-read-schema-dir-"));
    });

    afterEach(() => {
        rmSync(root, { force: true, recursive: true });
    });

    it.each([
        ["no options", "lunora()", "lunora"],
        ["options without schemaDir", "lunora({ overlay: false })", "lunora"],
        ["a literal schemaDir", 'lunora({ schemaDir: "backend" })', "backend"],
        ["a literal schemaDir after a spread", 'lunora({ ...options, schemaDir: "backend" })', "backend"],
        ["two calls with the same schemaDir", 'process.env.CI ? lunora({ schemaDir: "backend" }) : lunora({ schemaDir: "backend" })', "backend"],
    ])("reads %s", (_name, plugin, expected) => {
        expect.assertions(1);

        writeFileSync(join(root, "vite.config.ts"), viteConfig(plugin));

        expect(readSchemaDirectory(root)).toBe(expected);
    });

    it.each([
        ["a computed schemaDir", "lunora({ schemaDir: options.schemaDir })"],
        ["a shorthand schemaDir", "lunora({ schemaDir })"],
        ["spread options", "lunora({ ...options })"],
        ["an options variable", "lunora(options)"],
        ["a spread after the literal", 'lunora({ schemaDir: "lunora", ...options })'],
        ["a computed key", 'lunora({ ["schemaDir"]: "backend" })'],
        ["two calls with different schemaDirs", 'process.env.CI ? lunora({ schemaDir: "backend" }) : lunora({ schemaDir: "lunora" })'],
    ])("cannot tell the directory from %s", (_name, plugin) => {
        expect.assertions(1);

        writeFileSync(join(root, "vite.config.ts"), viteConfig(plugin));

        expect(readSchemaDirectory(root)).toBeUndefined();
    });

    it.each([
        ["a namespace import", 'import * as l from "@lunora/vite";\n\nexport default { plugins: [l.lunora({ schemaDir: "backend" })] };\n'],
        ["a local re-export", 'import { lunora } from "./plugins";\n\nexport default { plugins: [lunora({ schemaDir: "backend" })] };\n'],
    ])("reads the plugin reached through %s", (_name, config) => {
        expect.assertions(1);

        writeFileSync(join(root, "vite.config.ts"), config);

        expect(readSchemaDirectory(root)).toBe("backend");
    });

    it.each([
        [
            "vite.config.ts",
            "a default import",
            'import plugins from "@lunora/vite";\n\nexport default { plugins: [plugins.lunora({ schemaDir: "backend" })] };\n',
        ],
        ["vite.config.cjs", "require", 'const { lunora } = require("@lunora/vite");\n\nmodule.exports = { plugins: [lunora({ schemaDir: "backend" })] };\n'],
        [
            "vite.config.ts",
            "a dynamic import",
            'export default async () => ({ plugins: [(await import("@lunora/vite")).lunora({ schemaDir: "backend" })] });\n',
        ],
    ])("cannot tell the directory when %s loads the plugin through %s", (file, _name, config) => {
        expect.assertions(1);

        writeFileSync(join(root, file), config);

        expect(readSchemaDirectory(root)).toBeUndefined();
    });

    it.each([
        [
            "rsbuild.config.ts",
            'import { lunoraRsbuild } from "@lunora/rspack/rsbuild";\n\nexport default { plugins: [lunoraRsbuild({ schemaDir: "backend" })] };\n',
        ],
        [
            "rsbuild.config.mjs",
            'import { lunoraRspack } from "@lunora/rspack";\n\nexport default { tools: { rspack: { plugins: [lunoraRspack({ schemaDir: "backend" })] } } };\n',
        ],
        ["rspack.config.mjs", 'import { lunoraRspack as lunora } from "@lunora/rspack";\n\nexport default { plugins: [lunora({ schemaDir: "backend" })] };\n'],
        [
            "rspack.config.ts",
            'import { LunoraRspackPlugin } from "@lunora/rspack";\n\nexport default { plugins: [new LunoraRspackPlugin({ schemaDir: "backend" })] };\n',
        ],
    ])("reads the plugin's schemaDir from %s", (name, config) => {
        expect.assertions(1);

        writeFileSync(join(root, name), config);

        expect(readSchemaDirectory(root)).toBe("backend");
    });

    it.each([
        ["rsbuild.config.ts", 'import { lunoraRsbuild } from "@lunora/rspack/rsbuild";\n\nexport default { plugins: [lunoraRsbuild(options)] };\n'],
        [
            "rspack.config.cjs",
            'const { lunoraRspack } = require("@lunora/rspack");\n\nmodule.exports = { plugins: [lunoraRspack({ schemaDir: "backend" })] };\n',
        ],
    ])("cannot tell the directory from %s when its options or import are out of the parser's sight", (name, config) => {
        expect.assertions(1);

        writeFileSync(join(root, name), config);

        expect(readSchemaDirectory(root)).toBeUndefined();
    });

    it.each([
        ["wins when it calls the plugin", viteConfig('lunora({ schemaDir: "from-vite" })'), "from-vite"],
        ["is passed over when it does not", "export default { test: {} };\n", "from-rsbuild"],
    ])("a vite config beside an rsbuild one %s", (_name, vite, expected) => {
        expect.assertions(1);

        writeFileSync(join(root, "vite.config.ts"), vite);
        writeFileSync(
            join(root, "rsbuild.config.ts"),
            'import { lunoraRsbuild } from "@lunora/rspack/rsbuild";\n\nexport default { plugins: [lunoraRsbuild({ schemaDir: "from-rsbuild" })] };\n',
        );

        expect(readSchemaDirectory(root)).toBe(expected);
    });
});
