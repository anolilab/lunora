import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sessionExternalSql } from "../../src/commands/dev/external-sql";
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

    it("reports the Node host's Hyperdrive binding only when DATABASE_URL names another host", () => {
        expect.assertions(2);

        expect(sessionExternalSql(plan({ nodeHost: true }), options(), cwd, "node")).toStrictEqual([]);

        vi.stubEnv("DATABASE_URL", "postgres://db.example.com/app");

        expect(sessionExternalSql(plan({ nodeHost: true }), options(), cwd, "node")).toStrictEqual(["PG (Hyperdrive)"]);
    });

    it("says nothing for a session whose worker it does not run", () => {
        expect.assertions(2);

        expect(sessionExternalSql(plan({ workerEnabled: false }), options(), cwd, "cloudflare")).toBeUndefined();
        expect(sessionExternalSql(plan({ flavor: "framework-worker" }), options(), cwd, "cloudflare")).toBeUndefined();
    });
});
