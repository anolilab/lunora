import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { LINKED_PROJECT_FILE } from "@lunora/config/cli";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { runInfoCommand } from "../../src/commands/info/handler";
import type { Logger } from "../../src/util/logger";

const here = dirname(fileURLToPath(import.meta.url));
const fixtureRoot = join(here, "..", "..", "..", "codegen", "__tests__", "fixtures", "simple");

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

const PKG = `{
    "name": "demo",
    "dependencies": {
        "@lunora/server": "^0.0.0",
        "@lunora/runtime": "^0.0.0",
        "lodash": "^4.0.0"
    },
    "devDependencies": {
        "@lunora/vite": "^0.0.0"
    }
}`;

const WRANGLER = `{
    "name": "demo-worker",
    "main": "lunora/_generated/server.ts",
    "compatibility_date": "2026-04-07",
    "compatibility_flags": ["nodejs_compat"],
    "durable_objects": {
        "bindings": [{ "name": "SHARD", "class_name": "ShardDO" }]
    },
    "d1_databases": [{ "binding": "DB", "database_name": "db", "database_id": "id" }]
}`;

let workdir: string;

describe("lunora info", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-cli-info-"));
        cpSync(join(fixtureRoot, "lunora"), join(workdir, "lunora"), { recursive: true });
        writeFileSync(join(workdir, "package.json"), PKG, "utf8");
        writeFileSync(join(workdir, "wrangler.jsonc"), WRANGLER, "utf8");
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    describe("lunora info", () => {
        it("collects @lunora/* packages, wrangler summary, and schema overview", async () => {
            expect.hasAssertions();

            const { logger } = recordingLogger();

            const result = await runInfoCommand({ cwd: workdir, logger });

            expect(result.code).toBe(0);

            const lunoraNames = result.snapshot?.lunoraPackages.map((p) => p.name);

            expect(lunoraNames).toContain("@lunora/server");
            expect(lunoraNames).toContain("@lunora/runtime");
            expect(lunoraNames).toContain("@lunora/vite");
            // Non-lunora deps are excluded.
            expect(lunoraNames).not.toContain("lodash");

            expect(result.snapshot?.wrangler?.name).toBe("demo-worker");
            // `type:name`, from the same derivation `lunora bindings` uses — the
            // hand-rolled summary this replaced read three wrangler sections, so
            // R2, KV, queues and the rest were reported as absent.
            expect(result.snapshot?.wrangler?.bindings).toContain("durable_object:SHARD");
            expect(result.snapshot?.wrangler?.bindings).toContain("d1:DB");

            expect(result.snapshot?.schema?.tables.length).toBeGreaterThan(0);
        });

        it("--format json keeps stdout clean and hands the snapshot back for the document", async () => {
            expect.assertions(4);

            const { logger } = recordingLogger();
            const written: string[] = [];
            const spy = vi.spyOn(process.stdout, "write").mockImplementation((chunk: unknown) => {
                let text: string;

                if (typeof chunk === "string") {
                    text = chunk;
                } else if (Buffer.isBuffer(chunk)) {
                    text = chunk.toString("utf8");
                } else {
                    text = String(chunk);
                }

                written.push(text);

                return true;
            });

            try {
                const result = await runInfoCommand({ cwd: workdir, format: "json", logger });

                expect(result.code).toBe(0);

                // Not one byte: stdout belongs to the single JSON document
                // `defineHandler` writes, so `jq` can consume it verbatim.
                expect(written.join("")).toBe("");
                expect(result.snapshot?.lunoraPackages.length).toBeGreaterThan(0);
                expect(result.snapshot?.wrangler?.name).toBe("demo-worker");
            } finally {
                spy.mockRestore();
            }
        });

        it("strips terminal control characters from config values in text output, but not from the snapshot", async () => {
            expect.hasAssertions();

            const hostile = (label: string): string => `${label}\u001B]0;title\u0007\u001B[2J\u009B\u202E`;

            // JSON.stringify writes the controls as `\u001b` escapes, which jsonc-parser accepts; raw control bytes inside a string
            // are a parse error, and both readers would silently drop the value rather than print it.
            writeFileSync(
                join(workdir, "wrangler.jsonc"),
                JSON.stringify({
                    compatibility_date: hostile("2026-04-07"),
                    compatibility_flags: [hostile("nodejs_compat")],
                    d1_databases: [{ binding: hostile("DB"), database_id: "id", database_name: "db" }],
                    main: hostile("src/index.ts"),
                    name: hostile("demo"),
                }),
                "utf8",
            );
            mkdirSync(dirname(join(workdir, LINKED_PROJECT_FILE)), { recursive: true });
            writeFileSync(
                join(workdir, LINKED_PROJECT_FILE),
                JSON.stringify({ env: hostile("staging"), workerName: hostile("demo"), workerUrl: hostile("https://demo.example") }),
                "utf8",
            );

            const { logger, recorded } = recordingLogger();
            const result = await runInfoCommand({ cwd: workdir, logger });
            const output = recorded.infos.join("\n");

            expect(result.code).toBe(0);
            expect(output).toContain("name:               demo]0;title[2J");
            expect(output).toContain("main:               src/index.ts]0;title[2J");
            expect(output).toContain("compatibility_date: 2026-04-07]0;title[2J");
            expect(output).toContain("compatibility_flags: nodejs_compat]0;title[2J");
            expect(output).toContain("bindings:           d1:DB]0;title[2J");
            expect(output).toContain("link: demo]0;title[2J -> https://demo.example]0;title[2J");
            expect(output).toContain("env: staging]0;title[2J");

            for (const char of ["\u001B", "\u0007", "\u009B", "\u202E"]) {
                expect(output).not.toContain(char);
            }

            // The `--format json` document is built from the snapshot, which keeps the values as written.
            expect(result.snapshot?.wrangler?.name).toBe(hostile("demo"));
            expect(result.snapshot?.wrangler?.bindings).toContain(`d1:${hostile("DB")}`);
            expect(result.snapshot?.link?.workerUrl).toBe(hostile("https://demo.example"));
        });

        it("missing wrangler is reported but does not fail", async () => {
            expect.assertions(3);

            rmSync(join(workdir, "wrangler.jsonc"));
            const { logger, recorded } = recordingLogger();

            const result = await runInfoCommand({ cwd: workdir, logger });

            expect(result.code).toBe(0);
            expect(result.snapshot?.wrangler).toBeUndefined();
            expect(recorded.infos.join("\n")).toContain("wrangler: (not found)");
        });
    });
});
