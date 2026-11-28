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

    it("scans stylesheets, which apps/docs lints with @eslint/css", () => {
        expect.assertions(1);

        expect(isScanned("app.css")).toBe(true);
    });
});

describe("check-file-level-eslint-disable — CSS", () => {
    it("flags a disable left open", () => {
        expect.assertions(1);

        expect(hasFileLevelDisable("app.css", "/* eslint-disable css/use-baseline */\na { color: red; }\n")).toBe(true);
    });

    it("flags a disable/enable pair around every rule", () => {
        expect.assertions(1);

        expect(hasFileLevelDisable("app.css", "/* eslint-disable */\na { color: red; }\nb { color: blue; }\n/* eslint-enable */\n")).toBe(true);
    });

    it("accepts a pair around one rule of several", () => {
        expect.assertions(1);

        expect(hasFileLevelDisable("app.css", "/* eslint-disable */\na { color: red; }\n/* eslint-enable */\nb { color: blue; }\n")).toBe(false);
    });

    it("accepts a line-scoped disable", () => {
        expect.assertions(1);

        expect(
            hasFileLevelDisable("app.css", "a {\n    /* eslint-disable-next-line css/use-baseline -- progressive enhancement */\n    color: red;\n}\n"),
        ).toBe(false);
    });

    it("ignores a directive inside a string or an unquoted url()", () => {
        expect.assertions(2);

        expect(hasFileLevelDisable("app.css", 'a::before { content: "/* eslint-disable */"; }\n')).toBe(false);
        expect(hasFileLevelDisable("app.css", "a { background: url(data:x/* eslint-disable */); }\n")).toBe(false);
    });
});
