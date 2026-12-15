import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { decodeWire, encodeWire } from "@lunora/wire";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { AccessExplanation, FetchLike } from "../../src/commands/rls/handler";
import { formatExplanation, runRlsCommand } from "../../src/commands/rls/handler";
import { EXIT_CODE } from "../../src/util/exit-code";
import type { Logger } from "../../src/util/logger";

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
    steps: [{ evaluated: [{ decision: { ownerId: "ada" }, index: 0, reason: "a predicate narrows the rows", verdict: "filter" }] }],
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
});

describe("formatExplanation", () => {
    it("labels each rls() step when the procedure stacks several", () => {
        expect.assertions(2);

        const text = formatExplanation({
            allowed: false,
            decision: "deny",
            reason: "rls() step 2 of 2: no insert policy allows the row",
            steps: [
                { evaluated: [{ index: 0, reason: "the policy allows", verdict: "allow" }] },
                { evaluated: [{ index: 0, reason: "the policy returned false", verdict: "deny" }] },
            ],
        });

        expect(text).toMatch(/^DENY: rls\(\) step 2 of 2/u);
        expect(text).toContain("  rls() step 2:\n    policy #0  deny  the policy returned false");
    });
});
