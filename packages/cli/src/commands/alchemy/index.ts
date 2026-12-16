import type { Command, CommandExecute, CreateOptions, Toolbox } from "@visulima/cerebro";

import { OUTPUT_FORMAT_OPTION } from "../../util/output-format";

/**
 * `lunora alchemy init` — write an Alchemy 2 program (`alchemy.run.ts`) for the project's own
 * `wrangler.jsonc`. `--resources-only` declares the D1, R2, KV, queue and Vectorize resources and
 * leaves the Worker to `lunora deploy`. The handler (lazy-loaded via `loader`) holds the logic.
 */
const alchemyCommand: Command = {
    argument: { description: "init", name: "subcommand", type: String },
    description: "Generate an Alchemy 2 program from wrangler.jsonc (init [--resources-only])",
    examples: [
        ["lunora alchemy init --resources-only", "Declare the resources only; lunora deploy keeps shipping the Worker"],
        ["lunora alchemy init", "Declare the resources and the Worker (not for an app with a framework client)"],
        ["lunora alchemy init --out infra/alchemy.run.ts --force", "Write elsewhere, replacing an existing file"],
    ],
    group: "Deploy",
    loader: () =>
        import("./handler").then((m) => {
            return { default: m.execute as CommandExecute<Toolbox> };
        }),
    name: "alchemy",
    options: [
        OUTPUT_FORMAT_OPTION,
        { description: "Replace the output file when it already exists", name: "force", type: Boolean },
        { defaultValue: "alchemy.run.ts", description: "Where to write the program, relative to the project", name: "out", type: String },
        {
            description: "Declare the provisioned resources only, with no Worker or queue consumers, and return the ids to paste into wrangler.jsonc",
            name: "resources-only",
            type: Boolean,
        },
    ],
};

export { alchemyCommand };

export type AlchemyOptions = CreateOptions<{
    force: boolean | undefined;
    format: string | undefined;
    out: string | undefined;
    "resources-only": boolean | undefined;
}>;
