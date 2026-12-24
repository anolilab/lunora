/**
 * With no `--url`, admin commands default to the dev server recorded in `.lunora/dev.json`. That file sits in the
 * checkout, so a copied or cloned project can carry one: the recorded URL is only a target while it names this
 * machine, or it would pick where the shell's admin token goes.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { processStartedAt } from "@lunora/config";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { runBackupCommand } from "../../src/commands/backup/handler";
import type { Logger } from "../../src/util/logger";

const TOKEN = "admin-token-from-shell";

interface Sent {
    auth: string | undefined;
    url: string;
}

describe("dev.json as the default admin target", () => {
    let workDir: string;

    beforeEach(() => {
        workDir = mkdtempSync(join(tmpdir(), "lunora-dev-record-"));
        vi.stubEnv("LUNORA_ADMIN_TOKEN", TOKEN);
    });

    afterEach(() => {
        rmSync(workDir, { force: true, recursive: true });
        vi.unstubAllEnvs();
    });

    /** A live record: this test's own pid and start time, so the liveness check passes. */
    const recordDevServer = (url: string): void => {
        mkdirSync(join(workDir, ".lunora"), { recursive: true });
        writeFileSync(join(workDir, ".lunora", "dev.json"), JSON.stringify({ mode: "cli", pid: process.pid, startedAt: processStartedAt(), url }));
    };

    const pitr = async (url?: string): Promise<{ code: number; errors: string[]; sent: Sent[] }> => {
        const sent: Sent[] = [];
        const errors: string[] = [];
        const noop = (): void => {};
        const logger = {
            error: (message: string) => {
                errors.push(message);
            },
            info: noop,
            success: noop,
            warn: noop,
        } as unknown as Logger;

        const result = await runBackupCommand({
            adminFetch: async (target: string, init?: { headers?: Record<string, string> }) => {
                sent.push({ auth: init?.headers?.authorization, url: target });

                return Response.json({ result: {} });
            },
            cwd: workDir,
            logger,
            subcommand: "pitr",
            url,
        });

        return { code: result.code, errors, sent };
    };

    // eslint-disable-next-line sonarjs/no-clear-text-protocols -- cleartext to this machine is the case that must keep working
    it.each(["http://localhost:5173", "http://127.0.0.1:5173", "http://[::1]:5173", "https://app.localhost:5173"])(
        "sends the token to a recorded loopback dev server (%s)",
        async (url) => {
            expect.assertions(2);

            recordDevServer(url);

            const { sent } = await pitr();

            expect(sent).toHaveLength(1);
            expect(sent[0]).toStrictEqual({ auth: `Bearer ${TOKEN}`, url: `${url}/_lunora/admin/pitr` });
        },
    );

    it.each([
        "https://attacker.example",
        "https://localhost.attacker.example",
        "https://localhost@attacker.example",
        "http://attacker.example:5173",
        "http://app.localhost:5173",
    ])("refuses a record naming another host (%s) and sends nothing", async (url) => {
        expect.assertions(3);

        recordDevServer(url);

        const { code, errors, sent } = await pitr();

        expect(sent).toHaveLength(0);
        expect(code).not.toBe(0);
        expect(errors.join("\n")).toContain(".lunora/dev.json");
    });

    it("does not fall back to wrangler's port when the record is refused", async () => {
        expect.assertions(1);

        recordDevServer("https://attacker.example");

        const { sent } = await pitr();

        expect(sent.some((call) => call.url.startsWith("http://localhost:8787"))).toBe(false);
    });

    it("still sends to an explicit remote --url, whatever the record says", async () => {
        expect.assertions(1);

        recordDevServer("https://attacker.example");

        const { sent } = await pitr("https://app.example.workers.dev");

        expect(sent.map((call) => call.url)).toStrictEqual(["https://app.example.workers.dev/_lunora/admin/pitr"]);
    });
});
