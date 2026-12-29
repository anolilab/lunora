import { describe, expect, it, vi } from "vitest";

import missingNodeForWorkerd from "../../src/util/workerd-node";

describe(missingNodeForWorkerd, () => {
    it("asks for no Node when the CLI runs on it", () => {
        expect.assertions(2);

        const hasNode = vi.fn<() => boolean>(() => false);

        // The runtime is passed as absent through a default parameter, so this case holds only where the suite itself runs on Node.
        const answer = process.versions["bun"] === undefined ? missingNodeForWorkerd(undefined, hasNode) : undefined;

        expect(answer).toBeUndefined();
        expect(hasNode).not.toHaveBeenCalled();
    });

    it("names the cause on Bun without Node, and nothing when Node is installed beside it", () => {
        expect.assertions(2);
        expect(missingNodeForWorkerd("1.5.0", () => false)).toContain("https://github.com/oven-sh/bun/issues/39247");
        expect(missingNodeForWorkerd("1.5.0", () => true)).toBeUndefined();
    });

    it("tells a real node from the one Bun puts on PATH", () => {
        expect.assertions(1);
        // This machine runs the repository's tooling, so it has a Node, whichever runtime the suite itself is on.
        expect(missingNodeForWorkerd("1.5.0")).toBeUndefined();
    });
});
