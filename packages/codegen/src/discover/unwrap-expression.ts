import type { Expression } from "ts-morph";
import { Node } from "ts-morph";

/**
 * Strip the type-level and grouping wrappers an expression may be dressed in —
 * `(x)`, `x as T`, `x satisfies T`, `<T>x`, `x!` — down to the expression itself.
 *
 * None of them changes what the expression evaluates to, and builder chains are
 * walked structurally, so a reader that stops at one drops whatever is behind it.
 */
const unwrapExpression = <T extends Node | undefined>(node: T): Expression | T => {
    let current: Expression | T = node;

    while (
        Node.isAsExpression(current) ||
        Node.isSatisfiesExpression(current) ||
        Node.isParenthesizedExpression(current) ||
        Node.isNonNullExpression(current) ||
        Node.isTypeAssertion(current)
    ) {
        current = current.getExpression();
    }

    return current;
};

export default unwrapExpression;
