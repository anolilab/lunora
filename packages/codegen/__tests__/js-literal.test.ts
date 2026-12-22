import { runInThisContext } from "node:vm";

import { describe, expect, it } from "vitest";

import toJsLiteral from "../src/js-literal";
import renderJsonData from "../src/json-data";
import renderLazyJsonData from "../src/lazy-json-data";

/** Evaluate an emitted literal as source, the way the generated module would. */
// eslint-disable-next-line sonarjs/code-eval -- the input is this test's own fixture; parsing it as JS is what the test checks
const evaluate = (source: string): unknown => runInThisContext(`(${source})`);

const AWKWARD = ["</script><!--", "line\u2028separator", "paragraph\u2029separator", 'quote " backslash \\ newline \n', "plain"];

describe(toJsLiteral, () => {
    it.each(AWKWARD)("escapes HTML and line-terminator characters in %j", (value) => {
        expect.assertions(2);

        const literal = toJsLiteral(value);

        expect(literal).not.toMatch(/[<\u2028\u2029]/u);
        expect(evaluate(literal)).toBe(value);
    });

    it("round-trips nested data", () => {
        expect.assertions(1);

        const value = { count: 3, flag: true, list: AWKWARD, nested: { "<key>": "\u2028" }, none: null };

        expect(evaluate(toJsLiteral(value))).toStrictEqual(value);
    });

    it("leaves ordinary literals byte-identical to JSON.stringify", () => {
        expect.assertions(1);

        const value = { path: "./fn/a.js", tags: ["x/y", "a>b"] };

        expect(toJsLiteral(value)).toBe(JSON.stringify(value));
    });

    it("renders undefined as the undefined literal", () => {
        expect.assertions(1);

        expect(evaluate(`{ value: ${toJsLiteral(undefined)} }`)).toStrictEqual({ value: undefined });
    });

    it("refuses a value that has no source literal", () => {
        expect.assertions(1);

        expect(() => toJsLiteral(() => 1)).toThrow(/cannot render a function/u);
    });
});

describe("json data renderers", () => {
    it("emit no raw HTML or line-terminator characters", () => {
        expect.assertions(3);

        const value = { closing: "</script>", separator: "\u2028\u2029" };
        const eager = renderJsonData(value, "unknown");
        const lazy = renderLazyJsonData(value, "unknown");

        expect(eager).not.toMatch(/[<\u2028\u2029]/u);
        expect(lazy).not.toMatch(/[<\u2028\u2029]/u);
        expect(evaluate(eager.replace(/ as unknown$/u, ""))).toStrictEqual(value);
    });
});
