import type { CallExpression, Node as TsNode } from "ts-morph";
import { Node } from "ts-morph";

import { resolveExpressionToCall } from "./resolve-call";

const isDefineEventsCall = (call: CallExpression): boolean => {
    const callee = call.getExpression();

    if (Node.isPropertyAccessExpression(callee)) {
        return callee.getName() === "defineEvents";
    }

    return Node.isIdentifier(callee) && callee.getText() === "defineEvents";
};

/**
 * Whether the declaration `lunora/events.ts`'s default export resolves to is an event catalog: a
 * `defineEvents(...)` call, or a value (a factory's return) whose entries are typed as events. Any
 * other default export is no catalog, and wiring it would ask for a scheduler and import it as one.
 */
const isEventCatalogDeclaration = (declaration: TsNode): boolean => {
    let expression: TsNode | undefined;

    if (Node.isExportAssignment(declaration)) {
        expression = declaration.getExpression();
    } else if (Node.isVariableDeclaration(declaration)) {
        expression = declaration.getInitializer();
    }

    const call = expression === undefined ? undefined : resolveExpressionToCall(expression);

    if (call !== undefined && isDefineEventsCall(call)) {
        return true;
    }

    const typed = expression ?? declaration;

    return typed
        .getType()
        .getProperties()
        .some((entry) => entry.getTypeAtLocation(typed).getProperty("isLunoraEvent") !== undefined);
};

export { isDefineEventsCall, isEventCatalogDeclaration };
