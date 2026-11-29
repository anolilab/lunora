import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { createCodegenProject, refreshCodegenProject } from "@lunora/codegen";
import { describe, expect, it, onTestFinished, vi } from "vitest";

import { resolveOptions } from "../src/options";
import { LunoraRspackPlugin } from "../src/plugin";
import { createFixture, SCHEMA } from "./fixture";

// Pass-through spies: a count of `createCodegenProject` calls tells a rebuilt Project
// from a reused one, and `refreshCodegenProject` can be made to fail once.
vi.mock(import("@lunora/codegen"), async (importOriginal) => {
    const actual = await importOriginal();

    return {
        ...actual,
        createCodegenProject: vi.fn<typeof actual.createCodegenProject>(actual.createCodegenProject),
        refreshCodegenProject: vi.fn<typeof actual.refreshCodegenProject>(actual.refreshCodegenProject),
    };
});

/** The fixture's {@link SCHEMA} with one more table, declared in the same `defineSchema` call. */
const schemaWithTable = (table: string): string => SCHEMA.replace("});\n", `    ${table}\n});\n`);

/** A fixture, a plugin over it, and the error lines it logged; console output is silenced. */
const setup = (): { errors: string[]; plugin: LunoraRspackPlugin; root: string } => {
    const root = createFixture();

    onTestFinished(() => {
        vi.restoreAllMocks();
        rmSync(root, { force: true, recursive: true });
    });

    const errors: string[] = [];

    vi.spyOn(console, "error").mockImplementation((message: unknown) => {
        errors.push(String(message));
    });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});

    return { errors, plugin: new LunoraRspackPlugin(resolveOptions({ projectRoot: root })), root };
};

describe("the reused codegen Project across a failed pass", () => {
    it("keeps the Project after a pass whose codegen threw, so the fixing pass refreshes it and emits", async () => {
        expect.assertions(4);

        const { errors, plugin, root } = setup();
        const createCalls = vi.mocked(createCodegenProject);
        const before = createCalls.mock.calls.length;
        const schemaPath = join(root, "lunora", "schema.ts");

        await plugin.generateForDev();

        expect(createCalls).toHaveBeenCalledTimes(before + 1);

        // A real discovery error: the same table declared twice.
        writeFileSync(schemaPath, schemaWithTable("messages: defineTable({ text: v.string() }),"), "utf8");
        await plugin.generateForDev();

        expect(errors.join("\n")).toContain("declared more than once");

        writeFileSync(schemaPath, schemaWithTable("notes: defineTable({ body: v.string() }),"), "utf8");
        await plugin.generateForDev();

        expect(createCalls).toHaveBeenCalledTimes(before + 1);
        expect(readFileSync(join(root, "lunora", "_generated", "dataModel.ts"), "utf8")).toContain("notes");
    });

    it("drops the Project when its refresh throws, so the next pass builds a fresh one", async () => {
        expect.assertions(3);

        const { errors, plugin, root } = setup();
        const createCalls = vi.mocked(createCodegenProject);
        const before = createCalls.mock.calls.length;
        const schemaPath = join(root, "lunora", "schema.ts");

        await plugin.generateForDev();

        vi.mocked(refreshCodegenProject).mockImplementationOnce(() => {
            throw new Error("refresh failed mid-sync");
        });

        // Each pass needs a moved input, or the fingerprint gate skips it.
        writeFileSync(schemaPath, `${SCHEMA}// edit 1\n`, "utf8");
        await plugin.generateForDev();

        expect(errors.join("\n")).toContain("refresh failed mid-sync");
        expect(createCalls).toHaveBeenCalledTimes(before + 1);

        writeFileSync(schemaPath, `${SCHEMA}// edit 2\n`, "utf8");
        await plugin.generateForDev();

        expect(createCalls).toHaveBeenCalledTimes(before + 2);
    });
});
