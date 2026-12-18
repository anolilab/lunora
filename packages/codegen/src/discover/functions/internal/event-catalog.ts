import type { CallExpression, Node as TsNode, Type } from "ts-morph";
import { Node, VariableDeclarationKind } from "ts-morph";

import { callsServerFactory } from "../../callee";

/**
 * Whether `call` is `@lunora/server`'s `defineEvents`, proven by its import: `@lunora/replica` exports
 * an unrelated builder of the same name, which no server event catalog comes from.
 */
const isDefineEventsCall = (call: CallExpression): boolean => callsServerFactory(call, "defineEvents");

/** The value expression a catalog declaration (`export default …`, `const catalog = …`) holds. */
const catalogExpressionOf = (declaration: TsNode | undefined): TsNode | undefined => {
    if (Node.isExportAssignment(declaration)) {
        return declaration.getExpression();
    }

    return Node.isVariableDeclaration(declaration) ? declaration.getInitializer() : undefined;
};

/** Strips the wrappers (`( … )`, `as`, `satisfies`, `!`) that leave a value as it is. */
const unwrapped = (node: TsNode | undefined): TsNode | undefined => {
    let current = node;

    while (
        Node.isParenthesizedExpression(current) ||
        Node.isAsExpression(current) ||
        Node.isSatisfiesExpression(current) ||
        Node.isNonNullExpression(current)
    ) {
        current = current.getExpression();
    }

    return current;
};

/**
 * The call a catalog declaration's value resolves to, through any `const` it is copied from. A
 * `let` or `var` on the way resolves to nothing: its initializer need not be the catalog it holds
 * when exported, and reading that one would compile and mask by validators no emit uses.
 */
const catalogCallOf = (declaration: TsNode | undefined): CallExpression | undefined => {
    let current = declaration;

    for (let hop = 0; current !== undefined && hop < 8; hop += 1) {
        if (Node.isVariableDeclaration(current) && current.getVariableStatement()?.getDeclarationKind() !== VariableDeclarationKind.Const) {
            return undefined;
        }

        const expression = unwrapped(catalogExpressionOf(current));

        if (Node.isCallExpression(expression)) {
            return expression;
        }

        // An imported binding is an alias with no value declaration of its own; its target has one.
        const symbol = Node.isIdentifier(expression) ? expression.getSymbol() : undefined;

        current = (symbol?.isAlias() ? symbol.getAliasedSymbol() : symbol)?.getValueDeclaration();
    }

    return undefined;
};

const isEventType = (type: Type): boolean => type.getProperty("isLunoraEvent") !== undefined;

/**
 * Whether the declaration `lunora/events.ts`'s default export resolves to is an event catalog: a
 * `defineEvents(...)` call, or a value (a factory's return) whose entries are typed as events, by name
 * or by a string index signature. Any other default export is no catalog, and wiring it would ask
 * for a scheduler and import it as one.
 */
const isEventCatalogDeclaration = (declaration: TsNode): boolean => {
    const call = catalogCallOf(declaration);

    if (call !== undefined && isDefineEventsCall(call)) {
        return true;
    }

    const typed = catalogExpressionOf(declaration) ?? declaration;
    const type = typed.getType();
    const indexed = type.getStringIndexType();

    return (indexed !== undefined && isEventType(indexed)) || type.getProperties().some((entry) => isEventType(entry.getTypeAtLocation(typed)));
};

export { catalogCallOf, isDefineEventsCall, isEventCatalogDeclaration };
