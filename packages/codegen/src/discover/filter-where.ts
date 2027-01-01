/**
 * The `where` that says the same as a `.filter(…)` predicate, as source text an author can paste.
 *
 * SQL applies a `where`; a `.filter()` runs in memory on rows that were loaded for it. So a filter that only compares
 * columns is nearly always better off as one, and the lints that flag a filter show what to write. Only comparisons with
 * values written out, joined by `&&`, are spelled. Anything else gives `undefined`, and the lint says nothing of a `where`.
 */
import type { BinaryExpression, CallExpression, Node as TsNode } from "ts-morph";
import { Node, SyntaxKind } from "ts-morph";

import { unwrapExpression } from "./ast";
import { declarationOf } from "./attribution";

/** One comparison of a column with a value: the `where` operator that says it, and the value's source text. */
interface Comparison {
    field: string;
    operator: "eq" | "gt" | "gte" | "isNull" | "lt" | "lte" | "ne";
    value: string;
}

/** Past this a value is better looked at where it stands. */
const MAX_VALUE_LENGTH = 60;

const OPERATORS: ReadonlyMap<SyntaxKind, { flipped: Comparison["operator"]; operator: Comparison["operator"] }> = new Map([
    [SyntaxKind.EqualsEqualsEqualsToken, { flipped: "eq", operator: "eq" }],
    [SyntaxKind.ExclamationEqualsEqualsToken, { flipped: "ne", operator: "ne" }],
    [SyntaxKind.GreaterThanEqualsToken, { flipped: "lte", operator: "gte" }],
    [SyntaxKind.GreaterThanToken, { flipped: "lt", operator: "gt" }],
    [SyntaxKind.LessThanEqualsToken, { flipped: "gte", operator: "lte" }],
    [SyntaxKind.LessThanToken, { flipped: "gt", operator: "lt" }],
]);

/** The column `node` reads off `row`: `row.status`. */
const columnOf = (node: TsNode | undefined, row: string): string | undefined => {
    const access = unwrapExpression(node);

    return Node.isPropertyAccessExpression(access) && access.getExpression().getText() === row ? access.getName() : undefined;
};

/**
 * Whether `node` is written out as a value. Any other is left alone: a `where` takes `null` for "not set" and a filter does
 * not, so one that compares with a caller who is not signed in would go from no rows to all that have no owner.
 */
const isWrittenOut = (node: TsNode): boolean =>
    Node.isStringLiteral(node) ||
    Node.isNoSubstitutionTemplateLiteral(node) ||
    Node.isNumericLiteral(node) ||
    Node.isBigIntLiteral(node) ||
    Node.isTrueLiteral(node) ||
    Node.isFalseLiteral(node) ||
    (Node.isPrefixUnaryExpression(node) && node.getOperatorToken() === SyntaxKind.MinusToken && Node.isNumericLiteral(node.getOperand()));

const comparisonOf = (expression: BinaryExpression, row: string): Comparison | undefined => {
    const operators = OPERATORS.get(expression.getOperatorToken().getKind());
    const left = columnOf(expression.getLeft(), row);
    const field = left ?? columnOf(expression.getRight(), row);
    const value = unwrapExpression(left === undefined ? expression.getLeft() : expression.getRight());

    // `_id` has a finding of its own.
    if (operators === undefined || field === undefined || field === "_id") {
        return undefined;
    }

    const operator = left === undefined ? operators.flipped : operators.operator;
    const text = value.getText();

    // A variable can have that name as well, and is no value written out.
    if (Node.isIdentifier(value) && text === "undefined" && declarationOf(value) === undefined) {
        return operator === "eq" || operator === "ne" ? { field, operator: "isNull", value: String(operator === "eq") } : undefined;
    }

    return !isWrittenOut(value) || text.length > MAX_VALUE_LENGTH || text.includes("\n") ? undefined : { field, operator, value: text };
};

/** The comparisons `expression` joins with `&&`. */
const comparisonsOf = (expression: TsNode | undefined, row: string): Comparison[] | undefined => {
    const node = unwrapExpression(expression);

    if (!Node.isBinaryExpression(node)) {
        return undefined;
    }

    if (node.getOperatorToken().getKind() !== SyntaxKind.AmpersandAmpersandToken) {
        const comparison = comparisonOf(node, row);

        return comparison === undefined ? undefined : [comparison];
    }

    const left = comparisonsOf(node.getLeft(), row);
    const right = comparisonsOf(node.getRight(), row);

    return left === undefined || right === undefined ? undefined : [...left, ...right];
};

const comparisonsOfFilter = (filter: CallExpression): Comparison[] | undefined => {
    const predicate = unwrapExpression(filter.getArguments()[0]);

    if (!Node.isArrowFunction(predicate) || predicate.isAsync()) {
        return undefined;
    }

    const row = predicate.getParameters()[0]?.getNameNode();

    return Node.isIdentifier(row) ? comparisonsOf(predicate.getBody(), row.getText()) : undefined;
};

const clauseOf = ({ field, operator, value }: Comparison): string => {
    if (operator === "eq") {
        return `${field}: ${value}`;
    }

    // To SQL a missing value is neither equal to another nor different from it, and to `!==` it is different.
    return operator === "ne" ? `OR: [{ ${field}: { ne: ${value} } }, { ${field}: null }]` : `${field}: { ${operator}: ${value} }`;
};

/** The `where` that keeps what every one of `filters` keeps: `{ status: "open", size: { gt: 5 } }`. */
const whereOfFilters = (filters: ReadonlyArray<CallExpression>): string | undefined => {
    const comparisons: Comparison[] = [];

    for (const filter of filters) {
        const found = comparisonsOfFilter(filter);

        if (found === undefined) {
            return undefined;
        }

        comparisons.push(...found);
    }

    if (comparisons.length === 0) {
        return undefined;
    }

    const keys = comparisons.map(({ field, operator }) => (operator === "ne" ? "OR" : field));
    const clauses = comparisons.map((comparison) => clauseOf(comparison));

    // An object holds each key once.
    return new Set(keys).size === keys.length ? `{ ${clauses.join(", ")} }` : `{ AND: [${clauses.map((clause) => `{ ${clause} }`).join(", ")}] }`;
};

export default whereOfFilters;
