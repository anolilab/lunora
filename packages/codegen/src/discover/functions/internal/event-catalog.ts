import type { CallExpression, Node as TsNode, Type } from "ts-morph";
import { Node } from "ts-morph";

import { callsServerFactory } from "../../callee";
import { resolveExpressionToCall } from "./resolve-call";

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

/** The call a catalog declaration's value resolves to, through any `const` it is copied from. */
const catalogCallOf = (declaration: TsNode | undefined): CallExpression | undefined => {
    const expression = catalogExpressionOf(declaration);

    return expression === undefined ? undefined : resolveExpressionToCall(expression);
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
