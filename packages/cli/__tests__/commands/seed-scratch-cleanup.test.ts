import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { runSeedCommand } from "../../src/commands/seed/handler";

vi.mock(import("node:fs/promises"), async (importOriginal) => {
    return {
        ...(await importOriginal()),
        writeFile: async () => {
            throw new Error("ENOSPC");
        },
    };
});

const SCHEMA_SOURCE = `import { defineSchema, defineTable } from "@lunora/server";
import { v } from "@lunora/values";

export default defineSchema({ users: defineTable({ name: v.string() }) });
`;

const scratchDirectories = (): string[] => readdirSync(tmpdir()).filter((name) => name.startsWith("lunora-seed-"));

describe("seed scratch directory", () => {
    let workDir: string;

    beforeEach(() => {
        workDir = mkdtempSync(join(tmpdir(), "lunora-cli-seed-cleanup-"));
        mkdirSync(join(workDir, "lunora"), { recursive: true });
        writeFileSync(join(workDir, "lunora", "schema.ts"), SCHEMA_SOURCE, "utf8");
    });

    afterEach(() => {
        rmSync(workDir, { force: true, recursive: true });
    });

    it("is removed when writing the rows fails", async () => {
        expect.assertions(2);

        const before = new Set(scratchDirectories());
        const noop = (): void => {};

        await expect(
            runSeedCommand({ count: 1, cwd: workDir, logger: { error: noop, info: noop, success: noop, warn: noop }, url: "http://localhost:8787" }),
        ).rejects.toThrow("ENOSPC");

        expect(scratchDirectories().filter((name) => !before.has(name))).toStrictEqual([]);
    });
});
