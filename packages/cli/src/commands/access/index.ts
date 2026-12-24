import type { Command, CommandExecute, CreateOptions, Toolbox } from "@visulima/cerebro";

import { OUTPUT_FORMAT_OPTION } from "../../util/output-format";

/**
 * `lunora access login|logout|status` — sign in to a deployment behind
 * Cloudflare Access managed OAuth from a terminal with no browser (an SSH
 * session, a container), by approving a short code in a browser elsewhere.
 * Metadata only; the handler (lazy-loaded via `loader`) holds the logic.
 */
const accessCommand: Command = {
    argument: { description: "login <url> | logout [url] | status", name: "subcommand", type: String },
    description: "Sign in to a deployment behind Cloudflare Access by approving a code in any browser (OAuth device flow)",
    examples: [
        ["lunora access login https://app.example.com --client-id $CLIENT_ID", "Show a code to approve in a browser, then store the sign-in"],
        ["lunora access status", "List the stored sign-ins and when each lapses"],
        ["lunora access logout https://app.example.com", "Forget the sign-in for one deployment"],
        ["lunora access logout", "Forget every stored sign-in"],
    ],
    group: "Deploy",
    loader: () =>
        import("./handler").then((m) => {
            return { default: m.execute as CommandExecute<Toolbox> };
        }),
    name: "access",
    options: [
        {
            description: "For `login` — the public OAuth client id registered with the Access application (or CF_ACCESS_OAUTH_CLIENT_ID)",
            name: "client-id",
            type: String,
        },
        OUTPUT_FORMAT_OPTION,
    ],
};

export { accessCommand };

export type AccessOptions = CreateOptions<{
    "client-id": string | undefined;
    format: string | undefined;
}>;
