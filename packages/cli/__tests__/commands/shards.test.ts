import { describe, expect, it } from "vitest";

import type { FetchLike } from "../../src/commands/run/handler";
import type { ShardRegistryPruneResult } from "../../src/commands/shards/handler";
import { runShardsCommand } from "../../src/commands/shards/handler";
import { EXIT_CODE } from "../../src/util/exit-code";
import type { Logger } from "../../src/util/logger";
import { HOSTILE_BODY, HOSTILE_BODY_INERT, rawBodyFetch, TERMINAL_CONTROL } from "../helpers/terminal-control";

const capturingLogger = (): { lines: string[]; logger: Logger } => {
    const lines: string[] = [];

    return {
        lines,
        logger: {
            error: (message: string) => lines.push(`error ${message}`),
            info: (message: string) => lines.push(`info ${message}`),
            success: (message: string) => lines.push(`success ${message}`),
            warn: (message: string) => lines.push(`warn ${message}`),
        },
    };
};

/** A worker whose prune route answers `result` with `status`, recording what it was sent. */
const pruneFetch =
    (result: ShardRegistryPruneResult, status: number, calls: { body: unknown; url: string }[]): FetchLike =>
    async (url, init) => {
        calls.push({ body: JSON.parse(init?.body ?? "{}"), url });

        return {
            json: async () => result,
            ok: status < 300,
            status,
            text: async () => JSON.stringify(result),
        };
    };

const RESULT: ShardRegistryPruneResult = {
    failed: [],
    kept: [{ shardKey: "c1", table: "messages" }],
    released: [{ shardKey: "c2", table: "messages" }],
};

describe("lunora shards prune", () => {
    it("posts the prune with the named tables and dry-run flag, and reports what it released", async () => {
        expect.assertions(4);

        const calls: { body: unknown; url: string }[] = [];
        const { lines, logger } = capturingLogger();

        const result = await runShardsCommand({
            dryRun: true,
            fetchImpl: pruneFetch(RESULT, 200, calls),
            logger,
            subcommand: "prune",
            tables: "messages, threads",
            token: "t",
            url: "http://localhost:8787",
        });

        expect(result.code).toBe(0);
        expect(calls).toStrictEqual([
            { body: { dryRun: true, tables: ["messages", "threads"] }, url: "http://localhost:8787/_lunora/admin/shard-registry/prune" },
        ]);
        expect(lines).toContain("info would release c2 (messages)");
        expect(lines).toContain("success 1 would be released, 1 kept (still hold rows), 0 unreachable");
    });

    it("exits non-zero when a shard could not be checked (the route's 207)", async () => {
        expect.assertions(2);

        const { lines, logger } = capturingLogger();

        const result = await runShardsCommand({
            fetchImpl: pruneFetch({ ...RESULT, failed: [{ message: "timed out", shardKey: "c3", tables: ["messages"] }] }, 207, []),
            logger,
            subcommand: "prune",
            token: "t",
            url: "http://localhost:8787",
        });

        expect(result.code).toBe(1);
        expect(lines).toContain("error could not check c3 (messages) — kept: timed out");
    });

    it("surfaces the worker's refusal", async () => {
        expect.assertions(1);

        const result = await runShardsCommand({
            fetchImpl: pruneFetch(RESULT, 400, []),
            logger: capturingLogger().logger,
            subcommand: "prune",
            token: "t",
            url: "http://localhost:8787",
        });

        expect(result.code).not.toBe(0);
    });

    it("rejects an unknown subcommand", async () => {
        expect.assertions(1);

        const result = await runShardsCommand({ logger: capturingLogger().logger, subcommand: "list", token: "t", url: "http://localhost:8787" });

        expect(result.code).toBe(EXIT_CODE.USAGE);
    });

    it("strips terminal control sequences from the worker's error body", async () => {
        expect.assertions(2);

        const result = await runShardsCommand({
            fetchImpl: rawBodyFetch(500, HOSTILE_BODY),
            logger: capturingLogger().logger,
            subcommand: "prune",
            token: "t",
            url: "http://localhost:8787",
        });
        const message = result.error ?? "";

        expect(message).not.toMatch(TERMINAL_CONTROL);
        expect(message).toContain(HOSTILE_BODY_INERT);
    });

    it("prints a plain unreachable shard's key, tables and reason unchanged", async () => {
        expect.assertions(1);

        const { lines, logger } = capturingLogger();

        await runShardsCommand({
            fetchImpl: pruneFetch({ failed: [{ message: "timed out", shardKey: "c3", tables: ["messages"] }], kept: [], released: [] }, 207, []),
            logger,
            subcommand: "prune",
            token: "t",
            url: "http://localhost:8787",
        });

        expect(lines).toContain("error could not check c3 (messages) — kept: timed out");
    });

    it("strips terminal control sequences from the shard keys, tables and reasons the worker reports", async () => {
        expect.assertions(3);

        const { lines, logger } = capturingLogger();

        await runShardsCommand({
            fetchImpl: pruneFetch(
                {
                    failed: [{ message: HOSTILE_BODY, shardKey: `k${HOSTILE_BODY}`, tables: [`t${HOSTILE_BODY}`] }],
                    kept: [],
                    released: [{ shardKey: `r${HOSTILE_BODY}`, table: `t${HOSTILE_BODY}` }],
                },
                207,
                [],
            ),
            logger,
            subcommand: "prune",
            token: "t",
            url: "http://localhost:8787",
        });

        expect(lines.join("")).not.toMatch(TERMINAL_CONTROL);
        expect(lines).toContain(`info released r${HOSTILE_BODY_INERT} (t${HOSTILE_BODY_INERT})`);
        expect(lines).toContain(`error could not check k${HOSTILE_BODY_INERT} (t${HOSTILE_BODY_INERT}) — kept: ${HOSTILE_BODY_INERT}`);
    });

    it.each(["{}", "null", '{"failed":[],"kept":[]}'])("fails cleanly when a 200 body is not a prune result (%s)", async (body) => {
        expect.assertions(2);

        const result = await runShardsCommand({
            fetchImpl: rawBodyFetch(200, body),
            logger: capturingLogger().logger,
            subcommand: "prune",
            token: "t",
            url: "http://localhost:8787",
        });

        expect(result.code).toBe(1);
        expect(result.error).toContain("unexpected body");
    });

    it("strips terminal control sequences from a non-JSON success body", async () => {
        expect.assertions(2);

        const result = await runShardsCommand({
            fetchImpl: rawBodyFetch(200, HOSTILE_BODY),
            logger: capturingLogger().logger,
            subcommand: "prune",
            token: "t",
            url: "http://localhost:8787",
        });
        const message = result.error ?? "";

        expect(message).not.toMatch(TERMINAL_CONTROL);
        expect(message).toContain(HOSTILE_BODY_INERT);
    });
});
