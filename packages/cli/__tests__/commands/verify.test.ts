import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { runCodegen, serializeSchemaSnapshot } from "@lunora/codegen";
import { wranglerCodegenInputs } from "@lunora/config/cloudflare";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { VerifyCommandData } from "../../src/commands/verify/handler";
import { execute, runVerifyCommand } from "../../src/commands/verify/handler";
import type { VerifyOptions } from "../../src/commands/verify/index";
import { EXIT_CODE } from "../../src/util/exit-code";
import type { HealthFetch } from "../../src/util/health-probe";
import type { Logger } from "../../src/util/logger";
import { createRecordingSpawner } from "../../src/util/spawn";
import { runExecute } from "../helpers/execute";

const here = dirname(fileURLToPath(import.meta.url));
const fixtureRoot = join(here, "..", "..", "..", "codegen", "__tests__", "fixtures", "simple");

const VALID_WRANGLER = `{
    "name": "lunora-app",
    "main": "src/index.ts",
    "compatibility_date": "2026-04-07",
    "compatibility_flags": ["nodejs_compat"],
    "durable_objects": {
        "bindings": [{ "name": "SHARD", "class_name": "ShardDO" }]
    },
    "migrations": [{ "tag": "v1", "new_sqlite_classes": ["ShardDO"] }],
    "d1_databases": [{ "binding": "DB", "database_name": "x", "database_id": "y" }]
}
`;

const TSCONFIG = `{ "compilerOptions": { "noEmit": true } }\n`;

interface Recorded {
    errors: string[];
    infos: string[];
    successes: string[];
    warnings: string[];
}

const recordingLogger = (): { logger: Logger; recorded: Recorded } => {
    const recorded: Recorded = { errors: [], infos: [], successes: [], warnings: [] };

    return {
        logger: {
            error: (message) => recorded.errors.push(message),
            info: (message) => recorded.infos.push(message),
            success: (message) => recorded.successes.push(message),
            warn: (message) => recorded.warnings.push(message),
        },
        recorded,
    };
};

let workdir: string;

describe("lunora verify", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-cli-verify-"));
        cpSync(join(fixtureRoot, "lunora"), join(workdir, "lunora"), { recursive: true });
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    describe("lunora verify", () => {
        it("returns 0 and writes nothing when wrangler + codegen are both valid", async () => {
            expect.assertions(4);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
            const { logger, recorded } = recordingLogger();

            const result = await runVerifyCommand({ cwd: workdir, logger });

            expect(result.code).toBe(0);
            expect(result.errors).toEqual([]);
            expect(recorded.successes.join("\n")).toContain("valid");
            // Dry-run must not have created the _generated/ directory.
            expect(existsSync(join(workdir, "lunora", "_generated"))).toBe(false);
        });

        describe("eRROR-level codegen advisories", () => {
            /** An index over a column the table never declares — a canonical ERROR advisory. */
            const addBogusIndexToSchema = (): void => {
                const schemaPath = join(workdir, "lunora", "schema.ts");
                const schema = readFileSync(schemaPath, "utf8");
                const patched = schema.replace(
                    `.searchIndex("by_text", { field: "text", filterFields: ["channelId"] }),`,
                    `.searchIndex("by_text", { field: "text", filterFields: ["channelId"] })\n        .index("by_bogus", ["doesNotExist"]),`,
                );

                expect(patched).not.toBe(schema);

                writeFileSync(schemaPath, patched, "utf8");
            };

            it("blocks under --strict-advisories, so verify does not pass what prepare and deploy reject", async () => {
                expect.assertions(3);

                // `verify` already runs the OTHER two gates codegen produces (the
                // platform diagnostics and the schema drift gate) and nothing read
                // `codegen.advisories` — so the documented pre-deploy gate went green
                // on the exact projects `prepare`/`deploy` refuse. An ERROR advisory
                // means the call throws at runtime, which is what verify exists to
                // catch before a deploy does.
                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
                addBogusIndexToSchema();

                const { logger } = recordingLogger();
                const result = await runVerifyCommand({ cwd: workdir, logger, strictAdvisories: true, typecheck: false });

                expect(result.code).toBe(1);
                expect(result.errors.join("\n")).toContain("ERROR-level");
            });

            it("passes the same project under --no-strict-advisories, the opt-out it now accepts", async () => {
                expect.assertions(2);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
                addBogusIndexToSchema();

                const { logger } = recordingLogger();
                const result = await runVerifyCommand({ cwd: workdir, logger, strictAdvisories: false, typecheck: false });

                expect(result.code).toBe(0);
            });
        });

        it("fails on a platform diagnostic — the target it just resolved cannot serve the app", async () => {
            expect.assertions(3);

            // `verify` is the documented CI/pre-deploy gate, and it resolves and
            // validates the deploy target immediately before running codegen with
            // it. Dropping the one output that depends on that target let an app
            // using a binding this host does not have verify clean. Node has no
            // Images binding, so `ctx.images` stands in for any unsupported feature.
            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
            writeFileSync(join(workdir, "lunora.config.ts"), `export default { target: "node" };\n`, "utf8");
            writeFileSync(
                join(workdir, "lunora", "thumbnails.ts"),
                `import { action } from "@lunora/server";\n\nexport const thumbnail = action({ args: {}, handler: async (ctx) => ctx.images.info(new ReadableStream()) });\n`,
                "utf8",
            );
            const { logger, recorded } = recordingLogger();

            const result = await runVerifyCommand({ cwd: workdir, logger, typecheck: false });

            expect(result.code).toBe(1);
            expect(result.errors.some((error) => error.toLowerCase().includes("images"))).toBe(true);
            expect(recorded.errors.join("\n")).toContain("platform_unsupported_feature");
        });

        it("reports every platform diagnostic, not just the first", async () => {
            expect.assertions(3);

            // `--format json` consumers read `errors` — the documented CI gate.
            // Only the FIRST error-level diagnostic reached the result, so an app
            // with two unsupported features had one of them silently dropped from
            // the machine-readable output that gates the pipeline.
            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
            writeFileSync(join(workdir, "lunora.config.ts"), `export default { target: "node" };\n`, "utf8");
            writeFileSync(
                join(workdir, "lunora", "thumbnails.ts"),
                `import { action } from "@lunora/server";\n\nexport const thumbnail = action({ args: {}, handler: async (ctx) => ctx.images.info(new ReadableStream()) });\n`,
                "utf8",
            );
            writeFileSync(
                join(workdir, "lunora", "capture.ts"),
                `import { action } from "@lunora/server";\n\nexport const capture = action({ args: {}, handler: async (ctx) => ctx.browser.screenshot("https://example.com") });\n`,
                "utf8",
            );
            const { logger } = recordingLogger();

            const result = await runVerifyCommand({ cwd: workdir, logger, typecheck: false });

            expect(result.code).toBe(1);
            expect(result.errors.some((error) => error.toLowerCase().includes("images"))).toBe(true);
            expect(result.errors.some((error) => error.toLowerCase().includes("browser"))).toBe(true);
        });

        describe("--env", () => {
            /**
             * `durable_objects` is non-inheritable, so an env-scoped binding is
             * invisible from the top level. `verify` read the top level only —
             * the cheap PR-CI gate validated a different surface from the
             * `deploy --env` that would ship, and an env-only binding naming an
             * unexported class was never cross-checked at all.
             */
            const ENV_SCOPED_WRANGLER = `{
    "name": "lunora-app",
    "main": "src/index.ts",
    "compatibility_date": "2026-04-07",
    "compatibility_flags": ["nodejs_compat"],
    "durable_objects": {
        "bindings": [{ "name": "SHARD", "class_name": "ShardDO" }]
    },
    "migrations": [{ "tag": "v1", "new_sqlite_classes": ["ShardDO", "SchedulerDO"] }],
    "d1_databases": [{ "binding": "DB", "database_name": "x", "database_id": "y" }],
    "env": {
        "production": {
            "durable_objects": {
                "bindings": [
                    { "name": "SHARD", "class_name": "ShardDO" },
                    { "name": "SCHEDULER", "class_name": "SchedulerDO" }
                ]
            }
        }
    }
}
`;

            const seedEnvScopedProject = (): void => {
                writeFileSync(join(workdir, "wrangler.jsonc"), ENV_SCOPED_WRANGLER, "utf8");
                mkdirSync(join(workdir, "src"), { recursive: true });
                writeFileSync(join(workdir, "src", "index.ts"), 'export { ShardDO } from "../lunora/_generated/shard.js";\n', "utf8");
            };

            it("validates the env.<name> view, catching a binding the top level never declares", async () => {
                expect.assertions(2);

                seedEnvScopedProject();
                const { logger } = recordingLogger();

                const result = await runVerifyCommand({ cwd: workdir, env: "production", logger, typecheck: false });

                expect(result.code).toBe(1);
                expect(result.errors.join("\n")).toContain("SchedulerDO");
            });

            it("leaves the top-level view green — the env binding is not part of it", async () => {
                expect.assertions(2);

                seedEnvScopedProject();
                const { logger } = recordingLogger();

                const result = await runVerifyCommand({ cwd: workdir, logger, typecheck: false });

                expect(result.code).toBe(0);
                expect(result.errors).toEqual([]);
            });
        });

        it("returns 1 and surfaces wrangler errors", async () => {
            expect.assertions(3);

            writeFileSync(
                join(workdir, "wrangler.jsonc"),
                `{
    "name": "x",
    "compatibility_date": "2026-04-07",
    "compatibility_flags": ["web_socket_auto_reply_to_close"]
}`,
                "utf8",
            );
            const { logger, recorded } = recordingLogger();

            const result = await runVerifyCommand({ cwd: workdir, logger });

            expect(result.code).toBe(1);
            expect(result.errors.length).toBeGreaterThan(0);
            expect(recorded.errors.join("\n")).toContain("errors:");
        });

        it("returns 1 when codegen discovery fails (broken schema)", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
            writeFileSync(join(workdir, "lunora", "schema.ts"), "this is not valid typescript syntax {{{", "utf8");
            const { logger } = recordingLogger();

            const result = await runVerifyCommand({ cwd: workdir, logger });

            expect(result.code).toBe(1);
            expect(result.errors.some((error) => error.includes("codegen failed"))).toBe(true);
        });

        it("prints the matched Lunora fix under a recognized codegen error", async () => {
            expect.assertions(3);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
            // Valid TypeScript with no `defineSchema()` call → codegen throws the
            // recognized "defineSchema() not found" error, which carries a fix hint.
            writeFileSync(join(workdir, "lunora", "schema.ts"), "export const notASchema = 1;", "utf8");
            const { logger, recorded } = recordingLogger();

            const result = await runVerifyCommand({ cwd: workdir, logger });

            expect(result.code).toBe(1);
            expect(result.errors.some((error) => error.includes("codegen failed"))).toBe(true);
            // The fix hint (solution header) is rendered alongside the error bullet.
            expect(recorded.errors.join("\n")).toContain("No Lunora schema found");
        });

        it("returns 1 when wrangler.jsonc is missing", async () => {
            expect.assertions(3);

            const { logger } = recordingLogger();
            // No wrangler.jsonc written.
            const filesBefore = readdirSync(workdir);

            expect(filesBefore).not.toContain("wrangler.jsonc");

            const result = await runVerifyCommand({ cwd: workdir, logger });

            expect(result.code).toBe(1);
            expect(result.errors.join("\n")).toContain("wrangler.jsonc");
        });

        it("runs tsc --noEmit and passes when the type-check exits 0", async () => {
            expect.assertions(5);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
            writeFileSync(join(workdir, "tsconfig.json"), TSCONFIG, "utf8");
            const { logger, recorded } = recordingLogger();
            const { calls, spawner } = createRecordingSpawner(0);

            const result = await runVerifyCommand({ cwd: workdir, logger, spawner });

            expect(result.code).toBe(0);
            expect(result.errors).toEqual([]);
            expect(recorded.successes.join("\n")).toContain("valid");
            expect(calls).toHaveLength(1);
            expect(calls[0]?.descriptor).toMatchObject({
                args: ["exec", "tsc", "--noEmit", "-p", "tsconfig.json"],
                command: "pnpm",
                cwd: workdir,
            });
        });

        it("routes tsc through npx when the project declares npm", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
            writeFileSync(join(workdir, "tsconfig.json"), TSCONFIG, "utf8");
            // `detectPackageManager` reads the nearest package.json's `packageManager`.
            writeFileSync(join(workdir, "package.json"), `{ "packageManager": "npm@10.9.0" }\n`, "utf8");
            const { logger } = recordingLogger();
            const { calls, spawner } = createRecordingSpawner(0);

            await runVerifyCommand({ cwd: workdir, logger, spawner });

            expect(calls).toHaveLength(1);
            expect(calls[0]?.descriptor).toMatchObject({
                args: ["--", "tsc", "--noEmit", "-p", "tsconfig.json"],
                command: "npx",
                cwd: workdir,
            });
        });

        it("returns 1 with a type-error message when tsc exits non-zero", async () => {
            expect.assertions(3);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
            writeFileSync(join(workdir, "tsconfig.json"), TSCONFIG, "utf8");
            const { logger } = recordingLogger();
            const { calls, spawner } = createRecordingSpawner(2);

            const result = await runVerifyCommand({ cwd: workdir, logger, spawner });

            expect(result.code).toBe(1);
            expect(result.errors.some((error) => error.includes("type errors"))).toBe(true);
            expect(calls).toHaveLength(1);
        });

        it("skips the type-check with a warning when no tsconfig.json is present", async () => {
            expect.assertions(4);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
            const { logger, recorded } = recordingLogger();
            const { calls, spawner } = createRecordingSpawner(0);

            const result = await runVerifyCommand({ cwd: workdir, logger, spawner });

            expect(result.code).toBe(0);
            expect(calls).toHaveLength(0);
            expect(recorded.warnings.join("\n")).toContain("tsconfig.json");
            expect(recorded.warnings.join("\n")).toContain("skipping");
        });

        it("skips the type-check entirely when typecheck is false", async () => {
            expect.assertions(2);

            writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
            writeFileSync(join(workdir, "tsconfig.json"), TSCONFIG, "utf8");
            const { logger } = recordingLogger();
            const { calls, spawner } = createRecordingSpawner(2);

            const result = await runVerifyCommand({ cwd: workdir, logger, spawner, typecheck: false });

            expect(result.code).toBe(0);
            expect(calls).toHaveLength(0);
        });

        describe("--health-url probe", () => {
            it("is skipped by default (no healthUrl) so verify stays offline-safe", async () => {
                expect.assertions(3);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
                const { logger } = recordingLogger();
                const healthFetch = vi.fn<HealthFetch>(async () => {
                    return { headers: new Headers(), ok: true, status: 200 };
                });

                const result = await runVerifyCommand({ cwd: workdir, healthFetch, logger, typecheck: false });

                expect(result.code).toBe(0);
                // No healthUrl → the probe never fires.
                expect(healthFetch).not.toHaveBeenCalled();
                expect(result.errors).toEqual([]);
            });

            it("passes when the deployment's /_lunora/health returns 200", async () => {
                expect.assertions(3);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
                const { logger, recorded } = recordingLogger();
                const healthFetch = vi.fn<HealthFetch>(async () => {
                    return { headers: new Headers(), ok: true, status: 200 };
                });

                const result = await runVerifyCommand({
                    cwd: workdir,
                    healthFetch,
                    healthUrl: "https://my-app.workers.dev",
                    logger,
                    typecheck: false,
                });

                expect(result.code).toBe(0);
                expect(healthFetch).toHaveBeenCalledWith("https://my-app.workers.dev/_lunora/health", expect.objectContaining({ redirect: "manual" }));
                expect(recorded.successes.join("\n")).toContain("health probe ok");
            });

            it("fails red when the health endpoint returns 503", async () => {
                expect.assertions(3);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
                const { logger } = recordingLogger();
                const healthFetch = vi.fn<HealthFetch>(async () => {
                    return { headers: new Headers(), ok: false, status: 503 };
                });

                const result = await runVerifyCommand({
                    cwd: workdir,
                    healthFetch,
                    healthUrl: "https://my-app.workers.dev/",
                    logger,
                    typecheck: false,
                });

                expect(result.code).toBe(1);
                expect(result.errors.some((error) => error.includes("health probe failed"))).toBe(true);
                // A trailing slash on the base URL doesn't double up in the probed URL.
                expect(healthFetch).toHaveBeenCalledWith("https://my-app.workers.dev/_lunora/health", expect.objectContaining({ redirect: "manual" }));
            });

            it("fails red when the probe can't reach the deployment", async () => {
                expect.assertions(2);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
                const { logger } = recordingLogger();
                const healthFetch = vi.fn<HealthFetch>(async () => {
                    throw new Error("ECONNREFUSED");
                });

                const result = await runVerifyCommand({
                    cwd: workdir,
                    healthFetch,
                    healthUrl: "https://my-app.workers.dev",
                    logger,
                    typecheck: false,
                });

                expect(result.code).toBe(1);
                expect(result.errors.some((error) => error.includes("could not reach"))).toBe(true);
            });
        });

        describe("a schema baseline that is behind schema.ts", () => {
            const BASELINE = "lunora/.lunora-schema.json";

            /** Capture the committed baseline from the schema as it is, the way the first `prepare` does. */
            const commitBaseline = (): void => {
                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");
                runCodegen({ projectRoot: workdir, ...wranglerCodegenInputs(workdir) });
            };

            const editSchema = (from: string, to: string): void => {
                const schemaPath = join(workdir, "lunora", "schema.ts");
                const schema = readFileSync(schemaPath, "utf8");

                if (!schema.includes(from)) {
                    throw new Error(`the fixture schema no longer contains ${from}`);
                }

                writeFileSync(schemaPath, schema.replace(from, to), "utf8");
            };

            /** A change nothing stored can contradict: a new optional column. */
            const addOptionalColumn = (): void => {
                editSchema(
                    "        email: v.string(),\n        name: v.string(),",
                    "        email: v.string(),\n        name: v.string(),\n        nickname: v.optional(v.string()),",
                );
            };

            /** A change that needs a backfill: the column changes type. */
            const retypeColumn = (): void => {
                editSchema("        email: v.string(),\n        name: v.string(),", "        email: v.string(),\n        name: v.number(),");
            };

            it("says nothing when the baseline matches the schema", async () => {
                expect.assertions(4);

                commitBaseline();

                const { logger, recorded } = recordingLogger();
                const result = await runVerifyCommand({ checkBaseline: true, cwd: workdir, logger, strictAdvisories: false, typecheck: false });

                expect(result.code).toBe(0);
                expect(result.warnings.filter((warning) => warning.includes("baseline"))).toStrictEqual([]);
                expect(result.schemaBaseline).toStrictEqual({ behind: false, changes: [] });
                expect(recorded.successes.join("\n")).toContain("valid");
            });

            it("warns by default, names `lunora prepare` and the file, and writes nothing", async () => {
                expect.assertions(6);

                commitBaseline();
                addOptionalColumn();

                const before = readFileSync(join(workdir, BASELINE), "utf8");
                const { logger, recorded } = recordingLogger();
                const result = await runVerifyCommand({ cwd: workdir, logger, strictAdvisories: false, typecheck: false });

                expect(result.code).toBe(0);
                expect(result.errors).toStrictEqual([]);
                expect(result.warnings.join("\n")).toContain("lunora/.lunora-schema.json is behind schema.ts");
                expect(result.warnings.join("\n")).toContain("lunora prepare");
                expect(recorded.warnings.join("\n")).toContain("users.nickname");
                // Verify is read-only: the baseline stays as committed.
                expect(readFileSync(join(workdir, BASELINE), "utf8")).toBe(before);
            });

            it("fails under --check-baseline", async () => {
                expect.assertions(3);

                commitBaseline();
                addOptionalColumn();

                const { logger } = recordingLogger();
                const result = await runVerifyCommand({ checkBaseline: true, cwd: workdir, logger, strictAdvisories: false, typecheck: false });

                expect(result.code).toBe(1);
                expect(result.errors.join("\n")).toContain("lunora prepare");
                expect(result.warnings.join("\n")).not.toContain("behind schema.ts");
            });

            it("is clean again once the baseline carries the change, which is what `prepare` writes", async () => {
                expect.assertions(2);

                commitBaseline();
                addOptionalColumn();

                const advanced = runCodegen({ dryRun: true, projectRoot: workdir, ...wranglerCodegenInputs(workdir) });

                writeFileSync(join(workdir, BASELINE), serializeSchemaSnapshot(advanced.schemaSnapshot), "utf8");

                const { logger } = recordingLogger();
                const result = await runVerifyCommand({ checkBaseline: true, cwd: workdir, logger, strictAdvisories: false, typecheck: false });

                expect(result.code).toBe(0);
                expect(result.schemaBaseline?.behind).toBe(false);
            });

            it("leaves a blocked change to the drift gate's own error, not a second report", async () => {
                expect.assertions(3);

                commitBaseline();
                retypeColumn();

                const { logger } = recordingLogger();
                const result = await runVerifyCommand({ checkBaseline: true, cwd: workdir, logger, strictAdvisories: false, typecheck: false });

                expect(result.code).toBe(1);
                expect(result.errors.join("\n")).toContain("breaking schema change");
                expect(result.schemaBaseline?.behind).toBe(false);
            });

            it("does not report what --allow-schema-drift let through, since that leaves the baseline alone on purpose", async () => {
                expect.assertions(3);

                commitBaseline();
                retypeColumn();

                const { logger } = recordingLogger();
                const result = await runVerifyCommand({
                    allowSchemaDrift: true,
                    checkBaseline: true,
                    cwd: workdir,
                    logger,
                    strictAdvisories: false,
                    typecheck: false,
                });

                expect(result.code).toBe(0);
                expect(result.warnings.join("\n")).not.toContain("behind schema.ts");
                expect(result.schemaBaseline?.behind).toBe(false);
            });

            it("reports no baseline at all as no drift, as before", async () => {
                expect.assertions(2);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const { logger } = recordingLogger();
                const result = await runVerifyCommand({ checkBaseline: true, cwd: workdir, logger, strictAdvisories: false, typecheck: false });

                expect(result.errors).toStrictEqual([]);
                expect(result.schemaBaseline?.behind).toBe(false);
            });

            it("carries the missing changes in the --format json result, and --check-baseline reaches it from the command line", async () => {
                expect.assertions(5);

                commitBaseline();
                addOptionalColumn();

                const { code, document } = await runExecute<VerifyOptions, VerifyCommandData>(execute, {
                    commandName: "verify",
                    cwd: workdir,
                    options: { checkBaseline: true, format: "json", strictAdvisories: false, typecheck: false },
                });

                expect(code).toBe(1);
                expect(document?.data?.schemaBaseline?.behind).toBe(true);
                expect(document?.data?.schemaBaseline?.changes).toMatchObject([{ severity: "safe", table: "users", type: "addedOptionalField" }]);
                expect(document?.data?.errors.join("\n")).toContain("lunora prepare");
                expect(document?.error).toContain("lunora prepare");
            });
        });

        describe("--format json", () => {
            it("emits a single parseable JSON envelope with the structured result", async () => {
                expect.assertions(5);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const { code, document } = await runExecute<VerifyOptions, VerifyCommandData>(execute, {
                    commandName: "verify",
                    cwd: workdir,
                    options: { format: "json", typecheck: false },
                });

                expect(code).toBe(0);
                expect(document?.code).toBe(0);
                expect(Array.isArray(document?.data?.warnings)).toBe(true);
                expect(document?.data).toHaveProperty("wranglerPath");
                expect(document?.data?.errors).toEqual([]);
            });

            /**
             * A failure has to answer in the same shape a success does. Before the
             * envelope, a failed command put NOTHING on stdout under `--format
             * json` — the exit code said "it broke" and the reason existed only as
             * English prose on stderr, which is exactly what the flag exists to
             * avoid.
             */
            it("emits the envelope on failure too, with the reason in it", async () => {
                expect.assertions(4);

                // No wrangler.jsonc → validation error.
                const { code, document } = await runExecute<VerifyOptions, VerifyCommandData>(execute, {
                    commandName: "verify",
                    cwd: workdir,
                    options: { format: "json", typecheck: false },
                });

                expect(code).toBe(1);
                expect(document?.code).toBe(1);
                expect(document?.data?.errors.length).toBeGreaterThan(0);
                expect(document?.error).toBeDefined();
            });

            /**
             * `runVerifyCommand` returns for an unresolved `--target` before it
             * reaches its reporting tail, so this is the path a serialization
             * written inside the command body would have skipped.
             */
            it("emits the envelope for an unresolved --target, with the reason in it", async () => {
                expect.assertions(4);

                writeFileSync(join(workdir, "wrangler.jsonc"), VALID_WRANGLER, "utf8");

                const { code, document } = await runExecute<VerifyOptions, VerifyCommandData>(execute, {
                    commandName: "verify",
                    cwd: workdir,
                    options: { format: "json", target: "nope", typecheck: false },
                });

                expect(code).toBe(EXIT_CODE.USAGE);
                expect(document?.code).toBe(EXIT_CODE.USAGE);
                expect(document?.error).toContain("unknown deploy target");
                expect(document?.data?.errors.join(" ")).toContain("unknown deploy target");
            });
        });
    });
});
