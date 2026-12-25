import { appendFileSync, cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { runCodegen } from "../src/index";

const fixtureRoot = join(import.meta.dirname, "fixtures", "delta-sync");
let workdir: string;

const generate = (extra: string): string => {
    appendFileSync(join(workdir, "lunora", "shapes.ts"), extra);

    return runCodegen({ dryRun: true, lint: false, projectRoot: workdir, wranglerQueueProducers: [] }).generated.collections ?? "";
};

describe("shape export names that differ only in the case of the first letter", () => {
    beforeEach(() => {
        workdir = mkdtempSync(join(tmpdir(), "lunora-shape-collision-"));
        cpSync(join(fixtureRoot, "lunora"), join(workdir, "lunora"), { recursive: true });
        rmSync(join(workdir, "lunora", "_generated"), { force: true, recursive: true });
        writeFileSync(
            join(workdir, "package.json"),
            JSON.stringify({ dependencies: { "@lunora/d1": "*", "@lunora/db": "*", "@lunora/server": "*" }, name: "x" }),
        );
    });

    afterEach(() => {
        rmSync(workdir, { force: true, recursive: true });
    });

    it("refuses two shapes whose generated options interface would share a name", () => {
        expect.assertions(1);

        expect(() => generate(`\nexport const BoardNotes = defineShape({ args: { n: v.number() }, table: "notes" });\n`)).toThrow(
            /BoardNotes.*boardNotes|boardNotes.*BoardNotes/u,
        );
    });

    it.each(["lunora", "Lunora"])("refuses a shape named %s, whose options type is one collections.ts imports", (name) => {
        expect.assertions(1);

        expect(() => generate(`\nexport const ${name} = defineShape({ args: { n: v.number() }, table: "notes" });\n`)).toThrow(/already imports/u);
    });

    it("accepts shapes with distinct names", () => {
        expect.assertions(2);

        const source = generate(`\nexport const otherNotes = defineShape({ args: { n: v.number() }, table: "notes" });\n`);

        expect(source.match(/export interface BoardNotesCollectionOptions \{/gu)).toHaveLength(1);
        expect(source.match(/export interface OtherNotesCollectionOptions \{/gu)).toHaveLength(1);
    });
});
