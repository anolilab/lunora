/**
 * `--prod` with no `--url` targets the production worker in `.lunora/project.json`. That file travels with any
 * checkout that carries it, so the shell's admin token goes to a linked host off this machine only under `--yes`,
 * and the host is named either way. Driven through each command's handler, as the CLI runs it; only `fetch` is
 * stubbed.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { execute as adminToken } from "../../src/commands/admin-token/handler";
import { execute as backup, runBackupCommand } from "../../src/commands/backup/handler";
import { execute as exportData } from "../../src/commands/export/handler";
import { execute as importData } from "../../src/commands/import/handler";
import { execute as insights } from "../../src/commands/insights/handler";
import { execute as migrate } from "../../src/commands/migrate/dispatch";
import { executePause, executeResume } from "../../src/commands/pause/handler";
import { execute as rls } from "../../src/commands/rls/handler";
import { execute as seed } from "../../src/commands/seed/handler";
import { execute as shards } from "../../src/commands/shards/handler";

type Execute = (toolbox: never) => Promise<void> | void;

const TOKEN = "admin-token-from-shell";

const SCHEMA_SOURCE = `import { defineSchema, defineTable } from "@lunora/server";
import { v } from "@lunora/values";

export default defineSchema({ users: defineTable({ name: v.string() }) });
`;

interface Command {
    argument: string[];
    execute: Execute;
    name: string;
    options?: Record<string, unknown>;
}

const BACKUP_PITR: Command = { argument: ["pitr"], execute: backup, name: "backup pitr" };
const BACKUP_CREATE: Command = { argument: ["create"], execute: backup, name: "backup create" };

/** Every handler that resolves a `--prod` target from the link, with the arguments that reach its request. */
const COMMANDS: Command[] = [
    { argument: ["list"], execute: adminToken, name: "admin-token list" },
    BACKUP_PITR,
    BACKUP_CREATE,
    { argument: ["dump.ndjson"], execute: exportData, name: "export" },
    { argument: ["rows.ndjson"], execute: importData, name: "import" },
    { argument: [], execute: insights, name: "insights" },
    { argument: ["apply"], execute: migrate, name: "migrate apply" },
    { argument: ["status"], execute: executePause, name: "pause status" },
    { argument: [], execute: executeResume, name: "resume" },
    { argument: ["explain"], execute: rls, name: "rls explain", options: { function: "users:list", operation: "read", table: "users" } },
    { argument: [], execute: seed, name: "seed" },
    { argument: ["prune"], execute: shards, name: "shards prune", options: { dryRun: true } },
];

describe("--prod against the worker .lunora/project.json links", () => {
    let cwd: string;
    let sent: string[];
    let errors: string[];
    let linkedHost: string;

    beforeEach(() => {
        cwd = mkdtempSync(join(tmpdir(), "lunora-linked-prod-"));
        sent = [];
        errors = [];
        vi.stubEnv("LUNORA_ADMIN_TOKEN", TOKEN);
        vi.stubGlobal("fetch", async (url: string) => {
            sent.push(url);

            return Response.json({ result: {} });
        });
        vi.spyOn(process.stderr, "write").mockImplementation((chunk: string | Uint8Array) => {
            errors.push(String(chunk));

            return true;
        });
        // A fresh host per test: the logger collapses a repeated line, so two commands refusing one host would log it once.
        linkedHost = `${basename(cwd).toLowerCase()}.example`;
        mkdirSync(join(cwd, ".lunora"), { recursive: true });
        writeFileSync(join(cwd, ".lunora", "project.json"), JSON.stringify({ workerName: "app", workerUrl: `https://${linkedHost}` }));
        writeFileSync(join(cwd, "rows.ndjson"), `${JSON.stringify({ doc: { _id: "1" }, table: "users" })}\n`);
        mkdirSync(join(cwd, "lunora", "migrations"), { recursive: true });
        writeFileSync(join(cwd, "lunora", "schema.ts"), SCHEMA_SOURCE);
        writeFileSync(join(cwd, "lunora", "migrations", "0001_init.sql"), "CREATE TABLE t (id TEXT);\n");
    });

    afterEach(() => {
        rmSync(cwd, { force: true, recursive: true });
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    const run = async (command: Command, options: Record<string, unknown>): Promise<number | undefined> => {
        let exitCode: number | undefined;

        await command.execute({
            argument: command.argument,
            options: { ...command.options, ...options },
            process: {
                cwd,
                exit: (code: number) => {
                    exitCode = code;
                },
            },
            rawArgv: [],
            rawUnknown: [],
        } as never);

        return exitCode;
    };

    it.each(COMMANDS)("$name sends nothing to the linked host without --yes, and names it", async (command) => {
        expect.assertions(3);

        const code = await run(command, { prod: true });

        expect(sent.filter((url) => url.startsWith(`https://${linkedHost}`))).toStrictEqual([]);
        expect(code).toBe(2);
        expect(errors.join("")).toContain(`the target ${linkedHost} comes from .lunora/project.json`);
    });

    it("backup pitr sends the token to the linked host under --yes, and still names it", async () => {
        expect.assertions(2);

        await run(BACKUP_PITR, { prod: true, yes: true });

        expect(sent).toStrictEqual([`https://${linkedHost}/_lunora/admin/pitr`]);
        expect(errors.join("")).toContain(`sending the admin token to ${linkedHost}`);
    });

    it("backup restore sends nothing to the linked host without --yes", async () => {
        expect.assertions(3);

        const code = await run({ argument: ["restore", join(cwd, "rows.ndjson")], execute: backup, name: "backup restore" }, { prod: true });

        expect(sent).toStrictEqual([]);
        expect(code).toBe(2);
        expect(errors.join("")).toContain(`the target ${linkedHost} comes from .lunora/project.json`);
    });

    it("backup create sends the export to the linked host under --yes", async () => {
        expect.assertions(1);

        await run(BACKUP_CREATE, { prod: true, yes: true });

        expect(sent.some((url) => url.startsWith(`https://${linkedHost}/`))).toBe(true);
    });

    it("refuses a caller that passes the linked URL without saying where it came from", async () => {
        expect.assertions(2);

        const result = await runBackupCommand({
            cwd,
            logger: { error: () => 0, info: () => 0, success: () => 0, warn: () => 0 },
            prod: true,
            subcommand: "pitr",
            url: `https://${linkedHost}`,
        });

        expect(sent).toStrictEqual([]);
        expect(result.code).toBe(2);
    });

    it("backup pitr sends the token to an explicit --url without --yes", async () => {
        expect.assertions(1);

        await run(BACKUP_PITR, { prod: true, url: "https://explicit.example" });

        expect(sent).toStrictEqual(["https://explicit.example/_lunora/admin/pitr"]);
    });

    it.each([
        { argument: [], execute: seed, name: "seed --dry-run", options: { dryRun: true } },
        { argument: ["rows.ndjson"], execute: importData, name: "import --scan", options: { scan: true } },
    ])("$name --prod contacts no worker, so the link is never questioned", async (command) => {
        expect.assertions(2);

        vi.spyOn(process.stdout, "write").mockImplementation(() => true);

        // The exit code is the mode's own business (a scan of an NDJSON file is a usage error); the link is not.
        await run(command, { prod: true });

        expect(sent).toStrictEqual([]);
        expect(errors.join("")).not.toContain(".lunora/project.json");
    });

    it("backup list --prod reads the local snapshot directory without asking about the link", async () => {
        expect.assertions(2);

        const code = await run({ argument: ["list"], execute: backup, name: "backup list" }, { prod: true });

        expect(code).toBe(0);
        expect(sent).toStrictEqual([]);
    });
});
