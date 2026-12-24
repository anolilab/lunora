import type { Command, CommandExecute, CreateOptions, Toolbox } from "@visulima/cerebro";

import { OUTPUT_FORMAT_OPTION } from "../../util/output-format";

/**
 * `lunora admin-token create|list|rotate|revoke` — named, revocable admin tokens.
 * Metadata only; the handler (lazy-loaded via `loader`) holds the logic.
 */
const adminTokenCommand: Command = {
    argument: { description: "create <name> | list | rotate <name> | revoke <name>", name: "subcommand", type: String },
    description: "Manage named admin tokens: create one per CI job or teammate, list them, rotate one, revoke a leaked one",
    examples: [
        ["lunora admin-token create ci-deploy --prod --url https://app.example.com", "Create a token; the secret is printed once"],
        ["lunora admin-token create nightly --expires-days 30", "Create a token that stops working after 30 days"],
        ["lunora admin-token create ci-migrate --scope migrations", "Create a token that can run additive SQL migrations, and nothing else root-only"],
        ["lunora admin-token create dev-laptop --scope remote-dev:write", "Create a token `lunora dev --allow-remote-writes` can commit with"],
        ["lunora admin-token create ci-deploy --output ./ci-deploy.token", "Write the secret to a new file only you can read, instead of printing it"],
        ["lunora admin-token list", "List tokens with created / last-used / expiry"],
        [
            "lunora admin-token rotate ci-deploy --output ./ci-deploy-2.token",
            "Create ci-deploy-2 with the same scopes and lifetime; ci-deploy stops in an hour",
        ],
        ["lunora admin-token revoke ci-deploy", "Revoke a token (refused everywhere within 30 seconds)"],
    ],
    group: "Deploy",
    loader: () =>
        import("./handler").then((m) => {
            return { default: m.execute as CommandExecute<Toolbox> };
        }),
    name: "admin-token",
    options: [
        {
            description: "For `create` and `rotate` — days until the token expires (default: never; a rotation keeps the old token's lifetime)",
            name: "expires-days",
            type: Number,
        },
        {
            description:
                "For `create` — a scope the token gets, comma-separated: `migrations` runs additive SQL migrations; `remote-dev:write` lets `lunora dev --remote-data --allow-remote-writes` commit mutations; `studio:live` lets the token request the ticket for the Studio's live panels",
            name: "scope",
            type: String,
        },
        {
            description: "For `create` and `rotate` — write the token to this new file (mode 0600) instead of printing it; `rotate` requires it",
            name: "output",
            type: String,
        },
        {
            description: "For `rotate` — minutes the old token keeps working (default: 60; 0 revokes it at once)",
            name: "grace-minutes",
            type: Number,
        },
        OUTPUT_FORMAT_OPTION,
        { description: "Target production: --url, else the production link from `lunora link` (unscoped or --env production)", name: "prod", type: Boolean },
        { description: "Accept the worker .lunora/project.json links as the --prod target (needed without --url)", name: "yes", type: Boolean },
        { description: "Worker URL (defaults to the running dev server)", name: "url", type: String },
        { description: "Root admin bearer token (or LUNORA_ADMIN_TOKEN); a named token cannot manage tokens", name: "token", type: String },
    ],
};

export { adminTokenCommand };

export type AdminTokenOptions = CreateOptions<{
    "expires-days": number | undefined;
    format: string | undefined;
    "grace-minutes": number | undefined;
    output: string | undefined;
    prod: boolean | undefined;
    scope: string | undefined;
    token: string | undefined;
    url: string | undefined;
    yes: boolean | undefined;
}>;
