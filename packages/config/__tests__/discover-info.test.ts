import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

import type { ts } from "ts-morph";
import { Program } from "ts-morph";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { discoverAgentInfo } from "../src/agent-info";
import { discoverFlagsInfo } from "../src/flags-info";

let root: string;

const write = (path: string, source: string): void => {
    writeFileSync(join(root, path), source, "utf8");
};

/** What `body` returns, and the files of every TypeScript program it builds, by basename. */
const withProgramFiles = <T>(body: () => T): { files: ReadonlyArray<ReadonlyArray<string>>; result: T } => {
    const programs = vi.spyOn(Program.prototype, "compilerObject", "get");

    try {
        const result = body();
        const built = new Set(programs.mock.results.map(({ value }) => value as ts.Program));

        return { files: [...built].map((program) => program.getSourceFiles().map(({ fileName }) => basename(fileName))), result };
    } finally {
        programs.mockRestore();
    }
};

describe("agent and flags discovery", () => {
    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "lunora-config-discover-info-"));
        mkdirSync(join(root, "lunora"));
        // Imported by both declaring files, so a program that follows imports would load it.
        write("lunora/shared.ts", `export const model = "@cf/meta/llama";\n`);
    });

    afterEach(() => {
        rmSync(root, { force: true, recursive: true });
    });

    // Both read only the declaring file and the import specifiers written in it; loading the import graph and the lib
    // files behind it cost 268 and 89 files on a real app.
    it("reads lunora/agents.ts without loading its imports or the lib files", () => {
        expect.assertions(2);

        write(
            "lunora/agents.ts",
            `import { defineAgent } from "@lunora/agent";\nimport { model } from "./shared";\n\nexport const support = defineAgent({ model, name: "support-bot" });\n`,
        );

        const { files, result } = withProgramFiles(() => discoverAgentInfo(root, "lunora"));

        expect(result.agents.map(({ exportName, name }) => [exportName, name])).toStrictEqual([["support", "support-bot"]]);
        expect(files).toStrictEqual([["agents.ts"]]);
    });

    it("reads lunora/flags.ts without loading its imports or the lib files", () => {
        expect.assertions(2);

        write(
            "lunora/flags.ts",
            `import { defineFlags } from "@lunora/flags";\nimport { flagshipProvider } from "@lunora/flags/providers/flagship";\nimport { model } from "./shared";\n\nexport default defineFlags({ provider: flagshipProvider({ binding: "FLAGS" }), defaults: { model } });\n`,
        );

        const { files, result } = withProgramFiles(() => discoverFlagsInfo(root, "lunora"));

        expect(result.flags).toStrictEqual({ bindingName: "FLAGS", mode: "binding", provider: "flagship" });
        expect(files).toStrictEqual([["flags.ts"]]);
    });
});
