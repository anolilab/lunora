import type { CallExpression, Node as TsNode, ParameterDeclaration, ts } from "ts-morph";
import { Node, SyntaxKind } from "ts-morph";

import { appFunctionOf } from "../argument-taint";
import { isFunctionLike } from "./ast";
import { declarationOf } from "./attribution";
import { isContextIdentifier } from "./context-root";

/**
 * Names of the framework middleware that can key on the caller's address (a limiter), so they are not assumed
 * free of it even though they come from `@lunora/*`.
 */
const ADDRESS_AWARE_MIDDLEWARE = /rate|limit|\bip\b|geo|throttle/iu;

/** `ctx` methods that run another function on the same caller, whose own reads this analysis cannot see. */
const COMPOSING_METHODS = /^run[A-Z]/u;

/** Whether `identifier` is an import binding from a `@lunora/*` module (a framework export, not app code). */
const isFrameworkImport = (identifier: TsNode): boolean => {
    if (!Node.isIdentifier(identifier)) {
        return false;
    }

    const declarations = identifier.getSymbol()?.getDeclarations() ?? [];

    return declarations.some((declaration) => {
        const importDeclaration = declaration.getFirstAncestorByKind(SyntaxKind.ImportDeclaration);

        return importDeclaration?.getModuleSpecifierValue().startsWith("@lunora/") === true;
    });
};

/** Whether a `.use(argument)` middleware is a framework one that does not read the caller's address. */
const isAddressFreeMiddleware = (argument: TsNode | undefined): boolean => {
    const callee = Node.isCallExpression(argument) ? argument.getExpression() : argument;
    let name: TsNode | undefined;

    if (Node.isIdentifier(callee)) {
        name = callee;
    } else if (Node.isPropertyAccessExpression(callee)) {
        name = callee.getNameNode();
    }

    return (
        name !== undefined &&
        isFrameworkImport(Node.isPropertyAccessExpression(callee) ? callee.getExpression() : name) &&
        !ADDRESS_AWARE_MIDDLEWARE.test(name.getText())
    );
};

/** Whether `node` is a builder call of `step`, such as `.use(middleware)`. */
const isStepCall = (node: TsNode, step: "guard" | "use"): node is CallExpression => {
    const callee = Node.isCallExpression(node) ? node.getExpression() : undefined;

    if (Node.isElementAccessExpression(callee)) {
        const key = callee.getArgumentExpression();

        return (Node.isStringLiteral(key) || Node.isNoSubstitutionTemplateLiteral(key)) && key.getLiteralText() === step;
    }

    return Node.isPropertyAccessExpression(callee) && callee.getName() === step;
};

/** Whether one use of the ctx identifier `identifier` stays within what this analysis can read (a property or an alias). */
const isReadableContextUse = (identifier: TsNode): boolean => {
    const parent = identifier.getParent();

    if (Node.isPropertyAccessExpression(parent) && parent.getExpression() === identifier) {
        // `ctx.runQuery(…)` hands the caller to a function this file does not show.
        return !COMPOSING_METHODS.test(parent.getName());
    }

    if (Node.isElementAccessExpression(parent) && parent.getExpression() === identifier) {
        return Node.isStringLiteral(parent.getArgumentExpression()) || Node.isNoSubstitutionTemplateLiteral(parent.getArgumentExpression());
    }

    // `const c = ctx` and `const { db } = ctx`: the alias is itself resolved as a ctx, and its pattern is read below.
    return Node.isVariableDeclaration(parent) && parent.getInitializer()?.getText() === identifier.getText();
};

/** Whether `node` names or destructures a member called `ip`, or collects the rest of an object that could hold it. */
const namesIp = (node: TsNode): boolean => {
    if (Node.isPropertyAccessExpression(node)) {
        return node.getName() === "ip";
    }

    if (Node.isElementAccessExpression(node)) {
        const key = node.getArgumentExpression();

        return (Node.isStringLiteral(key) || Node.isNoSubstitutionTemplateLiteral(key)) && key.getLiteralText() === "ip";
    }

    if (Node.isBindingElement(node)) {
        return node.getDotDotDotToken() !== undefined || (node.getPropertyNameNode()?.getText() ?? node.getName()) === "ip";
    }

    return Node.isShorthandPropertyAssignment(node) && node.getName() === "ip";
};

/**
 * Whether `identifier` is an argument of a call to an app function this analysis can read, and that function's
 * body, with the matching parameter as its ctx, cannot read the address. `visiting` holds the helper parameters
 * already read as a ctx: one reached again adds nothing, but the same helper reached through another parameter does.
 */
const isHandedToAddressFreeHelper = (identifier: TsNode, visiting: Set<ts.Node>): boolean => {
    const call = identifier.getParent();

    if (!Node.isCallExpression(call) || call.getExpression() === identifier) {
        return false;
    }

    const callArguments = call.getArguments();
    const index = callArguments.indexOf(identifier);

    // A spread before the ctx moves it to a parameter the index cannot name.
    if (callArguments.slice(0, Math.max(index, 0)).some((argument) => Node.isSpreadElement(argument))) {
        return false;
    }

    const helper = appFunctionOf(call.getExpression());
    const parameter = index === -1 || helper === undefined ? undefined : helper.getParameters()[index];

    if (helper === undefined || parameter === undefined || parameter.isRestParameter() || !Node.isIdentifier(parameter.getNameNode())) {
        return false;
    }

    if (visiting.has(parameter.compilerNode)) {
        return true;
    }

    visiting.add(parameter.compilerNode);

    // eslint-disable-next-line @typescript-eslint/no-use-before-define -- a helper's body is read by the same walk as the registration
    return !mayReadIpIn(helper, parameter, visiting);
};

/**
 * Whether `node` is `parameter` by symbol, directly or through any chain of local aliases of it (`const c = ctx`): a
 * helper's ctx under any name. The chain is followed to its end, however long, since stopping early would read a
 * ninth alias as unrelated and let the helper pass as address-free; `seen` only stops a self-referencing initializer.
 */
const isParameterUse = (node: TsNode, parameter: ParameterDeclaration | undefined, seen = new Set<ts.Node>()): boolean => {
    if (parameter === undefined || !Node.isIdentifier(node)) {
        return false;
    }

    const declaration = declarationOf(node);

    if (declaration?.compilerNode === parameter.compilerNode) {
        return true;
    }

    if (declaration === undefined || seen.has(declaration.compilerNode)) {
        return false;
    }

    seen.add(declaration.compilerNode);

    const initializer = Node.isVariableDeclaration(declaration) && Node.isIdentifier(declaration.getNameNode()) ? declaration.getInitializer() : undefined;

    return initializer !== undefined && isParameterUse(initializer, parameter, seen);
};

/**
 * Whether `identifier` is a name a parameter, binding element or variable declares (or a destructured key), not a use
 * of a value: everything in a declaration but its default initializer, which can read the ctx (`(c = ctx) => …`).
 */
const isDeclaredName = (identifier: TsNode): boolean => {
    const parent = identifier.getParent();

    if (!(Node.isParameterDeclaration(parent) || Node.isBindingElement(parent) || Node.isVariableDeclaration(parent))) {
        return false;
    }

    const initializer: TsNode | undefined = parent.getInitializer();

    return initializer !== identifier;
};

/**
 * Whether `node` is a rest element in a parameter of a function nested inside another function under `root`, such as
 * `rows.map(({ secret, ...row }) => row)`. The ctx reaches such a callback only as a value passed in, which this walk
 * already counts as a read, so the rest collects a row's fields and cannot hold the address.
 */
const isNestedCallbackRest = (node: TsNode, root: TsNode): boolean => {
    if (!Node.isBindingElement(node) || node.getDotDotDotToken() === undefined) {
        return false;
    }

    const parameter = node.getFirstAncestorByKind(SyntaxKind.Parameter);
    const callback = parameter?.getParent();

    return callback?.getAncestors().some((ancestor) => ancestor !== root && isFunctionLike(ancestor) && ancestor.getAncestors().includes(root)) === true;
};

/**
 * Whether the guard of a `.guard(argument)` step cannot read the address. One written in place is part of the registration and
 * read with it. A named one is read here, and has to take its options apart in its parameter, or its ctx could not be followed.
 */
const isAddressFreeGuard = (argument: TsNode | undefined, visiting: Set<ts.Node>): boolean => {
    if (argument === undefined || isFunctionLike(argument)) {
        return argument !== undefined;
    }

    const guard = appFunctionOf(argument);
    const parameter = guard?.getParameters()[0];

    if (guard === undefined || (parameter !== undefined && !Node.isObjectBindingPattern(parameter.getNameNode()))) {
        return false;
    }

    if (visiting.has(guard.compilerNode)) {
        return true;
    }

    visiting.add(guard.compilerNode);

    // eslint-disable-next-line @typescript-eslint/no-use-before-define -- a guard's body is read by the same walk as the registration
    return !mayReadIpIn(guard, undefined, visiting);
};

const mayReadIpIn = (root: TsNode, contextParameter: ParameterDeclaration | undefined, visiting: Set<ts.Node>): boolean => {
    for (const node of root.getDescendants()) {
        if (namesIp(node) && !isNestedCallbackRest(node, root)) {
            return true;
        }

        if (isStepCall(node, "use") && !isAddressFreeMiddleware(node.getArguments()[0])) {
            return true;
        }

        if (isStepCall(node, "guard") && !isAddressFreeGuard(node.getArguments()[0], visiting)) {
            return true;
        }

        // A declaration of the ctx binding itself (a parameter or a destructuring name) is not a use.
        if (
            Node.isIdentifier(node) &&
            (isContextIdentifier(node) || isParameterUse(node, contextParameter)) &&
            !isReadableContextUse(node) &&
            !isDeclaredName(node) &&
            !isHandedToAddressFreeHelper(node, visiting)
        ) {
            return true;
        }
    }

    return false;
};

/**
 * Whether a registration (its handler and the builder chain in front of it) may read `ctx.ip`, decided statically
 * and failing CLOSED: anything this analysis cannot rule out counts as a read.
 *
 * It says "reads" when the source names `ip` on anything, destructures a rest (which could hold it), indexes the ctx by
 * a computed key, passes the ctx (or a piece it cannot follow) to a function whose body it cannot read or onto another
 * caller (`ctx.runQuery`), uses a `.use()` middleware that is not a framework one known not to key on the address, or a
 * `.guard()` it cannot read.
 * A ctx handed to an app helper is followed into the helper's body, which is read the same way.
 * The shard learns the same fact at runtime, from the first read; this is what it knows before one.
 * @returns whether the registration may read the caller's address
 */
const mayReadIp = (registration: CallExpression): boolean => mayReadIpIn(registration, undefined, new Set());

export default mayReadIp;
