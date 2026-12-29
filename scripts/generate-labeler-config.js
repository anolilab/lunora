/**
 * This script is used to generate the `labeler-config.yml` file.
 *
 * Modified copy of https://github.com/TanStack/router/blob/main/scripts/generateLabelerConfig.mjs
 *
 * MIT License
 * Copyright (c) 2021-present Tanner Linsley
 */

import { readdirSync, existsSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import * as prettier from "prettier";

/** Code-unit order: `localeCompare` follows the machine's locale and ICU data, so a generated file would differ between machines. */
const compareCodeUnits = (left, right) => (left === right ? 0 : left < right ? -1 : 1);

/**
 * Pairs of package labels and their corresponding paths
 * @typedef {[string, string]} LabelerPair
 */

/**
 * @returns {Array<LabelerPair>} Pairs of package labels and their corresponding paths
 */
const readPairsFromFs = () => {
    const packagesDir = resolve("packages");

    if (!existsSync(packagesDir)) {
        console.warn("packages directory not found");
        return [];
    }

    /** @type {Array<LabelerPair>} */
    const pairs = readdirSync(packagesDir)
        .filter((name) => existsSync(join(packagesDir, name, "package.json")))
        .map((name) => [`package: ${name}`, `packages/${name}/**/*`]);

    pairs.sort((a, b) => compareCodeUnits(a[0], b[0]));

    return pairs;
};

/**
 * @param {Array<LabelerPair>} pairs
 * @returns {Promise<string>} YAML string for the labeler config
 */
const generateLabelerYaml = async (pairs) => {
    const s = (n = 1) => " ".repeat(n);

    const formattedPairs = pairs
        .map(([packageLabel, packagePath]) => {
            const result = [`'${packageLabel}':`, `${s(2)}-${s(1)}changed-files:`, `${s(4)}-${s(1)}any-glob-to-any-file:${s(1)}'${packagePath}'`].join("\n");

            return result;
        })
        .join("\n");

    const prettierConfigPath = await prettier.resolveConfigFile();

    if (!prettierConfigPath) {
        throw new Error("No Prettier config file found. Please ensure you have a Prettier config file in your project.");
    }

    console.info("using prettier config file at:", prettierConfigPath);

    const prettierConfig = await prettier.resolveConfig(prettierConfigPath);
    console.info("using resolved prettier config:", prettierConfig);

    const formattedStr = await prettier.format(formattedPairs, {
        parser: "yaml",
        ...prettierConfig,
    });

    return formattedStr;
};

const run = async () => {
    // On CI the committed labeler-config.yml is the source of truth; the
    // `--skip-ci` flag (passed from the root postinstall) short-circuits so a
    // fresh install never rewrites it. Running the script directly always
    // regenerates, so a CI sync-check (`pnpm generate:labeler && git diff`)
    // still works.
    if (process.argv.includes("--skip-ci") && process.env.CI) {
        console.info("CI detected — skipping labeler config generation.");

        return;
    }

    console.info("Generating labeler config...");

    const pairs = readPairsFromFs();

    pairs.push(["documentation", "docs/**/*"]);

    const yamlStr = await generateLabelerYaml(pairs);

    const configPath = resolve("labeler-config.yml");
    writeFileSync(configPath, yamlStr, {
        encoding: "utf-8",
    });

    console.info(`Generated labeler config at \`${configPath}\`!`);
};

try {
    run().then(() => {
        process.exit(0);
    });
} catch (error) {
    console.error("Error generating labeler config:", error);
    process.exit(1);
}
