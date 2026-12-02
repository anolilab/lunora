import type { Command, CommandExecute, CreateOptions, Toolbox } from "@visulima/cerebro";

import { OUTPUT_FORMAT_OPTION } from "../../util/output-format";

/**
 * `lunora auth seed <file>` — make sure the accounts in a JSON file exist on a worker, through the admin-token-gated
 * auth plane. Metadata only; the handler (lazy-loaded via `loader`) holds the logic.
 */
const authCommand: Command = {
    argument: { description: "seed <file>", name: "args", type: String },
    description: "Seed real, sign-in-able accounts and organizations on a worker from a JSON file; safe to repeat",
    examples: [
        ["lunora auth seed accounts.json --password-env SEED_PASSWORD", "Ensure the accounts on the local dev worker, one shared password from $SEED_PASSWORD"],
        ["lunora auth seed accounts.json --dry-run", "Validate the file and print what would be ensured, without any request"],
        [
            "lunora auth seed accounts.json --prod --url https://staging.example.com --yes",
            "Seed a deployed worker (the admin token comes from LUNORA_ADMIN_TOKEN)",
        ],
    ],
    group: "Data",
    loader: () =>
        import("./handler").then((m) => {
            return { default: m.execute as CommandExecute<Toolbox> };
        }),
    name: "auth",
    options: [
        {
            description:
                "Environment variable holding the password for every user that names no `passwordEnv` of its own (the password is never read from an argument)",
            name: "password-env",
            type: String,
        },
        { description: "Validate the file and print the plan; sends nothing", name: "dry-run", type: Boolean },
        OUTPUT_FORMAT_OPTION,
        { description: "Target production — requires an explicit --url", name: "prod", type: Boolean },
        { description: "Worker URL (default: the running dev server, else http://localhost:8787)", name: "url", type: String },
        {
            description: "Root admin bearer token (prefer LUNORA_ADMIN_TOKEN; --token is visible to other local processes via the process table)",
            name: "token",
            type: String,
        },
        { description: "Skip the confirmation prompt when seeding a non-local/production target", name: "yes", type: Boolean },
    ],
};

export { authCommand };

export type AuthOptions = CreateOptions<{
    "dry-run": boolean | undefined;
    format: string | undefined;
    "password-env": string | undefined;
    prod: boolean | undefined;
    token: string | undefined;
    url: string | undefined;
    yes: boolean | undefined;
}>;
