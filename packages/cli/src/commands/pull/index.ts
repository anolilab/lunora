import type { Command, CommandExecute, CreateOptions, Toolbox } from "@visulima/cerebro";

import { OUTPUT_FORMAT_OPTION } from "../../util/output-format";

const pullCommand: Command = {
    description: "Copy a deployed environment's shard data into the local dev server (read-only on the deployed side)",
    examples: [
        ["lunora pull --from staging", "Replace the local rows with a snapshot of the staging worker linked with `lunora link --env staging`"],
        ["lunora pull --from production --dry-run", "Show what pulling production would add, overwrite and delete locally; write nothing"],
        ["lunora pull --from production --tables users,orders", "Pull only some tables"],
    ],
    group: "Data",
    loader: () =>
        import("./handler").then((m) => {
            return { default: m.execute as CommandExecute<Toolbox> };
        }),
    name: "pull",
    options: [
        { description: "Environment to copy from (required; production is read only when named)", name: "from", type: String },
        { description: "Comma-separated table allowlist", name: "tables", type: String },
        { description: "Read the snapshot and print the local plan; write nothing", name: "dry-run", type: Boolean },
        {
            description: "Accept the worker linked for --from and replace local rows without asking (required when stdin is not a TTY)",
            name: "yes",
            type: Boolean,
        },
        { description: "Deployed worker URL (default: the `lunora link` record for --from)", name: "url", type: String },
        {
            description: "The deployed worker's admin token (prefer LUNORA_ADMIN_TOKEN; --token is visible to other local processes)",
            name: "token",
            type: String,
        },
        OUTPUT_FORMAT_OPTION,
    ],
};

export { pullCommand };

export type PullOptions = CreateOptions<{
    "dry-run": boolean | undefined;
    format: string | undefined;
    from: string | undefined;
    tables: string | null | undefined;
    token: string | null | undefined;
    url: string | null | undefined;
    yes: boolean | undefined;
}>;
