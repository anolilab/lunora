import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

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
