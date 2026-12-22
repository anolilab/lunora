import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { runInfoCommand } from "../src/commands/info/handler";
import { runMigrateCreateCommand, runMigrateGenerateCommand } from "../src/commands/migrate/handler";
import { runSeedCommand } from "../src/commands/seed/handler";
import type { Logger } from "../src/util/logger";

const logger: Logger = { error: () => {}, info: () => {}, success: () => {}, warn: () => {} };

describe("commands that read a schema extended by an installed package", () => {
    let cwd: string;

    beforeEach(() => {
        cwd = mkdtempSync(join(tmpdir(), "lunora-cli-extension-"));

        const packageDirectory = join(cwd, "node_modules", "test-billing");

        mkdirSync(packageDirectory, { recursive: true });
        mkdirSync(join(cwd, "lunora"), { recursive: true });
        writeFileSync(join(packageDirectory, "package.json"), JSON.stringify({ exports: "./index.mjs", name: "test-billing", type: "module" }), "utf8");
        writeFileSync(
            join(packageDirectory, "index.mjs"),
            `const email = { kind: "string", _meta: { column: { notNull: true } } };
export const billing = { key: "billing", tables: { customers: { shape: { email }, indexes: [], shardMode: { kind: "global" } } } };
`,
            "utf8",
        );
        writeFileSync(
            join(cwd, "lunora", "schema.ts"),
            `import { defineSchema, defineTable, v } from "@lunora/server";
import { billing } from "test-billing";

export default defineSchema({ users: defineTable({ name: v.string() }) }).extend(billing);
`,
            "utf8",
        );
    });

    afterEach(() => {
        rmSync(cwd, { force: true, recursive: true });
        vi.restoreAllMocks();
    });

    it("lists the extension's tables in `lunora info`", async () => {
        expect.assertions(1);

        const result = await runInfoCommand({ cwd, logger });

        expect(JSON.stringify(result.snapshot?.schema?.tables)).toContain("billing_customers");
    });

    it("seeds an extension table", async () => {
        expect.assertions(1);

        vi.spyOn(process.stdout, "write").mockReturnValue(true);

        const result = await runSeedCommand({ count: 2, cwd, dryRun: true, logger, table: "billing_customers" });

        expect(result.data?.generated).toBe(2);
    });

    it("puts an extension's global table into the generated migration", () => {
        expect.assertions(1);

        const result = runMigrateGenerateCommand({ cwd, logger });

        expect(readFileSync(result.migrationFile, "utf8")).toContain("billing_customers");
    });

    it("offers the extension's tables when `migrate create` asks for one", async () => {
        expect.assertions(1);

        const promptTable = vi.fn<(tables: ReadonlyArray<string>) => Promise<string | undefined>>().mockResolvedValue("users");

        await runMigrateCreateCommand({ cwd, logger, name: "backfill", promptTable });

        expect(promptTable).toHaveBeenCalledWith(["users", "billing_customers"]);
    });
});
