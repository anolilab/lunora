import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

import { describe, expect, it, vi } from "vitest";

import { missingNodeForWorkerd } from "../../src/util/workerd-node";

describe(missingNodeForWorkerd, () => {
    it.runIf(process.versions["bun"] === undefined)("asks for no Node when the CLI runs on it", () => {
        expect.assertions(2);

        const hasNode = vi.fn<() => boolean>(() => false);

        expect(missingNodeForWorkerd(undefined, hasNode)).toBeUndefined();
        expect(hasNode).not.toHaveBeenCalled();
    });

    it("names the cause on Bun without Node, and nothing when Node is installed beside it", () => {
        expect.assertions(2);
        expect(missingNodeForWorkerd("1.5.0", () => false)).toContain("https://github.com/oven-sh/bun/issues/39247");
        expect(missingNodeForWorkerd("1.5.0", () => true)).toBeUndefined();
    });

    it.skipIf(process.platform === "win32")("tells a real node from the one Bun puts on PATH", () => {
        expect.assertions(2);

        const directory = mkdtempSync(join(tmpdir(), "lunora-bun-node-"));

        try {
            // Answers as Bun does when it runs under the name `node`.
            writeFileSync(join(directory, "node"), "#!/bin/sh\necho 1.5.0\n", { mode: 0o755 });
            vi.stubEnv("PATH", `${directory}${delimiter}${process.env["PATH"] ?? ""}`);

            expect(missingNodeForWorkerd("1.5.0")).toContain("Bun's own");
        } finally {
            vi.unstubAllEnvs();
            rmSync(directory, { recursive: true });
        }

        // This machine runs the repository's tooling, so it has a Node, whichever runtime the suite itself is on.
        expect(missingNodeForWorkerd("1.5.0")).toBeUndefined();
    });
});
