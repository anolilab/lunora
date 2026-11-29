import { describe, expect, it } from "vitest";

import { canonicalTypeText } from "../../../src/discover/functions/internal/canonical-type-text";

describe(canonicalTypeText, () => {
    it.each([
        ["top level", `"stat" | "metric" | "traces" | "logs"`, `"logs" | "metric" | "stat" | "traces"`],
        ["object member", `{ kind: "b" | "a"; title: string }`, `{ kind: "a" | "b"; title: string }`],
        ["array element", `("b" | "a")[]`, `("a" | "b")[]`],
        ["tuple element", `[number | string, "b" | "a"]`, `[number | string, "a" | "b"]`],
        ["generic argument", `Array<null | Doc>`, `Array<Doc | null>`],
        ["function return", `(x: string) => undefined | number`, `(x: string) => number | undefined`],
        ["template literal", `\`id-\${"b" | "a"}\``, `\`id-\${"a" | "b"}\``],
        ["object literal members", `{ z: 1 } | { a: "y" | "x" }`, `{ a: "x" | "y" } | { z: 1 }`],
        ["nested unions sorted by their own canonical text", `Array<"d" | "c"> | Array<"b" | "a">`, `Array<"a" | "b"> | Array<"c" | "d">`],
        ["null and undefined like any other member", `undefined | string | null`, `null | string | undefined`],
        ["literal containing a bar, quote and brace", String.raw`"x|}" | "a\"b" | 'q'`, String.raw`"a\"b" | "x|}" | 'q'`],
    ])("sorts union members (%s)", (_name, input, expected) => {
        expect.assertions(1);

        expect(canonicalTypeText(input)).toBe(expected);
    });

    it.each([
        ["intersection", `{ b: 1 } & { a: 2 }`],
        ["tuple", `[string, number]`],
        ["object members", `{ b: string; a: number }`],
        ["parameters", `(b: string, a: number) => void`],
        ["odd spacing kept", `{  b:string;a : number }`],
    ])("returns text without unions unchanged (%s)", (_name, input) => {
        expect.assertions(1);

        expect(canonicalTypeText(input)).toBe(input);
    });

    it("keeps the separators and spacing around reordered members", () => {
        expect.assertions(1);

        expect(canonicalTypeText(`|  "b"|"a"`)).toBe(`|  "a"|"b"`);
    });

    it.each([`{ a: "b" | }`, `"b" | "a"; type U = 1`, `"unterminated | "a"`, `) | (`])("returns unparsable text unchanged (%s)", (input) => {
        expect.assertions(1);

        expect(canonicalTypeText(input)).toBe(input);
    });

    it("is idempotent", () => {
        expect.assertions(2);

        const input = `{ kind: "stat" | "logs"; rows: Array<null | { id: "z" | "y" }> } | undefined | [1 | 0]`;
        const once = canonicalTypeText(input);

        expect(once).not.toBe(input);
        expect(canonicalTypeText(once)).toBe(once);
    });
});
