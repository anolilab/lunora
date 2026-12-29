// @ts-check
import config from "@anolilab/oxfmt-config";

/**
 * The shared `@anolilab/oxfmt-config` plus what this repo needs on top. Ignore rules
 * also come from `.gitignore` and `.prettierignore`, which oxfmt reads by default.
 *
 * @type {import('oxfmt').OxfmtConfig}
 */
export default {
    ...config,
    svelte: true,
    // TOML stays out. So does Markdown: oxfmt splits wrapped paragraphs into blockquotes
    // and indented list items.
    ignorePatterns: [
        "**/*.toml",
        "**/*.md",
        "**/*.mdx",
        "examples/live-query-bench/bench/kyber-draw/index.html",
        "examples/live-query-bench/bench/kyber-draw/src/**",
    ],
    overrides: [
        { files: [".eslintrc", ".prettierrc", ".stylelintrc"], options: { parser: "json" } },
        // oxfmt caps printWidth at 320, below the shared config's 1000; package.json lines never reach it.
        { files: ["package*.json"], options: { printWidth: 320 } },
    ],
};
