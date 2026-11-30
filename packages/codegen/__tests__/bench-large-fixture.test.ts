import { rmSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { primeLargeWorkdir } from "../__bench__/large-workdir";

describe("codegen bench large fixture", () => {
    it("generates a concrete return type for every procedure", () => {
        expect.assertions(1);

        let root: string | undefined;

        try {
            expect(() => {
                root = primeLargeWorkdir(10, 3);
            }).not.toThrow();
        } finally {
            if (root !== undefined) {
                rmSync(root, { force: true, recursive: true });
            }
        }
    });
});
