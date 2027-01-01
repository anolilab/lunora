/**
 * The `where` that says the same as a `.filter(…)` predicate, as source text an author can paste.
 *
 * SQL applies a `where`; a `.filter()` runs in memory on rows that were loaded for it. So a filter that only compares
 * columns is nearly always better off as one, and the lints that flag a filter show what to write. Only a conjunction of
 * comparisons is spelled out. Anything else gives `undefined`, and the lint says nothing of a `where`.
 */
import type { BinaryExpression, CallExpression, Node as TsNode } from "ts-morph";
import { Node, SyntaxKind } from "ts-morph";

import { memberAccessOf, unwrapExpression } from "./ast";

/** One comparison of a column with a value, as `where` source: the operators by name, or a clause of its own. */
interface Comparison {
    field: string;
    operator: "eq" | "gt" | "gte" | "isNull" | "lt" | "lte" | "ne";
    value: string;
}

/** Past this a value is an expression better looked at where it stands. */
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
    const column = Node.isPropertyAccessExpression(access) ? memberAccessOf(access) : undefined;

    return Node.isIdentifier(column?.object) && column.object.getText() === row ? column.member : undefined;
};

const mentions = (node: TsNode, name: string): boolean =>
    [node, ...node.getDescendants()].some((inner) => Node.isIdentifier(inner) && inner.getText() === name);

const comparisonOf = (expression: BinaryExpression, row: string): Comparison | undefined => {
    const operators = OPERATORS.get(expression.getOperatorToken().getKind());
    const left = columnOf(expression.getLeft(), row);
    const field = left ?? columnOf(expression.getRight(), row);
    const value = unwrapExpression(left === undefined ? expression.getLeft() : expression.getRight());

    // `_id` has a finding of its own, and `null` is not the same as absent to a strict comparison, as it is to SQL.
    if (operators === undefined || field === undefined || field === "_id" || mentions(value, row) || Node.isNullLiteral(value)) {
        return undefined;
    }

    const operator = left === undefined ? operators.flipped : operators.operator;
    const text = value.getText();

    if (text === "undefined") {
        return operator === "eq" || operator === "ne" ? { field, operator: "isNull", value: String(operator === "eq") } : undefined;
    }

    return text.length > MAX_VALUE_LENGTH || text.includes("\n") ? undefined : { field, operator, value: text };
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
