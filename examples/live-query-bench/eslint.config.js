import createExampleConfig from "../eslint.config.base.js";

// The benchmark harness under bench/ is measurement code, not application code. These style rules flag its sequential
// awaits, its timing arithmetic, and its helpers that are documented by name rather than JSDoc. They stay on for lunora/
// and src/, which is the Lunora app the harness drives.
const benchStyle = [
    "no-plusplus",
    "unicorn/prevent-abbreviations",
    "jsdoc/require-param",
    "jsdoc/require-returns",
    "jsdoc/require-jsdoc",
    "func-style",
    "no-await-in-loop",
    "arrow-body-style",
    "no-bitwise",
    "prefer-destructuring",
    "prefer-template",
    "dot-notation",
    "unicorn/explicit-length-check",
    "unicorn/prefer-query-selector",
    "unicorn/no-array-sort",
    "sonarjs/cognitive-complexity",
    "unicorn/numeric-separators-style",
    "unicorn/no-new-array",
    "consistent-return",
    "sonarjs/pseudo-random",
    "@typescript-eslint/restrict-template-expressions",
    "unicorn/prefer-string-replace-all",
    "promise/always-return",
];

export default createExampleConfig({
    ignores: [".lunora/**", "bench/kyber-draw/src/**"],
    overrides: [
        {
            files: ["bench/**"],
            rules: Object.fromEntries(benchStyle.map((rule) => [rule, "off"])),
        },
    ],
});
