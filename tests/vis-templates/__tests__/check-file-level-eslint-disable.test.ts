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

    it("reads a comment inside a function whose name only ends in url", () => {
        expect.assertions(1);

        expect(hasFileLevelDisable("app.css", "a { b: noturl(foo/* eslint-disable css/use-baseline */); }\n")).toBe(true);
    });
});

describe("check-file-level-eslint-disable — component templates", () => {
    it("flags a disable left open in a template", () => {
        expect.assertions(1);

        expect(hasFileLevelDisable("Card.vue", "<template>\n    <!-- eslint-disable -->\n    <div>{{ title }}</div>\n</template>\n")).toBe(true);
    });

    it("flags a pair that spans the whole template", () => {
        expect.assertions(2);

        expect(
            hasFileLevelDisable(
                "Card.vue",
                '<script setup lang="ts">\nconst title = "a";\n</script>\n<template>\n    <!-- eslint-disable -->\n    <div>{{ title }}</div>\n    <template v-if="title"><span /></template>\n    <!-- eslint-enable -->\n</template>\n',
            ),
        ).toBe(true);
        expect(
            hasFileLevelDisable(
                "Card.svelte",
                "<script>\n    let title = 'a';\n</script>\n\n<!-- eslint-disable -->\n<div>{title}</div>\n<p>{title}</p>\n<!-- eslint-enable -->\n",
            ),
        ).toBe(true);
    });

    it("accepts a pair around part of the template", () => {
        expect.assertions(2);

        expect(
            hasFileLevelDisable(
                "Card.vue",
                "<template>\n    <!-- eslint-disable -->\n    <div>{{ title }}</div>\n    <!-- eslint-enable -->\n    <p>{{ title }}</p>\n</template>\n",
            ),
        ).toBe(false);
        expect(hasFileLevelDisable("Card.svelte", "<!-- eslint-disable -->\n<div>{title}</div>\n<!-- eslint-enable -->\n<p>{title}</p>\n")).toBe(false);
    });

    it("ignores directive-looking text in scripts, styles, attributes and expressions", () => {
        expect.assertions(5);

        expect(
            hasFileLevelDisable("Card.vue", '<script setup lang="ts">\nconst marker = "<!-- eslint-disable -->";\n</script>\n<template><div /></template>\n'),
        ).toBe(false);
        expect(
            hasFileLevelDisable("Card.vue", '<template>\n    <div title="<!-- eslint-disable -->">{{ "<!-- eslint-disable -->" }}</div>\n</template>\n'),
        ).toBe(false);
        expect(hasFileLevelDisable("Card.vue", "<template><div /></template>\n<style>\n/* <!-- eslint-disable --> */\n</style>\n")).toBe(false);
        expect(hasFileLevelDisable("Card.svelte", '<div title="<!-- eslint-disable -->">{"<!-- eslint-disable -->"}</div>\n')).toBe(false);
        expect(hasFileLevelDisable("Card.svelte", '<p>{@html `<!-- eslint-disable ${"x"} -->`}</p>\n')).toBe(false);
    });

    it("does not let an enable inside an expression close a real disable", () => {
        expect.assertions(2);

        expect(hasFileLevelDisable("Card.vue", '<template>\n    <!-- eslint-disable -->\n    <div>{{ "<!-- eslint-enable -->" }}</div>\n</template>\n')).toBe(
            true,
        );
        expect(hasFileLevelDisable("Card.svelte", '<!-- eslint-disable -->\n<div>{"<!-- eslint-enable -->"}</div>\n')).toBe(true);
    });

    it("ignores directive-looking text inside textarea and title", () => {
        expect.assertions(2);

        expect(hasFileLevelDisable("Card.vue", "<template>\n    <textarea><!-- eslint-disable --></textarea>\n</template>\n")).toBe(false);
        expect(hasFileLevelDisable("Card.svelte", "<svelte:head><title><!-- eslint-disable --></title></svelte:head>\n<p>{title}</p>\n")).toBe(false);
    });
});

describe("check-file-level-eslint-disable — component scripts", () => {
    it("reads a script whose opening tag has a > inside a quoted attribute", () => {
        expect.assertions(1);

        expect(
            hasFileLevelDisable(
                "List.vue",
                '<script setup lang="ts" generic="T extends Record<string, unknown>">/* eslint-disable */const value = 1;</script>\n<template><div /></template>\n',
            ),
        ).toBe(true);
    });

    it("ignores a script tag quoted in an attribute or inside an HTML comment", () => {
        expect.assertions(2);

        expect(hasFileLevelDisable("Card.vue", '<template>\n    <div title="<script>/* eslint-disable */</script>" />\n</template>\n')).toBe(false);
        expect(hasFileLevelDisable("Card.vue", "<!-- <script>/* eslint-disable */</script> -->\n<template><div /></template>\n")).toBe(false);
    });

    it("still reads a script block in any case and one left unclosed", () => {
        expect.assertions(2);

        expect(hasFileLevelDisable("Card.vue", "<SCRIPT>\n/* eslint-disable */\nconst value = 1;\n</script >\n<template><div /></template>\n")).toBe(true);
        expect(hasFileLevelDisable("Card.svelte", "<script>\n/* eslint-disable */\nlet value = 1;\n")).toBe(true);
    });
});
