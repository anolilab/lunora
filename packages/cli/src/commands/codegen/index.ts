import type { Command, CommandExecute, CreateOptions, Toolbox } from "@visulima/cerebro";

import { API_SPEC_HELP } from "../../util/api-spec";
import TARGET_OPTION from "../../util/deploy-target";
import { OUTPUT_FORMAT_OPTION } from "../../util/output-format";

const codegenCommand: Command = {
    description: "Run codegen for lunora/ functions and schema",
    examples: [["lunora codegen", "Generate lunora/_generated/ from your schema + functions"]],
    group: "Develop",
    loader: () =>
        import("./handler").then((m) => {
            return { default: m.execute as CommandExecute<Toolbox> };
        }),
    name: "codegen",
    options: [
        { description: `Which API spec(s) to emit: ${API_SPEC_HELP} (default openapi)`, name: "api-spec", type: String },
        { description: "Use per-module lazy imports for registered functions (opt-in; default eager)", name: "lazy-functions", type: Boolean },
        OUTPUT_FORMAT_OPTION,
        // Declare both forms with no `defaultValue`: a `--strict-advisories` synthesized by cerebro defaults to `true`,
        // and `strictAdvisories` must stay `undefined` for the CI fallback in `resolveStrictAdvisories` to run.
        {
            description: "Fail on ERROR-level advisories even locally (the gate already defaults to on in CI)",
            name: "strict-advisories",
            type: Boolean,
        },
        {
            description: "Don't fail on ERROR-level advisories (the gate defaults to on in CI, off locally)",
            name: "no-strict-advisories",
            type: Boolean,
        },
        TARGET_OPTION,
    ],
};

export { codegenCommand };

// `--no-strict-advisories` is declared as a `no-*` option; cerebro exposes it
// under the negated positive key (`strictAdvisories`) at runtime, and
// `CreateOptions` derives that camel key from the kebab one written here —
// same convention as dev's `--no-codegen` / `--no-studio` / `--no-worker`.
export type CodegenOptions = CreateOptions<{
    "api-spec": string | undefined;
    format: string | undefined;
    "lazy-functions": boolean | undefined;
    "strict-advisories": boolean | undefined;
    target: string | undefined;
}>;
