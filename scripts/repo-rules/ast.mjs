/** Small helpers over the ESTree nodes the rules read. */
import { walk } from "./engine.mjs";

const WRAPPERS = new Set(["AwaitExpression", "ChainExpression", "ParenthesizedExpression", "TSAsExpression", "TSNonNullExpression", "TSSatisfiesExpression"]);
const FUNCTIONS = new Set(["ArrowFunctionExpression", "FunctionDeclaration", "FunctionExpression"]);

/** The expression inside `await`, `!`, `as` and optional chaining. */
export const unwrap = (node) => {
    let current = node;

    while (current && WRAPPERS.has(current.type)) {
        current = current.expression ?? current.argument;
    }

    return current;
};

export const isCall = (node) => node?.type === "CallExpression";
export const isFunction = (node) => FUNCTIONS.has(node?.type);

/** The name after the last dot of `a.b.c`, or `undefined` for a computed key. */
export const memberName = (node) => (node?.type === "MemberExpression" && !node.computed ? node.property.name : undefined);

/** `ctx.db.patch` for a plain chain of names, otherwise `undefined`. */
export const chain = (node) => {
    const target = unwrap(node);

    if (target?.type === "Identifier") {
        return target.name;
    }

    if (target?.type === "ThisExpression") {
        return "this";
    }

    const name = memberName(target);
    const base = name && chain(target.object);

    return base ? `${base}.${name}` : undefined;
};

/** `c` for both `a.b.c()` and `c()`. */
export const calleeName = (call) => {
    const callee = unwrap(call.callee);

    return callee?.type === "Identifier" ? callee.name : memberName(callee);
};

export const keyName = (property) => (property?.type === "Property" && !property.computed ? (property.key.name ?? String(property.key.value)) : undefined);
export const property = (object, name) => (object?.type === "ObjectExpression" ? object.properties.find((entry) => keyName(entry) === name) : undefined);
export const hasSpread = (object) => object.properties.some((entry) => entry.type === "SpreadElement");
export const enclosingFunction = (parents) => parents.findLast((node) => isFunction(node));

/** The text of a string literal. */
export const stringValue = (node) => (node?.type === "Literal" && typeof node.value === "string" ? node.value : undefined);

/** What a `const` of this file is set to. Two constants of one name in different scopes are not told apart. */
export const initializerOf = (program, name) => {
    let found;

    walk(program, (node) => {
        if (node.type === "VariableDeclarator" && node.id.name === name) {
            found ??= node.init;
        }
    });

    return found;
};

export const contains = (root, predicate) => {
    let found = false;

    walk(root, (node) => {
        found ||= predicate(node);
    });

    return found;
};
