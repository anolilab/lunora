/**
 * Which `.filter()` predicates can be asked about a row long after the read that staged them.
 *
 * A live query keeps its filters, and a later write asks them about the written row. That is only sound for one that looks
 * at nothing but the row: whatever else a function reads may have changed by then, or belong to another caller. A function
 * does not show what it reads, but its source does, so this reads the source, one filter at a time, and takes only
 * comparisons of the row's own fields with literals: `(row) => row.status !== "archived" && row.rank > 3`.
 *
 * Everything else is refused, and its query runs again on every write, as it would without this. Bundlers rename and
 * reorder but keep such a predicate in this form, and one that a tool has rewritten beyond it is refused as well.
 *
 * What is kept is the comparison as it was read, never the function: that would keep the variables of the handler it was
 * written in alive for as long as the live query is.
 */
import type { RowPredicate } from "./reader-where-filter";

/** What a part of a comparison comes to for a row. */
type Evaluate = (row: Record<string, unknown>) => unknown;

/** A predicate that compares `fields` of its row with literals, and does nothing else. */
interface RowComparison {
    fields: ReadonlyArray<string>;
    keeps: Evaluate;
}

/** Longer than a comparison anyone writes by hand, and short enough to parse on a read. */
const MAX_SOURCE_LENGTH = 1000;

/** Sources are as many as the filters an app is built with, unless it makes functions out of text. */
const MAX_CACHED_SOURCES = 1000;

/**
 * What a source is taken apart into: names, numbers, strings without escapes, and operators. Whatever else it holds ends the
 * parse, a comment and an assignment too.
 */
const TOKENS = [
    ["name", /[A-Z_$][\w$]*/iy],
    ["number", /(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?(?![\w$.])/y],
    ["string", /"[^"\\\r\n]*"|'[^'\\\r\n]*'|`[^`\\$\r]*`/y],
    ["sign", /=>|[!=]==?|[<>]=?|&&|\|\||[!().-]/y],
] as const;

const SPACE = /\s/u;

/** Outside of a module `010` is eight. */
const OLD_OCTAL = /^0\d/u;

/** Without `undefined`: a handler may have a variable of that name. Bundlers write the real one as `void 0`, which is taken. */
const LITERAL_NAMES: ReadonlyMap<string, boolean | null> = new Map([
    ["false", false],
    // eslint-disable-next-line unicorn/no-null -- the literal the source spells
    ["null", null],
    ["true", true],
]);

type Operate = (left: never, right: never) => unknown;

/** The operators of each precedence, loosest first. What they join has no effects, so nothing is lost by evaluating both sides. */
const OPERATORS: ReadonlyArray<ReadonlyMap<string, Operate>> = [
    // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- the operator the author wrote
    new Map<string, Operate>([["||", (left: unknown, right: unknown) => left || right]]),
    new Map<string, Operate>([["&&", (left: unknown, right: unknown) => left && right]]),
    new Map<string, Operate>([
        // eslint-disable-next-line eqeqeq -- the operator the author wrote, or a minifier for two strict ones
        ["!=", (left: unknown, right: unknown) => left != right],
        ["!==", (left: unknown, right: unknown) => left !== right],
        // eslint-disable-next-line eqeqeq -- see above
        ["==", (left: unknown, right: unknown) => left == right],
        ["===", (left: unknown, right: unknown) => left === right],
    ]),
    new Map<string, Operate>([
        ["<", (left: number, right: number) => left < right],
        ["<=", (left: number, right: number) => left <= right],
        [">", (left: number, right: number) => left > right],
        [">=", (left: number, right: number) => left >= right],
    ]),
];

interface Token {
    kind: (typeof TOKENS)[number][0];
    text: string;
}

/** The token of `source` that starts at `at`. */
const tokenAt = (source: string, at: number): Token | undefined => {
    for (const [kind, pattern] of TOKENS) {
        pattern.lastIndex = at;

        const text = pattern.exec(source)?.[0];

        if (text !== undefined) {
            return { kind, text };
        }
    }

    return undefined;
};

const tokensOf = (source: string): Token[] | undefined => {
    const tokens: Token[] = [];
    let at = 0;

    while (at < source.length) {
        if (SPACE.test(source.charAt(at))) {
            at += 1;
        } else {
            const token = tokenAt(source, at);

            if (token === undefined) {
                return undefined;
            }

            tokens.push(token);
            at += token.text.length;
        }
    }

    return tokens;
};

/** The comparison `source`, an arrow function, makes. `undefined` when it does anything besides. */
const parseComparison = (source: string): RowComparison | undefined => {
    const tokens = tokensOf(source);

    if (tokens === undefined) {
        return undefined;
    }

    const fields = new Set<string>();
    let at = 0;

    /** Step over the next token if it is the sign `text`. */
    const takes = (text: string): boolean => {
        const isNext = tokens[at]?.kind === "sign" && tokens[at]?.text === text;

        at += isNext ? 1 : 0;

        return isNext;
    };
    const take = (kind: Token["kind"]): string | undefined => {
        const token = tokens[at];

        at += token?.kind === kind ? 1 : 0;

        return token?.kind === kind ? token.text : undefined;
    };

    const isWrapped = takes("(");
    const rowName = take("name");

    if (rowName === undefined || (isWrapped && !takes(")")) || !takes("=>")) {
        return undefined;
    }

    const parseNumber = (sign: number): Evaluate | undefined => {
        const text = take("number");

        if (text === undefined || OLD_OCTAL.test(text)) {
            return undefined;
        }

        const value = sign * Number(text);

        return () => value;
    };

    const parseName = (): Evaluate | undefined => {
        const name = take("name");

        if (name === rowName) {
            const field = takes(".") ? take("name") : undefined;

            if (field === undefined) {
                return undefined;
            }

            fields.add(field);

            return (row) => row[field];
        }

        if (name === "void") {
            return take("number") === "0" ? () => undefined : undefined;
        }

        const value = name === undefined ? undefined : LITERAL_NAMES.get(name);

        return value === undefined ? undefined : () => value;
    };

    /** A field of the row, a literal, or an expression in parentheses. */
    const parseOperand = (): Evaluate | undefined => {
        if (takes("!")) {
            const operand = parseOperand();

            return operand && ((row) => !operand(row));
        }

        if (takes("(")) {
            // eslint-disable-next-line @typescript-eslint/no-use-before-define -- a whole expression again
            const inner = parseLevel(0);

            return takes(")") ? inner : undefined;
        }

        if (takes("-")) {
            return parseNumber(-1);
        }

        const text = take("string")?.slice(1, -1);

        if (text !== undefined) {
            return () => text;
        }

        return tokens[at]?.kind === "number" ? parseNumber(1) : parseName();
    };

    /** Operands joined by the operators of `level`, from left to right, each of them joined by tighter ones. */
    const parseLevel = (level: number): Evaluate | undefined => {
        const operators = OPERATORS[level];

        if (operators === undefined) {
            return parseOperand();
        }

        let result = parseLevel(level + 1);

        for (;;) {
            const operate = tokens[at]?.kind === "sign" ? operators.get(tokens[at]?.text ?? "") : undefined;

            if (operate === undefined || result === undefined) {
                return result;
            }

            at += 1;

            const left = result;
            const right = parseLevel(level + 1);

            result = right && ((row) => operate(left(row) as never, right(row) as never));
        }
    };

    const keeps = parseLevel(0);

    return keeps !== undefined && at === tokens.length ? { fields: [...fields], keeps } : undefined;
};

const comparisonsBySource = new Map<string, RowComparison | undefined>();

/** The comparison of its row's fields with literals that `predicate` makes, when that is all it does, and `undefined` otherwise. */
const comparisonOf = (predicate: RowPredicate): RowComparison | undefined => {
    // Not the function's own `toString`, which it could have been given.
    const source = Function.prototype.toString.call(predicate);

    if (source.length > MAX_SOURCE_LENGTH) {
        return undefined;
    }

    if (!comparisonsBySource.has(source)) {
        if (comparisonsBySource.size >= MAX_CACHED_SOURCES) {
            comparisonsBySource.clear();
        }

        comparisonsBySource.set(source, parseComparison(source));
    }

    return comparisonsBySource.get(source);
};

export { comparisonOf };
export type { RowComparison };
