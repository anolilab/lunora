import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { processStartedAt } from "@lunora/config";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { exportEndLine } from "../../../../shared/export-end";
import type { StreamingFetchLike } from "../../src/commands/data-transfer";
import { runPullCommand } from "../../src/commands/data-transfer/pull";
import { runResetCommand } from "../../src/commands/reset/handler";
import { EXIT_CODE } from "../../src/util/exit-code";
import type { Logger } from "../../src/util/logger";
import { describePulledSnapshots, PULLED_SNAPSHOT_DIR, readPulledSnapshots, writePulledSnapshot } from "../../src/util/pulled-snapshot";
import { HOSTILE_BODY, HOSTILE_BODY_INERT, TERMINAL_CONTROL } from "../helpers/terminal-control";

type Doc = Record<string, unknown> & { _id: string };

const DEPLOYED = "https://app.example.workers.dev";
const LOCAL = "http://localhost:8787";
const STAGING = "https://staging.example.workers.dev";
const LOCAL_TOKEN = "local-token";

const stream = (text: string): ReadableStream<Uint8Array> =>
    new ReadableStream<Uint8Array>({
        start(controller) {
            controller.enqueue(new TextEncoder().encode(text));
            controller.close();
        },
    });

/** The deployed worker answers an export with `body`, whatever was asked; every other origin is the fake pair. */
const exportingBody =
    (workers: { fetchImpl: StreamingFetchLike }, body: string): StreamingFetchLike =>
    async (url, init) =>
        new URL(url).origin === DEPLOYED
            ? { body: stream(body), json: async () => undefined, ok: true, status: 200, text: async () => "" }
            : workers.fetchImpl(url, init);

const json = (value: unknown): Awaited<ReturnType<StreamingFetchLike>> => {
    return { body: null, json: async () => value, ok: true, status: 200, text: async () => JSON.stringify(value) };
};

interface SeenRequest {
    authorization: string | undefined;
    body: string;
    method: string | undefined;
    url: string;
}

type Store = Map<string, Map<string, Doc>>;

/** The admin export: a named table outside `schema` is skipped, and the frame names the ones covered unless `schema` is unknown (`undefined`), as an older worker's. */
const exportFrom = (stored: Store, body: string, schema: ReadonlyArray<string> | undefined): Awaited<ReturnType<StreamingFetchLike>> => {
    const { tables } = JSON.parse(body) as { tables?: string[] };
    const covered = (tables ?? [...stored.keys()]).filter((table) => schema?.includes(table) ?? true);
    const lines = covered.flatMap((table) => [...(stored.get(table)?.values() ?? [])].map((doc) => `${JSON.stringify({ doc, table })}\n`));

    return {
        body: stream(`${lines.join("")}${exportEndLine(lines.length, schema === undefined ? undefined : covered)}`),
        json: async () => undefined,
        ok: true,
        status: 200,
        text: async () => "",
    };
};

interface ImportRow {
    doc: Doc;
    op?: string;
    table: string;
}

/** What one row did to the store, as the endpoint counts it. */
const applyRow = (stored: Store, row: ImportRow, replace: boolean): "conflicts" | "deleted" | "inserted" | "noop" | "replaced" => {
    const table = stored.get(row.table) ?? new Map<string, Doc>();
    const exists = table.has(row.doc._id);

    stored.set(row.table, table);

    if (row.op === "delete") {
        return table.delete(row.doc._id) ? "deleted" : "noop";
    }

    if (exists && !replace) {
        return "conflicts";
    }

    table.set(row.doc._id, row.doc);

    return exists ? "replaced" : "inserted";
};

/** The admin import as `--mode replace` drives it: `?dryRun`, `?onConflict=replace` and delete rows. */
const importInto = (stored: Store, searchParams: URLSearchParams, body: string): Awaited<ReturnType<StreamingFetchLike>> => {
    const dryRun = searchParams.get("dryRun") === "true";
    const replace = searchParams.get("onConflict") === "replace";
    const rows = body.split("\n").filter((entry) => entry.trim().length > 0);
    const result = { conflicts: 0, deleted: 0, errors: [] as unknown[], inserted: {} as Record<string, number>, received: rows.length, replaced: 0 };

    for (const raw of dryRun ? [] : rows) {
        const row = JSON.parse(raw) as ImportRow;
        const outcome = applyRow(stored, row, replace);

        if (outcome === "inserted") {
            result.inserted[row.table] = (result.inserted[row.table] ?? 0) + 1;
        } else if (outcome !== "noop") {
            result[outcome] += 1;
        }
    }

    return json({ ...result, ...(dryRun ? { dryRun: true } : {}), ...(replace ? { onConflict: "replace" } : {}) });
};

/** The deployed worker and the local dev server behind one fetch, routed by origin. */
const fakeWorkers = (
    deployed: Record<string, Doc[]>,
    local: Record<string, Doc[]>,
    /** The tables the deployed schema has; `"unlisted"` for a worker whose export frame names none. */
    deployedSchema: ReadonlyArray<string> | "unlisted" = [...new Set([...Object.keys(deployed), ...Object.keys(local)])],
) => {
    const toStore = (rows: Record<string, Doc[]>): Store =>
        new Map(Object.entries(rows).map(([table, docs]) => [table, new Map(docs.map((doc) => [doc._id, doc]))]));
    const stores: Record<string, Store | undefined> = { [DEPLOYED]: toStore(deployed), [LOCAL]: toStore(local), [STAGING]: toStore(deployed) };
    const seen: SeenRequest[] = [];

    const listed = deployedSchema === "unlisted" ? undefined : deployedSchema;
    const fetchImpl: StreamingFetchLike = async (url, init) => {
        const { origin, pathname, searchParams } = new URL(url);
        const body = typeof init?.body === "string" ? init.body : "";
        const stored = stores[origin];

        seen.push({ authorization: init?.headers?.["authorization"], body, method: init?.method, url });

        if (stored === undefined) {
            throw new TypeError(`fetch failed: unknown origin ${origin}`);
        }

        if (pathname !== "/_lunora/admin/export") {
            return importInto(stored, searchParams, body);
        }

        return exportFrom(stored, body, origin === LOCAL ? [...stored.keys()] : listed);
    };

    const ids = (origin: string, table: string): string[] => [...(stores[origin]?.get(table)?.keys() ?? [])].toSorted((a, b) => a.localeCompare(b));

    return { fetchImpl, ids, seen };
};

const capture = (): { lines: string[]; logger: Logger } => {
    const lines: string[] = [];

    return {
        lines,
        logger: {
            error: (message) => lines.push(`error: ${message}`),
            info: (message) => lines.push(message),
            success: (message) => lines.push(message),
            warn: (message) => lines.push(`warn: ${message}`),
        },
    };
};

/** This project's running dev server, as `lunora dev` records it, with the SQL bindings its worker reaches off this machine. */
const devSession = (
    cwd: string,
    record: { devVariables?: { directory: string; environment?: string }; externalSql?: string[]; readyAt?: string; url?: string },
): void => {
    mkdirSync(join(cwd, ".lunora"), { recursive: true });
    writeFileSync(
        join(cwd, ".lunora", "dev.json"),
        JSON.stringify({ mode: "cli", pid: process.pid, readyAt: "2026-12-15T00:00:00.000Z", startedAt: processStartedAt(), url: LOCAL, ...record }),
        "utf8",
    );
};

const schema = (cwd: string, tables: ReadonlyArray<string | { columns: string[]; name: string }>): void => {
    mkdirSync(join(cwd, "lunora"), { recursive: true });
    writeFileSync(
        join(cwd, "lunora", "schema.ts"),
        `import { defineSchema, defineTable } from "@lunora/server";
import { v } from "@lunora/values";

export default defineSchema({
${tables
    .map((table) =>
        typeof table === "string"
            ? `    ${table}: defineTable({ name: v.string() }),`
            : `    ${table.name}: defineTable({ ${table.columns.map((column) => (column.includes(":") ? column : `${column}: v.string()`)).join(", ")} }),`,
    )
    .join("\n")}
});
`,
        "utf8",
    );
};

const link = (cwd: string, record: { env?: string; workerUrl: string }): void => {
    mkdirSync(join(cwd, ".lunora"), { recursive: true });
    writeFileSync(join(cwd, ".lunora", "project.json"), JSON.stringify(record), "utf8");
};

const DEPLOYED_ROWS = {
    users: [
        { _id: "u1", name: "deployed" },
        { _id: "u3", name: "only deployed" },
    ],
};
const LOCAL_ROWS = {
    posts: [{ _id: "p1" }],
    users: [
        { _id: "u1", name: "local" },
        { _id: "u2", name: "only local" },
    ],
};

let cwd: string;

describe("lunora pull", () => {
    beforeEach(() => {
        cwd = mkdtempSync(join(tmpdir(), "lunora-pull-"));
        writeFileSync(join(cwd, ".dev.vars"), `LUNORA_ADMIN_TOKEN=${LOCAL_TOKEN}\n`, "utf8");
        devSession(cwd, { externalSql: [] });
        schema(cwd, ["users", "posts"]);
        vi.stubEnv("LUNORA_ADMIN_TOKEN", "deployed-token");
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        rmSync(cwd, { force: true, recursive: true });
    });

    it("refuses without --from, so production is never read by default", async () => {
        expect.assertions(3);

        link(cwd, { workerUrl: DEPLOYED });

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { lines, logger } = capture();
        const result = await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, logger, yes: true });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(workers.seen).toHaveLength(0);
        expect(lines.join("\n")).toMatch(/--from <env>/u);
    });

    it("refuses while another pull runs in this project, and releases its own lock when done", async () => {
        expect.assertions(4);

        link(cwd, { workerUrl: DEPLOYED });

        const lockPath = join(cwd, ".lunora", "pull.lock");
        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { lines, logger } = capture();

        // Held by a live process: this one.
        writeFileSync(lockPath, String(process.pid), "utf8");

        const refused = await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, from: "production", logger, yes: true });

        expect(refused.code).toBe(EXIT_CODE.USAGE);
        expect(workers.seen).toHaveLength(0);

        rmSync(lockPath);

        const pulled = await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, from: "production", logger, yes: true });

        expect(pulled.code, lines.join("\n")).toBe(0);
        expect(existsSync(lockPath)).toBe(false);
    });

    it("refuses the production worker pulled under another environment's name", async () => {
        expect.assertions(2);

        link(cwd, { workerUrl: DEPLOYED });

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { logger } = capture();
        const result = await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, from: "staging", logger, url: `${DEPLOYED}/`, yes: true });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(workers.seen).toHaveLength(0);
    });

    it("recognises the production worker spelled with another host case or its default port", async () => {
        expect.assertions(3);

        link(cwd, { workerUrl: DEPLOYED });

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { lines, logger } = capture();
        const result = await runPullCommand({
            cwd,
            fetchImpl: workers.fetchImpl,
            from: "staging",
            logger,
            url: "https://APP.example.workers.dev:443/",
            yes: true,
        });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(workers.seen).toHaveLength(0);
        expect(lines.join("\n")).toMatch(/production worker/u);
    });

    it("refuses a local --url as the source", async () => {
        expect.assertions(2);

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { logger } = capture();
        const result = await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, from: "staging", logger, url: "http://127.0.0.1:9999", yes: true });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(workers.seen).toHaveLength(0);
    });

    it("refuses an empty --url rather than reading the linked worker", async () => {
        expect.assertions(3);

        link(cwd, { env: "staging", workerUrl: STAGING });

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { lines, logger } = capture();
        const result = await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, from: "staging", logger, url: "", yes: true });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(workers.seen).toHaveLength(0);
        expect(lines.join("\n")).toMatch(/--url is empty/u);
    });

    it("refuses an empty --token rather than reading with LUNORA_ADMIN_TOKEN", async () => {
        expect.assertions(3);

        link(cwd, { env: "staging", workerUrl: STAGING });
        vi.stubEnv("LUNORA_ADMIN_TOKEN", "deployed-token");

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { lines, logger } = capture();
        const result = await runPullCommand({ cwd, dryRun: true, fetchImpl: workers.fetchImpl, from: "staging", logger, token: "", yes: true });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(workers.seen).toHaveLength(0);
        expect(lines.join("\n")).toMatch(/--token is empty/u);
    });

    it.each([
        ["a query", `${STAGING}/?key=s3cret`],
        ["userinfo", "https://user:s3cret@staging.example.workers.dev"],
    ])("refuses a source URL with %s, and never logs or records it", async (_name, url) => {
        expect.assertions(4);

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { lines, logger } = capture();
        const result = await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, from: "staging", logger, url, yes: true });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(workers.seen).toHaveLength(0);
        expect(lines.join("\n")).not.toContain("s3cret");
        expect(readPulledSnapshots(cwd)).toStrictEqual([]);
    });

    it("refuses --url given without a value, rather than sending the deployed token to a local port", async () => {
        expect.assertions(3);

        // The dev server is not on wrangler's port, so nothing local would stop an export sent there.
        devSession(cwd, { externalSql: [], url: "http://localhost:5173" });

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { lines, logger } = capture();
        // What cerebro hands the handler for `--url` with nothing after it.
        const result = await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, from: "staging", logger, url: null, yes: true });

        expect(workers.seen).toHaveLength(0);
        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(lines.join("\n")).toMatch(/--url needs a value/u);
    });

    it("leaves out a table whose rows an adapter manages", async () => {
        expect.assertions(3);

        link(cwd, { env: "staging", workerUrl: DEPLOYED });
        writeFileSync(
            join(cwd, "lunora", "schema.ts"),
            `import { defineSchema, defineTable } from "@lunora/server";
import { v } from "@lunora/values";

export default defineSchema({
    users: defineTable({ name: v.string() }),
    invitations: defineTable({ email: v.string() }).externallyManaged(),
});
`,
            "utf8",
        );

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { lines, logger } = capture();
        const result = await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, from: "staging", logger, yes: true });
        const exported = workers.seen.filter((request) => new URL(request.url).origin === DEPLOYED).map((request) => JSON.parse(request.body) as unknown);

        expect(result.code).toBe(0);
        expect(exported).toStrictEqual([{ sections: [], tables: ["users"] }]);
        expect(lines.join("\n")).toMatch(/leaving out invitations,/u);
    });

    it("reads the deployed worker only through the export and replaces the local rows with its snapshot", async () => {
        expect.assertions(7);

        link(cwd, { env: "staging", workerUrl: DEPLOYED });

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { logger } = capture();
        const result = await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, from: "staging", logger, yes: true });

        expect(result.code).toBe(0);

        const toDeployed = workers.seen.filter((request) => new URL(request.url).origin === DEPLOYED);

        // One read, schema tables only, with the deployed token; nothing else ever reaches the deployed worker.
        expect(toDeployed.map((request) => [new URL(request.url).pathname, request.authorization, JSON.parse(request.body)])).toStrictEqual([
            ["/_lunora/admin/export", "Bearer deployed-token", { sections: [], tables: ["users", "posts"] }],
        ]);
        // The deployed token never reaches the local worker, which has its own in `.dev.vars`.
        expect(new Set(workers.seen.filter((request) => new URL(request.url).origin === LOCAL).map((request) => request.authorization))).toStrictEqual(
            new Set(["Bearer local-token"]),
        );
        expect(workers.ids(LOCAL, "users")).toStrictEqual(["u1", "u3"]);
        // A pulled table the snapshot has no rows of is emptied, so it matches the source too.
        expect(workers.ids(LOCAL, "posts")).toStrictEqual([]);
        expect(workers.ids(DEPLOYED, "users")).toStrictEqual(["u1", "u3"]);
        expect(readPulledSnapshots(cwd)).toStrictEqual([{ from: "staging", pulledAt: expect.any(String), rows: 2, source: DEPLOYED }]);
    });

    it("leaves the auth tables a schema declares out of the export, unless --tables names one", async () => {
        expect.assertions(3);

        link(cwd, { workerUrl: DEPLOYED });
        schema(cwd, ["users", "account", "session"]);

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { lines, logger } = capture();

        await runPullCommand({ cwd, dryRun: true, fetchImpl: workers.fetchImpl, from: "production", logger, yes: true });
        await runPullCommand({ cwd, dryRun: true, fetchImpl: workers.fetchImpl, from: "production", logger, tables: "account", yes: true });

        const exports = workers.seen.filter((request) => new URL(request.url).origin === DEPLOYED);

        expect(exports.map((request) => (JSON.parse(request.body) as { tables?: string[] }).tables)).toStrictEqual([["users"], ["account"]]);
        expect(lines.join("\n")).toMatch(/leaving out account, session/u);
        expect(exports).toHaveLength(2);
    });

    it("leaves out the auth identities and any renamed or app table with a credential column", async () => {
        expect.assertions(1);

        link(cwd, { workerUrl: DEPLOYED });
        schema(cwd, [
            "users",
            "user",
            { columns: ["userId", "password"], name: "accounts" },
            { columns: ["expiresAt", "session_token"], name: "sessions" },
            { columns: ["threadId", "token"], name: "threadInvites" },
            { columns: ["url", "secretCiphertext"], name: "runWebhooks" },
            { columns: ["tokens: v.number()", "text"], name: "messages" },
            { columns: ["teamId", "userId"], name: "teamMember" },
            { columns: ["organizationId", "userId", "role"], name: "member" },
            { columns: ["organizationId", "email", "status"], name: "invitation" },
        ]);

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { logger } = capture();

        await runPullCommand({ cwd, dryRun: true, fetchImpl: workers.fetchImpl, from: "production", logger, yes: true });

        const exports = workers.seen.filter((request) => new URL(request.url).origin === DEPLOYED);

        expect(exports.map((request) => (JSON.parse(request.body) as { tables?: string[] }).tables)).toStrictEqual([["users", "messages"]]);
    });

    it("leaves out plural and compound credential and header names at any depth, but not a count of tokens", async () => {
        expect.assertions(1);

        link(cwd, { workerUrl: DEPLOYED });
        schema(cwd, [
            "users",
            { columns: ["userId", "refreshTokens: v.array(v.string())"], name: "devices" },
            { columns: ["name", "apiKeys: v.array(v.string())"], name: "integrations" },
            { columns: ["settings: v.object({ privateKeys: v.array(v.string()) })"], name: "wallets" },
            { columns: ["config: v.object({ access_key: v.string() })"], name: "buckets" },
            { columns: ["url", "requestHeaders: v.record(v.string(), v.string())"], name: "webhooks" },
            { columns: ["url", "authHeader: v.string()"], name: "callbacks" },
            { columns: ["proxyAuthorization: v.string()"], name: "proxies" },
            { columns: ["text", "inputTokens: v.optional(v.number())", "pushTokens: v.union(v.null(), v.number())"], name: "messages" },
        ]);

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { logger } = capture();

        await runPullCommand({ cwd, dryRun: true, fetchImpl: workers.fetchImpl, from: "production", logger, yes: true });

        const exports = workers.seen.filter((request) => new URL(request.url).origin === DEPLOYED);

        expect(exports.map((request) => (JSON.parse(request.body) as { tables?: string[] }).tables)).toStrictEqual([["users", "messages"]]);
    });

    it("leaves out a table with a credential nested in a column, or one declared v.sensitive", async () => {
        expect.assertions(1);

        link(cwd, { workerUrl: DEPLOYED });
        writeFileSync(
            join(cwd, "lunora", "schema.ts"),
            `import { defineSchema, defineTable } from "@lunora/server";
import { v } from "@lunora/values";

export default defineSchema({
    users: defineTable({ name: v.string() }),
    aiUserPreferences: defineTable({
        mcpServers: v.optional(v.array(v.object({ headers: v.array(v.object({ name: v.string(), value: v.string() })), url: v.string() }))),
    }),
    profiles: defineTable({ settings: v.object({ pin: v.sensitive(v.string()) }) }),
    vaults: defineTable({ entries: v.record(v.string(), v.union(v.null(), v.object({ clientSecret: v.string() }))) }),
});
`,
            "utf8",
        );

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { logger } = capture();

        await runPullCommand({ cwd, dryRun: true, fetchImpl: workers.fetchImpl, from: "production", logger, yes: true });

        const exports = workers.seen.filter((request) => new URL(request.url).origin === DEPLOYED);

        expect(exports.map((request) => (JSON.parse(request.body) as { tables?: string[] }).tables)).toStrictEqual([["users"]]);
    });

    it("leaves out a table whose record keys are sensitive or whose column it cannot see into", async () => {
        expect.assertions(1);

        link(cwd, { workerUrl: DEPLOYED });
        writeFileSync(
            join(cwd, "lunora", "schema.ts"),
            `import { defineSchema, defineTable } from "@lunora/server";
import { v } from "@lunora/values";
import { z } from "zod";

const authShape = () => ({ authorization: v.string() });

export default defineSchema({
    users: defineTable({ name: v.string() }),
    keyring: defineTable({ entries: v.record(v.sensitive(v.string()), v.string()) }),
    connectors: defineTable({ settings: v.object(authShape()) }),
    blobs: defineTable({ payload: v.any() }),
    adapters: defineTable({ config: v.from(z.object({ apiKey: z.string() })) }),
});
`,
            "utf8",
        );

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { logger } = capture();

        await runPullCommand({ cwd, dryRun: true, fetchImpl: workers.fetchImpl, from: "production", logger, yes: true });

        const exports = workers.seen.filter((request) => new URL(request.url).origin === DEPLOYED);

        expect(exports.map((request) => (JSON.parse(request.body) as { tables?: string[] }).tables)).toStrictEqual([["users"]]);
    });

    it.each(["posts", "$kv"])("refuses an export that returns rows of %s, which it did not ask for, and writes nothing", async (extra) => {
        expect.assertions(3);

        link(cwd, { workerUrl: DEPLOYED });

        const workers = fakeWorkers({ ...DEPLOYED_ROWS, [extra]: [{ _id: "x1" }] }, LOCAL_ROWS);
        // An exporter that ignores the request's table list, as an older deployed worker might.
        const fetchImpl: StreamingFetchLike = async (url, init) =>
            workers.fetchImpl(url, new URL(url).origin === DEPLOYED ? { ...init, body: JSON.stringify({ sections: [] }) } : init);
        const { logger } = capture();
        const result = await runPullCommand({ cwd, fetchImpl, from: "production", logger, tables: "users", yes: true });

        expect(result.code).toBe(EXIT_CODE.FAILURE);
        expect(workers.seen.filter((request) => new URL(request.url).origin === LOCAL)).toHaveLength(0);
        expect(workers.ids(LOCAL, "posts")).toStrictEqual(["p1"]);
    });

    it.each([
        { expected: "posts", table: "posts" },
        { expected: `p${HOSTILE_BODY_INERT}`, table: `p${HOSTILE_BODY}` },
    ])("names the table of an unrequested export row ($expected) without the terminal controls it carries", async ({ expected, table }) => {
        expect.assertions(2);

        link(cwd, { workerUrl: DEPLOYED });

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const body = `${JSON.stringify({ doc: { _id: "x1" }, table })}\n${exportEndLine(1)}`;
        const fetchImpl = exportingBody(workers, body);
        const { lines, logger } = capture();

        await runPullCommand({ cwd, fetchImpl, from: "production", logger, tables: "users", yes: true });

        expect(lines.join(" ")).not.toMatch(TERMINAL_CONTROL);
        expect(lines.join(" ")).toContain(`holds rows of ${expected}, which pull did not ask for; nothing was written locally`);
    });

    it.each(["{oops", "null"])("names the line of an export record that is not a JSON object (%s), and writes nothing", async (bad) => {
        expect.assertions(3);

        link(cwd, { workerUrl: DEPLOYED });

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const body = `${JSON.stringify({ doc: { _id: "u1", name: "deployed" }, table: "users" })}\n${bad}\n${exportEndLine(2)}`;
        const fetchImpl = exportingBody(workers, body);
        const { lines, logger } = capture();
        const result = await runPullCommand({ cwd, fetchImpl, from: "production", logger, tables: "users", yes: true });

        expect(result.code).toBe(EXIT_CODE.FAILURE);
        expect(lines.join("\n")).toMatch(/export holds line 2, which is not a JSON record/u);
        expect(workers.seen.filter((request) => new URL(request.url).origin === LOCAL)).toHaveLength(0);
    });

    it("refuses to guess the tables when the project has no schema to read", async () => {
        expect.assertions(2);

        link(cwd, { workerUrl: DEPLOYED });
        rmSync(join(cwd, "lunora"), { force: true, recursive: true });

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { logger } = capture();
        const result = await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, from: "production", logger, yes: true });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(workers.seen).toHaveLength(0);
    });

    it("refuses to read the default schema when the Vite config computes the plugin's schemaDir", async () => {
        expect.assertions(3);

        link(cwd, { workerUrl: DEPLOYED });
        writeFileSync(
            join(cwd, "vite.config.ts"),
            `import { lunora } from "@lunora/vite";\n\nexport default { plugins: [lunora({ schemaDir: process.env.SCHEMA_DIR })] };\n`,
            "utf8",
        );

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { logger } = capture();
        const result = await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, from: "production", logger, yes: true });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(result.error).toMatch(/cannot read the lunora\(\) plugin's schemaDir/u);
        expect(workers.seen).toHaveLength(0);
    });

    it("never sends the deployed token to the local worker when .dev.vars has none", async () => {
        expect.assertions(2);

        link(cwd, { workerUrl: DEPLOYED });
        rmSync(join(cwd, ".dev.vars"));

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { logger } = capture();
        const result = await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, from: "production", logger, yes: true });

        expect(result.code).toBe(EXIT_CODE.AUTH);
        expect(workers.seen).toHaveLength(0);
    });

    describe("a worker .lunora/project.json links", () => {
        it("is not read without --yes when nothing can ask, --dry-run included", async () => {
            expect.assertions(3);

            link(cwd, { workerUrl: DEPLOYED });

            const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
            const { lines, logger } = capture();
            const result = await runPullCommand({ cwd, dryRun: true, fetchImpl: workers.fetchImpl, from: "production", logger });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(workers.seen).toHaveLength(0);
            expect(lines.join("\n")).toMatch(/app\.example\.workers\.dev is the worker \.lunora\/project\.json links for "production".*pass --yes/u);
        });

        it("is not read when the prompt naming its host is declined", async () => {
            expect.assertions(3);

            link(cwd, { workerUrl: DEPLOYED });

            const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
            const confirm = vi.fn<(prompt: string) => Promise<boolean>>(async () => false);
            const { logger } = capture();
            const result = await runPullCommand({ confirm, cwd, dryRun: true, fetchImpl: workers.fetchImpl, from: "production", logger });

            expect(result.code).toBe(EXIT_CODE.USAGE);
            expect(workers.seen).toHaveLength(0);
            expect(confirm).toHaveBeenCalledWith(expect.stringContaining("app.example.workers.dev"));
        });

        it("is read under --yes, which names its host", async () => {
            expect.assertions(2);

            link(cwd, { workerUrl: DEPLOYED });

            const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
            const { lines, logger } = capture();
            const result = await runPullCommand({ cwd, dryRun: true, fetchImpl: workers.fetchImpl, from: "production", logger, yes: true });

            expect(result.code, lines.join("\n")).toBe(0);
            expect(lines.join("\n")).toMatch(/sending the admin token to app\.example\.workers\.dev.*accepted by --yes/u);
        });

        it("needs nothing to accept when --url names the worker", async () => {
            expect.assertions(1);

            link(cwd, { workerUrl: DEPLOYED });

            const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
            const { lines, logger } = capture();
            const result = await runPullCommand({ cwd, dryRun: true, fetchImpl: workers.fetchImpl, from: "production", logger, url: DEPLOYED });

            expect(result.code, lines.join("\n")).toBe(0);
        });
    });

    it("writes nothing locally on --dry-run", async () => {
        expect.assertions(3);

        link(cwd, { workerUrl: DEPLOYED });

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { logger } = capture();
        const result = await runPullCommand({ cwd, dryRun: true, fetchImpl: workers.fetchImpl, from: "production", logger, yes: true });

        expect(result.code).toBe(0);
        expect(workers.ids(LOCAL, "users")).toStrictEqual(["u1", "u2"]);
        expect(existsSync(join(cwd, PULLED_SNAPSHOT_DIR))).toBe(false);
    });

    it("asks before replacing local rows and writes nothing when declined", async () => {
        expect.assertions(3);

        link(cwd, { workerUrl: DEPLOYED });

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        // Accepts the linked worker, then declines the replace.
        const confirm = vi.fn<(prompt: string) => Promise<boolean>>(async (prompt) => prompt.startsWith("Send the admin token"));
        const { logger } = capture();
        const result = await runPullCommand({ confirm, cwd, fetchImpl: workers.fetchImpl, from: "production", logger });

        expect(result.code).toBe(EXIT_CODE.CANCELLED);
        expect(confirm).toHaveBeenCalledTimes(2);
        expect(workers.ids(LOCAL, "users")).toStrictEqual(["u1", "u2"]);
    });

    it("refuses while the running dev session reaches a database off this machine", async () => {
        expect.assertions(3);

        link(cwd, { workerUrl: DEPLOYED });
        devSession(cwd, { externalSql: ["DB (D1)", "PG (Hyperdrive)"] });

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { lines, logger } = capture();
        const result = await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, from: "production", logger, yes: true });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(workers.seen).toHaveLength(0);
        expect(lines.join("\n")).toMatch(/reaches DB \(D1\), PG \(Hyperdrive\) off this machine/u);
    });

    it("refuses a dev session that does not say where its worker's SQL lives (--no-worker, a framework's own worker)", async () => {
        expect.assertions(3);

        link(cwd, { workerUrl: DEPLOYED });
        devSession(cwd, {});

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { lines, logger } = capture();
        const result = await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, from: "production", logger, yes: true });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(workers.seen).toHaveLength(0);
        expect(lines.join("\n")).toMatch(/does not say which databases/u);
    });

    it("sends the local worker the token from the dev-vars file its session recorded, beside a nested config", async () => {
        expect.assertions(2);

        const nested = join(cwd, "config");
        const sessionToken = "nested-staging-token";

        link(cwd, { workerUrl: DEPLOYED });
        vi.stubEnv("CLOUDFLARE_ENV", "");
        rmSync(join(cwd, ".dev.vars"));
        mkdirSync(nested);
        writeFileSync(join(nested, ".dev.vars.staging"), `LUNORA_ADMIN_TOKEN=${sessionToken}\n`, "utf8");
        devSession(cwd, { devVariables: { directory: nested, environment: "staging" }, externalSql: [] });

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { logger } = capture();
        const result = await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, from: "production", logger, yes: true });

        expect(result.code).toBe(0);
        expect(new Set(workers.seen.filter((request) => new URL(request.url).origin === LOCAL).map((request) => request.authorization))).toStrictEqual(
            new Set([`Bearer ${sessionToken}`]),
        );
    });

    it("sends the top-level .dev.vars token to a session recorded without an environment, whatever this shell selects", async () => {
        expect.assertions(2);

        link(cwd, { workerUrl: DEPLOYED });
        vi.stubEnv("CLOUDFLARE_ENV", "staging");
        const namedToken = "named-env";

        writeFileSync(join(cwd, ".dev.vars.staging"), `LUNORA_ADMIN_TOKEN=${namedToken}\n`, "utf8");
        devSession(cwd, { devVariables: { directory: cwd }, externalSql: [] });

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { logger } = capture();
        const result = await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, from: "production", logger, yes: true });

        expect(result.code).toBe(0);
        expect(new Set(workers.seen.filter((request) => new URL(request.url).origin === LOCAL).map((request) => request.authorization))).toStrictEqual(
            new Set([`Bearer ${LOCAL_TOKEN}`]),
        );
    });

    it("sends the local worker the token from .dev.vars.<env>, which it loads instead of .dev.vars", async () => {
        expect.assertions(2);

        link(cwd, { workerUrl: DEPLOYED });
        vi.stubEnv("CLOUDFLARE_ENV", "staging");
        const namedToken = "named-env";

        writeFileSync(join(cwd, ".dev.vars.staging"), `LUNORA_ADMIN_TOKEN=${namedToken}\n`, "utf8");

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { logger } = capture();
        const result = await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, from: "production", logger, yes: true });

        expect(result.code).toBe(0);
        expect(new Set(workers.seen.filter((request) => new URL(request.url).origin === LOCAL).map((request) => request.authorization))).toStrictEqual(
            new Set([`Bearer ${namedToken}`]),
        );
    });

    it("refuses a dev session that has recorded its SQL but not yet answered", async () => {
        expect.assertions(3);

        link(cwd, { workerUrl: DEPLOYED });
        devSession(cwd, { externalSql: [], readyAt: undefined });

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { lines, logger } = capture();
        const result = await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, from: "production", logger, yes: true });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(workers.seen).toHaveLength(0);
        expect(lines.join("\n")).toMatch(/is still starting/u);
    });

    it("refuses when no dev server of this project is running, rather than guessing a port", async () => {
        expect.assertions(3);

        link(cwd, { workerUrl: DEPLOYED });
        rmSync(join(cwd, ".lunora", "dev.json"));

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { lines, logger } = capture();
        const result = await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, from: "production", logger, yes: true });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(workers.seen).toHaveLength(0);
        expect(lines.join("\n")).toMatch(/no `lunora dev` is running/u);
    });

    it.each(["", "  ", ",", " , ,"])("refuses a --tables list that names no table (%j) before reading anything", async (tables) => {
        expect.assertions(2);

        link(cwd, { workerUrl: DEPLOYED });

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { logger } = capture();
        const result = await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, from: "production", logger, tables, yes: true });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(workers.seen).toHaveLength(0);
    });

    it("removes the staged snapshot when the run is interrupted", async () => {
        expect.assertions(3);

        link(cwd, { workerUrl: DEPLOYED });

        const staging = join(cwd, "tmp");

        mkdirSync(staging);
        // `os.tmpdir()` reads the environment on each call (TMPDIR on POSIX, TEMP and TMP on Windows), so the snapshot is
        // staged where the test can look.
        vi.stubEnv("TMPDIR", staging);
        vi.stubEnv("TEMP", staging);
        vi.stubEnv("TMP", staging);

        const exit = vi.spyOn(process, "exit").mockImplementation((() => undefined) as typeof process.exit);
        const existing = process.listeners("SIGINT");
        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        let staged: string[] | undefined;
        let left: string[] | undefined;
        const interrupting: StreamingFetchLike = async (url, init) => {
            const response = await workers.fetchImpl(url, init);

            if (new URL(url).pathname === "/_lunora/admin/export") {
                // Proves the stub reached `os.tmpdir()`: an empty directory afterwards means nothing only if something was there.
                staged = readdirSync(staging);

                // Only the handlers the pull registered: the test runner's own must not run.
                for (const handler of process.listeners("SIGINT").filter((listener) => !existing.includes(listener))) {
                    handler("SIGINT");
                }

                left = readdirSync(staging);
            }

            return response;
        };
        const { logger } = capture();

        // A real interrupt exits here; with `exit` stubbed the export runs on into the removed directory and fails.
        await runPullCommand({ cwd, fetchImpl: interrupting, from: "production", logger, yes: true }).catch(() => undefined);

        const exits = exit.mock.calls.map(([code]) => code);

        exit.mockRestore();

        expect(staged).toHaveLength(1);
        expect(exits).toStrictEqual([130]);
        expect(left).toStrictEqual([]);
    });

    it("reports the per-table plan in its result, so a --format json dry run shows what would change", async () => {
        expect.assertions(1);

        link(cwd, { workerUrl: DEPLOYED });

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { logger } = capture();
        const result = await runPullCommand({ cwd, dryRun: true, fetchImpl: workers.fetchImpl, format: "json", from: "production", logger, yes: true });

        expect(result.data?.plan).toMatchObject([
            { add: 0, delete: 1, matched: 0, table: "posts" },
            { add: 1, delete: 1, matched: 1, table: "users" },
        ]);
    });

    it("the dev banner names the snapshot without claiming where this session writes", () => {
        expect.assertions(1);

        // The session may run with --remote now, so the record of a past pull cannot say writes stay local.
        expect(describePulledSnapshots([{ from: "production", pulledAt: "2026-01-01T00:00:00.000Z", rows: 2, source: DEPLOYED }])).toBe(
            `snapshot of production (${DEPLOYED}), 2 rows pulled 2026-01-01T00:00:00.000Z`,
        );
    });

    it("keeps naming an earlier source after a --tables pull from another one", async () => {
        expect.assertions(3);

        link(cwd, { workerUrl: DEPLOYED });

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { logger } = capture();

        await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, from: "production", logger, tables: "users", yes: true });
        await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, from: "staging", logger, tables: "posts", url: STAGING, yes: true });

        // `posts` came from staging, but `users` still holds the production rows.
        expect(readPulledSnapshots(cwd).map((snapshot) => snapshot.from)).toStrictEqual(["production", "staging"]);
        expect(describePulledSnapshots(readPulledSnapshots(cwd))).toContain(`production (${DEPLOYED}), 2 rows pulled`);
        expect(describePulledSnapshots(readPulledSnapshots(cwd))).toContain(`; staging (${STAGING}), 0 rows pulled`);
    });

    it("records a pull that failed part-way as incomplete, and none when nothing was written", async () => {
        expect.assertions(3);

        link(cwd, { workerUrl: DEPLOYED });

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        // The local worker refuses the write pass, after the plan and the check went through.
        const failing: StreamingFetchLike = async (url, init) => {
            const { origin, pathname, searchParams } = new URL(url);

            if (origin === LOCAL && pathname === "/_lunora/admin/import" && searchParams.get("onConflict") === "replace" && !searchParams.has("dryRun")) {
                return {
                    body: null,
                    json: async () => {
                        return { error: "boom" };
                    },
                    ok: false,
                    status: 500,
                    text: async () => "boom",
                };
            }

            return workers.fetchImpl(url, init);
        };
        const { logger } = capture();

        await runPullCommand({ confirm: async () => false, cwd, fetchImpl: failing, from: "production", logger });

        expect(existsSync(join(cwd, PULLED_SNAPSHOT_DIR))).toBe(false);

        const result = await runPullCommand({ cwd, fetchImpl: failing, from: "production", logger, yes: true });

        expect(result.code).not.toBe(0);
        // Production has no `posts` rows, but the replace empties that table too.
        expect(describePulledSnapshots(readPulledSnapshots(cwd))).toMatch(/production .*\(incomplete: a pull stopped part-way through users, posts\)$/u);
    });

    it("keeps a table an earlier pull left incomplete marked until a pull from that source replaces it", async () => {
        expect.assertions(3);

        link(cwd, { workerUrl: DEPLOYED });

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        let failWrites = true;
        // The local worker refuses the write pass, after the plan and the check went through.
        const flaky: StreamingFetchLike = async (url, init) => {
            const { origin, pathname, searchParams } = new URL(url);

            if (failWrites && origin === LOCAL && pathname === "/_lunora/admin/import" && !searchParams.has("dryRun")) {
                return {
                    body: null,
                    json: async () => {
                        return { error: "boom" };
                    },
                    ok: false,
                    status: 500,
                    text: async () => "boom",
                };
            }

            return workers.fetchImpl(url, init);
        };
        const { logger } = capture();

        await runPullCommand({ cwd, fetchImpl: flaky, from: "production", logger, tables: "users", yes: true });
        failWrites = false;
        await runPullCommand({ cwd, fetchImpl: flaky, from: "production", logger, tables: "posts", yes: true });

        expect(readPulledSnapshots(cwd)).toHaveLength(1);
        expect(describePulledSnapshots(readPulledSnapshots(cwd))).toMatch(/\(incomplete: a pull stopped part-way through users\)$/u);

        await runPullCommand({ cwd, fetchImpl: flaky, from: "production", logger, tables: "users", yes: true });

        expect(describePulledSnapshots(readPulledSnapshots(cwd))).not.toMatch(/incomplete/u);
    });

    it("empties a requested table the source has no rows of, and clears its incomplete mark", async () => {
        expect.assertions(2);

        link(cwd, { workerUrl: DEPLOYED });
        writePulledSnapshot(cwd, { from: "production", incomplete: ["posts"], pulledAt: "2026-01-01T00:00:00.000Z", rows: 2, source: DEPLOYED });

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { logger } = capture();

        await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, from: "production", logger, tables: "users,posts", yes: true });

        expect(workers.ids(LOCAL, "posts")).toStrictEqual([]);
        expect(describePulledSnapshots(readPulledSnapshots(cwd))).not.toMatch(/incomplete/u);
    });

    it("keeps the local rows of a requested table the deployed schema does not have", async () => {
        expect.assertions(3);

        link(cwd, { workerUrl: DEPLOYED });

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS, ["users"]);
        const { lines, logger } = capture();
        const result = await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, from: "production", logger, tables: "users,posts", yes: true });

        expect(result.code).toBe(0);
        expect(workers.ids(LOCAL, "posts")).toStrictEqual(["p1"]);
        expect(lines.join("\n")).toMatch(/production does not have posts, so their local rows were left as they were/u);
    });

    it("keeps the local rows of a table with no source rows when the source does not say which tables it has", async () => {
        expect.assertions(3);

        link(cwd, { workerUrl: DEPLOYED });

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS, "unlisted");
        const { lines, logger } = capture();

        await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, from: "production", logger, tables: "users,posts", yes: true });

        expect(workers.ids(LOCAL, "users")).toStrictEqual(["u1", "u3"]);
        expect(workers.ids(LOCAL, "posts")).toStrictEqual(["p1"]);
        expect(lines.join("\n")).toMatch(/production sent no rows of posts and does not say whether it has those tables/u);
    });

    it("keeps a table another pull from the same source marked while this one ran", async () => {
        expect.assertions(2);

        link(cwd, { workerUrl: DEPLOYED });

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        let marked = false;
        // A second pull of production starts writing `posts` after this one read the record and planned.
        const concurrent: StreamingFetchLike = async (url, init) => {
            const { origin, pathname, searchParams } = new URL(url);

            if (!marked && origin === LOCAL && pathname === "/_lunora/admin/import" && !searchParams.has("dryRun")) {
                marked = true;
                writePulledSnapshot(cwd, { from: "production", incomplete: ["posts"], pulledAt: "2026-01-01T00:00:00.000Z", rows: 1, source: DEPLOYED });
            }

            return workers.fetchImpl(url, init);
        };
        const { logger } = capture();
        const result = await runPullCommand({ cwd, fetchImpl: concurrent, from: "production", logger, tables: "users", yes: true });

        expect(result.code).toBe(0);
        expect(describePulledSnapshots(readPulledSnapshots(cwd))).toMatch(/\(incomplete: a pull stopped part-way through posts\)$/u);
    });

    it("keeps each source's record to itself, so a damaged or concurrently rewritten one loses no other source", () => {
        expect.assertions(3);

        writePulledSnapshot(cwd, { from: "production", pulledAt: "2026-01-01T00:00:00.000Z", rows: 2, source: DEPLOYED });

        const directory = join(cwd, PULLED_SNAPSHOT_DIR);
        const [production] = readdirSync(directory);
        const elsewhere = `${JSON.stringify({ from: "production", pulledAt: "2026-01-02T00:00:00.000Z", rows: 5, source: DEPLOYED })}\n`;

        // Another pull of production rewrote its record after this process last read it.
        writeFileSync(join(directory, String(production)), elsewhere, "utf8");
        writePulledSnapshot(cwd, { from: "staging", pulledAt: "2026-01-03T00:00:00.000Z", rows: 1, source: STAGING });

        expect(readFileSync(join(directory, String(production)), "utf8")).toBe(elsewhere);

        // A record cut short (a write from before the rename, or a disk error) costs only its own source.
        writeFileSync(join(directory, String(production)), "{", "utf8");

        expect(readPulledSnapshots(cwd).map((snapshot) => snapshot.from)).toStrictEqual(["staging"]);
        // Every write landed by rename: no temp is left behind for a reader to trip over.
        expect(readdirSync(directory).filter((name) => !name.endsWith(".json"))).toStrictEqual([]);
    });

    it("lunora reset says a Hyperdrive database of the project's own keeps the pulled rows it cannot clear", async () => {
        expect.assertions(2);

        writeFileSync(
            join(cwd, "wrangler.jsonc"),
            JSON.stringify({ env: { staging: { hyperdrive: [{ binding: "PG", id: "x" }] } }, main: "lunora/server.ts" }),
            "utf8",
        );
        writePulledSnapshot(cwd, { from: "production", pulledAt: "2026-01-01T00:00:00.000Z", rows: 2, source: DEPLOYED });
        rmSync(join(cwd, ".lunora", "dev.json"));

        const { lines, logger } = capture();

        await runResetCommand({ cwd, logger, yes: true });

        expect(lines.join("\n")).toMatch(/warn: reset: if Hyperdrive PG uses your own database .* the pulled \.global\(\) rows are still there/u);
        expect(readPulledSnapshots(cwd)).toStrictEqual([]);
    });

    it("lunora reset says so even when the config it reads declares no Hyperdrive, since the pull may have run another", async () => {
        expect.assertions(1);

        // The session that pulled ran a Vite `configPath` with a Hyperdrive binding; the root has no wrangler config.
        writePulledSnapshot(cwd, { from: "production", pulledAt: "2026-01-01T00:00:00.000Z", rows: 2, source: DEPLOYED });
        rmSync(join(cwd, ".lunora", "dev.json"));

        const { lines, logger } = capture();

        await runResetCommand({ cwd, logger, yes: true });

        expect(lines.join("\n")).toMatch(
            /warn: reset: if a Hyperdrive binding of the session that pulled uses your own database .* the pulled \.global\(\) rows are still there/u,
        );
    });

    it("lunora reset drops the snapshot record with the rows it describes", async () => {
        expect.assertions(1);

        link(cwd, { workerUrl: DEPLOYED });

        const workers = fakeWorkers(DEPLOYED_ROWS, LOCAL_ROWS);
        const { logger } = capture();

        await runPullCommand({ cwd, fetchImpl: workers.fetchImpl, from: "production", logger, yes: true });
        // The dev server has stopped: nothing holds the deleted databases open.
        rmSync(join(cwd, ".lunora", "dev.json"));
        await runResetCommand({ cwd, logger, yes: true });

        expect(existsSync(join(cwd, PULLED_SNAPSHOT_DIR))).toBe(false);
    });

    it("lunora reset refuses while a dev server still has the databases open, and deletes nothing", async () => {
        expect.assertions(4);

        const nodeState = join(cwd, ".lunora", "node");

        mkdirSync(nodeState, { recursive: true });
        writePulledSnapshot(cwd, { from: "production", pulledAt: "2026-01-01T00:00:00.000Z", rows: 2, source: DEPLOYED });

        const { lines, logger } = capture();
        const result = await runResetCommand({ cwd, logger, yes: true });

        expect(result.code).toBe(EXIT_CODE.USAGE);
        expect(existsSync(nodeState)).toBe(true);
        expect(readPulledSnapshots(cwd).map((snapshot) => snapshot.from)).toStrictEqual(["production"]);
        expect(lines.join("\n")).toMatch(/error: reset: lunora dev \(pid \d+\) is running for this project/u);
    });
});
