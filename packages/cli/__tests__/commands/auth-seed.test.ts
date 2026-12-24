import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { execute, runAuthCommand } from "../../src/commands/auth/handler";
import { parseSeedFile } from "../../src/commands/auth/seed-file";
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

const ACCOUNTS = {
    organizations: [{ members: [{ email: "bob@example.com", role: "member" }], name: "Acme", owner: "ada@example.com", slug: "acme" }],
    users: [
        { email: "Ada@Example.com", name: "Ada", passwordEnv: "ADA_PW", role: "admin" },
        { email: "bob@example.com", emailVerified: false, name: "Bob" },
    ],
};
// Built at runtime so no password-looking literal sits in the repository.
const SECRET = "s".repeat(16);

interface Call {
    body?: unknown;
    method: string;
    path: string;
}

/** An in-memory auth plane behind a fake fetch: records every call and answers the routes the command uses. */
const fakePlane = (state: {
    members: Record<string, unknown>[];
    organizationCapability?: boolean;
    organizations: Record<string, unknown>[];
    status?: number;
}) => {
    const calls: Call[] = [];
    const known = new Set<string>();
    const fetchImpl: FetchLike = async (input, init) => {
        const url = new URL(input);
        const path = url.pathname.replace("/_lunora/admin/auth", "");
        const body = init?.body === undefined ? undefined : (JSON.parse(init.body) as Record<string, unknown>);

        calls.push({ body, method: init?.method ?? "GET", path });

        const reply = (value: unknown, status = 200) => {
            return { json: async () => value, ok: status < 300, status, text: async () => JSON.stringify(value) };
        };

        if (state.status !== undefined) {
            return reply({ error: { code: "FORBIDDEN" } }, state.status);
        }

        if (path === "/users/ensure") {
            const email = String(body?.["email"]);
            const created = !known.has(email);

            known.add(email);

            return reply({ created, user: { email, id: `id-${email}` } });
        }

        if (path === "/capabilities") {
            return reply({ organization: state.organizationCapability !== false });
        }

        if (path === "/organizations") {
            return reply({ rows: state.organizations, total: state.organizations.length });
        }

        if (path === "/organizations/create") {
            state.organizations.push({ id: "org-1", name: body?.["name"], slug: body?.["slug"] });
            state.members.push({ id: "m-owner", role: "owner", userId: body?.["ownerId"] });

            return reply({ id: "org-1" });
        }

        if (path === "/organizations/members") {
            return reply({ rows: state.members, total: state.members.length });
        }

        return reply({ id: "m-new" });
    };

    return { calls, fetchImpl };
};

describe("lunora auth seed — the accounts file", () => {
    it("parses users and organizations, lowercasing emails and defaulting emailVerified to true", () => {
        expect.assertions(3);

        const parsed = parseSeedFile(JSON.stringify(ACCOUNTS));

        expect(parsed).toHaveProperty("file");

        const { file } = parsed as { file: { organizations: unknown[]; users: { email: string; emailVerified: boolean }[] } };

        expect(file.users.map((user) => [user.email, user.emailVerified])).toStrictEqual([
            ["ada@example.com", true],
            ["bob@example.com", false],
        ]);
        expect(file.organizations).toHaveLength(1);
    });

    it.each([
        ["a literal password", { users: [{ email: "a@b.c", name: "A", password: "hunter2" }] }, /passwordEnv/u], // secret-scanner:allow -- fixture
        [
            "a duplicate email",
            {
                users: [
                    { email: "a@b.c", name: "A" },
                    { email: "A@B.C", name: "B" },
                ],
            },
            /listed twice/u,
        ],
        [
            "one address spelled precomposed and with a combining accent",
            {
                users: [
                    { email: "jos\u00E9@b.c", name: "A" },
                    { email: "jose\u0301@b.c", name: "B" },
                ],
            },
            /listed twice/u,
        ],
        [
            "an address with two @ after a valid one",
            {
                users: [
                    { email: "a@b.co", name: "A" },
                    { email: "a@@b.com", name: "B" },
                ],
            },
            /must be an email address/u,
        ],
        ["a bare @", { users: [{ email: "@", name: "A" }] }, /must be an email address/u],
        ["an invalid env name", { users: [{ email: "a@b.c", name: "A", passwordEnv: "not valid" }] }, /environment variable name/u],
        [
            "a slug the plane would rewrite",
            { organizations: [{ name: "A", owner: "a@b.c", slug: "My Org" }], users: [{ email: "a@b.c", name: "A" }] },
            /canonical form/u,
        ],
        [
            "an owner who is not a user",
            { organizations: [{ name: "A", owner: "x@y.z", slug: "a" }], users: [{ email: "a@b.c", name: "A" }] },
            /not one of the file's users/u,
        ],
        [
            "an owner listed with a lesser role",
            {
                organizations: [{ members: [{ email: "a@b.c", role: "member" }], name: "A", owner: "a@b.c", slug: "a" }],
                users: [{ email: "a@b.c", name: "A" }],
            },
            /must be "owner"/u,
        ],
        [
            "a duplicate slug",
            {
                organizations: [
                    { name: "A", owner: "a@b.c", slug: "a" },
                    { name: "B", owner: "a@b.c", slug: "a" },
                ],
                users: [{ email: "a@b.c", name: "A" }],
            },
            /listed twice/u,
        ],
        ["an empty file", {}, /no users and no organizations/u],
    ])("refuses %s", (_label, content, message) => {
        expect.assertions(1);

        expect(parseSeedFile(JSON.stringify(content))).toMatchObject({ error: expect.stringMatching(message) });
    });

    it("matches an owner and a member spelled with a combining accent to the precomposed user", () => {
        expect.assertions(1);

        const parsed = parseSeedFile(
            JSON.stringify({
                organizations: [{ members: [{ email: "JOSE\u0301@b.c", role: "owner" }], name: "A", owner: "jose\u0301@b.c", slug: "a" }],
                users: [{ email: "jos\u00E9@b.c", name: "A" }],
            }),
        );

        expect(parsed).toMatchObject({ file: { organizations: [{ members: [{ email: "jos\u00E9@b.c" }], owner: "jos\u00E9@b.c" }] } });
    });

    it("refuses text that is not JSON", () => {
        expect.assertions(1);

        expect(parseSeedFile("{nope")).toHaveProperty("error");
    });
});

describe("lunora auth seed — the command", () => {
    let directory: string;
    let file: string;

    beforeEach(() => {
        directory = mkdtempSync(join(tmpdir(), "lunora-auth-seed-"));
        file = join(directory, "accounts.json");
        writeFileSync(file, JSON.stringify(ACCOUNTS));
    });

    afterEach(() => {
        rmSync(directory, { force: true, recursive: true });
    });

    const base = (logger: Logger, extra: Record<string, unknown> = {}) => {
        return {
            cwd: directory,
            environment: { ADA_PW: SECRET, SHARED_PW: SECRET },
            file,
            logger,
            subcommand: "seed",
            token: "root",
            url: "http://localhost:8787",
            ...extra,
        };
    };

    it("ensures every user before any organization, and the owner as a member", async () => {
        expect.assertions(5);

        const { fetchImpl, calls } = fakePlane({ members: [], organizations: [] });
        const { logger } = capturingLogger();
        const result = await runAuthCommand({ ...base(logger, { passwordEnv: "SHARED_PW" }), fetchImpl });

        expect(result.code).toBe(0);

        const ensured = calls.filter((call) => call.path === "/users/ensure");

        expect(ensured.map((call) => (call.body as { email: string }).email)).toStrictEqual(["ada@example.com", "bob@example.com"]);
        expect(ensured[0]?.body).toMatchObject({ emailVerified: true, password: SECRET, role: "admin" });
        expect(Math.max(...ensured.map((call) => calls.indexOf(call)))).toBeLessThan(calls.findIndex((call) => call.path === "/organizations"));
        // The owner row came with the organization; only the listed member is added.
        expect(calls.filter((call) => call.path === "/organizations/members/add")).toStrictEqual([
            { body: { organizationId: "org-1", role: "member", userId: "id-bob@example.com" }, method: "POST", path: "/organizations/members/add" },
        ]);
    });

    it("changes only what differs on a second run", async () => {
        expect.assertions(3);

        const state = { members: [] as Record<string, unknown>[], organizations: [] as Record<string, unknown>[] };
        const first = fakePlane(state);
        const { logger } = capturingLogger();

        await runAuthCommand({ ...base(logger, { passwordEnv: "SHARED_PW" }), fetchImpl: first.fetchImpl });

        // After run one the plane holds Bob as a member: a rerun must write no membership at all.
        state.members.push({ id: "m-bob", role: "member", userId: "id-bob@example.com" });

        const second = fakePlane(state);
        const result = await runAuthCommand({ ...base(logger, { passwordEnv: "SHARED_PW" }), fetchImpl: second.fetchImpl });

        expect(result.code).toBe(0);
        expect(second.calls.some((call) => call.path === "/organizations/create" || call.path === "/organizations/update")).toBe(false);
        expect(second.calls.filter((call) => call.path.startsWith("/organizations/members/") && call.method === "POST")).toStrictEqual([]);
    });

    it("lists organizations once for the whole file, however many it names", async () => {
        expect.assertions(2);

        const accounts = {
            organizations: [
                { name: "Acme", owner: "ada@example.com", slug: "acme" },
                { name: "Beta", owner: "ada@example.com", slug: "beta" },
                { name: "Gamma", owner: "ada@example.com", slug: "gamma" },
            ],
            users: [{ email: "ada@example.com", name: "Ada" }],
        };

        writeFileSync(file, JSON.stringify(accounts));

        const { calls, fetchImpl } = fakePlane({ members: [], organizations: [{ id: "org-0", name: "Beta", slug: "beta" }] });
        const { logger } = capturingLogger();
        const result = await runAuthCommand({ ...base(logger), fetchImpl });

        expect(result.code).toBe(0);
        expect(calls.filter((call) => call.method === "GET" && call.path === "/organizations")).toHaveLength(1);
    });

    it("renames an existing organization whose name changed in the file, without creating it again", async () => {
        expect.assertions(3);

        const state = {
            members: [
                { id: "m-owner", role: "owner", userId: "id-ada@example.com" },
                { id: "m-bob", role: "member", userId: "id-bob@example.com" },
            ],
            organizations: [{ id: "org-1", name: "Acme Old", slug: "acme" }],
        };
        const { calls, fetchImpl } = fakePlane(state);
        const { logger } = capturingLogger();

        const result = await runAuthCommand({ ...base(logger, { passwordEnv: "SHARED_PW" }), fetchImpl });

        expect(calls.some((call) => call.path === "/organizations/create")).toBe(false);
        expect(calls.filter((call) => call.path === "/organizations/update").map((call) => call.body)).toStrictEqual([
            { name: "Acme", organizationId: "org-1" },
        ]);
        expect(result.data?.organizations).toStrictEqual([{ created: false, membersAdded: 0, renamed: true, rolesChanged: 0, slug: "acme" }]);
    });

    it("corrects a member's role instead of adding a second row", async () => {
        expect.assertions(2);

        const state = {
            members: [
                { id: "m-owner", role: "owner", userId: "id-ada@example.com" },
                { id: "m-bob", role: "viewer", userId: "id-bob@example.com" },
            ],
            organizations: [{ id: "org-1", slug: "acme" }],
        };
        const { calls, fetchImpl } = fakePlane(state);
        const { logger } = capturingLogger();

        await runAuthCommand({ ...base(logger, { passwordEnv: "SHARED_PW" }), fetchImpl });

        expect(calls.some((call) => call.path === "/organizations/members/add")).toBe(false);
        expect(calls.find((call) => call.path === "/organizations/members/role")?.body).toStrictEqual({ memberId: "m-bob", role: "member" });
    });

    it("adds the owner when an existing organization does not have it as a member yet", async () => {
        expect.assertions(1);

        const { calls, fetchImpl } = fakePlane({ members: [], organizations: [{ id: "org-1", slug: "acme" }] });
        const { logger } = capturingLogger();

        await runAuthCommand({ ...base(logger, { passwordEnv: "SHARED_PW" }), fetchImpl });

        expect(
            calls.filter((call) => call.path === "/organizations/members/add").map((call) => (call.body as { role: string; userId: string }).role),
        ).toStrictEqual(["owner", "member"]);
    });

    it("pages a listing to its end, so an organization past the first page is found and not created again", async () => {
        expect.assertions(3);

        const state = { members: [] as Record<string, unknown>[], organizations: [{ id: "org-0", slug: "other" }] };
        const { calls, fetchImpl: inner } = fakePlane(state);
        // Serve the organization list one row at a time, with the real total, the way a capped page would arrive.
        const fetchImpl: FetchLike = async (input, init) => {
            const url = new URL(input);

            if (url.pathname.endsWith("/organizations") && init?.method === "GET") {
                const offset = Number(url.searchParams.get("offset"));
                const all = [
                    { id: "org-0", slug: "other" },
                    { id: "org-1", slug: "acme" },
                ];
                const rows = all.slice(offset, offset + 1);

                calls.push({ method: "GET", path: `/organizations?offset=${String(offset)}` });

                return {
                    json: async () => {
                        return { rows, total: all.length };
                    },
                    ok: true,
                    status: 200,
                    text: async () => JSON.stringify({ rows, total: all.length }),
                };
            }

            return inner(input, init);
        };
        const { logger } = capturingLogger();

        await runAuthCommand({ ...base(logger, { passwordEnv: "SHARED_PW" }), fetchImpl });

        expect(calls.filter((call) => call.path.startsWith("/organizations?offset")).map((call) => call.path)).toStrictEqual([
            "/organizations?offset=0",
            "/organizations?offset=1",
        ]);
        expect(calls.some((call) => call.path === "/organizations/create")).toBe(false);
        expect(calls.find((call) => call.path === "/organizations/members")).toBeDefined();
    });

    it("refuses a password environment variable that is named but unset, listing names only, before any request", async () => {
        expect.assertions(3);

        const { calls, fetchImpl } = fakePlane({ members: [], organizations: [] });
        const { lines, logger } = capturingLogger();
        const result = await runAuthCommand({ ...base(logger, { environment: {} }), fetchImpl });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(lines.join("\n")).toContain("ADA_PW");
        expect(calls).toHaveLength(0);
    });

    it("sends nothing on a dry run, and needs no token", async () => {
        expect.assertions(3);

        const fetchImpl = vi.fn<FetchLike>();
        const { lines, logger } = capturingLogger();
        const result = await runAuthCommand({ ...base(logger, { token: undefined }), dryRun: true, fetchImpl });

        expect(result.code).toBe(0);
        expect(fetchImpl).not.toHaveBeenCalled();
        expect(lines.join("\n")).toContain("would ensure user ada@example.com");
    });

    it("returns the planned operations as data on a JSON dry run, naming password variables and never their values", async () => {
        expect.assertions(4);

        const fetchImpl = vi.fn<FetchLike>();
        const { logger } = capturingLogger();
        const result = await runAuthCommand({ ...base(logger, { passwordEnv: "SHARED_PW", token: undefined }), dryRun: true, fetchImpl, format: "json" });

        expect(result.code).toBe(0);
        expect(fetchImpl).not.toHaveBeenCalled();
        expect(result.data?.plan).toStrictEqual({
            organizations: [{ members: [{ email: "bob@example.com", role: "member" }], name: "Acme", owner: "ada@example.com", slug: "acme" }],
            users: [
                { email: "ada@example.com", passwordEnv: "ADA_PW", role: "admin" },
                { email: "bob@example.com", passwordEnv: "SHARED_PW", role: undefined },
            ],
        });
        expect(JSON.stringify(result)).not.toContain(SECRET);
    });

    it("skips organizations with a message when the plane has no organization capability", async () => {
        expect.assertions(3);

        const { calls, fetchImpl } = fakePlane({ members: [], organizationCapability: false, organizations: [] });
        const { lines, logger } = capturingLogger();
        const result = await runAuthCommand({ ...base(logger, { passwordEnv: "SHARED_PW" }), fetchImpl });

        expect(result.code).toBe(0);
        expect(lines.join("\n")).toContain("organizations skipped");
        expect(calls.some((call) => call.path.startsWith("/organizations"))).toBe(false);
    });

    it("exits non-zero and says the root token is needed when the plane answers 403", async () => {
        expect.assertions(2);

        const { fetchImpl } = fakePlane({ members: [], organizations: [], status: 403 });
        const { lines, logger } = capturingLogger();
        const result = await runAuthCommand({ ...base(logger, { passwordEnv: "SHARED_PW" }), fetchImpl });

        expect(result.code).toBe(EXIT_CODE.PERMISSION);
        expect(lines.join("\n")).toContain("root admin token is required");
    });

    it("strips terminal control sequences from the plane's error body", async () => {
        expect.assertions(3);

        const { lines, logger } = capturingLogger();
        const result = await runAuthCommand({ ...base(logger, { passwordEnv: "SHARED_PW" }), fetchImpl: rawBodyFetch(500, HOSTILE_BODY) });
        const output = `${result.error ?? ""} ${lines.join(" ")}`;

        expect(result.code).not.toBe(0);
        expect(output).not.toMatch(TERMINAL_CONTROL);
        expect(output).toContain(HOSTILE_BODY_INERT);
    });

    it("fails on a success answer that is not JSON without quoting the body", async () => {
        expect.assertions(3);

        const { lines, logger } = capturingLogger();
        const outcome = await runAuthCommand({ ...base(logger, { passwordEnv: "SHARED_PW" }), fetchImpl: rawBodyFetch(200, HOSTILE_BODY) }).then(
            (result) => {
                return { code: result.code, message: result.error ?? "" };
            },
            (error_: unknown) => {
                return { code: 1, message: (error_ as Error).message };
            },
        );
        const output = `${outcome.message} ${lines.join(" ")}`;

        expect(outcome.code).not.toBe(0);
        expect(output).not.toMatch(TERMINAL_CONTROL);
        expect(output).toContain("the worker's answer is not JSON");
    });

    it("sends nothing when a later user's address is malformed", async () => {
        expect.assertions(2);

        writeFileSync(
            file,
            JSON.stringify({
                users: [
                    { email: "ada@example.com", name: "Ada" },
                    { email: "bob@@example.com", name: "Bob" },
                ],
            }),
        );

        const fetchImpl = vi.fn<FetchLike>();
        const { logger } = capturingLogger();
        const result = await runAuthCommand({ ...base(logger), fetchImpl });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(fetchImpl).not.toHaveBeenCalled();
    });

    it("refuses --prod without --url even when the project is linked to a production worker", async () => {
        expect.assertions(2);

        // No password variables: the run must stop on the missing --url, not on an unset secret.
        writeFileSync(file, JSON.stringify({ users: [{ email: "ada@example.com", name: "Ada" }] }));
        mkdirSync(join(directory, ".lunora"), { recursive: true });
        writeFileSync(join(directory, ".lunora", "project.json"), JSON.stringify({ env: "production", workerUrl: "https://prod.example.workers.dev" }));

        const exit = vi.fn<(code: number) => void>();
        const fetchSpy = vi.fn<typeof fetch>(async () => new Response("{}", { status: 500 }));

        vi.stubGlobal("fetch", fetchSpy);

        try {
            await execute({
                argument: ["seed", file],
                options: { prod: true, token: "root", yes: true },
                process: { cwd: directory, exit },
            } as unknown as Parameters<typeof execute>[0]);
        } finally {
            vi.unstubAllGlobals();
        }

        expect(fetchSpy).not.toHaveBeenCalled();
        expect(exit).toHaveBeenCalledWith(EXIT_CODE.USAGE);
    });

    it("accepts --prod with an explicit --url", async () => {
        expect.assertions(2);

        const { calls, fetchImpl } = fakePlane({ members: [], organizations: [] });
        const { logger } = capturingLogger();
        const result = await runAuthCommand({
            ...base(logger, { passwordEnv: "SHARED_PW", prod: true, url: "https://prod.example.workers.dev", yes: true }),
            fetchImpl,
        });

        expect(result.code).toBe(0);
        expect(calls.some((call) => call.path === "/users/ensure")).toBe(true);
    });

    it("refuses a remote target without --yes when nothing can confirm", async () => {
        expect.assertions(2);

        const { calls, fetchImpl } = fakePlane({ members: [], organizations: [] });
        const { logger } = capturingLogger();
        const result = await runAuthCommand({ ...base(logger, { passwordEnv: "SHARED_PW", url: "https://staging.example.com" }), fetchImpl });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(calls).toHaveLength(0);
    });

    it("never prints the password", async () => {
        expect.assertions(1);

        const { fetchImpl } = fakePlane({ members: [], organizations: [] });
        const { lines, logger } = capturingLogger();

        await runAuthCommand({ ...base(logger, { passwordEnv: "SHARED_PW" }), fetchImpl });

        expect(lines.join("\n")).not.toContain(SECRET);
    });
});
