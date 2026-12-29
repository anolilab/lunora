import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { exportEndLine } from "../../../../shared/export-end";
import { runBackupCommand } from "../../src/commands/backup/handler";
import type { StreamingFetchLike } from "../../src/commands/data-transfer";
import type { FetchLike } from "../../src/commands/run/handler";
import { EXIT_CODE } from "../../src/util/exit-code";
import type { Logger } from "../../src/util/logger";
import { HOSTILE_BODY, HOSTILE_BODY_INERT, rawBodyFetch, TERMINAL_CONTROL } from "../helpers/terminal-control";

const capturingLogger = (): { logger: Logger; logs: string[] } => {
    const logs: string[] = [];

    return {
        logger: {
            error: (message) => logs.push(message),
            info: (message) => logs.push(message),
            success: (message) => logs.push(message),
            warn: (message) => logs.push(message),
        },
        logs,
    };
};

const stringStream = (text: string): ReadableStream<Uint8Array> => {
    const encoder = new TextEncoder();

    return new ReadableStream<Uint8Array>({
        start(controller) {
            controller.enqueue(encoder.encode(text));
            controller.close();
        },
    });
};

/** A `fetch` double that serves the export NDJSON body. */
const exportFetch =
    (ndjson: string): StreamingFetchLike =>
    async () => {
        return { body: stringStream(ndjson), json: async () => undefined, ok: true, status: 200, text: async () => "" };
    };

const NDJSON = `${JSON.stringify({ doc: { _id: "u1" }, table: "users" })}\n${exportEndLine(1)}`;
const FIXED_NOW = (): Date => new Date("2026-06-03T12:00:00.000Z");

const capturingImportFetch =
    (calls: string[], stored = exportEndLine(0)): StreamingFetchLike =>
    async (url) => {
        // The restore reads the target's rows for the snapshot's tables before it writes; `stored` is what the target holds.
        if (url.endsWith("/_lunora/admin/export")) {
            return { body: stringStream(stored), json: async () => undefined, ok: true, status: 200, text: async () => "" };
        }

        // The check before the import writes nothing, so it is not one of the calls the import made.
        const { searchParams } = new URL(url);
        const check = searchParams.get("dryRun") === "true";
        // A worker that can replace echoes the mode, which the CLI checks before sending a row.
        const echo = searchParams.get("onConflict") === "replace" ? { onConflict: "replace" } : {};

        if (!check) {
            calls.push(url);
        }

        return {
            body: null,
            json: async () => {
                return { deleted: 0, inserted: check ? {} : { users: 1 }, ...(check ? { dryRun: true } : {}), ...echo };
            },
            ok: true,
            status: 200,
            text: async () => "",
        };
    };

let workDir: string;

describe("lunora backup", () => {
    beforeEach(() => {
        workDir = mkdtempSync(join(tmpdir(), "lunora-cli-backup-"));
    });

    afterEach(() => {
        rmSync(workDir, { force: true, recursive: true });
    });

    it("create writes a timestamped snapshot and records it in the manifest", async () => {
        expect.assertions(4);

        const { logger } = capturingLogger();

        const result = await runBackupCommand({
            cwd: workDir,
            fetchImpl: exportFetch(NDJSON),
            logger,
            now: FIXED_NOW,
            subcommand: "create",
            token: "t",
            url: "http://localhost:8787",
        });

        expect(result.code).toBe(0);

        const directory = join(workDir, ".lunora-backups");
        const manifest = JSON.parse(readFileSync(join(directory, "manifest.json"), "utf8")) as { file: string; rows: number }[];

        expect(manifest).toHaveLength(1);
        expect(manifest[0]?.rows).toBe(1);
        expect(existsSync(join(directory, manifest[0]!.file))).toBe(true);
    });

    it("writes exactly these snapshot bytes and this manifest JSON", async () => {
        expect.assertions(2);

        const { logger } = capturingLogger();

        await runBackupCommand({
            cwd: workDir,
            fetchImpl: exportFetch(NDJSON),
            logger,
            now: FIXED_NOW,
            subcommand: "create",
            tables: "users",
            token: "t",
            url: "http://localhost:8787",
        });

        // Byte-for-byte, not "it worked": moving the filesystem writes behind a
        // destination interface must not shift a single byte of what lands on
        // disk, because these bytes are what an operator restores from.
        const directory = join(workDir, ".lunora-backups");

        expect(readFileSync(join(directory, "lunora-backup-2026-06-03T12-00-00-000Z.ndjson"), "utf8")).toBe(NDJSON);

        expect(readFileSync(join(directory, "manifest.json"), "utf8")).toBe(
            `[
  {
    "bytes": 59,
    "createdAt": "2026-06-03T12:00:00.000Z",
    "file": "lunora-backup-2026-06-03T12-00-00-000Z.ndjson",
    "id": "2026-06-03T12:00:00.000Z",
    "rows": 1,
    "sha256": "29a300e1eaa2af3fcb2dfecd2fe33fac057d19ce8801cc0e2585535bcc29b4aa",
    "tables": "users"
  }
]
`,
        );
    });

    it("list prints recorded backups", async () => {
        expect.assertions(1);

        const { logger, logs } = capturingLogger();

        await runBackupCommand({
            cwd: workDir,
            fetchImpl: exportFetch(NDJSON),
            logger,
            now: FIXED_NOW,
            subcommand: "create",
            token: "t",
            url: "http://localhost:8787",
        });
        await runBackupCommand({ cwd: workDir, logger, subcommand: "list" });

        expect(logs.some((line) => line.includes("2026-06-03"))).toBe(true);
    });

    it("restore imports a snapshot resolved by its manifest id", async () => {
        expect.assertions(2);

        const { logger } = capturingLogger();

        const created = await runBackupCommand({
            cwd: workDir,
            fetchImpl: exportFetch(NDJSON),
            logger,
            now: FIXED_NOW,
            subcommand: "create",
            token: "t",
            url: "http://localhost:8787",
        });

        const importCalls: string[] = [];
        const importFetch = capturingImportFetch(importCalls);

        const result = await runBackupCommand({
            cwd: workDir,
            fetchImpl: importFetch,
            logger,
            subcommand: "restore",
            target: created.entry?.id,
            token: "t",
            url: "http://localhost:8787",
        });

        expect(result.code).toBe(0);
        expect(importCalls[0]).toContain("/_lunora/admin/import");
    });

    it("restore refuses by default when the snapshot's tables already hold rows, and writes nothing", async () => {
        expect.assertions(3);

        const { logger, logs } = capturingLogger();
        const created = await runBackupCommand({
            cwd: workDir,
            fetchImpl: exportFetch(NDJSON),
            logger,
            now: FIXED_NOW,
            subcommand: "create",
            token: "t",
            url: "http://localhost:8787",
        });
        const importCalls: string[] = [];
        const result = await runBackupCommand({
            cwd: workDir,
            fetchImpl: capturingImportFetch(importCalls, `${JSON.stringify({ doc: { _id: "live-1" }, table: "users" })}\n${exportEndLine(1)}`),
            logger,
            subcommand: "restore",
            target: created.entry?.id,
            token: "t",
            url: "http://localhost:8787",
        });

        expect(result.code).toBe(1);
        expect(importCalls).toStrictEqual([]);
        expect(logs.join("\n")).toMatch(/--mode require-empty, and the target already holds users \(1 rows\)/u);
    });

    it("restore under --format json refuses to prompt even on a TTY, so no prompt reaches the json stdout", async () => {
        expect.assertions(2);

        const { logger, logs } = capturingLogger();
        const created = await runBackupCommand({
            cwd: workDir,
            fetchImpl: exportFetch(NDJSON),
            logger,
            now: FIXED_NOW,
            subcommand: "create",
            token: "t",
            url: "http://localhost:8787",
        });
        const importCalls: string[] = [];
        const tty = Object.getOwnPropertyDescriptor(process.stdin, "isTTY");

        Object.defineProperty(process.stdin, "isTTY", { configurable: true, value: true });

        try {
            const result = await runBackupCommand({
                cwd: workDir,
                fetchImpl: capturingImportFetch(importCalls, NDJSON),
                format: "json",
                logger,
                mode: "upsert",
                subcommand: "restore",
                target: created.entry?.id,
                token: "t",
                url: "http://localhost:8787",
            });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(logs.join("\n")).toContain("cannot prompt here");
        } finally {
            if (tty === undefined) {
                delete (process.stdin as { isTTY?: boolean }).isTTY;
            } else {
                Object.defineProperty(process.stdin, "isTTY", tty);
            }
        }
    });

    it("restore says once why the worker was not written, in the log and in the result", async () => {
        expect.assertions(3);

        const file = join(workDir, "snapshot.ndjson");

        writeFileSync(file, NDJSON, "utf8");

        const { logger, logs } = capturingLogger();
        const unreachable: StreamingFetchLike = async () => {
            throw new Error("connect ECONNREFUSED");
        };
        const result = await runBackupCommand({
            cwd: workDir,
            fetchImpl: unreachable,
            logger,
            subcommand: "restore",
            target: file,
            token: "t",
            url: "http://localhost:8787",
        });

        expect(result.code).toBe(1);
        expect(result.error).toContain("was not written");
        expect(logs.filter((line) => line === result.error)).toHaveLength(1);
    });

    it("restore --mode upsert imports in overwrite mode", async () => {
        expect.assertions(2);

        const { logger } = capturingLogger();
        const created = await runBackupCommand({
            cwd: workDir,
            fetchImpl: exportFetch(NDJSON),
            logger,
            now: FIXED_NOW,
            subcommand: "create",
            token: "t",
            url: "http://localhost:8787",
        });
        const importCalls: string[] = [];
        const result = await runBackupCommand({
            cwd: workDir,
            fetchImpl: capturingImportFetch(importCalls),
            logger,
            mode: "upsert",
            subcommand: "restore",
            target: created.entry?.id,
            token: "t",
            url: "http://localhost:8787",
        });

        expect(result.code).toBe(0);
        expect(importCalls[0]).toContain("onConflict=replace");
    });

    it("create --prod with no Worker url names --url and lunora link, in the result too", async () => {
        expect.assertions(3);

        const { logger, logs } = capturingLogger();
        const result = await runBackupCommand({ cwd: workDir, logger, prod: true, subcommand: "create", token: "t" });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(result.error).toContain("--prod needs --url or a project linked to production with `lunora link`");
        expect(logs.join("\n")).toContain("--prod needs --url or a project linked to production with `lunora link`");
    });

    it("restore --bucket --prod with no backup named asks for one before the Worker", async () => {
        expect.assertions(2);

        const { logger, logs } = capturingLogger();
        const result = await runBackupCommand({ bucket: "default", cwd: workDir, logger, prod: true, subcommand: "restore", token: "t" });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(logs.join("\n")).toContain("restore requires a backup id or file path");
    });

    it.each(["create", "list", "restore"] as const)("%s --bucket --prod with no Worker url returns the hint", async (subcommand) => {
        expect.assertions(2);

        const { logger } = capturingLogger();
        const result = await runBackupCommand({ bucket: "default", cwd: workDir, logger, prod: true, subcommand, target: "any", token: "t" });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(result.error).toContain("--prod needs --url or a project linked to production with `lunora link`");
    });

    it("reports --dir with --bucket before a missing --prod Worker url", async () => {
        expect.assertions(2);

        const { logger, logs } = capturingLogger();
        const result = await runBackupCommand({ bucket: "default", cwd: workDir, dir: "backups", logger, prod: true, subcommand: "list", token: "t" });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(logs.join("\n")).toContain("does not apply alongside --bucket");
    });

    it("restore --prod with no Worker url checks the snapshot first, then names --url and lunora link", async () => {
        expect.assertions(5);

        const { logger } = capturingLogger();
        const created = await runBackupCommand({
            cwd: workDir,
            fetchImpl: exportFetch(NDJSON),
            logger,
            now: FIXED_NOW,
            subcommand: "create",
            token: "t",
            url: "http://localhost:8787",
        });

        const targetless = capturingLogger();
        const missingTarget = await runBackupCommand({ cwd: workDir, logger: targetless.logger, prod: true, subcommand: "restore", token: "t" });
        const unknown = await runBackupCommand({ cwd: workDir, logger, prod: true, subcommand: "restore", target: "no-such-backup", token: "t" });
        const noWorker = await runBackupCommand({ cwd: workDir, logger, prod: true, subcommand: "restore", target: created.entry?.id, token: "t" });

        expect(missingTarget.code).toBe(EXIT_CODE.USAGE);
        expect(targetless.logs.join("\n")).toContain("restore requires a backup id or file path");
        expect(unknown.code).toBe(EXIT_CODE.NOT_FOUND);
        expect(noWorker.code).toBe(EXIT_CODE.USAGE);
        expect(noWorker.error).toContain("--prod needs --url or a project linked to production with `lunora link`");
    });

    it("restore refuses --prod without --yes (no import request)", async () => {
        expect.assertions(2);

        const { logger } = capturingLogger();

        const created = await runBackupCommand({
            cwd: workDir,
            fetchImpl: exportFetch(NDJSON),
            logger,
            now: FIXED_NOW,
            subcommand: "create",
            token: "t",
            url: "http://localhost:8787",
        });

        const importCalls: string[] = [];
        const importFetch = capturingImportFetch(importCalls);

        const result = await runBackupCommand({
            cwd: workDir,
            fetchImpl: importFetch,
            logger,
            prod: true,
            subcommand: "restore",
            target: created.entry?.id,
            token: "t",
            url: "https://app.example.com",
        });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(importCalls).toHaveLength(0);
    });

    it("restore --dry-run --format json carries the per-table plan in its result document", async () => {
        expect.assertions(3);

        const { logger } = capturingLogger();
        const created = await runBackupCommand({
            cwd: workDir,
            fetchImpl: exportFetch(NDJSON),
            logger,
            now: FIXED_NOW,
            subcommand: "create",
            token: "t",
            url: "http://localhost:8787",
        });
        const importCalls: string[] = [];
        const result = await runBackupCommand({
            cwd: workDir,
            dryRun: true,
            fetchImpl: capturingImportFetch(importCalls, NDJSON),
            format: "json",
            logger,
            mode: "upsert",
            subcommand: "restore",
            target: created.entry?.id,
            token: "t",
            url: "http://localhost:8787",
        });

        expect(result.code).toBe(0);
        expect(importCalls).toStrictEqual([]);
        expect(result.data?.plan).toStrictEqual([{ add: 0, delete: 0, existing: 1, matched: 1, source: 1, table: "users", target: 1 }]);
    });

    it("restore proceeds with --prod when --yes confirms", async () => {
        expect.assertions(2);

        const { logger } = capturingLogger();

        const created = await runBackupCommand({
            cwd: workDir,
            fetchImpl: exportFetch(NDJSON),
            logger,
            now: FIXED_NOW,
            subcommand: "create",
            token: "t",
            url: "http://localhost:8787",
        });

        const importCalls: string[] = [];
        const importFetch = capturingImportFetch(importCalls);

        const result = await runBackupCommand({
            cwd: workDir,
            fetchImpl: importFetch,
            logger,
            prod: true,
            subcommand: "restore",
            target: created.entry?.id,
            token: "t",
            url: "https://app.example.com",
            yes: true,
        });

        expect(result.code).toBe(0);
        expect(importCalls[0]).toContain("/_lunora/admin/import");
    });

    it("restore --verify refuses a directory snapshot that no longer matches its manifest", async () => {
        expect.assertions(3);

        const { logger, logs } = capturingLogger();

        const created = await runBackupCommand({
            cwd: workDir,
            fetchImpl: exportFetch(NDJSON),
            logger,
            now: FIXED_NOW,
            subcommand: "create",
            token: "t",
            url: "http://localhost:8787",
        });

        const importCalls: string[] = [];

        const verified = await runBackupCommand({
            cwd: workDir,
            fetchImpl: capturingImportFetch(importCalls),
            logger,
            subcommand: "restore",
            target: created.entry?.id,
            token: "t",
            url: "http://localhost:8787",
            verify: true,
        });

        expect(verified.code).toBe(0);

        // Bit rot on the operator's disk is exactly what the portable tier has
        // to survive being lied to about.
        writeFileSync(join(workDir, ".lunora-backups", created.entry!.file), `${NDJSON}${NDJSON}`, "utf8");

        const result = await runBackupCommand({
            cwd: workDir,
            fetchImpl: capturingImportFetch(importCalls),
            logger,
            subcommand: "restore",
            target: created.entry?.id,
            token: "t",
            url: "http://localhost:8787",
            verify: true,
        });

        expect(result.code).toBe(1);
        expect(logs.some((line) => line.includes("does not match its recorded checksum"))).toBe(true);
    });

    it.each([
        ["a relative escape", "../../outside.ndjson"],
        ["an absolute path", "/etc/hosts"],
        ["a sibling directory sharing the prefix", "../.lunora-backups-evil/snapshot.ndjson"],
    ])("restore refuses a manifest entry that points outside the backup directory (%s)", async (_label, file) => {
        expect.assertions(3);

        const { logger, logs } = capturingLogger();
        const directory = join(workDir, ".lunora-backups");

        mkdirSync(directory, { recursive: true });
        // A manifest is data: `file` reaching out of the directory would make
        // `restore <id>` read and import a file from anywhere on disk. The shape
        // guard that accepts the entry only knows it is a string.
        writeFileSync(
            join(directory, "manifest.json"),
            `${JSON.stringify([{ bytes: 1, createdAt: "2026-06-03T12:00:00.000Z", file, id: "2026-06-03T12:00:00.000Z", rows: 1 }], undefined, 2)}\n`,
            "utf8",
        );

        const importCalls: string[] = [];

        const result = await runBackupCommand({
            cwd: workDir,
            fetchImpl: capturingImportFetch(importCalls),
            logger,
            subcommand: "restore",
            target: "2026-06-03T12:00:00.000Z",
            token: "t",
            url: "http://localhost:8787",
        });

        expect(result.code).toBe(1);
        expect(importCalls).toHaveLength(0);
        expect(logs.some((line) => line.includes("points outside"))).toBe(true);
    });

    it("restore refuses a symlink that leaves the backup directory", async () => {
        expect.assertions(3);

        const { logger, logs } = capturingLogger();
        const directory = join(workDir, ".lunora-backups");
        const outside = join(workDir, "outside.ndjson");

        mkdirSync(directory, { recursive: true });
        writeFileSync(outside, NDJSON, "utf8");
        // Nothing about this entry is suspicious as text — no `..`, not
        // absolute, and the file is right there in the directory. `resolve()`
        // is pure string manipulation and makes no filesystem query, so only
        // canonicalising both sides catches it.
        symlinkSync(outside, join(directory, "snapshot.ndjson"));
        writeFileSync(
            join(directory, "manifest.json"),
            `${JSON.stringify(
                [{ bytes: 1, createdAt: "2026-06-03T12:00:00.000Z", file: "snapshot.ndjson", id: "2026-06-03T12:00:00.000Z", rows: 1 }],
                undefined,
                2,
            )}\n`,
            "utf8",
        );

        const importCalls: string[] = [];

        const result = await runBackupCommand({
            cwd: workDir,
            fetchImpl: capturingImportFetch(importCalls),
            logger,
            subcommand: "restore",
            target: "2026-06-03T12:00:00.000Z",
            token: "t",
            url: "http://localhost:8787",
        });

        expect(result.code).toBe(1);
        expect(importCalls).toHaveLength(0);
        expect(logs.some((line) => line.includes("points outside"))).toBe(true);
    });

    it("restores through a symlink that stays inside the backup directory", async () => {
        expect.assertions(2);

        const { logger } = capturingLogger();
        const directory = join(workDir, ".lunora-backups");

        mkdirSync(join(directory, "archive"), { recursive: true });
        writeFileSync(join(directory, "archive", "real.ndjson"), NDJSON, "utf8");
        // The containment check canonicalises the backup directory too — on
        // macOS every temp directory is itself reached through a symlink, so
        // resolving only the candidate would reject perfectly good paths.
        symlinkSync(join(directory, "archive", "real.ndjson"), join(directory, "snapshot.ndjson"));
        writeFileSync(
            join(directory, "manifest.json"),
            `${JSON.stringify(
                [{ bytes: 1, createdAt: "2026-06-03T12:00:00.000Z", file: "snapshot.ndjson", id: "2026-06-03T12:00:00.000Z", rows: 1 }],
                undefined,
                2,
            )}\n`,
            "utf8",
        );

        const importCalls: string[] = [];

        const result = await runBackupCommand({
            cwd: workDir,
            fetchImpl: capturingImportFetch(importCalls),
            logger,
            subcommand: "restore",
            target: "2026-06-03T12:00:00.000Z",
            token: "t",
            url: "http://localhost:8787",
        });

        expect(result.code).toBe(0);
        expect(importCalls[0]).toContain("/_lunora/admin/import");
    });

    it("leaves no partial snapshot behind when the export fails", async () => {
        expect.assertions(4);

        const { logger } = capturingLogger();
        const failingExport: StreamingFetchLike = async () => {
            return { body: null, json: async () => undefined, ok: false, status: 500, text: async () => "boom" };
        };

        const result = await runBackupCommand({
            cwd: workDir,
            fetchImpl: failingExport,
            logger,
            now: FIXED_NOW,
            subcommand: "create",
            token: "t",
            url: "http://localhost:8787",
        });

        expect(result.code).toBe(1);
        expect(result.error).toBeDefined();

        // A half-written `.ndjson` with no manifest entry is invisible to
        // `list`, so it would sit in the operator's directory forever.
        const directory = join(workDir, ".lunora-backups");

        expect(existsSync(directory) ? readdirSync(directory) : []).toStrictEqual([]);
        expect(existsSync(join(directory, "lunora-backup-2026-06-03T12-00-00-000Z.ndjson"))).toBe(false);
    });

    it("restore fails for an unknown target", async () => {
        expect.assertions(1);

        const { logger } = capturingLogger();

        const result = await runBackupCommand({ cwd: workDir, logger, subcommand: "restore", target: "does-not-exist" });

        expect(result.code).toBe(EXIT_CODE.NOT_FOUND);
    });

    describe("retention", () => {
        const previewFetch =
            (body: unknown, calls: { method: string; url: string }[] = []): FetchLike =>
            async (url, init) => {
                calls.push({ method: init?.method ?? "GET", url });

                return {
                    headers: new Headers({ "content-type": "application/json" }),
                    json: async () => body,
                    ok: true,
                    status: 200,
                    text: async () => JSON.stringify(body),
                };
            };

        it("prints what retention would delete, phrased like the cron's own record", async () => {
            expect.assertions(4);

            const { logger, logs } = capturingLogger();
            const calls: { method: string; url: string }[] = [];

            const result = await runBackupCommand({
                cwd: workDir,
                logger,
                adminFetch: previewFetch(
                    {
                        cron: "0 3 * * *",
                        eligible: 5,
                        keep: 3,
                        prefix: "backups/",
                        wouldDelete: ["backups/lunora-backup-2026-06-01T03-00-00-000Z.ndjson.manifest.json"],
                    },
                    calls,
                ),
                subcommand: "retention",
                token: "t",
                url: "http://localhost:8787",
            });

            expect(result.code).toBe(0);
            // A read, and only a read.
            expect(calls).toStrictEqual([{ method: "GET", url: "http://localhost:8787/_lunora/admin/backup/retention" }]);
            expect(logs.some((line) => line.includes("would keep the newest 3 of 5 under backups/ and delete 1"))).toBe(true);
            // The snapshot is named, not its sidecar — that is the file an
            // operator would go looking for.
            expect(logs.some((line) => line.includes("  backups/lunora-backup-2026-06-01T03-00-00-000Z.ndjson"))).toBe(true);
        });

        it("strips terminal control sequences from the prefix and snapshot keys the worker reports", async () => {
            expect.assertions(3);

            const { logger, logs } = capturingLogger();

            await runBackupCommand({
                cwd: workDir,
                logger,
                adminFetch: previewFetch({
                    cron: "0 3 * * *",
                    eligible: 5,
                    keep: 3,
                    prefix: `p${HOSTILE_BODY}/`,
                    wouldDelete: [`p/x${HOSTILE_BODY}.ndjson.manifest.json`],
                }),
                subcommand: "retention",
                token: "t",
                url: "http://localhost:8787",
            });

            expect(logs.join("")).not.toMatch(TERMINAL_CONTROL);
            expect(logs).toContain(`backup retention would keep the newest 3 of 5 under p${HOSTILE_BODY_INERT}/ and delete 1`);
            expect(logs).toContain(`  p/x${HOSTILE_BODY_INERT}.ndjson`);
        });

        it("strips terminal control sequences from counts the worker sends as strings", async () => {
            expect.assertions(2);

            const { logger, logs } = capturingLogger();

            await runBackupCommand({
                cwd: workDir,
                logger,
                adminFetch: previewFetch({ cron: "0 3 * * *", eligible: `5${HOSTILE_BODY}`, keep: `3${HOSTILE_BODY}`, prefix: "backups/", wouldDelete: [] }),
                subcommand: "retention",
                token: "t",
                url: "http://localhost:8787",
            });

            expect(logs.join("")).not.toMatch(TERMINAL_CONTROL);
            expect(logs).toContain(`backup retention would keep the newest 3${HOSTILE_BODY_INERT} of 5${HOSTILE_BODY_INERT} under backups/ and delete 0`);
        });

        it("strips terminal control sequences from the cron a disabled retention names", async () => {
            expect.assertions(2);

            const { logger, logs } = capturingLogger();

            await runBackupCommand({
                cwd: workDir,
                logger,
                adminFetch: previewFetch({ cron: HOSTILE_BODY, eligible: 0, keep: 0, prefix: "backups/", wouldDelete: [] }),
                subcommand: "retention",
                token: "t",
                url: "http://localhost:8787",
            });

            expect(logs.join("")).not.toMatch(TERMINAL_CONTROL);
            expect(logs.some((line) => line.includes(`for cron "${HOSTILE_BODY_INERT}"`))).toBe(true);
        });

        it("fails a retention answer that is not JSON without quoting the body", async () => {
            expect.assertions(2);

            const { logger, logs } = capturingLogger();
            const message = await runBackupCommand({
                cwd: workDir,
                logger,
                adminFetch: rawBodyFetch(200, HOSTILE_BODY),
                subcommand: "retention",
                token: "t",
                url: "http://localhost:8787",
            }).then(
                (result) => `${result.error ?? ""} ${logs.join(" ")}`,
                (error_: unknown) => (error_ as Error).message,
            );

            expect(message).not.toMatch(TERMINAL_CONTROL);
            expect(message).toContain("the worker's retention answer is not JSON");
        });

        it("says so when retention is off rather than reporting an empty deletion", async () => {
            expect.assertions(2);

            const { logger, logs } = capturingLogger();

            const result = await runBackupCommand({
                cwd: workDir,
                logger,
                adminFetch: previewFetch({ cron: "0 3 * * *", eligible: 4, keep: 0, prefix: "backups/", wouldDelete: [] }),
                subcommand: "retention",
                token: "t",
                url: "http://localhost:8787",
            });

            expect(result.code).toBe(0);
            expect(logs.some((line) => line.includes("retention is off"))).toBe(true);
        });

        it("explains an empty selection on a bucket this cron never wrote to", async () => {
            expect.assertions(2);

            const { logger, logs } = capturingLogger();

            const result = await runBackupCommand({
                cwd: workDir,
                logger,
                // The legacy-bucket case: snapshots exist, none carry the marker.
                adminFetch: previewFetch({ cron: "0 3 * * *", eligible: 0, keep: 3, prefix: "backups/", wouldDelete: [] }),
                subcommand: "retention",
                token: "t",
                url: "http://localhost:8787",
            });

            expect(result.code).toBe(0);
            expect(logs.some((line) => line.includes("was written by this cron"))).toBe(true);
        });

        it("requires an admin token", async () => {
            expect.assertions(2);

            const { logger, logs } = capturingLogger();
            const previous = process.env.LUNORA_ADMIN_TOKEN;

            delete process.env.LUNORA_ADMIN_TOKEN;

            try {
                const result = await runBackupCommand({ cwd: workDir, logger, subcommand: "retention", url: "http://localhost:8787" });

                expect(result.code).toBe(EXIT_CODE.AUTH);
                expect(logs.some((line) => line.includes("admin token required"))).toBe(true);
            } finally {
                if (previous !== undefined) {
                    process.env.LUNORA_ADMIN_TOKEN = previous;
                }
            }
        });
    });

    describe("prune", () => {
        const PREVIEW = {
            cron: "0 3 * * *",
            eligible: 4,
            keep: 2,
            prefix: "backups/",
            wouldDelete: [
                "backups/lunora-backup-2026-06-01T03-00-00-000Z.ndjson.manifest.json",
                "backups/lunora-backup-2026-06-02T03-00-00-000Z.ndjson.manifest.json",
            ],
        };

        /** Serves the preview on GET and records every request; POST answers with what it deleted. */
        const pruneFetch =
            (calls: { method: string; url: string }[], preview: unknown = PREVIEW): FetchLike =>
            async (url, init) => {
                const method = init?.method ?? "GET";

                calls.push({ method, url });

                const body = method === "POST" ? { deleted: PREVIEW.wouldDelete, failed: [], ignored: 0, remaining: 0 } : preview;

                return {
                    headers: new Headers({ "content-type": "application/json" }),
                    json: async () => body,
                    ok: true,
                    status: 200,
                    text: async () => JSON.stringify(body),
                };
            };

        it("refuses to delete without confirmation when there is no TTY", async () => {
            expect.assertions(3);

            const { logger, logs } = capturingLogger();
            const calls: { method: string; url: string }[] = [];

            // vitest runs without a TTY, which is the CI/pipeline case: a prune
            // that deleted here because nobody could answer is the failure this
            // whole workstream exists to prevent.
            const result = await runBackupCommand({
                cwd: workDir,
                logger,
                adminFetch: pruneFetch(calls),
                subcommand: "prune",
                token: "t",
                url: "http://localhost:8787",
            });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(calls.map((call) => call.method)).toStrictEqual(["GET"]);
            expect(logs.some((line) => line.includes("--yes"))).toBe(true);
        });

        it("shows what will go before deleting, and deletes it with --yes", async () => {
            expect.assertions(5);

            const { logger, logs } = capturingLogger();
            const calls: { method: string; url: string }[] = [];

            const result = await runBackupCommand({
                cwd: workDir,
                logger,
                adminFetch: pruneFetch(calls),
                subcommand: "prune",
                token: "t",
                url: "http://localhost:8787",
                yes: true,
            });

            expect(result.code).toBe(0);
            // Read first, delete second — the confirmation is over the same
            // prediction `lunora backup retention` prints.
            expect(calls).toStrictEqual([
                { method: "GET", url: "http://localhost:8787/_lunora/admin/backup/retention" },
                { method: "POST", url: "http://localhost:8787/_lunora/admin/backup/prune" },
            ]);
            expect(logs.some((line) => line.includes("would keep the newest 2 of 4 under backups/ and delete 2"))).toBe(true);
            expect(logs.some((line) => line.includes("deleted 2 backup(s)"))).toBe(true);
            // The snapshot key, not the sidecar — the same string the worker's
            // own record names, so the two read as one story.
            expect(logs.some((line) => line.includes("  backups/lunora-backup-2026-06-01T03-00-00-000Z.ndjson") && !line.includes(".manifest.json"))).toBe(
                true,
            );
        });

        it("asks before deleting, and sends back exactly what was confirmed", async () => {
            expect.assertions(4);

            const { logger } = capturingLogger();
            const calls: { body?: string; method: string; url: string }[] = [];
            const asked: string[] = [];

            const recordingFetch: FetchLike = async (url, init) => {
                const method = init?.method ?? "GET";

                calls.push({ body: init?.body, method, url });

                const body = method === "POST" ? { deleted: PREVIEW.wouldDelete, failed: [], ignored: 0, remaining: 0 } : PREVIEW;

                return {
                    headers: new Headers({ "content-type": "application/json" }),
                    json: async () => body,
                    ok: true,
                    status: 200,
                    text: async () => JSON.stringify(body),
                };
            };

            const result = await runBackupCommand({
                confirm: async (prompt) => {
                    asked.push(prompt);

                    return true;
                },
                cwd: workDir,
                logger,
                adminFetch: recordingFetch,
                subcommand: "prune",
                token: "t",
                url: "http://localhost:8787",
            });

            expect(result.code).toBe(0);
            // The one safety control on an irreversible operation, actually executed.
            expect(asked).toStrictEqual(["delete 2 backup(s)? This cannot be undone. [y/N] "]);
            // The confirmed set travels with the delete, so a snapshot that
            // became eligible while the prompt was open is not swept up.
            expect(JSON.parse(calls[1]?.body ?? "{}")).toStrictEqual({ confirm: PREVIEW.wouldDelete });
            expect(calls.map((call) => call.method)).toStrictEqual(["GET", "POST"]);
        });

        it("deletes nothing when the operator declines", async () => {
            expect.assertions(3);

            const { logger, logs } = capturingLogger();
            const calls: { method: string; url: string }[] = [];

            const result = await runBackupCommand({
                confirm: async () => false,
                cwd: workDir,
                logger,
                adminFetch: pruneFetch(calls),
                subcommand: "prune",
                token: "t",
                url: "http://localhost:8787",
            });

            expect(result.code).toBe(0);
            expect(calls.map((call) => call.method)).toStrictEqual(["GET"]);
            expect(logs.some((line) => line.includes("nothing was deleted"))).toBe(true);
        });

        it("reports a partial failure as a failure", async () => {
            expect.assertions(3);

            const { logger, logs } = capturingLogger();

            const partialFetch: FetchLike = async (_url, init) => {
                const body =
                    (init?.method ?? "GET") === "POST"
                        ? { deleted: [PREVIEW.wouldDelete[0]], failed: [PREVIEW.wouldDelete[1]], ignored: 0, remaining: 2 }
                        : PREVIEW;

                return {
                    headers: new Headers({ "content-type": "application/json" }),
                    json: async () => body,
                    ok: true,
                    status: 200,
                    text: async () => JSON.stringify(body),
                };
            };

            const result = await runBackupCommand({
                cwd: workDir,
                logger,
                adminFetch: partialFetch,
                subcommand: "prune",
                token: "t",
                url: "http://localhost:8787",
                yes: true,
            });

            // A run that destroyed some backups and failed on others is not a
            // success, and the operator needs to know both halves.
            expect(result.code).toBe(1);
            expect(logs.some((line) => line.includes("could not be removed"))).toBe(true);
            expect(logs.some((line) => line.includes("run `lunora backup prune` again"))).toBe(true);
        });

        it("refuses a destination flag rather than pruning something else", async () => {
            expect.assertions(3);

            const { logger, logs } = capturingLogger();
            const calls: { method: string; url: string }[] = [];

            // `--bucket archive-2024` reads as "prune that bucket"; the worker
            // would prune whatever it is wired to. On the one command with no
            // undo, that is worth refusing over.
            const result = await runBackupCommand({
                bucket: "archive-2024",
                cwd: workDir,
                logger,
                adminFetch: pruneFetch(calls),
                subcommand: "prune",
                token: "t",
                url: "http://localhost:8787",
                yes: true,
            });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(calls).toStrictEqual([]);
            expect(logs.some((line) => line.includes("--bucket"))).toBe(true);
        });

        it("deletes nothing when the window holds everything", async () => {
            expect.assertions(3);

            const { logger, logs } = capturingLogger();
            const calls: { method: string; url: string }[] = [];

            const result = await runBackupCommand({
                cwd: workDir,
                logger,
                adminFetch: pruneFetch(calls, { ...PREVIEW, wouldDelete: [] }),
                subcommand: "prune",
                token: "t",
                url: "http://localhost:8787",
                yes: true,
            });

            expect(result.code).toBe(0);
            expect(calls.map((call) => call.method)).toStrictEqual(["GET"]);
            expect(logs.some((line) => line.includes("nothing to prune"))).toBe(true);
        });

        it("refuses when no retention window is configured", async () => {
            expect.assertions(3);

            const { logger, logs } = capturingLogger();
            const calls: { method: string; url: string }[] = [];

            const result = await runBackupCommand({
                cwd: workDir,
                logger,
                // `backupRetain` unset: there is no window, so nothing is past
                // it and a default must not be invented.
                adminFetch: pruneFetch(calls, { ...PREVIEW, keep: 0, wouldDelete: [] }),
                subcommand: "prune",
                token: "t",
                url: "http://localhost:8787",
                yes: true,
            });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(calls.map((call) => call.method)).toStrictEqual(["GET"]);
            expect(logs.some((line) => line.includes("backupRetain"))).toBe(true);
        });
    });

    describe("pitr", () => {
        interface PitrCall {
            body: string;
            url: string;
        }

        const captureFetch =
            (calls: PitrCall[], result: unknown): FetchLike =>
            async (url, init) => {
                calls.push({ body: init?.body ?? "", url });

                return {
                    json: async () => {
                        return { result };
                    },
                    ok: true,
                    status: 200,
                    text: async () => JSON.stringify({ result }),
                };
            };

        it("reads the current bookmark via getPitrBookmark on the root shard", async () => {
            expect.assertions(4);

            const { logger } = capturingLogger();
            const calls: PitrCall[] = [];

            const result = await runBackupCommand({
                cwd: workDir,
                logger,
                adminFetch: captureFetch(calls, { current: "bm-123" }),
                subcommand: "pitr",
                token: "admintok",
                url: "http://localhost:8787",
            });

            expect(result.code).toBe(0);
            expect(calls[0]?.url).toBe("http://localhost:8787/_lunora/admin/pitr");

            const body = JSON.parse(calls[0]?.body ?? "{}") as { args: Record<string, unknown>; functionPath: string };

            expect(body.functionPath).toBe("__lunora_admin__:getPitrBookmark");
            expect(body.args).toStrictEqual({});
        });

        it("previews the bookmark for a time and targets the named shard", async () => {
            expect.assertions(3);

            const { logger } = capturingLogger();
            const calls: PitrCall[] = [];

            await runBackupCommand({
                at: "2026-06-01T00:00:00.000Z",
                cwd: workDir,
                logger,
                adminFetch: captureFetch(calls, { current: "bm-now", forTime: "bm-then" }),
                shard: "tenant-7",
                subcommand: "pitr",
                token: "admintok",
                url: "http://localhost:8787",
            });

            const body = JSON.parse(calls[0]?.body ?? "{}") as { args: Record<string, unknown>; functionPath: string; shardKey?: string };

            expect(body.functionPath).toBe("__lunora_admin__:getPitrBookmark");
            expect(body.args).toStrictEqual({ time: "2026-06-01T00:00:00.000Z" });
            expect(body.shardKey).toBe("tenant-7");
        });

        it("arms a restore to an explicit bookmark with restart", async () => {
            expect.assertions(3);

            const { logger } = capturingLogger();
            const calls: PitrCall[] = [];

            const result = await runBackupCommand({
                bookmark: "bm-target",
                cwd: workDir,
                logger,
                adminFetch: captureFetch(calls, { restoredTo: "bm-target", undoBookmark: "bm-undo" }),
                restart: true,
                restore: true,
                subcommand: "pitr",
                token: "admintok",
                url: "http://localhost:8787",
            });

            expect(result.code).toBe(0);

            const body = JSON.parse(calls[0]?.body ?? "{}") as { args: Record<string, unknown>; functionPath: string };

            expect(body.functionPath).toBe("__lunora_admin__:pitrRestore");
            expect(body.args).toStrictEqual({ bookmark: "bm-target", restart: true });
        });

        it("refuses --restore without --at or --bookmark", async () => {
            expect.assertions(2);

            const { logger } = capturingLogger();
            const calls: PitrCall[] = [];

            const result = await runBackupCommand({
                cwd: workDir,
                logger,
                adminFetch: captureFetch(calls, {}),
                restore: true,
                subcommand: "pitr",
                token: "admintok",
                url: "http://localhost:8787",
            });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(calls).toHaveLength(0);
        });

        it("refuses a restore against a remote --url without --yes even when --prod is not passed", async () => {
            expect.assertions(3);

            const { logger, logs } = capturingLogger();
            const calls: PitrCall[] = [];

            const result = await runBackupCommand({
                at: "2026-06-01T00:00:00.000Z",
                cwd: workDir,
                logger,
                adminFetch: captureFetch(calls, {}),
                restore: true,
                subcommand: "pitr",
                token: "admintok",
                url: "https://app.example.com",
            });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(calls).toHaveLength(0);
            expect(logs.join("\n")).toContain("--yes");
        });

        it("restores against a remote --url once --yes confirms it", async () => {
            expect.assertions(2);

            const { logger } = capturingLogger();
            const calls: PitrCall[] = [];

            const result = await runBackupCommand({
                at: "2026-06-01T00:00:00.000Z",
                cwd: workDir,
                logger,
                adminFetch: captureFetch(calls, { restoredTo: "bm", undoBookmark: "bm-undo" }),
                restore: true,
                subcommand: "pitr",
                token: "admintok",
                url: "https://app.example.com",
                yes: true,
            });

            expect(result.code).toBe(0);
            expect(calls).toHaveLength(1);
        });

        it("refuses a production restore without --yes", async () => {
            expect.assertions(2);

            const { logger } = capturingLogger();
            const calls: PitrCall[] = [];

            const result = await runBackupCommand({
                at: "2026-06-01T00:00:00.000Z",
                cwd: workDir,
                logger,
                adminFetch: captureFetch(calls, {}),
                prod: true,
                restore: true,
                subcommand: "pitr",
                token: "admintok",
                url: "https://app.example.com",
            });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(calls).toHaveLength(0);
        });

        it("requires an admin token", async () => {
            expect.assertions(1);

            const { logger } = capturingLogger();
            const previous = process.env.LUNORA_ADMIN_TOKEN;

            delete process.env.LUNORA_ADMIN_TOKEN;

            try {
                const result = await runBackupCommand({ cwd: workDir, logger, subcommand: "pitr", url: "http://localhost:8787" });

                expect(result.code).toBe(EXIT_CODE.AUTH);
            } finally {
                if (previous !== undefined) {
                    process.env.LUNORA_ADMIN_TOKEN = previous;
                }
            }
        });

        it("falls back to the .dev.vars token against a local worker", async () => {
            expect.assertions(1);

            const { logger } = capturingLogger();
            const calls: PitrCall[] = [];
            const previous = process.env.LUNORA_ADMIN_TOKEN;

            delete process.env.LUNORA_ADMIN_TOKEN;
            // eslint-disable-next-line no-secrets/no-secrets -- a throwaway .dev.vars fixture in a temp directory, not a credential
            writeFileSync(join(workDir, ".dev.vars"), 'LUNORA_ADMIN_TOKEN="local"\n', "utf8");

            try {
                const result = await runBackupCommand({
                    cwd: workDir,
                    logger,
                    adminFetch: captureFetch(calls, { current: "bm-123" }),
                    subcommand: "pitr",
                    url: "http://localhost:8787",
                });

                expect(result.code).toBe(0);
            } finally {
                if (previous !== undefined) {
                    process.env.LUNORA_ADMIN_TOKEN = previous;
                }
            }
        });
    });
});
