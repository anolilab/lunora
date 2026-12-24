import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { validateMigrateDeployPreflight } from "../../src/commands/deploy/checks";
import { execute } from "../../src/commands/deploy/handler";
import type { DeployOptions } from "../../src/commands/deploy/index";
import { EXIT_CODE } from "../../src/util/exit-code";
import type { Logger } from "../../src/util/logger";
import type { SpawnDescriptor } from "../../src/util/spawn";
import { runExecute } from "../helpers/execute";

const here = dirname(fileURLToPath(import.meta.url));
const fixtureRoot = join(here, "..", "..", "..", "codegen", "__tests__", "fixtures", "simple");

const LINKED = "https://linked-worker.example.workers.dev";

vi.mock(import("../../src/util/spawn"), async (importOriginal) => {
    const actual = await importOriginal();

    return {
        ...actual,
        defaultSpawner: async (descriptor: SpawnDescriptor) => {
            return { code: 0, descriptor, stderr: "", stdout: "" };
        },
    };
});

const capture = (): { lines: string[]; logger: Logger } => {
    const lines: string[] = [];
    const push = (message: string): void => {
        lines.push(message);
    };

    return { lines, logger: { error: push, info: () => {}, success: () => {}, warn: push } };
};

let workdir: string;

describe("lunora deploy --migrate against the worker .lunora/project.json links", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-deploy-linked-"));
        cpSync(join(fixtureRoot, "lunora"), join(workdir, "lunora"), { recursive: true });
        writeFileSync(
            join(workdir, "wrangler.jsonc"),
            JSON.stringify({
                compatibility_date: "2026-04-07",
                compatibility_flags: ["nodejs_compat"],
                d1_databases: [{ binding: "DB", database_id: "real-db-id-abc123", database_name: "x" }],
                durable_objects: { bindings: [{ class_name: "ShardDO", name: "SHARD" }] },
                main: "virtual:lunora/worker",
                migrations: [{ new_sqlite_classes: ["ShardDO"], tag: "v1" }],
                name: "lunora-app",
            }),
            "utf8",
        );
        writeFileSync(join(workdir, "vite.config.ts"), "export default {};\n", "utf8");
        mkdirSync(join(workdir, ".lunora"), { recursive: true });
        writeFileSync(join(workdir, ".lunora", "project.json"), JSON.stringify({ workerUrl: LINKED }), "utf8");
        vi.stubEnv("LUNORA_ADMIN_TOKEN", "deployed-token");
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        rmSync(workdir, { force: true, recursive: true });
    });

    it("names the linked host in the --migrate-yes refusal", async () => {
        expect.assertions(2);

        const outcome = await runExecute<DeployOptions & { format: string }>(execute, {
            commandName: "deploy",
            cwd: workdir,
            options: { format: "json", migrate: true },
        });

        expect(outcome.document?.code).toBe(EXIT_CODE.USAGE);
        expect(outcome.document?.error).toContain("against linked-worker.example.workers.dev, the worker .lunora/project.json links");
    });

    it("does not call a --migrate-url the link's", async () => {
        expect.assertions(2);

        const outcome = await runExecute<DeployOptions & { format: string }>(execute, {
            commandName: "deploy",
            cwd: workdir,
            options: { format: "json", migrate: true, migrateUrl: "https://named.example.com" },
        });

        expect(outcome.document?.error).toContain("--migrate-yes");
        expect(outcome.document?.error).not.toContain("project.json");
    });

    it("names the linked host it sends the token to once --migrate-yes accepts it", () => {
        expect.assertions(2);

        const { lines, logger } = capture();
        const refusal = validateMigrateDeployPreflight({ logger, migrate: true, migrateUrl: LINKED, migrateUrlLinked: true, migrateYes: true });

        expect(refusal).toBeUndefined();
        expect(lines.join("\n")).toContain("sending the admin token to linked-worker.example.workers.dev");
    });
});
