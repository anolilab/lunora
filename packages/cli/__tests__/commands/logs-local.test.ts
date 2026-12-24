import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { processStartedAt, writeDevServerState } from "@lunora/config";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { runLocalLogsCommand } from "../../src/commands/logs/local";
import type { Logger } from "../../src/util/logger";

const logger: Logger = { error: () => undefined, info: () => undefined, success: () => undefined, warn: () => undefined };

const empty = (): Promise<Response> => Promise.resolve(Response.json({ errors: [], result: { columns: [], rows: [] }, success: true }));

describe("lunora logs --local: which dev server it reads", () => {
    let workdir: string;

    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-cli-logs-local-"));
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("reads the running standalone `lunora dev` server recorded in dev.json, not Vite's port", async () => {
        expect.assertions(1);

        writeDevServerState(workdir, { mode: "cli", pid: process.pid, startedAt: processStartedAt(), url: "http://localhost:8787" });
        const fetch = vi.fn<typeof globalThis.fetch>(empty);

        await runLocalLogsCommand({ cwd: workdir, fetch, logger });

        expect(fetch.mock.calls[0]?.[0]).toBe("http://localhost:8787/cdn-cgi/local/explorer/api/local/observability/query");
    });

    it("lets --url win over the recorded server", async () => {
        expect.assertions(1);

        writeDevServerState(workdir, { mode: "cli", pid: process.pid, startedAt: processStartedAt(), url: "http://localhost:8787" });
        const fetch = vi.fn<typeof globalThis.fetch>(empty);

        await runLocalLogsCommand({ cwd: workdir, fetch, logger, url: "http://localhost:9000" });

        expect(fetch.mock.calls[0]?.[0]).toBe("http://localhost:9000/cdn-cgi/local/explorer/api/local/observability/query");
    });

    it("falls back to Vite's default port when no dev server is recorded", async () => {
        expect.assertions(1);

        const fetch = vi.fn<typeof globalThis.fetch>(empty);

        await runLocalLogsCommand({ cwd: workdir, fetch, logger });

        expect(fetch.mock.calls[0]?.[0]).toBe("http://localhost:5173/cdn-cgi/local/explorer/api/local/observability/query");
    });
});

describe("lunora logs --local: --limit", () => {
    it.each([Number.NaN, 0, -3])("rejects %s before any request, since the parser hands a non-number over as NaN", async (limit) => {
        expect.assertions(3);

        const fetch = vi.fn<typeof globalThis.fetch>(empty);
        const errors: string[] = [];

        const result = await runLocalLogsCommand({ fetch, limit, logger: { ...logger, error: (message: string) => errors.push(message) } });

        expect(result.code).toBe(1);
        expect(fetch).not.toHaveBeenCalled();
        expect(errors.join("\n")).toContain("--limit must be a positive number");
    });

    it("passes a numeric --limit to the query", async () => {
        expect.assertions(1);

        const fetch = vi.fn<typeof globalThis.fetch>(empty);

        await runLocalLogsCommand({ fetch, limit: 7, logger });

        expect(String((fetch.mock.calls[0]?.[1] as { body?: unknown } | undefined)?.body)).toContain("LIMIT 7");
    });
});

describe("lunora logs --local: terminal control characters in captured lines", () => {
    /** The dev server's observability endpoint, answering with one captured console line whose argument is `argument`. */
    const capturing = (argument: string): typeof globalThis.fetch =>
        vi.fn<typeof globalThis.fetch>(() =>
            Promise.resolve(
                Response.json({
                    errors: [],
                    // The capture stores `JSON.stringify` of the console argument, not the rendered line.
                    result: {
                        columns: ["trace_id", "span_id", "ts_ms", "level", "message"],
                        rows: [["", "", 1_700_000_000_000, "info", JSON.stringify(argument)]],
                    },
                    success: true,
                }),
            ),
        );

    const lunoraEvent = (fields: Record<string, unknown>): string =>
        JSON.stringify({ function: "posts:create", level: "info", source: "lunora", type: "log", ...fields });

    const printed = async (argument: string): Promise<string[]> => {
        const lines: string[] = [];
        const push = (message: string): void => {
            lines.push(message);
        };

        const result = await runLocalLogsCommand({ fetch: capturing(argument), logger: { error: push, info: push, success: push, warn: push } });

        expect(result.code).toBe(0);

        return lines;
    };

    it("prints a plain ctx.log event as its formatted line", async () => {
        expect.assertions(2);

        await expect(printed(lunoraEvent({ message: "user signed up" }))).resolves.toStrictEqual(["22:13:20.000  posts:create  user signed up"]);
    });

    it("strips ESC and C1 sequences planted in a ctx.log message", async () => {
        expect.assertions(2);

        await expect(printed(lunoraEvent({ message: "hello \u001B]52;c;cHduZWQ=\u0007\u001B[2K\r\u009B2J" }))).resolves.toStrictEqual([
            "22:13:20.000  posts:create  hello ]52;c;cHduZWQ=[2K2J",
        ]);
    });

    it("keeps the stack of a logged Error on its own lines while stripping the controls inside it", async () => {
        expect.assertions(2);

        const err = JSON.stringify({ message: "save failed", name: "Error", stack: "Error: save failed\n    at save (\u001B[8morders.ts:4:11)" });

        await expect(printed(lunoraEvent({ fields: { err }, message: "failed" }))).resolves.toStrictEqual([
            ["22:13:20.000  posts:create  failed  err=Error: save failed", "  err: Error: save failed", "      at save ([8morders.ts:4:11)"].join("\n"),
        ]);
    });

    it("does not let a newline in a ctx.log message forge a second row", async () => {
        expect.assertions(2);

        await expect(printed(lunoraEvent({ message: "ok\n22:13:20.000  billing:charge  card declined" }))).resolves.toStrictEqual([
            "22:13:20.000  posts:create  ok22:13:20.000  billing:charge  card declined",
        ]);
    });

    it("escapes the C1 and BIDI controls JSON.stringify leaves raw in --ndjson, losslessly", async () => {
        expect.assertions(3);

        const lines: string[] = [];
        const push = (message: string): void => {
            lines.push(message);
        };

        const result = await runLocalLogsCommand({
            fetch: capturing("a\u009B2J\u202Eb"),
            logger: { error: push, info: push, success: push, warn: push },
            ndjson: true,
        });

        expect(result.code).toBe(0);
        expect(lines.join("")).not.toMatch(/[\u009B\u202E]/u);
        expect((JSON.parse(lines[0] ?? "") as { message: string }).message).toBe("a\u009B2J\u202Eb");
    });

    it("strips controls from a line that is not a Lunora event and keeps its tab", async () => {
        expect.assertions(2);

        await expect(printed("bare\t\u001B]0;owned\u0007console line")).resolves.toStrictEqual(["22:13:20.000  bare\t]0;ownedconsole line"]);
    });
});
