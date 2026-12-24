import type { EventEmitter } from "node:events";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { processStartedAt, readDevServerState, writeDevServerState } from "@lunora/config";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { recordSessionExternalSql, sessionExternalSql } from "../../src/commands/dev/external-sql";
import type { DevCommandOptions, DevCommandPlan } from "../../src/commands/dev/types";

/** Each directory `fs.watch` was asked for, with its listener and a stand-in watcher, so a test can deliver the event. */
const watched = vi.hoisted(
    () => new Map<string, { close: ReturnType<typeof vi.fn>; listener: (event: string, filename: string | null) => void; watcher: EventEmitter }>(),
);
/** The error code `fs.watch` throws for a directory, when it should refuse one. */
const refused = vi.hoisted(() => new Map<string, string>());

/** Set to make the next record writes fail as an unwritable `.lunora` would: `updateDevServerState` swallows that. */
const writes = vi.hoisted(() => {
    return { fail: false };
});

vi.mock(import("@lunora/config"), async (importOriginal) => {
    const actual = await importOriginal();

    return {
        ...actual,
        updateDevServerState: (...args: Parameters<typeof actual.updateDevServerState>) => (writes.fail ? undefined : actual.updateDevServerState(...args)),
    };
});

vi.mock(import("node:fs"), async (importOriginal) => {
    const actual = await importOriginal();
    const { EventEmitter: Emitter } = await import("node:events");

    return {
        ...actual,
        watch: ((directory: string, listener: (event: string, filename: string | null) => void) => {
            const code = refused.get(directory);

            if (code !== undefined) {
                throw Object.assign(new Error(`${code}: cannot watch ${directory}`), { code });
            }

            const close = vi.fn<() => void>();
            const watcher = Object.assign(new Emitter(), { close });

            watched.set(directory, { close, listener, watcher });

            return watcher;
        }) as unknown as typeof actual.watch,
    };
});

const plan = (overrides: Partial<DevCommandPlan> = {}, args: string[] = ["dev"]): DevCommandPlan =>
    ({
        flavor: "wrangler",
        remote: { bindings: [], cleanup: () => {}, enabled: false, withheld: [] },
        workerEnabled: true,
        wrangler: { args, command: "wrangler", cwd: "", tag: "wrangler" },
        ...overrides,
    }) as DevCommandPlan;

const options = (overrides: Partial<DevCommandOptions> = {}): DevCommandOptions => {
    return {
        logger: { error() {}, info() {}, success() {}, warn() {} },
        ...overrides,
    };
};

describe("sessionExternalSql", () => {
    let cwd: string;

    beforeEach(() => {
        cwd = mkdtempSync(join(tmpdir(), "lunora-dev-external-sql-"));
        writeFileSync(
            join(cwd, "wrangler.jsonc"),
            JSON.stringify({ d1_databases: [{ binding: "DB", remote: true }], hyperdrive: [{ binding: "PG" }], main: "lunora/server.ts" }),
            "utf8",
        );
        vi.stubEnv("CLOUDFLARE_ENV", "");
        vi.stubEnv("DATABASE_URL", "");
    });

    afterEach(() => {
        watched.clear();
        refused.clear();
        vi.unstubAllEnvs();
        rmSync(cwd, { force: true, recursive: true });
    });

    it("reports the remote D1 binding the wrangler config declares", () => {
        expect.assertions(1);

        expect(sessionExternalSql(plan(), options(), cwd, "cloudflare")).toStrictEqual(["DB (D1)"]);
    });

    it("reads the config wrangler loads: the first --config, else wrangler.json before wrangler.jsonc", () => {
        expect.assertions(2);

        writeFileSync(join(cwd, "local.jsonc"), JSON.stringify({ d1_databases: [{ binding: "DB" }] }), "utf8");
        writeFileSync(join(cwd, "wrangler.json"), JSON.stringify({ r2_buckets: [{ binding: "FILES", remote: true }] }), "utf8");

        expect(sessionExternalSql(plan({}, ["dev", "--config", join(cwd, "local.jsonc")]), options(), cwd, "cloudflare")).toStrictEqual([]);
        expect(sessionExternalSql(plan(), options(), cwd, "cloudflare")).toStrictEqual(["FILES (R2)"]);
    });

    it("reports a sibling Worker's remote binding, and cannot tell when a sibling's config is unreadable", () => {
        expect.assertions(2);

        const primary = join(cwd, "local.jsonc");
        const sibling = join(cwd, "mailer.jsonc");

        writeFileSync(primary, JSON.stringify({ d1_databases: [{ binding: "DB" }] }), "utf8");
        writeFileSync(sibling, JSON.stringify({ r2_buckets: [{ binding: "FILES", remote: true }] }), "utf8");

        expect(sessionExternalSql(plan({}, ["dev", "--config", primary, "--config", sibling]), options(), cwd, "cloudflare")).toStrictEqual(["FILES (R2)"]);
        expect(
            sessionExternalSql(plan({}, ["dev", "--config", primary, "--config", join(cwd, "missing.jsonc")]), options(), cwd, "cloudflare"),
        ).toBeUndefined();
    });

    it("reports a Hyperdrive binding a .env file points off this machine, which wrangler loads at startup", () => {
        expect.assertions(2);

        const pointAt = (database: string): void => {
            // eslint-disable-next-line no-secrets/no-secrets -- a variable name and a credential-free test URL, not a secret
            writeFileSync(join(cwd, ".env.local"), `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_PG=postgres://${database}/app\n`, "utf8");
        };

        pointAt("db.example.com");

        expect(sessionExternalSql(plan(), options({ local: true }), cwd, "cloudflare")).toStrictEqual(["PG (Hyperdrive)"]);

        pointAt("localhost:5432");

        expect(sessionExternalSql(plan(), options({ local: true }), cwd, "cloudflare")).toStrictEqual([]);
    });

    it("reports none for a --local session, which starts no remote proxy", () => {
        expect.assertions(1);

        expect(sessionExternalSql(plan(), options({ local: true }), cwd, "cloudflare")).toStrictEqual([]);
    });

    it("leaves the Node host's record to the host, which records each version it serves", () => {
        expect.assertions(1);

        vi.stubEnv("DATABASE_URL", "postgres://db.example.com/app");

        expect(sessionExternalSql(plan({ nodeHost: true }), options(), cwd, "node")).toBeUndefined();
    });

    it("records where the worker loads its dev vars with its SQL", () => {
        expect.assertions(1);

        vi.stubEnv("CLOUDFLARE_ENV", "staging");
        writeDevServerState(cwd, { mode: "cli", pid: process.pid, startedAt: processStartedAt(), url: "http://localhost:8787" });
        recordSessionExternalSql(plan(), options({ local: true }), cwd, "cloudflare", options().logger);

        expect(readDevServerState(cwd)).toMatchObject({ devVariables: { directory: cwd, environment: "staging" }, externalSql: [] });
    });

    it("records the dev vars beside the parent directory's config, which wrangler finds from a nested project", () => {
        expect.assertions(1);

        const child = join(cwd, "app");

        mkdirSync(child);
        writeDevServerState(child, { mode: "cli", pid: process.pid, startedAt: processStartedAt(), url: "http://localhost:8787" });
        recordSessionExternalSql(plan(), options({ local: true }), child, "cloudflare", options().logger);

        expect(readDevServerState(child)?.devVariables?.directory).toBe(cwd);
    });

    it("says nothing for a session whose worker it does not run", () => {
        expect.assertions(2);

        expect(sessionExternalSql(plan({ workerEnabled: false }), options(), cwd, "cloudflare")).toBeUndefined();
        expect(sessionExternalSql(plan({ flavor: "framework-worker" }), options(), cwd, "cloudflare")).toBeUndefined();
    });

    it("records the config again when it is edited mid-session, which wrangler dev reloads", () => {
        expect.assertions(3);

        const config = join(cwd, "local.jsonc");

        writeFileSync(config, JSON.stringify({ d1_databases: [{ binding: "DB" }] }), "utf8");
        writeDevServerState(cwd, { mode: "cli", pid: process.pid, startedAt: processStartedAt(), url: "http://localhost:8787" });
        recordSessionExternalSql(plan({}, ["dev", "--config", config]), options(), cwd, "cloudflare", options().logger);

        expect(readDevServerState(cwd)?.externalSql).toStrictEqual([]);

        writeFileSync(config, JSON.stringify({ d1_databases: [{ binding: "DB", remote: true }] }), "utf8");
        watched.get(cwd)?.listener("change", "unrelated.txt");

        expect(readDevServerState(cwd)?.externalSql).toStrictEqual([]);

        watched.get(cwd)?.listener("change", "local.jsonc");

        expect(readDevServerState(cwd)?.externalSql).toStrictEqual(["DB (D1)"]);
    });

    it("withdraws the record for good when an edit drops a remote binding, since wrangler may still be reloading", () => {
        expect.assertions(3);

        const config = join(cwd, "local.jsonc");

        writeFileSync(config, JSON.stringify({ d1_databases: [{ binding: "DB", remote: true }] }), "utf8");
        writeDevServerState(cwd, { mode: "cli", pid: process.pid, startedAt: processStartedAt(), url: "http://localhost:8787" });
        recordSessionExternalSql(plan({}, ["dev", "--config", config]), options(), cwd, "cloudflare", options().logger);

        expect(readDevServerState(cwd)?.externalSql).toStrictEqual(["DB (D1)"]);

        writeFileSync(config, JSON.stringify({ d1_databases: [{ binding: "DB" }] }), "utf8");
        watched.get(cwd)?.listener("change", "local.jsonc");

        expect(readDevServerState(cwd)?.externalSql).toBeUndefined();

        watched.get(cwd)?.listener("change", "local.jsonc");

        expect(readDevServerState(cwd)?.externalSql).toBeUndefined();
    });

    it("with no --config, records again when a wrangler config is created where wrangler looks for one", () => {
        expect.assertions(2);

        writeDevServerState(cwd, { mode: "cli", pid: process.pid, startedAt: processStartedAt(), url: "http://localhost:8787" });
        recordSessionExternalSql(plan(), options({ local: true }), cwd, "cloudflare", options().logger);

        expect(readDevServerState(cwd)?.externalSql).toStrictEqual([]);

        writeFileSync(
            join(cwd, "wrangler.json"),
            JSON.stringify({ hyperdrive: [{ binding: "PG", localConnectionString: "postgres://db.example.com/app" }] }),
            "utf8",
        );
        watched.get(cwd)?.listener("rename", "wrangler.json");

        expect(readDevServerState(cwd)?.externalSql).toStrictEqual(["PG (Hyperdrive)"]);
    });

    it("stops the session when an edit cannot reach the record, which would still vouch for the old bindings", () => {
        expect.assertions(3);

        const config = join(cwd, "local.jsonc");
        const kill = vi.spyOn(process, "kill").mockImplementation(() => true);

        writeFileSync(config, JSON.stringify({ d1_databases: [{ binding: "DB" }] }), "utf8");
        writeDevServerState(cwd, { mode: "cli", pid: process.pid, startedAt: processStartedAt(), url: "http://localhost:8787" });
        recordSessionExternalSql(plan({}, ["dev", "--config", config]), options(), cwd, "cloudflare", options().logger);

        expect(readDevServerState(cwd)?.externalSql).toStrictEqual([]);

        writeFileSync(config, JSON.stringify({ d1_databases: [{ binding: "DB", remote: true }] }), "utf8");
        writes.fail = true;

        let calls: unknown[][];

        try {
            watched.get(cwd)?.listener("change", "local.jsonc");
            // Read before the restore below, which clears them.
            calls = [...kill.mock.calls];
        } finally {
            writes.fail = false;
            kill.mockRestore();
        }

        expect(readDevServerState(cwd)?.externalSql).toStrictEqual([]);
        expect(calls).toStrictEqual([[process.pid, "SIGTERM"]]);
    });

    it("withdraws the record when the edited config cannot be read, and for good once a watch fails", () => {
        expect.assertions(4);

        const config = join(cwd, "local.jsonc");
        const local = JSON.stringify({ d1_databases: [{ binding: "DB" }] });

        writeFileSync(config, local, "utf8");
        writeDevServerState(cwd, { mode: "cli", pid: process.pid, startedAt: processStartedAt(), url: "http://localhost:8787" });

        const stop = recordSessionExternalSql(plan({}, ["dev", "--config", config]), options(), cwd, "cloudflare", options().logger);

        writeFileSync(config, "{ not json", "utf8");
        watched.get(cwd)?.listener("change", "local.jsonc");

        expect(readDevServerState(cwd)?.externalSql).toBeUndefined();

        writeFileSync(config, local, "utf8");
        watched.get(cwd)?.listener("change", "local.jsonc");

        expect(readDevServerState(cwd)?.externalSql).toStrictEqual([]);

        watched.get(cwd)?.watcher.emit("error", new Error("watch limit reached"));
        watched.get(cwd)?.listener("change", "local.jsonc");

        expect(readDevServerState(cwd)?.externalSql).toBeUndefined();

        stop?.();

        expect(watched.get(cwd)?.close).toHaveBeenCalledWith();
    });

    it("keeps the record when a parent directory cannot be read, but not when the project's own watch is refused", () => {
        expect.assertions(2);

        writeDevServerState(cwd, { mode: "cli", pid: process.pid, startedAt: processStartedAt(), url: "http://localhost:8787" });
        refused.set(dirname(cwd), "EACCES");
        recordSessionExternalSql(plan(), options(), cwd, "cloudflare", options().logger);

        expect(readDevServerState(cwd)?.externalSql).toStrictEqual(["DB (D1)"]);

        refused.set(cwd, "EACCES");
        recordSessionExternalSql(plan(), options(), cwd, "cloudflare", options().logger);

        expect(readDevServerState(cwd)?.externalSql).toBeUndefined();
    });
});
