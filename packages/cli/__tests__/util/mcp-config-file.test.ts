import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { writeAtomic } from "../../src/util/mcp-config-file";

describe("writeAtomic", () => {
    let directory: string | undefined;

    afterEach(() => {
        vi.restoreAllMocks();

        if (directory) {
            rmSync(directory, { force: true, recursive: true });
            directory = undefined;
        }
    });

    it("creates a new config owner-readable only, since it may hold other servers' tokens", () => {
        expect.assertions(1);

        // POSIX modes only; Windows has no owner-only file bits to assert.
        const expected = process.platform === "win32" ? "666" : "600";

        directory = mkdtempSync(join(tmpdir(), "lunora-mcp-config-"));

        const path = join(directory, "nested", "mcp.json");

        writeAtomic(path, "{}");

        expect(statSync(path).mode.toString(8).slice(-3)).toBe(expected);
    });

    it("refuses a temp path that already exists instead of writing into it, and leaves it alone", () => {
        expect.assertions(4);

        directory = mkdtempSync(join(tmpdir(), "lunora-mcp-config-"));

        const path = join(directory, "mcp.json");

        writeFileSync(path, "original", "utf8");

        // Pin the random suffix so the temp name is known, then plant a file there.
        vi.spyOn(Math, "random").mockReturnValue(0.5);

        const planted = `${path}.lunora-${(0.5).toString(36).slice(2, 10)}.tmp`;

        writeFileSync(planted, "planted", "utf8");

        expect(() => {
            writeAtomic(path, "new");
        }).toThrow(/EEXIST/u);
        expect(readFileSync(planted, "utf8")).toBe("planted");
        expect(existsSync(planted)).toBe(true);
        expect(readFileSync(path, "utf8")).toBe("original");
    });
});
