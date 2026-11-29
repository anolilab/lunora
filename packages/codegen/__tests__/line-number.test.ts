/**
 * Findings, suppressions and diagnostics carry line numbers, so the fast lookup must number lines exactly as
 * ts-morph's `getStartLineNumber()` / `getEndLineNumber()` did, including on line breaks TypeScript's own line map
 * treats differently (a lone `\r`, U+2028).
 */
import { Project } from "ts-morph";
import { describe, expect, it } from "vitest";

import { endLineOf, startLineOf } from "../src/line-number";

const SOURCE = [
    "/** A documented helper. */",
    "export const helper = (value: string) =>\r",
    "    value.length;\r",
    `const separated = "a${String.fromCodePoint(0x20_28)}b"; const carriage = 1;\rconst after = carriage;`,
    "export function multi(",
    "    first: number,",
    "): number {",
    "    return first;",
    "}",
    "",
].join("\n");

describe("line numbers", () => {
    it("match ts-morph's on every node, whatever the line breaks", () => {
        expect.hasAssertions();

        const file = new Project({ skipAddingFilesFromTsConfig: true, useInMemoryFileSystem: true }).createSourceFile("/app/lines.ts", SOURCE);

        for (const node of file.getDescendants()) {
            expect([startLineOf(node), endLineOf(node)], node.getText().slice(0, 40)).toStrictEqual([node.getStartLineNumber(), node.getEndLineNumber()]);
        }
    });
});
