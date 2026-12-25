import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { emitDrizzleSchema, runCodegen } from "../src/index";

const fixtureRoot = join(import.meta.dirname, "fixtures", "simple");
let workdir: string;

const emitWithLiteral = (literal: string): string => {
    writeFileSync(
        join(workdir, "lunora", "literalForms.ts"),
        `import { query, v } from "@lunora/server";\nexport const pick = query({ args: { kind: v.literal(${literal}) }, handler: async () => 1 });\n`,
    );

    return runCodegen({ dryRun: true, lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated.api;
};

describe("v.literal() numeric spellings", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-literal-forms-"));
        cpSync(join(fixtureRoot, "lunora"), join(workdir, "lunora"), { recursive: true });
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it.each([
        ["5", "{ kind: 5 }"],
        ["5n", "{ kind: 5n }"],
        ["-5n", "{ kind: -5n }"],
        ["0x1fn", "{ kind: 31n }"],
        ["1_000", "{ kind: 1000 }"],
        ["1e3", "{ kind: 1000 }"],
        ["0xff", "{ kind: 255 }"],
        ["-0xff", "{ kind: -255 }"],
        ["1.50", "{ kind: 1.50 }"],
        ["1000000000000000000000", "{ kind: 1000000000000000000000 }"],
    ])("emits the canonical type for v.literal(%s)", (literal, expected) => {
        expect.assertions(1);
        expect(emitWithLiteral(literal)).toContain(expected);
    });
});

describe("v.literal() bigint column", () => {
    it("maps a bigint literal to the same blob column as v.bigint()", () => {
        expect.assertions(2);

        const { shard } = emitDrizzleSchema({
            tables: [
                {
                    indexes: [],
                    name: "counters",
                    rankIndexes: [],
                    relations: [],
                    searchIndexes: [],
                    shape: { big: { kind: "bigint" }, kind: { kind: "literal", literalValue: "5n" } },
                    shardMode: "root",
                    vectorIndexes: [],
                },
            ],
            vectorIndexes: [],
        });

        expect(shard).toContain('kind: blob("kind", { mode: "bigint" }).notNull()');
        expect(shard).toContain('big: blob("big", { mode: "bigint" }).notNull()');
    });
});
