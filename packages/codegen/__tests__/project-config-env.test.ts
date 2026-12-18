import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { projectConfigProblems, readProjectConfigLiterals, readProjectEnvOptional } from "../src/project-config-file";

describe("env.optional in lunora.config", () => {
    let projectRoot: string;

    beforeEach(() => {
        projectRoot = mkdtempSync(join(tmpdir(), "lunora-env-config-"));
    });

    afterEach(() => {
        rmSync(projectRoot, { force: true, recursive: true });
        vi.restoreAllMocks();
    });

    const writeConfig = (body: string): string => {
        const path = join(projectRoot, "lunora.config.ts");

        writeFileSync(path, `export default ${body};\n`, "utf8");

        return path;
    };

    it.each([
        ["{ env: { optional: ['SOMETHING_PREVIOUS'] } }", { optional: ["SOMETHING_PREVIOUS"] }],
        ["{ env: { optional: ['SOMETHING_PREVIOUS' as const] } }", { optional: ["SOMETHING_PREVIOUS"] }],
        ["{ env: { optional: [] } }", { optional: [] }],
        ["{ env: {} }", {}],
        ["{ env: { optional: [process.env.KEY] } }", { unreadable: true }],
        ["{ env: { optional: [''] } }", { unreadable: true }],
        ["{ env: { optional: 'KEY' } }", { unreadable: true }],
        ["{ get env() { return { optional: ['KEY'] }; } }", { unreadable: true }],
    ])("reads %s", (body, expected) => {
        expect.assertions(1);

        writeConfig(body);

        expect(readProjectConfigLiterals(projectRoot).env).toStrictEqual(expected);
    });

    it("lists the declared names, and none when the config declares no env", () => {
        expect.assertions(2);

        writeConfig("{ env: { optional: ['A_PREVIOUS', 'B_PREVIOUS'] } }");

        expect(readProjectEnvOptional(projectRoot)).toStrictEqual(["A_PREVIOUS", "B_PREVIOUS"]);

        writeConfig("{ target: 'cloudflare' }");

        expect(readProjectEnvOptional(projectRoot)).toStrictEqual([]);
    });

    // A list the parser cannot prove must never exempt a key: it reads as no names, and says so.
    it("reads an unreadable list as no names and warns once", () => {
        expect.assertions(2);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

        writeConfig("{ env: { optional: [process.env.KEY] } }");

        expect(readProjectEnvOptional(projectRoot)).toStrictEqual([]);

        readProjectEnvOptional(projectRoot);

        expect(warn).toHaveBeenCalledTimes(1);
    });

    it("refuses an unknown key and a value of the wrong type under env", () => {
        expect.assertions(2);

        const path = writeConfig("{ env: { optionl: ['KEY'] } }");

        expect(projectConfigProblems(path).join("\n")).toContain("optionl");

        writeConfig("{ env: { optional: 'KEY' } }");

        expect(projectConfigProblems(path)).not.toHaveLength(0);
    });
});
