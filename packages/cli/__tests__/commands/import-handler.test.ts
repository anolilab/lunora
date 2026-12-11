import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ImportCommandOptions, ImportCommandResult } from "../../src/commands/data-transfer/import";

/** `runImportCommand` is covered by `data-transfer.test.ts`; here only the handler's own target check is under test. */
const runImportCommand = vi.fn<(options: ImportCommandOptions) => Promise<ImportCommandResult>>(async () => {
    return { body: undefined, code: 0, inserted: 0 };
});

vi.mock(import("../../src/commands/data-transfer/import"), async (importOriginal) => {
    return { ...(await importOriginal()), runImportCommand };
});

const { execute } = await import("../../src/commands/import/handler");

type HandlerToolbox = Parameters<typeof execute>[0];

/** A fresh cwd with no `.lunora/project.json`, so the URL resolver finds no link. */
let cwd: string;

const run = async (options: Record<string, unknown>): Promise<void> => {
    await execute({ argument: ["dump"], options, process: { cwd, exit: () => {} } } as unknown as HandlerToolbox);
};

describe("lunora import handler", () => {
    beforeEach(() => {
        runImportCommand.mockClear();
        cwd = mkdtempSync(join(tmpdir(), "lunora-import-handler-"));
    });

    afterEach(() => {
        rmSync(cwd, { force: true, recursive: true });
    });

    it("hands the runner the link hint for --prod with no --url and no production link", async () => {
        expect.assertions(1);

        await run({ prod: true });

        expect(runImportCommand).toHaveBeenCalledWith(
            expect.objectContaining({
                missingUrlHint: expect.stringContaining("--prod needs --url or a project linked to production with `lunora link`"),
                prod: true,
                url: undefined,
            }),
        );
    });
});
