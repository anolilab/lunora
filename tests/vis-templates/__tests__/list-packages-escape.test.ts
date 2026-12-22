/**
 * The README package table is written by `scripts/list-packages.js`; a
 * description is one table cell, so nothing in it may end the cell early.
 */
import { describe, expect, it } from "vitest";

// eslint-disable-next-line import/no-relative-parent-imports -- the generator is a repo script, not a package export
import { escapeMarkdown } from "../../../scripts/list-packages.js";

/** The cells a markdown table row splits into: an unescaped `|` is a boundary, `\|` is a literal pipe. */
const cells = (row: string): string[] => row.split(/(?<!\\)(?:\\\\)*\|/u);

describe(escapeMarkdown, () => {
    it("keeps a pipe inside the cell", () => {
        expect.assertions(1);

        expect(cells(escapeMarkdown("a | b"))).toHaveLength(1);
    });

    it("keeps a pipe after a backslash inside the cell", () => {
        expect.assertions(2);

        const escaped = escapeMarkdown(String.raw`C:\ | D:\|`);

        expect(escaped).toBe(String.raw`C:\\ \| D:\\\|`);
        expect(cells(escaped)).toHaveLength(1);
    });

    it("folds newlines into spaces", () => {
        expect.assertions(1);

        expect(escapeMarkdown("one\ntwo")).toBe("one two");
    });
});
