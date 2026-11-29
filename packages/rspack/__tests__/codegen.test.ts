import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { runCodegen } from "@lunora/codegen";
import { describe, expect, it, onTestFinished, vi } from "vitest";

import { runCodegenPass } from "../src/codegen";
import { resolveOptions } from "../src/options";
import { createFixture } from "./fixture";

// Real by default; a spy so a test can count the passes that ran codegen against the ones that reused its output.
vi.mock(import("@lunora/codegen"), async (importOriginal) => {
    const actual = await importOriginal();

    return { ...actual, runCodegen: vi.fn<typeof actual.runCodegen>(actual.runCodegen) };
});

describe("lazy function codegen", () => {
    it.each([false, true])("keeps codegen.lazyFunctions=%s from lunora.config across regeneration", (lazyFunctions) => {
        expect.assertions(6);

        const projectRoot = createFixture();
        onTestFinished(() => {
            rmSync(projectRoot, { force: true, recursive: true });
        });
        const source = join(projectRoot, "lunora", "messages.ts");
        writeFileSync(source, 'import { query } from "@lunora/server";\nexport const list = query({ handler: async () => [] });\n', "utf8");
        writeFileSync(join(projectRoot, "lunora.config.ts"), `export default { codegen: { lazyFunctions: ${String(lazyFunctions)} } };\n`, "utf8");
        const options = resolveOptions({ projectRoot });
        const logger = { error: vi.fn<(message: string) => void>(), info: vi.fn<(message: string) => void>(), warn: vi.fn<(message: string) => void>() };
        const functionsPath = join(projectRoot, "lunora", "_generated", "functions.ts");
        const shimPath = join(projectRoot, "lunora", "_generated", "fn", "lunora_messages_0.ts");

        runCodegenPass(options, logger);

        expect(readFileSync(functionsPath, "utf8").includes("export const LUNORA_FUNCTION_MANIFEST")).toBe(lazyFunctions);
        expect(existsSync(shimPath)).toBe(lazyFunctions);

        writeFileSync(source, 'import { query } from "@lunora/server";\nexport const latest = query({ handler: async () => [] });\n', "utf8");
        runCodegenPass(options, logger);
        const regenerated = readFileSync(functionsPath, "utf8");

        expect(regenerated.includes("export const LUNORA_FUNCTION_MANIFEST")).toBe(lazyFunctions);
        expect(existsSync(shimPath)).toBe(lazyFunctions);
        expect(regenerated).toContain("messages:latest");
        expect(regenerated).not.toContain("messages:list");
    });
});

describe("reusing startup output", () => {
    const logger = (): { error: (message: string) => void; info: (message: string) => void; infos: string[]; warn: (message: string) => void } => {
        const infos: string[] = [];

        return { error: () => {}, info: (message) => infos.push(message), infos, warn: () => {} };
    };

    /** A watch session's first pass, as a restarted `rspack serve` makes one: how often it ran codegen, and what it logged. */
    const startPass = (projectRoot: string): { infos: string[]; runs: number } => {
        const before = vi.mocked(runCodegen).mock.calls.length;
        const log = logger();

        runCodegenPass(resolveOptions({ projectRoot }), log, undefined, { reads: new Set(), reuse: true });

        return { infos: log.infos, runs: vi.mocked(runCodegen).mock.calls.length - before };
    };

    const fixture = (): string => {
        const projectRoot = createFixture();

        onTestFinished(() => {
            rmSync(projectRoot, { force: true, recursive: true });
        });

        return projectRoot;
    };

    it("does not run codegen at a start whose inputs are unchanged since the last pass, and says so", () => {
        expect.assertions(3);

        const projectRoot = fixture();

        expect(startPass(projectRoot).runs).toBe(1);

        const second = startPass(projectRoot);

        expect(second.runs).toBe(0);
        expect(second.infos.join("\n")).toContain("inputs unchanged");
    });

    it("runs codegen at a start after a function file or the wrangler config changed", () => {
        expect.assertions(2);

        const projectRoot = fixture();

        startPass(projectRoot);
        writeFileSync(
            join(projectRoot, "lunora", "messages.ts"),
            'import { query } from "@lunora/server";\nexport const list = query({ handler: async () => [] });\n',
            "utf8",
        );

        expect(startPass(projectRoot).runs).toBe(1);

        writeFileSync(join(projectRoot, "wrangler.jsonc"), `${readFileSync(join(projectRoot, "wrangler.jsonc"), "utf8")}\n// edited\n`, "utf8");

        expect(startPass(projectRoot).runs).toBe(1);
    });

    it("runs codegen at the start after a failed pass, even once the inputs are back as they were", () => {
        expect.assertions(2);

        const projectRoot = fixture();
        const messages = join(projectRoot, "lunora", "messages.ts");
        const original = readFileSync(messages, "utf8");

        startPass(projectRoot);
        writeFileSync(messages, `${original}\nexport const marker = 1;\n`, "utf8");
        vi.mocked(runCodegen).mockImplementationOnce(() => {
            throw new Error("messages.ts does not parse");
        });

        expect(() => startPass(projectRoot)).toThrow("does not parse");

        writeFileSync(messages, original, "utf8");

        expect(startPass(projectRoot).runs).toBe(1);
    });

    it("never records or reuses for a pass without a session, as a build makes", () => {
        expect.assertions(2);

        const projectRoot = fixture();
        const options = resolveOptions({ projectRoot });

        runCodegenPass(options, logger());

        expect(existsSync(join(projectRoot, ".lunora", "codegen-inputs.json"))).toBe(false);

        startPass(projectRoot);
        const before = vi.mocked(runCodegen).mock.calls.length;

        runCodegenPass(options, logger());

        expect(vi.mocked(runCodegen).mock.calls.length - before).toBe(1);
    });
});
