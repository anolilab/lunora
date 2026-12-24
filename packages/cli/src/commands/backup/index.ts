import type { Command, CommandExecute, CreateOptions, Toolbox } from "@visulima/cerebro";

import { OUTPUT_FORMAT_OPTION } from "../../util/output-format";

const backupCommand: Command = {
    argument: { description: "create | list | restore <id|file> | retention | prune | pitr", name: "subcommand", type: String },
    description: "Managed snapshot backups (create | list | restore) to a directory or an R2 bucket, plus native point-in-time recovery (pitr)",
    examples: [
        ["lunora backup create", "Snapshot every table to a backup file"],
        ["lunora backup list", "List recorded snapshots"],
        ["lunora backup list --format json", "Same, as a single JSON document on stdout"],
        ["lunora backup restore <id>", "Restore a snapshot by id"],
        ["lunora backup create --bucket default", "Snapshot into an R2 bucket instead of a directory"],
        ["lunora backup restore <id> --bucket default --verify", "Restore from R2, checksum first"],
        ["lunora backup restore <id> --mode replace --dry-run", "Show what restoring over existing rows would add, overwrite and delete"],
        ["lunora backup restore <id> --mode replace", "Restore over existing rows: each snapshot table ends up holding exactly its rows"],
        ["lunora backup retention", "Show what the platform's retention would delete next"],
        ["lunora backup prune", "Delete the snapshots past the retention window (the only command that deletes backups)"],
        ["lunora backup pitr --at 2026-06-01T00:00:00Z", "Point-in-time recovery (≤30 days)"],
    ],
    group: "Data",
    loader: () =>
        import("./handler").then((m) => {
            return { default: m.execute as CommandExecute<Toolbox> };
        }),
    name: "backup",
    options: [
        { description: "Backup directory (default .lunora-backups)", name: "dir", type: String },
        { description: "Store snapshots in this R2 bucket instead of a directory (use `default` for the app's default bucket)", name: "bucket", type: String },
        { description: "Key prefix for bucket-backed snapshots (default backups/)", name: "prefix", type: String },
        { description: "restore: verify the snapshot's checksum before importing anything", name: "verify", type: Boolean },
        {
            description:
                "restore: how rows the target already holds are treated — require-empty (default: refuse unless the snapshot's tables are empty) | append | upsert | replace (make each table match the snapshot; STOP all writes to the target first, or a row updated meanwhile is deleted)",
            name: "mode",
            type: String,
        },
        { description: "restore: print what the restore would add, overwrite and delete; write nothing", name: "dry-run", type: Boolean },
        { description: "Comma-separated table allowlist (create)", name: "tables", type: String },
        OUTPUT_FORMAT_OPTION,
        { description: "pitr: time to read/restore to (ISO or epoch-ms, ≤30 days)", name: "at", type: String },
        { description: "pitr --restore: explicit bookmark to restore to (wins over --at)", name: "bookmark", type: String },
        { description: "pitr: perform a restore instead of just reading the bookmark", name: "restore", type: Boolean },
        { description: "pitr --restore: restart the shard now so recovery applies immediately", name: "restart", type: Boolean },
        { description: "pitr: target shard key (default: root shard)", name: "shard", type: String },
        { description: "Target production: --url, else the production link from `lunora link` (unscoped or --env production)", name: "prod", type: Boolean },
        {
            description: "Confirm without prompting: a production pitr --restore, backup prune, and the worker .lunora/project.json links as the --prod target",
            name: "yes",
            type: Boolean,
        },
        { description: "Worker URL (default http://localhost:8787)", name: "url", type: String },
        {
            description: "Admin bearer token (prefer LUNORA_ADMIN_TOKEN; --token is visible to other local processes via the process table)",
            name: "token",
            type: String,
        },
    ],
};

export { backupCommand };

export type BackupOptions = CreateOptions<{
    at: string | undefined;
    bookmark: string | undefined;
    bucket: string | undefined;
    dir: string | undefined;
    "dry-run": boolean | undefined;
    format: string | undefined;
    mode: string | undefined;
    prefix: string | undefined;
    prod: boolean | undefined;
    restart: boolean | undefined;
    restore: boolean | undefined;
    shard: string | undefined;
    tables: string | undefined;
    token: string | undefined;
    url: string | undefined;
    verify: boolean | undefined;
    yes: boolean | undefined;
}>;
