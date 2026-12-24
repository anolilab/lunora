import type { Command, CommandExecute, CreateOptions, Toolbox } from "@visulima/cerebro";

import { OUTPUT_FORMAT_OPTION } from "../../util/output-format";

/**
 * `lunora rls explain` — ask a running Worker whether RLS allows, denies or filters
 * an operation for a caller, and which policies decided it. Metadata only; the
 * handler (lazy-loaded via `loader`) holds the logic.
 */
const rlsCommand: Command = {
    argument: { description: "explain", name: "subcommand", type: String },
    description: "Explain whether row-level security allows, denies or filters an operation for a caller, and which policies decided it",
    examples: [
        ["lunora rls explain --function docs:list --table docs --operation read --user ada", "Show the filter Ada's reads of docs are narrowed to"],
        [
            'lunora rls explain --function docs:remove --table docs --operation delete --user ada --claims \'{"roles":["admin"]}\' --row \'{"ownerId":"bob"}\'',
            "Explain a delete of one row by an admin",
        ],
        ["lunora rls explain --function docs:list --table docs --operation read --format json", "Explain the anonymous caller's reads, as JSON"],
    ],
    group: "Develop",
    loader: () =>
        import("./handler").then((m) => {
            return { default: m.execute as CommandExecute<Toolbox> };
        }),
    name: "rls",
    options: [
        { description: "Procedure whose .use(rls(...)) steps decide, e.g. docs:list", name: "function", type: String },
        { description: "Table the operation touches", name: "table", type: String },
        { description: "read | insert | update | delete | restore (the update policies, on the current row only)", name: "operation", type: String },
        { description: "The caller's user id (omit for the anonymous caller)", name: "user", type: String },
        { description: "The caller's identity claims as JSON; a roles claim sets auth.roles", name: "claims", type: String },
        {
            description: "The row as JSON: for a read, the row to judge (optional); required for a write: the document an insert passes, or the current row",
            name: "row",
            type: String,
        },
        { description: "Required for update: the row after the write, as JSON", name: "next-row", type: String },
        OUTPUT_FORMAT_OPTION,
        { description: "Target production: --url, else the production link from `lunora link` (unscoped or --env production)", name: "prod", type: Boolean },
        { description: "Accept the worker .lunora/project.json links as the --prod target (needed without --url)", name: "yes", type: Boolean },
        { description: "Worker URL (defaults to the running dev server)", name: "url", type: String },
        { description: "Admin bearer token (or LUNORA_ADMIN_TOKEN)", name: "token", type: String },
    ],
};

export { rlsCommand };

export type RlsOptions = CreateOptions<{
    claims: string | undefined;
    format: string | undefined;
    function: string | undefined;
    "next-row": string | undefined;
    operation: string | undefined;
    prod: boolean | undefined;
    row: string | undefined;
    table: string | undefined;
    token: string | undefined;
    url: string | undefined;
    user: string | undefined;
    yes: boolean | undefined;
}>;
