import type { Command, CommandExecute, CreateOptions, Toolbox } from "@visulima/cerebro";

import { OUTPUT_FORMAT_OPTION } from "../../util/output-format";

/**
 * `lunora services keygen` — make the Ed25519 key pair a signed service call needs. The private key goes to the
 * calling app (`LUNORA_SERVICE_SIGNING_KEY`), the public one to the callee in `LUNORA_SERVICE_CALLER_KEYS`. Metadata
 * only; the handler (lazy-loaded via `loader`) holds the logic.
 */
const servicesCommand: Command = {
    argument: { description: "keygen", name: "subcommand", type: String },
    description: "Set up signed service calls: generate the key pair a calling app signs with and a callee verifies with",
    examples: [
        ["lunora services keygen --app dashboard", "Print a key pair for the app `dashboard`, and the line the callee sets"],
        [
            "lunora services keygen --app dashboard --kid production-1 --output ~/keys/dashboard.key",
            "Write the private key to a new file only you can read, outside the repository, instead of printing it",
        ],
    ],
    group: "Deploy",
    loader: () =>
        import("./handler").then((m) => {
            return { default: m.execute as CommandExecute<Toolbox> };
        }),
    name: "services",
    options: [
        { description: "The calling app's id: its `serviceApp`, or the `name` in its wrangler config (required)", name: "app", type: String },
        {
            description:
                "A name for this key, so a callee can hold several and a rotation can add the new one first (default: the day and four random digits, so two keys never share one)",
            name: "kid",
            type: String,
        },
        {
            description:
                "Write the private key to this new file (mode 0600) instead of printing it; refused inside a git repository unless git ignores the path",
            name: "output",
            type: String,
        },
        OUTPUT_FORMAT_OPTION,
    ],
};

export { servicesCommand };

export type ServicesOptions = CreateOptions<{
    app: string | undefined;
    format: string | undefined;
    kid: string | undefined;
    output: string | undefined;
}>;
