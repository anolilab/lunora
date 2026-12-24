import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { decodeWire, encodeWire } from "@lunora/wire";
import { Cerebro } from "@visulima/cerebro";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { rlsCommand } from "../../src/commands/rls";
import type { AccessExplanation, FetchLike } from "../../src/commands/rls/handler";
import { execute, formatExplanation, runRlsCommand } from "../../src/commands/rls/handler";
import { EXIT_CODE } from "../../src/util/exit-code";
import type { Logger } from "../../src/util/logger";
import { HOSTILE_BODY, HOSTILE_BODY_INERT, JSON_RAW_CONTROL, rawBodyFetch, TERMINAL_CONTROL } from "../helpers/terminal-control";

const capturingLogger = (lines: string[] = []): Logger => {
    return {
        error: (message) => {
            lines.push(message);
        },
        info: (message) => {
            lines.push(message);
        },
        success: () => {},
        warn: () => {},
    };
};

const filtered: AccessExplanation = {
    allowed: false,
    decision: "filter",
    filter: { ownerId: "ada" },
    reason: "reads are narrowed by the read policies",
    steps: [{ evaluated: [{ decision: { ownerId: "ada" }, index: 0, reason: "a predicate narrows the rows", verdict: "filter" }], step: 1 }],
};

/** A fetch that records its calls and answers with one response. */
const replyWith =
    (status: number, body: unknown, calls: { body: unknown; url: string }[]): FetchLike =>
    async (url, init) => {
        calls.push({ body: init?.body ? JSON.parse(init.body) : undefined, url });

        return { json: async () => body, ok: status < 400, status, text: async () => JSON.stringify(body) };
    };

const baseOptions = { functionPath: "docs:list", operation: "read", subcommand: "explain", table: "docs", token: "secret", url: "http://localhost:8787" };

describe("runRlsCommand", () => {
    let workdir: string;

    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-cli-rls-"));
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("asks the explainAccess admin op for the named caller and prints the decision", async () => {
        expect.assertions(4);

        const calls: { body: unknown; url: string }[] = [];
        const lines: string[] = [];
        const result = await runRlsCommand({
            ...baseOptions,
            claims: '{"roles":["editor"]}',
            cwd: workdir,
            fetchImpl: replyWith(200, { result: encodeWire(filtered) }, calls),
            logger: capturingLogger(lines),
            userId: "ada",
        });

        expect(result.code).toBe(0);
        expect(calls[0]?.url).toBe("http://localhost:8787/_lunora/rpc");
        expect(calls[0]?.body).toStrictEqual({
            args: { functionPath: "docs:list", identity: { roles: ["editor"] }, operation: "read", table: "docs", userId: "ada" },
            functionPath: "__lunora_admin__:explainAccess",
        });
        expect(lines.join("\n")).toContain('reads are narrowed to: {"ownerId":"ada"}');
    });

    it("reports the worker's error message and exits with its status", async () => {
        expect.assertions(2);

        const lines: string[] = [];
        const result = await runRlsCommand({
            ...baseOptions,
            cwd: workdir,
            fetchImpl: replyWith(400, { error: { code: "BAD_REQUEST", message: '"docs:list" has no .use(rls(...)) step' } }, []),
            logger: capturingLogger(lines),
        });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(lines.join("\n")).toContain("has no .use(rls(...)) step");
    });

    it("refuses a non-object --row before contacting the worker", async () => {
        expect.assertions(2);

        const calls: { body: unknown; url: string }[] = [];
        const result = await runRlsCommand({ ...baseOptions, cwd: workdir, fetchImpl: replyWith(200, {}, calls), logger: capturingLogger(), row: "[1]" });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(calls).toHaveLength(0);
    });

    it("refuses a --row whose tag decodes to a value that is no object before contacting the worker", async () => {
        expect.assertions(2);

        const calls: { body: unknown; url: string }[] = [];
        const row = JSON.stringify(encodeWire(new Date(0)));
        const result = await runRlsCommand({ ...baseOptions, cwd: workdir, fetchImpl: replyWith(200, {}, calls), logger: capturingLogger(), row });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(calls).toHaveLength(0);
    });

    it("needs --user for --claims before contacting the worker", async () => {
        expect.assertions(3);

        const calls: { body: unknown; url: string }[] = [];
        const lines: string[] = [];
        const result = await runRlsCommand({
            ...baseOptions,
            claims: '{"roles":["admin"]}',
            cwd: workdir,
            fetchImpl: replyWith(200, { result: encodeWire(filtered) }, calls),
            logger: capturingLogger(lines),
        });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(calls).toHaveLength(0);
        expect(lines).toStrictEqual(["rls explain --claims needs --user: the claims belong to a signed-in caller, and the anonymous caller has none"]);
    });

    it("needs --row for a write and --next-row for an update before contacting the worker", async () => {
        expect.assertions(5);

        const calls: { body: unknown; url: string }[] = [];
        const lines: string[] = [];
        const run = async (extra: Partial<Parameters<typeof runRlsCommand>[0]>) =>
            runRlsCommand({
                ...baseOptions,
                cwd: workdir,
                fetchImpl: replyWith(200, { result: encodeWire(filtered) }, calls),
                logger: capturingLogger(lines),
                ...extra,
            });

        const withoutRow = await run({ operation: "delete" });
        const withoutNextRow = await run({ operation: "update", row: "{}" });

        expect(withoutRow.code).toBe(EXIT_CODE.USAGE);
        expect(withoutNextRow.code).toBe(EXIT_CODE.USAGE);
        expect(lines).toStrictEqual([
            "rls explain --operation delete needs --row: the document an insert passes, or the current row",
            "rls explain --operation update needs --next-row: the row after the update",
        ]);
        expect(calls).toHaveLength(0);

        const complete = await run({ nextRow: "{}", operation: "update", row: "{}" });

        expect(complete.code).toBe(0);
    });

    it("prints and returns a bigint in a filter instead of throwing", async () => {
        expect.assertions(3);

        const lines: string[] = [];
        const result = await runRlsCommand({
            ...baseOptions,
            cwd: workdir,
            fetchImpl: replyWith(200, { result: encodeWire({ ...filtered, filter: { size: 5n } }) }, []),
            logger: capturingLogger(lines),
        });

        expect(result.code).toBe(0);
        expect(lines.join("\n")).toContain('reads are narrowed to: {"size":["$lunora.wire$","bigint","5"]}');
        expect(JSON.stringify(result.explanation)).toContain('"bigint","5"');
    });

    it("sends a tagged --row value as the typed value, not as an array", async () => {
        expect.assertions(1);

        const calls: { body: unknown; url: string }[] = [];

        await runRlsCommand({
            ...baseOptions,
            cwd: workdir,
            fetchImpl: replyWith(200, { result: encodeWire(filtered) }, calls),
            logger: capturingLogger(),
            row: '{"size":["$lunora.wire$","bigint","5"]}',
        });

        expect(decodeWire((calls[0]?.body as { args: unknown }).args)).toMatchObject({ row: { size: 5n } });
    });

    it("refuses extra positional arguments before contacting the worker", async () => {
        expect.assertions(2);

        const calls: { body: unknown; url: string }[] = [];
        const result = await runRlsCommand({
            ...baseOptions,
            cwd: workdir,
            extraArguments: ["docs"],
            fetchImpl: replyWith(200, {}, calls),
            logger: capturingLogger(),
        });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(calls).toHaveLength(0);
    });

    it("needs --function, --table and --operation", async () => {
        expect.assertions(1);

        const result = await runRlsCommand({ cwd: workdir, logger: capturingLogger(), subcommand: "explain", token: "secret", url: "http://localhost:8787" });

        expect(result.code).toBe(EXIT_CODE.USAGE);
    });

    it("strips terminal control sequences from the worker's error body", async () => {
        expect.assertions(2);

        const result = await runRlsCommand({ ...baseOptions, fetchImpl: rawBodyFetch(500, HOSTILE_BODY), logger: capturingLogger() });
        const message = result.error ?? "";

        expect(message).not.toMatch(TERMINAL_CONTROL);
        expect(message).toContain(HOSTILE_BODY_INERT);
    });

    it("strips terminal control sequences from a non-JSON success body", async () => {
        expect.assertions(2);

        const result = await runRlsCommand({ ...baseOptions, fetchImpl: rawBodyFetch(200, HOSTILE_BODY), logger: capturingLogger() });
        const message = result.error ?? "";

        expect(message).not.toMatch(TERMINAL_CONTROL);
        expect(message).toContain(HOSTILE_BODY_INERT);
    });
});

describe("execute", () => {
    it("refuses an option written after --, which cerebro would still apply", async () => {
        expect.assertions(2);

        const exit = vi.fn<(code?: number) => void>();
        const cli = new Cerebro("lunora", {
            argv: [
                "rls",
                "explain",
                "--function",
                "docs:list",
                "--table",
                "docs",
                "--operation",
                "read",
                "--prod",
                "--url",
                "https://example.invalid",
                "--",
                "--prod=false",
            ],
            env: {},
            exit,
        });

        cli.addCommand({ ...rlsCommand, loader: undefined, execute } as never);
        await cli.run({ shouldExitProcess: false });

        expect(exit).toHaveBeenCalledWith(EXIT_CODE.USAGE);
        expect(exit).toHaveBeenCalledTimes(1);
    });
});

describe("execute — --prod values", () => {
    it("refuses an inline --prod value that is not a boolean, which cerebro would read as true", async () => {
        expect.assertions(2);

        const exit = vi.fn<(code?: number) => void>();
        const cli = new Cerebro("lunora", {
            argv: ["rls", "explain", "--function", "docs:list", "--table", "docs", "--operation", "read", "--prod=flase", "--url", "https://example.invalid"],
            env: {},
            exit,
        });

        cli.addCommand({ ...rlsCommand, loader: undefined, execute } as never);
        await cli.run({ shouldExitProcess: false });

        expect(exit).toHaveBeenCalledWith(EXIT_CODE.USAGE);
        expect(exit).toHaveBeenCalledTimes(1);
    });
});

describe("execute — unknown options", () => {
    it("refuses a mistyped option, which cerebro sets aside instead of refusing", async () => {
        expect.assertions(2);

        const exit = vi.fn<(code?: number) => void>();
        const cli = new Cerebro("lunora", {
            argv: ["rls", "explain", "--function", "docs:list", "--table", "docs", "--operation", "read", "--url", "https://example.invalid", "--usr", "ada"],
            env: {},
            exit,
        });

        cli.addCommand({ ...rlsCommand, loader: undefined, execute } as never);
        await cli.run({ shouldExitProcess: false });

        expect(exit).toHaveBeenCalledWith(EXIT_CODE.USAGE);
        expect(exit).toHaveBeenCalledTimes(1);
    });
});

describe("execute — valueless options", () => {
    it("refuses a string option given without a value, which cerebro passes as null", async () => {
        expect.assertions(2);

        const exit = vi.fn<(code?: number) => void>();
        const cli = new Cerebro("lunora", {
            argv: ["rls", "explain", "--function", "docs:list", "--table", "docs", "--operation", "read", "--url", "https://example.invalid", "--user"],
            env: {},
            exit,
        });

        cli.addCommand({ ...rlsCommand, loader: undefined, execute } as never);
        await cli.run({ shouldExitProcess: false });

        expect(exit).toHaveBeenCalledWith(EXIT_CODE.USAGE);
        expect(exit).toHaveBeenCalledTimes(1);
    });
});

describe("formatExplanation", () => {
    it("strips terminal control sequences from the reasons the worker sends", () => {
        expect.assertions(3);

        const text = formatExplanation({
            allowed: false,
            decision: "deny",
            reason: HOSTILE_BODY,
            steps: [{ evaluated: [{ index: 0, reason: HOSTILE_BODY, verdict: "deny" }], step: 1 }],
        });

        expect(text.replaceAll("\n", "")).not.toMatch(TERMINAL_CONTROL);
        expect(text.split("\n")[0]).toBe(`DENY: ${HOSTILE_BODY_INERT}`);
        expect(text).toContain(`    policy #0  deny  ${HOSTILE_BODY_INERT}`);
    });

    it("escapes the C1 and BIDI controls a read filter carries, and the filter still parses back", () => {
        expect.assertions(3);

        const filter = { owner: "a\u009B2J\u202Eb" };
        const text = formatExplanation({ allowed: true, decision: "filter", filter, reason: "narrowed", steps: [] });
        const printed = text.split("reads are narrowed to: ")[1] ?? "";

        // The control: `JSON.stringify` alone leaves these raw.
        expect(JSON.stringify(filter)).toMatch(JSON_RAW_CONTROL);
        expect(printed).not.toMatch(JSON_RAW_CONTROL);
        expect(JSON.parse(printed)).toStrictEqual(filter);
    });

    it("labels each rls() step when the procedure stacks several", () => {
        expect.assertions(2);

        const text = formatExplanation({
            allowed: false,
            decision: "deny",
            reason: "rls() step 2 of 2: no insert policy allows the row",
            steps: [
                { evaluated: [{ index: 0, reason: "the policy allows", verdict: "allow" }], step: 1 },
                { evaluated: [{ index: 0, reason: "the policy returned false", verdict: "deny" }], step: 2 },
            ],
        });

        expect(text).toMatch(/^DENY: rls\(\) step 2 of 2/u);
        expect(text).toContain("  rls() step 2:\n    policy #0  deny  the policy returned false");
    });

    it("labels a step by its place in the chain when a write left out the steps it never ran", () => {
        expect.assertions(2);

        const text = formatExplanation({
            allowed: false,
            decision: "deny",
            reason: "rls() step 3 of 3: the policy returned false",
            steps: [
                { evaluated: [], step: 1 },
                { evaluated: [{ index: 0, reason: "the policy returned false", verdict: "deny" }], step: 3 },
            ],
        });

        expect(text).toContain("  rls() step 3:\n    policy #0  deny  the policy returned false");
        expect(text).not.toContain("rls() step 2:");
    });
});
