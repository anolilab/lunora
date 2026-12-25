import type { CallExpression, Node as TsNode, ObjectLiteralExpression } from "ts-morph";
import { Node, SyntaxKind } from "ts-morph";

import { findObjectProperty, symbolConstInitializer, unwrapExpression } from "../../ast";
import { resolvesToImportedName } from "../../callee";

/**
 * Follow one same-file `const` hop: an identifier becomes its `const` initializer,
 * anything else is returned unwrapped. A `let`, an import, or a parameter is not
 * followed, because its value can differ from the one the initializer shows.
 */
const onePlaceHop = (node: TsNode | undefined): TsNode | undefined => {
    const unwrapped = unwrapExpression(node);

    if (!unwrapped || !Node.isIdentifier(unwrapped)) {
        return unwrapped;
    }

    // Through the identifier's own binding, so a same-named `const` in another scope is not read.
    return unwrapExpression(symbolConstInitializer(unwrapped.getSymbol()));
};

/** The argument of a `definePolicies(<x>)` call; any other node is returned as is. */
const unwrapDefinePolicies = (node: TsNode | undefined): TsNode | undefined => {
    if (node && Node.isCallExpression(node) && resolvesToImportedName(node.getExpression(), "definePolicies")) {
        return onePlaceHop(node.getArguments()[0]);
    }

    return node;
};

/** One statically read policy: its object literal, and whether `forbid(...)` declared it (it refuses, never grants). */
interface PolicyLiteral {
    forbid: boolean;
    object: ObjectLiteralExpression;
}

/** The string an `effect` property statically holds: a literal, or a same-file `const` (shorthand included) bound to one. */
const effectOf = (property: TsNode): string | undefined => {
    const value = Node.isShorthandPropertyAssignment(property)
        ? unwrapExpression(symbolConstInitializer(property.getValueSymbol()))
        : onePlaceHop(property.asKind(SyntaxKind.PropertyAssignment)?.getInitializer());

    return value !== undefined && (Node.isStringLiteral(value) || Node.isNoSubstitutionTemplateLiteral(value)) ? value.getLiteralValue() : undefined;
};

/** The policy a list element denotes: an object literal, or the object passed to `definePolicy(...)` / `forbid(...)`. */
const policyObjectOf = (node: TsNode | undefined): PolicyLiteral | undefined => {
    if (node && Node.isObjectLiteralExpression(node)) {
        // A literal passed to rls() as it is refuses at runtime when it says `effect: "forbid"`, as forbid() does.
        const property = findObjectProperty(node, "effect");

        if (property === undefined) {
            return { forbid: false, object: node };
        }

        const effect = effectOf(property);

        // An effect this cannot read may be "forbid": skipped, rather than reported as a grant.
        return effect === undefined ? undefined : { forbid: effect === "forbid", object: node };
    }

    if (!node || !Node.isCallExpression(node)) {
        return undefined;
    }

    const forbid = resolvesToImportedName(node.getExpression(), "forbid");

    if (!forbid && !resolvesToImportedName(node.getExpression(), "definePolicy")) {
        return undefined;
    }

    const argument = onePlaceHop(node.getArguments()[0]);

    return argument && Node.isObjectLiteralExpression(argument) ? { forbid, object: argument } : undefined;
};

/**
 * The policy object literals an `rls(...)` call declares, read statically. The
 * argument may be an inline array, a `definePolicies([...])` call, or a same-file
 * `const` bound to either. Each element may be an object literal, a
 * `definePolicy({...})` or `forbid({...})` call, or a same-file `const` bound to either. Anything
 * else (a function call, an imported list) yields nothing: its policies cannot be
 * enumerated here, so they are skipped rather than guessed.
 */
const policyObjectLiterals = (rlsCall: CallExpression): PolicyLiteral[] => {
    const list = unwrapDefinePolicies(onePlaceHop(rlsCall.getArguments()[0]));

    if (!list || !Node.isArrayLiteralExpression(list)) {
        return [];
    }

    const objects: PolicyLiteral[] = [];

    for (const element of list.getElements()) {
        const object = policyObjectOf(onePlaceHop(element));

        if (object) {
            objects.push(object);
        }
    }

    return objects;
};

export default policyObjectLiterals;
