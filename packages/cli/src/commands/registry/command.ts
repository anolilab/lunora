import type { Command, CommandExecute, CreateOptions, Toolbox } from "@visulima/cerebro";

import { OUTPUT_FORMAT_OPTION } from "../../util/output-format";

/**
 * `lunora registry <add|list|view|status|remove|build>` — the component-registry command.
 * Metadata only; `./handler` dispatches the subcommand. (The sibling `./index`
 * barrel stays the library entry that exports the `run*` orchestrators + types.)
 */
const registryCommand: Command = {
    argument: { description: "<add|list|view|status|remove|build> [item names…]", name: "args", type: String },
    description: "Component registry: add/list/view/remove items, or build the catalog",
    examples: [
        ["lunora registry list", "List available registry items"],
        ["lunora registry add presence", "Scaffold a registry item into lunora/"],
        ["lunora registry status", "List installed items and which of their files changed"],
        ["lunora registry remove presence", "Delete an item's files"],
        ["lunora registry build --from ./registry --check", "Verify the committed catalog is current"],
    ],
    group: "Project",
    loader: () =>
        import("./handler").then((m) => {
            return { default: m.execute as CommandExecute<Toolbox> };
        }),
    name: "registry",
    options: [
        { description: "add/remove: print the plan and stop without writing", name: "dry-run", type: Boolean },
        { description: "add: preview the file changes (content diff) and write nothing", name: "diff", type: Boolean },
        { description: "add: force-overwrite existing files (take the incoming copy)", name: "overwrite", type: Boolean },
        { description: "add: skip the package.json mutation confirmation prompt", name: "yes", type: Boolean },
        { description: "remove: delete files that have local edits too", name: "force", type: Boolean },
        { description: "Local registry root (offline; expects <name>/ subdirs)", name: "from", type: String },
        { description: "Override the remote registry source base (e.g. gh:owner/repo/registry)", name: "source", type: String },
        {
            description: "Fetch items from a git ref (branch, tag, or commit), e.g. --ref alpha. Overrides the version-derived default",
            name: "ref",
            type: String,
        },
        { description: "Permit --source values outside gh:/github:/https://", name: "allow-unsafe-source", type: Boolean },
        { ...OUTPUT_FORMAT_OPTION, description: "Output format: pretty (default) or json (add plan / list / status / remove)" },
        { description: "build: output path for the catalog (default <root>/index.json)", name: "out", type: String },
        { description: "build: verify the index is current instead of rewriting it", name: "check", type: Boolean },
    ],
};

export { registryCommand };

export type RegistryOptions = CreateOptions<{
    "allow-unsafe-source": boolean | undefined;
    check: boolean | undefined;
    diff: boolean | undefined;
    "dry-run": boolean | undefined;
    force: boolean | undefined;
    format: string | undefined;
    from: string | undefined;
    out: string | undefined;
    overwrite: boolean | undefined;
    ref: string | undefined;
    source: string | undefined;
    yes: boolean | undefined;
}>;
