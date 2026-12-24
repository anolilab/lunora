import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { open } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { AdminTokenCommandOptions } from "../../src/commands/admin-token/handler";
import { runAdminTokenCommand } from "../../src/commands/admin-token/handler";
import type { FetchLike } from "../../src/commands/run/handler";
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

interface Call {
    body?: string;
    method?: string;
    url: string;
}

const answering =
    (result: unknown, status: number, calls: Call[]): FetchLike =>
    async (url, init) => {
        calls.push({ body: init?.body, method: init?.method, url });

        return { json: async () => result, ok: status < 300, status, text: async () => JSON.stringify(result) };
    };

const BASE = { token: "root", url: "http://localhost:8787" };

describe("lunora admin-token", () => {
    it("creates a token with an expiry and prints the secret once", async () => {
        expect.assertions(3);

        const calls: Call[] = [];
        const { lines, logger } = capturingLogger();
        const result = await runAdminTokenCommand({
            ...BASE,
            expiresDays: 2,
            fetchImpl: answering({ createdAt: 1, name: "ci", token: "lnat.ci.secret" }, 201, calls),
            logger,
            name: "ci",
            now: () => 1000,
            subcommand: "create",
        });

        expect(result.code).toBe(0);
        expect(calls).toStrictEqual([
            { body: JSON.stringify({ expiresAt: 1000 + 2 * 86_400_000, name: "ci" }), method: "POST", url: "http://localhost:8787/_lunora/admin/tokens" },
        ]);
        expect(lines).toContain("info lnat.ci.secret");
    });

    it("revokes by name and lists", async () => {
        expect.assertions(2);

        const calls: Call[] = [];
        const { logger } = capturingLogger();

        await runAdminTokenCommand({ ...BASE, fetchImpl: answering({ revoked: true }, 200, calls), logger, name: "ci", subcommand: "revoke" });
        await runAdminTokenCommand({ ...BASE, fetchImpl: answering({ tokens: [] }, 200, calls), logger, subcommand: "list" });

        expect(calls[0]).toMatchObject({ method: "DELETE", url: "http://localhost:8787/_lunora/admin/tokens?name=ci" });
        expect(calls[1]).toMatchObject({ method: "GET", url: "http://localhost:8787/_lunora/admin/tokens" });
    });

    it.each([0, -3, Number.NaN, Number.POSITIVE_INFINITY])("refuses --expires-days %s before any request", async (expiresDays) => {
        expect.assertions(3);

        const calls: Call[] = [];
        const { lines, logger } = capturingLogger();
        const result = await runAdminTokenCommand({ ...BASE, expiresDays, fetchImpl: answering({}, 201, calls), logger, name: "ci", subcommand: "create" });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(calls).toHaveLength(0);
        expect(lines).toContain("error --expires-days must be a positive number");
    });

    it("refuses a missing name before any request, and surfaces a 403", async () => {
        expect.assertions(3);

        const calls: Call[] = [];
        const { logger } = capturingLogger();
        const missing = await runAdminTokenCommand({ ...BASE, fetchImpl: answering({}, 200, calls), logger, subcommand: "revoke" });
        const refused = await runAdminTokenCommand({
            ...BASE,
            fetchImpl: answering({ error: { code: "ADMIN_ROOT_REQUIRED" } }, 403, calls),
            logger,
            subcommand: "list",
        });

        expect(missing.code).toBe(EXIT_CODE.USAGE);
        expect(calls).toHaveLength(1);
        expect(refused.code).not.toBe(0);
    });

    it("strips terminal control sequences from the worker's error body", async () => {
        expect.assertions(2);

        const result = await runAdminTokenCommand({
            ...BASE,
            fetchImpl: rawBodyFetch(500, HOSTILE_BODY),
            logger: capturingLogger().logger,
            subcommand: "list",
        });
        const message = result.error ?? "";

        expect(message).not.toMatch(TERMINAL_CONTROL);
        expect(message).toContain(HOSTILE_BODY_INERT);
    });

    it("fails a create whose answer carries no token, instead of printing 'undefined' and exiting 0", async () => {
        expect.assertions(3);

        const { lines, logger } = capturingLogger();
        const result = await runAdminTokenCommand({
            ...BASE,
            fetchImpl: answering({ createdAt: 1, name: "ci" }, 201, []),
            logger,
            name: "ci",
            subcommand: "create",
        });

        expect(result.code).not.toBe(0);
        expect(lines.some((line) => line.includes("did not include the created token"))).toBe(true);
        expect(lines).not.toContain("info undefined");
    });

    it("revokes nothing when the create answer does not say which token it made", async () => {
        expect.assertions(3);

        const calls: Call[] = [];
        const { logger } = capturingLogger();
        const result = await runAdminTokenCommand({
            ...BASE,
            fetchImpl: answering({ name: "ci" }, 201, calls),
            logger,
            name: "ci",
            subcommand: "create",
        });

        expect(result.code).toBe(EXIT_CODE.FAILURE);
        expect(calls.map((call) => call.method)).toStrictEqual(["POST"]);
        expect(result.error).toContain("lunora admin-token revoke ci");
    });

    it("strips terminal control sequences from the names, secret and scopes a create answer carries", async () => {
        expect.assertions(2);

        const { lines, logger } = capturingLogger();

        await runAdminTokenCommand({
            ...BASE,
            fetchImpl: answering({ createdAt: 1, name: `ci${HOSTILE_BODY}`, scopes: [`s${HOSTILE_BODY}`], token: `lnat${HOSTILE_BODY}` }, 201, []),
            logger,
            name: "ci",
            subcommand: "create",
        });

        expect(lines.join("")).not.toMatch(TERMINAL_CONTROL);
        expect(lines).toStrictEqual([
            `success created admin token "ci${HOSTILE_BODY_INERT}" — copy it now, it is not shown again:`,
            `info lnat${HOSTILE_BODY_INERT}`,
            `info scopes: s${HOSTILE_BODY_INERT}`,
        ]);
    });

    it("strips terminal control sequences from the token names and scopes a listing carries", async () => {
        expect.assertions(2);

        const { lines, logger } = capturingLogger();

        await runAdminTokenCommand({
            ...BASE,
            fetchImpl: answering({ tokens: [{ createdAt: 0, name: `ci${HOSTILE_BODY}`, scopes: [`s${HOSTILE_BODY}`] }] }, 200, []),
            logger,
            subcommand: "list",
        });

        expect(lines.join("")).not.toMatch(TERMINAL_CONTROL);
        expect(lines).toStrictEqual([
            `info ci${HOSTILE_BODY_INERT}  created 1970-01-01T00:00:00.000Z  last used never  expires never  scopes s${HOSTILE_BODY_INERT}`,
        ]);
    });

    it("marks a listed token whose row outlived its revocation", async () => {
        expect.assertions(2);

        const { lines, logger } = capturingLogger();
        const result = await runAdminTokenCommand({
            ...BASE,
            fetchImpl: answering(
                {
                    tokens: [
                        { createdAt: 1, name: "ci", revoked: true },
                        { createdAt: 2, name: "deploy" },
                    ],
                },
                200,
                [],
            ),
            logger,
            subcommand: "list",
        });

        expect(result.code).toBe(0);
        expect(lines.filter((line) => line.includes("ci ") && line.includes("revoked"))).toHaveLength(1);
    });

    it("creates a token with the migrations scope, and sends the scope only when one is asked for", async () => {
        expect.assertions(2);

        const calls: Call[] = [];
        const { logger } = capturingLogger();

        await runAdminTokenCommand({
            ...BASE,
            fetchImpl: answering({ createdAt: 1, name: "ci", scopes: ["migrations"], token: "lnat.ci.secret" }, 201, calls),
            logger,
            name: "ci",
            scope: "migrations",
            subcommand: "create",
        });

        expect(JSON.parse(calls[0]?.body ?? "{}")).toMatchObject({ name: "ci", scopes: ["migrations"] });

        await runAdminTokenCommand({
            ...BASE,
            fetchImpl: answering({ createdAt: 1, name: "plain", token: "lnat.plain.secret" }, 201, calls),
            logger,
            name: "plain",
            subcommand: "create",
        });

        expect(JSON.parse(calls[1]?.body ?? "{}")).not.toHaveProperty("scopes");
    });

    it("refuses an unknown scope before sending anything, and refuses --scope on a verb other than create", async () => {
        expect.assertions(4);

        const calls: Call[] = [];
        const { logger } = capturingLogger();

        const unknown = await runAdminTokenCommand({
            ...BASE,
            fetchImpl: answering({}, 201, calls),
            logger,
            name: "ci",
            scope: "migration",
            subcommand: "create",
        });

        expect(unknown.code).toBe(EXIT_CODE.USAGE);
        expect(unknown.error).toMatch(/unknown scope migration/u);

        const list = await runAdminTokenCommand({
            ...BASE,
            fetchImpl: answering({ tokens: [] }, 200, calls),
            logger,
            scope: "migrations",
            subcommand: "list",
        });

        expect(list.code).toBe(EXIT_CODE.USAGE);
        expect(calls).toHaveLength(0);
    });
});

interface FakeRow {
    createdAt: number;
    expiresAt?: number;
    name: string;
    revoked?: boolean;
    scopes?: string[];
}

/** The worker's clock, which the CLI must not be asked for. */
const SERVER_NOW = Date.UTC(2026, 0, 1);

/** The tokens route over a map, so a rotation is judged by what is left on the server rather than by the calls it made. */
const tokenServer = (
    rows: FakeRow[],
    options: { failRevokeOf?: string } = {},
): { calls: Call[]; fetchImpl: FetchLike; names: () => string[]; rows: Map<string, FakeRow> } => {
    const store = new Map(rows.map((row) => [row.name, row]));
    const calls: Call[] = [];
    const reply = (status: number, result: unknown): Awaited<ReturnType<FetchLike>> => {
        return { json: async () => result, ok: status < 300, status, text: async () => JSON.stringify(result) };
    };

    return {
        calls,
        fetchImpl: async (url, init) => {
            calls.push({ body: init?.body, method: init?.method, url });

            if (init?.method === "GET") {
                return reply(200, { tokens: [...store.values()] });
            }

            if (init?.method === "POST") {
                const row = JSON.parse(init.body ?? "{}") as FakeRow;

                if (store.has(row.name)) {
                    return reply(409, { error: { code: "ADMIN_TOKEN_EXISTS" } });
                }

                store.set(row.name, { ...row, createdAt: 1 });

                return reply(201, { ...row, createdAt: 1, token: `lnat.${row.name}.secret` });
            }

            const { searchParams } = new URL(url);
            const name = searchParams.get("name") ?? "";
            const held = store.get(name);
            const createdAt = searchParams.get("createdAt");
            const graceMs = Number(searchParams.get("graceMs") ?? 0);

            if (name === options.failRevokeOf) {
                return reply(503, { error: { code: "UNAVAILABLE" } });
            }

            if (held !== undefined && createdAt !== null && Number(createdAt) !== held.createdAt) {
                return reply(409, { error: { code: "CONFLICT" } });
            }

            if (held !== undefined && graceMs > 0) {
                held.expiresAt = SERVER_NOW + graceMs;

                return reply(200, { expiresAt: held.expiresAt, revoked: false });
            }

            return store.delete(name) ? reply(200, { revoked: true }) : reply(404, { error: { code: "NOT_FOUND" } });
        },
        names: () => [...store.keys()],
        rows: store,
    };
};

/** Opens the real file but fails the write, as a full disk does. */
const fullDisk: typeof open = async (path, flags, mode) => {
    const handle = await open(path, flags, mode);

    handle.writeFile = async () => {
        throw new Error("ENOSPC: no space left on device");
    };

    return handle;
};

describe("lunora admin-token --output", () => {
    let cwd: string;

    beforeEach(() => {
        cwd = mkdtempSync(join(tmpdir(), "lunora-admin-token-"));
    });

    afterEach(() => {
        rmSync(cwd, { force: true, recursive: true });
    });

    it.each(["json", "pretty"] as const)("writes the token to an owner-only file and keeps it out of the %s output", async (format) => {
        expect.assertions(5);

        const server = tokenServer([]);
        const { lines, logger } = capturingLogger();
        const result = await runAdminTokenCommand({
            ...BASE,
            cwd,
            fetchImpl: server.fetchImpl,
            format,
            logger,
            name: "ci",
            output: "ci.token",
            subcommand: "create",
        });
        const path = join(cwd, "ci.token");

        expect(result.data).toStrictEqual({ createdAt: 1, name: "ci", output: path });
        expect(readFileSync(path, "utf8")).toBe("lnat.ci.secret");
        // eslint-disable-next-line no-bitwise -- a file mode is a bit field
        expect(statSync(path).mode & 0o777).toBe(0o600);
        expect(lines.join("\n")).not.toContain("secret");
        expect(lines).toHaveLength(format === "json" ? 0 : 1);
    });

    it("refuses an existing file and a symlink before a token is created, and leaves them alone", async () => {
        expect.assertions(5);

        const server = tokenServer([]);
        const { logger } = capturingLogger();
        const target = join(cwd, "target");

        writeFileSync(join(cwd, "taken"), "mine");
        symlinkSync(target, join(cwd, "link"));

        const create = async (output: string): ReturnType<typeof runAdminTokenCommand> =>
            runAdminTokenCommand({ ...BASE, cwd, fetchImpl: server.fetchImpl, logger, name: "ci", output, subcommand: "create" });

        await expect(create("taken")).resolves.toMatchObject({ code: EXIT_CODE.USAGE, error: expect.stringContaining("already exists") });
        await expect(create("link")).resolves.toMatchObject({ code: EXIT_CODE.USAGE });
        await expect(create("missing/ci.token")).resolves.toMatchObject({ code: EXIT_CODE.USAGE, error: expect.stringContaining("no token was created") });
        expect(readFileSync(join(cwd, "taken"), "utf8")).toBe("mine");
        expect(server.calls).toHaveLength(0);
    });

    it("leaves no empty file behind when the create is refused or never answered", async () => {
        expect.assertions(5);

        const { logger } = capturingLogger();
        const base = { ...BASE, cwd, logger, name: "ci", output: "ci.token", subcommand: "create" };
        const refused = await runAdminTokenCommand({ ...base, fetchImpl: tokenServer([{ createdAt: 1, name: "ci" }]).fetchImpl });

        expect(refused.code).toBe(EXIT_CODE.CONFLICT);
        expect(() => statSync(join(cwd, "ci.token"))).toThrow(/ENOENT/u);

        expect(refused.error).not.toContain("may exist");

        const lost = await runAdminTokenCommand({
            ...base,
            fetchImpl: async () => {
                throw new Error("connection reset");
            },
        });

        expect(lost).toMatchObject({ code: EXIT_CODE.FAILURE, error: expect.stringContaining("connection reset") });
        expect(() => statSync(join(cwd, "ci.token"))).toThrow(/ENOENT/u);
    });

    it.each([
        [
            "a dropped connection",
            async (): ReturnType<FetchLike> => {
                throw new Error("socket hang up");
            },
        ],
        [
            "a body that cannot be read",
            async (): ReturnType<FetchLike> => {
                return {
                    json: async () => undefined,
                    ok: true,
                    status: 201,
                    text: async () => {
                        throw new Error("terminated");
                    },
                };
            },
        ],
        [
            "a success that is not JSON",
            async (): ReturnType<FetchLike> => {
                return { json: async () => undefined, ok: true, status: 201, text: async () => "<html>" };
            },
        ],
        [
            "a gateway timeout",
            async (): ReturnType<FetchLike> => {
                return { json: async () => undefined, ok: false, status: 504, text: async () => "" };
            },
        ],
    ])("says a token may exist after %s, and revokes nothing by name", async (_label, answer) => {
        expect.assertions(4);

        const methods: (string | undefined)[] = [];
        const { logger } = capturingLogger();
        const result = await runAdminTokenCommand({
            ...BASE,
            fetchImpl: async (_url, init) => {
                methods.push(init?.method);

                return answer();
            },
            logger,
            name: "ci",
            subcommand: "create",
        });

        expect(result.code).not.toBe(0);
        expect(result.error).toContain("lunora admin-token list");
        expect(result.error).toContain("lunora admin-token revoke ci");
        expect(methods).toStrictEqual(["POST"]);
    });

    it("revokes a token whose file could not be written, and says how to when that fails too", async () => {
        expect.assertions(6);

        const { lines, logger } = capturingLogger();
        const base = { ...BASE, cwd, logger, name: "ci", openFile: fullDisk, output: "ci.token", subcommand: "create" };
        const server = tokenServer([]);
        const revoked = await runAdminTokenCommand({ ...base, fetchImpl: server.fetchImpl });

        expect(revoked).toMatchObject({ code: EXIT_CODE.FAILURE, error: expect.stringMatching(/ENOSPC.*was revoked/u) });
        expect(server.names()).toStrictEqual([]);
        expect(() => statSync(join(cwd, "ci.token"))).toThrow(/ENOENT/u);

        const stuck = await runAdminTokenCommand({ ...base, fetchImpl: tokenServer([], { failRevokeOf: "ci" }).fetchImpl });

        expect(stuck.code).toBe(EXIT_CODE.FAILURE);
        expect(stuck.error).toContain("lunora admin-token revoke ci");
        expect(lines.join("\n")).not.toContain("secret");
    });

    it("still revokes the token when the file cannot be removed either, and names the file", async () => {
        expect.assertions(2);

        const server = tokenServer([]);
        const { logger } = capturingLogger();
        const result = await runAdminTokenCommand({
            ...BASE,
            cwd,
            fetchImpl: server.fetchImpl,
            logger,
            name: "ci",
            openFile: async (path, flags, mode) => {
                const handle = await fullDisk(path, flags, mode);

                // A directory in its place is what `rm` refuses to remove.
                rmSync(String(path));
                mkdirSync(String(path));

                return handle;
            },
            output: "ci.token",
            subcommand: "create",
        });

        expect(result.error).toMatch(/ENOSPC.*was revoked; .*ci\.token could not be removed/u);
        expect(server.names()).toStrictEqual([]);
    });

    it("applies to create and rotate only", async () => {
        expect.assertions(2);

        const server = tokenServer([]);
        const { logger } = capturingLogger();
        const result = await runAdminTokenCommand({ ...BASE, cwd, fetchImpl: server.fetchImpl, logger, output: "x", subcommand: "list" });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(server.calls).toHaveLength(0);
    });

    it("keeps the old token when a rotation cannot deliver the new one", async () => {
        expect.assertions(2);

        const server = tokenServer([{ createdAt: 1, name: "ci" }]);
        const { logger } = capturingLogger();
        const result = await runAdminTokenCommand({
            ...BASE,
            cwd,
            fetchImpl: server.fetchImpl,
            logger,
            name: "ci",
            openFile: fullDisk,
            output: "ci.token",
            subcommand: "rotate",
        });

        expect(result.error).toContain('"ci" still works');
        expect(server.names()).toStrictEqual(["ci"]);
    });
});

describe("lunora admin-token rotate", () => {
    let cwd: string;

    beforeEach(() => {
        cwd = mkdtempSync(join(tmpdir(), "lunora-admin-token-rotate-"));
    });

    afterEach(() => {
        rmSync(cwd, { force: true, recursive: true });
    });

    const rotate = async (options: Partial<AdminTokenCommandOptions>): ReturnType<typeof runAdminTokenCommand> =>
        runAdminTokenCommand({ ...BASE, cwd, logger: capturingLogger().logger, name: "ci", output: "new.token", subcommand: "rotate", ...options });

    it("writes a replacement of the same scopes and lifetime, then ends the old token after the default hour", async () => {
        expect.assertions(5);

        const server = tokenServer([{ createdAt: 1000, expiresAt: 4000, name: "ci", scopes: ["migrations"] }]);
        const { lines, logger } = capturingLogger();
        const result = await rotate({ fetchImpl: server.fetchImpl, logger, now: () => 10_000 });

        expect(result).toStrictEqual({
            code: 0,
            data: {
                createdAt: 1,
                expiresAt: 13_000,
                name: "ci-2",
                output: join(cwd, "new.token"),
                replaced: "ci",
                replacedExpiresAt: SERVER_NOW + 3_600_000,
                scopes: ["migrations"],
            },
        });
        expect(readFileSync(join(cwd, "new.token"), "utf8")).toBe("lnat.ci-2.secret");
        expect(server.calls.map((sent) => sent.method)).toStrictEqual(["GET", "POST", "DELETE"]);
        expect(server.names()).toStrictEqual(["ci", "ci-2"]);
        expect(lines).toContain('success "ci" stops working at 2026-01-01T01:00:00.000Z');
    });

    it("revokes the old token at once with --grace-minutes 0", async () => {
        expect.assertions(3);

        const server = tokenServer([{ createdAt: 1000, name: "ci" }]);
        const result = await rotate({ fetchImpl: server.fetchImpl, graceMinutes: 0 });

        expect(result.code).toBe(0);
        expect(result.data).not.toHaveProperty("replacedExpiresAt");
        expect(server.names()).toStrictEqual(["ci-2"]);
    });

    it("warns when an older worker revokes at once instead of after the grace period", async () => {
        expect.assertions(2);

        const server = tokenServer([{ createdAt: 1000, name: "ci" }]);
        const { lines, logger } = capturingLogger();
        const result = await rotate({
            fetchImpl: async (url, init) => (init?.method === "DELETE" ? Response.json({ revoked: true }) : server.fetchImpl(url, init)),
            logger,
        });

        expect(result.code).toBe(0);
        expect(lines.filter((line) => line.startsWith("warn"))).toStrictEqual([expect.stringContaining('revoked "ci" now')]);
    });

    it.each(["json", "pretty"] as const)("refuses to run without --output in %s mode, before any request", async (format) => {
        expect.assertions(4);

        const server = tokenServer([{ createdAt: 1, name: "ci" }]);
        const { lines, logger } = capturingLogger();
        const result = await rotate({ fetchImpl: server.fetchImpl, format, logger, output: undefined });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(result.error).toContain("--output");
        expect(lines.join("\n")).not.toContain("secret");
        expect(server.calls).toHaveLength(0);
    });

    it.each([
        ["rotate", -1],
        ["rotate", Number.NaN],
        ["rotate", 1e9],
        ["create", 5],
    ])("refuses %s --grace-minutes %s before any request", async (subcommand, graceMinutes) => {
        expect.assertions(2);

        const server = tokenServer([{ createdAt: 1, name: "ci" }]);
        const result = await rotate({ fetchImpl: server.fetchImpl, graceMinutes, subcommand });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(server.calls).toHaveLength(0);
    });

    it.each([0, 60])("leaves a token that took over the name alone, with a grace of %s minutes", async (graceMinutes) => {
        expect.assertions(4);

        const server = tokenServer([{ createdAt: 1000, name: "ci" }]);
        const result = await rotate({
            fetchImpl: async (url, init) => {
                const answer = await server.fetchImpl(url, init);

                // Someone revokes and recreates the name while this run creates its replacement.
                if (init?.method === "POST") {
                    server.rows.set("ci", { createdAt: 2000, name: "ci" });
                }

                return answer;
            },
            graceMinutes,
        });

        expect(result).toMatchObject({ code: EXIT_CODE.CONFLICT, data: { name: "ci-2" } });
        expect(result.error).toContain("belongs to another token");
        expect(result.error).not.toContain("revoke ci");
        expect(server.rows.get("ci")).toStrictEqual({ createdAt: 2000, name: "ci" });
    });

    it.each([
        ["ci-2", ["ci-2"], "ci-3"],
        ["ci", ["ci", "ci-2"], "ci-3"],
        ["deploy-2026", ["deploy-2026"], "deploy-2026-2"],
        ["a".repeat(64), ["a".repeat(64)], `${"a".repeat(62)}-2`],
    ])("names the replacement for %s with %j taken", async (name, taken, expected) => {
        expect.assertions(1);

        const server = tokenServer(
            taken.map((row) => {
                return { createdAt: 1, name: row };
            }),
        );
        const result = await rotate({ fetchImpl: server.fetchImpl, name });

        expect(result.data).toMatchObject({ name: expected, replaced: name });
    });

    it("takes a new lifetime from --expires-days", async () => {
        expect.assertions(1);

        const server = tokenServer([{ createdAt: 1000, name: "ci" }]);

        await rotate({ expiresDays: 1, fetchImpl: server.fetchImpl, now: () => 5 });

        expect(server.rows.get("ci-2")?.expiresAt).toBe(5 + 86_400_000);
    });

    it("fails without losing the new token when the old one cannot be revoked", async () => {
        expect.assertions(3);

        const server = tokenServer([{ createdAt: 1, name: "ci" }], { failRevokeOf: "ci" });
        const result = await rotate({ fetchImpl: server.fetchImpl, format: "json" });

        expect(result.code).toBe(EXIT_CODE.UNAVAILABLE);
        expect(readFileSync(join(cwd, "new.token"), "utf8")).toBe("lnat.ci-2.secret");
        expect(result.error).toContain("lunora admin-token revoke ci");
    });

    it("refuses an unknown or revoked token without creating anything", async () => {
        expect.assertions(3);

        const server = tokenServer([{ createdAt: 1, name: "gone", revoked: true }]);

        await expect(rotate({ fetchImpl: server.fetchImpl, name: "missing" })).resolves.toMatchObject({ code: EXIT_CODE.NOT_FOUND });
        await expect(rotate({ fetchImpl: server.fetchImpl, name: "gone" })).resolves.toMatchObject({ code: EXIT_CODE.CONFLICT });
        expect(server.calls.every((sent) => sent.method === "GET")).toBe(true);
    });
});
