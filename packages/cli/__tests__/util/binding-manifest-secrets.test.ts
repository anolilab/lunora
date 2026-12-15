import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { writeBindingManifestFile } from "../../src/util/binding-manifest-file";
import type { Logger } from "../../src/util/logger";

vi.mock(import("@lunora/config"), async (importOriginal) => {
    return { ...(await importOriginal()), inferLunoraBindings: () => Promise.reject(new Error("source file unreadable")) };
});

describe("the binding manifest when the packages' secrets cannot be worked out", () => {
    let projectRoot: string;

    beforeEach(() => {
        projectRoot = mkdtempSync(join(tmpdir(), "lunora-binding-manifest-secrets-"));
        writeFileSync(join(projectRoot, "wrangler.jsonc"), JSON.stringify({ name: "app", secrets: { required: ["WEBHOOK_SIGNING_KEY"] } }), "utf8");
    });

    afterEach(() => {
        rmSync(projectRoot, { force: true, recursive: true });
    });

    it("reports the failure instead of writing a secrets list with the packages' names missing", async () => {
        expect.assertions(3);

        const logger: Logger = {
            error: vi.fn<Logger["error"]>(),
            info: vi.fn<Logger["info"]>(),
            success: vi.fn<Logger["success"]>(),
            warn: vi.fn<Logger["warn"]>(),
        };
        const { error } = await writeBindingManifestFile({ destination: "manifest.json", logger, projectRoot });

        expect(error).toContain("could not work out which secrets the app needs");
        expect(error).toContain("source file unreadable");
        expect(existsSync(join(projectRoot, "manifest.json"))).toBe(false);
    });
});
