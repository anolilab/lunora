/**
 * The classifier behind `scripts/check-file-level-eslint-disable.js`, which fails CI when a file outside
 * its baseline disables an ESLint rule for the whole file. A miss lets a file-level disable land
 * unnoticed; a false hit blocks a clean change. Each case pins one way the scan has been wrong.
 */
import { describe, expect, it } from "vitest";

// eslint-disable-next-line import/no-relative-parent-imports -- the guard is a repo script, not a package export
import { hasFileLevelDisable, isScanned } from "../../../scripts/check-file-level-eslint-disable";

describe("check-file-level-eslint-disable — walk", () => {
    it("skips generator output for every extension it scans", () => {
        expect.assertions(4);

        expect(isScanned("routeTree.gen.ts")).toBe(false);
        expect(isScanned("Button.gen.vue")).toBe(false);
        expect(isScanned("Button.gen.svelte")).toBe(false);
        expect(isScanned("Button.vue")).toBe(true);
    });
});
