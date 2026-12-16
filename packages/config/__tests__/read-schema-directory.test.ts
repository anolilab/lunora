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
    ])("cannot tell the directory from %s", (_name, plugin) => {
        expect.assertions(1);

        writeFileSync(join(root, "vite.config.ts"), viteConfig(plugin));

        expect(readSchemaDirectory(root)).toBeUndefined();
    });
});
