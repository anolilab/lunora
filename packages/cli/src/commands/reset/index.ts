import type { Command, CommandExecute, CreateOptions, Toolbox } from "@visulima/cerebro";

const resetCommand: Command = {
    description: "Clear local dev data: Miniflare and Node-target state (and .lunora-cache with --all)",
    examples: [
        ["lunora reset", "Clear local dev data"],
        ["lunora reset --all", "Also remove .lunora-cache"],
    ],
    group: "Develop",
    loader: () =>
        import("./handler").then((m) => {
            return { default: m.execute as CommandExecute<Toolbox> };
        }),
    name: "reset",
    options: [
        { description: "Also remove .lunora-cache", name: "all", type: Boolean },
        { description: "Skip the confirmation prompt (required when stdin is not a TTY)", name: "yes", type: Boolean },
    ],
};

export { resetCommand };

export type ResetOptions = CreateOptions<{ all: boolean | undefined; yes: boolean | undefined }>;
