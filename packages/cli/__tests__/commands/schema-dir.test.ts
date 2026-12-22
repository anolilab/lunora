import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { runCodegenCommand } from "../../src/commands/codegen/handler";
import { runDeployCommand } from "../../src/commands/deploy/handler";
import { runDoctor } from "../../src/commands/doctor/handler";
import { runInfoCommand } from "../../src/commands/info/handler";
import { runMigrateGenerateCommand } from "../../src/commands/migrate/handler";
import { runSeedCommand } from "../../src/commands/seed/handler";
import { runVerifyCommand } from "../../src/commands/verify/handler";
import type { Logger } from "../../src/util/logger";
import resolveSchemaDirectoryFile from "../../src/util/schema-directory-file";
import { createRecordingSpawner } from "../../src/util/spawn";

const here = dirname(fileURLToPath(import.meta.url));
const fixtureRoot = join(here, "..", "..", "..", "codegen", "__tests__", "fixtures", "simple");

const WRANGLER = JSON.stringify({
    compatibility_date: "2026-04-07",
    compatibility_flags: ["nodejs_compat"],
    d1_databases: [{ binding: "DB", database_id: "real-db-id-abc123", database_name: "x" }],
    durable_objects: { bindings: [{ class_name: "ShardDO", name: "SHARD" }] },
    main: "src/index.ts",
    migrations: [{ new_sqlite_classes: ["ShardDO"], tag: "v1" }],
    name: "lunora-app",
});

const recordingLogger = (): { logger: Logger; warnings: string[] } => {
    const warnings: string[] = [];

    return { logger: { error: () => {}, info: () => {}, success: () => {}, warn: (message) => warnings.push(message) }, warnings };
};

describe("a project whose plugin sets schemaDir", () => {
    let workdir: string;
    const { logger } = recordingLogger();

    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-cli-schema-dir-"));
        cpSync(join(fixtureRoot, "lunora"), join(workdir, "backend"), { recursive: true });
        writeFileSync(join(workdir, "wrangler.jsonc"), WRANGLER, "utf8");
        writeFileSync(
            join(workdir, "vite.config.ts"),
            'import { lunora } from "@lunora/vite";\n\nexport default { plugins: [lunora({ schemaDir: "backend" })] };\n',
            "utf8",
        );
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    /** Each run answers with what only a read of `backend/schema.ts` can produce. */
    const commands: [name: string, run: () => Promise<unknown>, expected: unknown][] = [
        [
            "codegen",
            async () => {
                runCodegenCommand({ cwd: workdir, logger, strictAdvisories: false });

                return existsSync(join(workdir, "backend", "_generated", "shard.ts"));
            },
            true,
        ],
        [
            "verify",
            async () => {
                const { errors } = await runVerifyCommand({ cwd: workdir, logger, strictAdvisories: false, typecheck: false });

                return errors;
            },
            [],
        ],
        [
            "deploy",
            async () => {
                const { code, error } = await runDeployCommand({
                    cwd: workdir,
                    dryRun: true,
                    interactive: false,
                    logger,
                    secretLister: async () => {
                        return { names: [], ok: false };
                    },
                    spawner: createRecordingSpawner().spawner,
                    strictAdvisories: false,
                    target: "cloudflare",
                });

                return { code, error };
            },
            { code: 0, error: undefined },
        ],
        [
            "migrate generate",
            async () => {
                writeFileSync(
                    join(workdir, "backend", "schema.ts"),
                    'import { defineSchema, defineTable, v } from "@lunora/server";\n\nexport default defineSchema({ users: defineTable({ email: v.string() }).global() });\n',
                    "utf8",
                );

                return dirname(runMigrateGenerateCommand({ cwd: workdir, logger }).migrationFile).endsWith(join("backend", "migrations"));
            },
            true,
        ],
        [
            "seed",
            async () => {
                const { code } = await runSeedCommand({ allowOrphans: true, count: 1, cwd: workdir, dryRun: true, format: "json", logger });

                return code;
            },
            0,
        ],
        [
            "info",
            async () => {
                const { snapshot } = await runInfoCommand({ cwd: workdir, logger });

                return snapshot?.schema !== undefined;
            },
            true,
        ],
        [
            "doctor",
            async () => {
                writeFileSync(join(workdir, "backend", "schema.ts"), "export default defineSchema(buildTables());\n", "utf8");

                const { findings } = await runDoctor({ cwd: workdir, logger });

                return findings.find((finding) => finding.code === "schema-unreadable")?.message.split(" ")[0];
            },
            "backend/schema.ts",
        ],
    ];

    it.each(commands)("%s reads it", async (_name, run, expected) => {
        expect.assertions(2);

        await expect(run()).resolves.toStrictEqual(expected);
        expect(existsSync(join(workdir, "lunora"))).toBe(false);
    });

    it("keeps diffing against the migration snapshot an older CLI left under lunora/", () => {
        expect.assertions(3);

        const schema = (columns: string): string =>
            `import { defineSchema, defineTable, v } from "@lunora/server";\n\nexport default defineSchema({ users: defineTable({ ${columns} }).global() });\n`;

        writeFileSync(join(workdir, "backend", "schema.ts"), schema("email: v.string()"), "utf8");
        runMigrateGenerateCommand({ cwd: workdir, logger, name: "init", now: () => new Date("2026-01-01T00:00:00Z") });
        cpSync(join(workdir, "backend", "migrations"), join(workdir, "lunora", "migrations"), { recursive: true });
        rmSync(join(workdir, "backend", "migrations"), { recursive: true });
        writeFileSync(join(workdir, "backend", "schema.ts"), schema("email: v.string(), name: v.optional(v.string())"), "utf8");

        const { logger: recording, warnings } = recordingLogger();
        const { migrationFile } = runMigrateGenerateCommand({ cwd: workdir, logger: recording, name: "next", now: () => new Date("2026-01-02T00:00:00Z") });

        // A diff against "no snapshot" would create the table again instead.
        expect(readFileSync(migrationFile, "utf8")).toContain("ADD COLUMN");
        expect(warnings.join("\n")).toContain(`move it to ${join("backend", "migrations")}`);
        expect(readdirSync(join(workdir, "lunora", "migrations")).filter((name) => name.endsWith(".sql"))).toHaveLength(2);
    });

    it("prefers the file in schemaDir when both exist", () => {
        expect.assertions(2);

        mkdirSync(join(workdir, "lunora"));
        writeFileSync(join(workdir, "lunora", "import-convex.json"), "{}", "utf8");
        writeFileSync(join(workdir, "backend", "import-convex.json"), "{}", "utf8");

        const { logger: recording, warnings } = recordingLogger();

        expect(resolveSchemaDirectoryFile(workdir, "backend", "import-convex.json", recording)).toBe(join("backend", "import-convex.json"));
        expect(warnings).toStrictEqual([]);
    });
});
