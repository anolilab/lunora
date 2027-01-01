import { array, assert as assertProperty, constantFrom, letrec, oneof, property, record, tuple } from "fast-check";
import { describe, expect, it } from "vitest";

import { comparisonOf } from "../src/row-filter";
import written from "./_helpers/written";

describe("the fields a filter compares with literals", () => {
    it.each([
        ['(row) => row.status !== "archived"', ["status"]],
        ["(row) => row.readAt === void 0", ["readAt"]],
        ["e=>e.readAt===void 0", ["readAt"]],
        ['e=>"archived"!==e.status&&(e.rank>3||e.pinned===!0)', ["status", "rank", "pinned"]],
        ["(row) => row.open", ["open"]],
        ["(row) => !row.open && !(row.rank <= -1.5)", ["open", "rank"]],
        ["(row) => row.kind == null || row.kind != 'a'", ["kind"]],
        ["(row) => row.size < 1e3 || row.size >= .5", ["size"]],
        ["(row) => row.title === `plain`", ["title"]],
        ["(row) => row.a === row.b", ["a", "b"]],
        ["(row) =>\n    row.a > 1 &&\n    row.b < 2", ["a", "b"]],
        ["(async) => async.open", ["open"]],
        ["($) => $._id > 'a'", ["_id"]],
        ["(row) => true", []],
    ])("are read from %s", (source, fields) => {
        expect.assertions(1);
        expect(comparisonOf(written(source))?.fields).toStrictEqual(fields);
    });

    it.each([
        ["a variable from outside", "(row) => row.owner === args.owner"],
        ["a name from outside", "(row) => row.owner === owner"],
        ["the handler's this", "(row) => row.owner === this.owner"],
        ["a name a handler may have given to a variable", "(row) => row.owner === undefined"],
        ["a call", "(row) => row.title.includes('a')"],
        ["a global", "(row) => row.due < Date.now()"],
        ["a constructor", "(row) => row.due < new Date()"],
        ["a field of a field", "(row) => row.nested.open"],
        ["a computed field", "(row) => row['open']"],
        ["an optional field", "(row) => row?.open"],
        ["the whole row", "(row) => row !== null"],
        ["an assignment", "(row) => row.open = true"],
        ["an increment", "(row) => row.rank++ < 5"],
        ["a decrement in front", "(row) => --row.rank < 5"],
        ["arithmetic", "(row) => row.rank - 1 > 5"],
        ["the remainder", "(row) => row.rank % 2 === 1"],
        ["the sign of a field", "(row) => -row.rank > 5"],
        // eslint-disable-next-line no-template-curly-in-string -- the source of a template
        ["a template", "(row) => row.title === `${row.kind}`"],
        ["a tagged template", "(row) => row.open`x`"],
        ["an escape", String.raw`(row) => row.title === "\u0061"`],
        ["a name spelled with an escape", String.raw`(row) => \u0061rgs.owner === row.owner`],
        ["a pattern", "(row) => /a/.test(row.title)"],
        ["a bigint", "(row) => row.rank > 5n"],
        ["an octal number of old", "(row) => row.rank === 010"],
        ["a hexadecimal number", "(row) => row.rank > 0x10"],
        ["a comma", "(row) => (row.a, row.b)"],
        ["a condition", "(row) => row.a ? row.b : row.c"],
        ["a comment", "(row) => /* why */ row.open"],
        ["a spread", "(row) => [...row.tags]"],
        ["a private name", "(row) => row.size in row"],
        ["the type of a field", "(row) => typeof row.a === 'string'"],
        ["what void throws away", "(row) => void row.a"],
        ["a block", "(row) => { return row.open; }"],
        ["two parameters", "(row, other) => row.open"],
        ["a default", "(row = args) => row.open"],
        ["a pattern for its row", "({ open }) => open"],
        ["a promise", "async (row) => row.open"],
        ["a function expression", "function (row) { return row.open; }"],
    ])("are not known when it has %s", (_name, source) => {
        expect.assertions(1);
        expect(comparisonOf(written(source))).toBeUndefined();
    });

    it("are not known of a function that hides its source", () => {
        expect.assertions(4);

        const open = written("(row) => row.open");

        expect(comparisonOf(open.bind(undefined))).toBeUndefined();
        expect(comparisonOf(new Proxy(open, {}))).toBeUndefined();
        expect(comparisonOf(Object.assign(written("(row) => args.open"), { toString: () => "(row) => row.open" }))).toBeUndefined();
        expect(comparisonOf(written(`(row) => ${Array.from({ length: 200 }).fill("row.open").join(" || ")}`))).toBeUndefined();
    });

    it("come to what the function itself answers, whatever is compared and however it is joined", () => {
        expect.assertions(2);

        const value = constantFrom<unknown>("ada", "", "1", 0, -0, 1, 1.5, -1, true, false, null, undefined);
        const literal = constantFrom('"ada"', "'1'", "`ada`", '""', "0", "-0", "1", "1.5", ".5", "1e3", "-1", "true", "false", "null", "void 0");
        const operator = constantFrom("===", "!==", "==", "!=", "<", "<=", ">", ">=", "&&", "||");
        const { expression } = letrec<{ expression: string; operand: string }>((tie) => {
            return {
                // Without parentheses around it, so that precedence decides.
                expression: tuple(tie("operand"), array(tuple(operator, tie("operand")), { maxLength: 4 })).map(([first, rest]) =>
                    [first, ...rest.flat()].join(" "),
                ),
                operand: oneof(
                    { maxDepth: 4 },
                    constantFrom("row.a", "row.b", "row.c"),
                    literal,
                    constantFrom("!row.a", "!!row.b"),
                    tie("expression").map((inner) => `(${inner})`),
                    tie("expression").map((inner) => `!(${inner})`),
                ),
            };
        });
        let compared = 0;

        const check = (): void => {
            // eslint-disable-next-line @typescript-eslint/no-floating-promises -- a synchronous property, which returns nothing
            assertProperty(
                property(expression, array(record({ a: value, b: value, c: value }), { maxLength: 5, minLength: 5 }), (source, rows) => {
                    const filter = written(`(row) => ${source}`);
                    const comparison = comparisonOf(filter);

                    // A long one is refused for its length.
                    if (comparison === undefined) {
                        return source.length > 900;
                    }

                    compared += 1;

                    return rows.every((row) => Object.is(comparison.keeps(row), filter(row)));
                }),
                { numRuns: 20_000 },
            );
        };

        expect(check).not.toThrow();
        expect(compared).toBeGreaterThan(15_000);
    });

    it("are found again after more sources than are remembered", () => {
        expect.assertions(1);

        for (let index = 0; index < 1100; index += 1) {
            comparisonOf(written(`(row) => row.size > ${String(index)}`));
        }

        expect(comparisonOf(written("(row) => row.size > 1"))?.fields).toStrictEqual(["size"]);
    });
});
