import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { readDevServerState, writeDevServerState } from "@lunora/config";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { recordSessionExternalSql, sessionExternalSql } from "../../src/commands/dev/external-sql";
import type { DevCommandOptions, DevCommandPlan } from "../../src/commands/dev/types";

const plan = (overrides: Partial<DevCommandPlan> = {}): DevCommandPlan =>
    ({ flavor: "wrangler", remote: { bindings: [], cleanup: () => {}, enabled: false, withheld: [] }, workerEnabled: true, ...overrides }) as DevCommandPlan;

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
        vi.unstubAllEnvs();
        rmSync(cwd, { force: true, recursive: true });
    });

    it("reports the remote D1 binding the wrangler config declares", () => {
        expect.assertions(1);

        expect(sessionExternalSql(plan(), options(), cwd, "cloudflare")).toStrictEqual(["DB (D1)"]);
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
        writeDevServerState(cwd, { mode: "cli", pid: process.pid, url: "http://localhost:8787" });
        recordSessionExternalSql(plan(), options({ local: true }), cwd, "cloudflare");

        expect(readDevServerState(cwd)).toMatchObject({ devVariables: { directory: cwd, environment: "staging" }, externalSql: [] });
    });

    it("says nothing for a session whose worker it does not run", () => {
        expect.assertions(2);

        expect(sessionExternalSql(plan({ workerEnabled: false }), options(), cwd, "cloudflare")).toBeUndefined();
        expect(sessionExternalSql(plan({ flavor: "framework-worker" }), options(), cwd, "cloudflare")).toBeUndefined();
    });
});
