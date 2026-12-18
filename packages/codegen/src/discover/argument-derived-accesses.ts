import type { CallExpression, Node as TsNode, Project, VariableDeclaration } from "ts-morph";
import { Node, SyntaxKind } from "ts-morph";

import {
    isArgumentDerived,
    isGuardedByIdentityCheck,
    isScopedByContext,
    isScopedByIdentity,
    isUnmodifiedArgumentPassthrough,
    unrepointedInitializerOf,
} from "../argument-taint";
import type { CallSiteScope } from "../ir";
import { collectCallRows } from "./ast";
import { assignedValuesOf, callSiteScopeOf, declarationOf, isReassignedBinding } from "./attribution";
import { matchesContextReceiver } from "./context-root";

/**
 * The sink method name when `node` is a `<receiver>.<method>` property access
 * satisfying `config` (name in `config.methods`, receiver text accepted by
 * `config.matchReceiver`), else `undefined`. Matched by shape — the same
 * `import`-agnostic, fail-closed convention every argument-derived-access
 * feeder uses. Receiver aliases (`const kv = ctx.kv; kv.get(...)`) are
 * deliberately not resolved — matching is on the literal receiver text.
 */
const sinkMethod = (node: TsNode, config: ArgumentDerivedAccessConfig): string | undefined => {
    if (!Node.isPropertyAccessExpression(node)) {
        return undefined;
    }

    const method = node.getName();

    if (!config.methods.has(method)) {
        return undefined;
    }

    return matchesContextReceiver(node.getExpression(), config.matchReceiver) ? method : undefined;
};

/** `node` without the parentheses, `as` / `satisfies` casts and `!` that change its type but not its value. */
const unwrapTypeWrappers = (node: TsNode): TsNode => {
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

/** Array methods that add entries to the array they are called on. `splice` adds what follows its first two arguments. */
const ADDING_METHODS = new Map<string, number>([
    ["push", 0],
    ["splice", 2],
    ["unshift", 0],
]);

/**
 * The expressions added to the batch `declaration` holds after its initializer ran: `keys.push(x)`, `keys.unshift(x)`,
 * `keys.splice(i, n, x)` and `keys[i] = x`, found by symbol anywhere in the function. Not followed: the array handed to
 * a helper that mutates it, or mutated through an alias.
 */
const addedEntriesOf = (declaration: VariableDeclaration): TsNode[] => {
    const nameNode = declaration.getNameNode();

    if (!Node.isIdentifier(nameNode)) {
        return [];
    }

    const scope =
        declaration.getFirstAncestor(
            (ancestor) =>
                Node.isArrowFunction(ancestor) ||
                Node.isFunctionExpression(ancestor) ||
                Node.isFunctionDeclaration(ancestor) ||
                Node.isMethodDeclaration(ancestor),
        ) ?? declaration.getSourceFile();

    return scope.getDescendantsOfKind(SyntaxKind.Identifier).flatMap((identifier) => {
        if (identifier === nameNode || identifier.getText() !== nameNode.getText() || declarationOf(identifier)?.compilerNode !== declaration.compilerNode) {
            return [];
        }

        const access = identifier.getParent();

        if (Node.isPropertyAccessExpression(access) && access.getExpression() === identifier) {
            const call = access.getParent();
            const skipped = ADDING_METHODS.get(access.getName());

            return Node.isCallExpression(call) && call.getExpression() === access && skipped !== undefined ? call.getArguments().slice(skipped) : [];
        }

        if (Node.isElementAccessExpression(access) && access.getExpression() === identifier) {
            const assignment = access.getParent();

            return Node.isBinaryExpression(assignment) && assignment.getLeft() === access && assignment.getOperatorToken().getKind() === SyntaxKind.EqualsToken
                ? [assignment.getRight()]
                : [];
        }

        return [];
    });
};

/** Array methods whose result holds a subset or reordering of the receiver's own entries. */
const ENTRY_KEEPING_METHODS = new Set(["filter", "reverse", "slice", "sort", "toReversed", "toSorted"]);

/** Whether {@link keyEntries} broke `original` into something other than itself. */
const wasSplit = (entries: ReadonlyArray<TsNode>, original: TsNode): boolean => entries.length !== 1 || entries[0] !== original;

/** The expressions a `flatMap` callback returns: its expression body, or every `return` of its block that is not in a nested function. */
const returnedExpressionsOf = (callback: TsNode): TsNode[] => {
    if (!Node.isArrowFunction(callback) && !Node.isFunctionExpression(callback)) {
        return [];
    }

    const body = callback.getBody();

    if (!Node.isBlock(body)) {
        return [body];
    }

    return body
        .getDescendantsOfKind(SyntaxKind.ReturnStatement)
        .filter(
            (statement) =>
                statement.getFirstAncestor(
                    (ancestor) =>
                        Node.isArrowFunction(ancestor) ||
                        Node.isFunctionExpression(ancestor) ||
                        Node.isFunctionDeclaration(ancestor) ||
                        Node.isMethodDeclaration(ancestor),
                ) === callback,
        )
        .flatMap((statement) => {
            const returned = statement.getExpression();

            return returned === undefined ? [] : [returned];
        });
};

/**
 * The entries of a batch built by an array method, or `undefined` when `call` is not one. The batch is judged by the
 * expressions it is built from:
 * - `concat` appends its arguments to the receiver (`args.keys.concat([own])`, `own.concat(args.keys)`);
 * - `filter`, `slice`, `sort` and the like keep the receiver's entries, when the receiver is itself a batch: a
 * predicate over a caller's list is not read, so it is judged whole;
 * - `flat` lifts the entries of nested arrays;
 * - `flatMap` is whatever its callback returns.
 * `entriesOf` is the caller's own recursion ({@link keyEntries}) with the hop budget applied, passed in so the two read
 * in definition order.
 */
const entriesOfBatchCall = (call: CallExpression, entriesOf: (node: TsNode) => TsNode[]): TsNode[] | undefined => {
    const callee = call.getExpression();

    if (!Node.isPropertyAccessExpression(callee)) {
        return undefined;
    }

    const receiver = callee.getExpression();
    const method = callee.getName();

    if (method === "concat") {
        return [receiver, ...call.getArguments()].flatMap((part) => entriesOf(part));
    }

    if (method === "flatMap") {
        const callback = call.getArguments()[0];
        const returned = callback === undefined ? [] : returnedExpressionsOf(unwrapTypeWrappers(callback));

        return returned.length === 0 ? undefined : returned.flatMap((expression) => entriesOf(expression));
    }

    if (ENTRY_KEEPING_METHODS.has(method) || method === "flat") {
        const entries = entriesOf(receiver);

        if (!wasSplit(entries, receiver)) {
            return undefined;
        }

        return method === "flat" ? entries.flatMap((entry) => entriesOf(entry)) : entries;
    }

    return undefined;
};

/**
 * Whether `entry`, returned by a `flatMap` callback over an argument-derived list, reads one of the callback's
 * parameters. The parameter stands for an element of that list, so it is as caller-chosen as the list itself;
 * judging the returned expression on its own would lose that, since a parameter does not mention `args`.
 */
const readsMappedParameter = (entry: TsNode): boolean => {
    const callback = entry.getFirstAncestor((ancestor) => Node.isArrowFunction(ancestor) || Node.isFunctionExpression(ancestor));
    const call = callback?.getParent();
    const callee = Node.isCallExpression(call) ? call.getExpression() : undefined;

    if (callback === undefined || !Node.isCallExpression(call) || !Node.isPropertyAccessExpression(callee) || callee.getName() !== "flatMap") {
        return false;
    }

    if (call.getArguments()[0] !== callback || !isArgumentDerived(callee.getExpression())) {
        return false;
    }

    const identifiers = Node.isIdentifier(entry) ? [entry] : entry.getDescendantsOfKind(SyntaxKind.Identifier);

    return identifiers.some((identifier) => {
        const declaration = declarationOf(identifier);

        return (Node.isParameterDeclaration(declaration) || Node.isBindingElement(declaration)) && declaration.getAncestors().includes(callback);
    });
};

/**
 * The key expressions a batch stands for, for a sink whose argument is an array of keys (`getMany`). The scoping
 * predicates ask whether an expression contains a scoped reference anywhere, so judged as a whole one identity-prefixed
 * entry would vouch for a caller's key beside it; each entry is judged on its own instead. The entries are:
 * - an array literal's elements, spreads expanded;
 * - `own.concat(a, b)`: the receiver's entries and each argument's. The argument is an array by contract, so `concat`
 * is the array method, never a string's;
 * - the same through one local `const` (or a `let` never reassigned), resolved by symbol, plus whatever is later
 * `push`ed, `unshift`ed, `splice`d or index-assigned into it.
 *
 * Anything else is its own single entry, judged whole.
 */
const keyEntries = (key: TsNode, hopsLeft = 1): TsNode[] => {
    const direct = unwrapTypeWrappers(key);
    // The hop follows a plain `const`, or a `let` never reassigned, resolved by symbol: a spelling-based hop would
    // hand back the initial array of a reassigned binding.
    const initializer = hopsLeft > 0 ? unrepointedInitializerOf(direct) : undefined;
    const held = initializer === undefined ? undefined : unwrapTypeWrappers(initializer);
    const source = held ?? direct;
    const remaining = held === undefined ? hopsLeft : hopsLeft - 1;
    // A spread lends its operand's entries; any other element stands for itself.
    const elementEntries = (element: TsNode): TsNode[] => (Node.isSpreadElement(element) ? keyEntries(element.getExpression(), remaining) : [element]);
    // A `concat` part is itself a batch or a single key, spread or not.
    const partEntries = (part: TsNode): TsNode[] => keyEntries(Node.isSpreadElement(part) ? part.getExpression() : part, remaining);
    let parts: TsNode[] | undefined;

    if (Node.isArrayLiteralExpression(source)) {
        parts = source.getElements().flatMap((element) => elementEntries(element));
    } else if (Node.isCallExpression(source)) {
        parts = entriesOfBatchCall(source, partEntries);
    }

    if (parts === undefined) {
        return [key];
    }

    const declaration = held !== undefined && Node.isIdentifier(direct) ? declarationOf(direct) : undefined;
    const added = Node.isVariableDeclaration(declaration) ? addedEntriesOf(declaration) : [];

    return [...parts, ...added.flatMap((entry) => elementEntries(entry))];
};

/** What a reassigned binding may hold: the values written to it, and what is appended to whichever of them is live. */
interface ReassignedValues {
    extensions: ReadonlyArray<TsNode>;
    values: ReadonlyArray<TsNode>;
}

/**
 * The values a reassigned `let` / `var` may hold when read: its initializer and every plain assignment to it, with
 * what is appended to it (`key += x`). `undefined` when `node` is not such a binding, a write is not modelled, or no
 * value is visible. Which write is live at the read is a question of control flow, so each is a candidate and the
 * key is reported when any of them is caller-chosen and unscoped.
 */
const reassignedValuesOf = (node: TsNode): ReassignedValues | undefined => {
    const direct = unwrapTypeWrappers(node);
    const declaration = Node.isIdentifier(direct) ? declarationOf(direct) : undefined;

    if (!Node.isVariableDeclaration(declaration) || !Node.isIdentifier(declaration.getNameNode()) || !isReassignedBinding(declaration)) {
        return undefined;
    }

    const assigned = assignedValuesOf(declaration);

    // A write that is not modelled leaves the candidates partial: judge the key as before instead of as incomplete.
    if (!assigned.complete) {
        return undefined;
    }

    const initializer = declaration.getInitializer();
    const values = [...(initializer === undefined ? [] : [initializer]), ...assigned.values];

    return values.length === 0 && assigned.extensions.length === 0 ? undefined : { extensions: assigned.extensions, values };
};

/** The IR row for a sink call where an entry of the `config.argIndex` argument is arg-derived and unscoped, or `undefined`. */
const accessInCall = (call: CallExpression, relativePath: string, config: ArgumentDerivedAccessConfig): ArgumentDerivedAccessIR | undefined => {
    const method = sinkMethod(call.getExpression(), config);

    if (method === undefined) {
        return undefined;
    }

    const key = call.getArguments()[config.argIndex];

    // Arg-derived (directly or through one local `const` hop) *and* not scoped. `config.scope`
    // decides what scopes: `"context"` accepts any server-trusted `ctx.*` value, `"identity"`
    // only the caller's `ctx.auth` identity, a db read bound to it, or a row the handler
    // checked against the caller before the sink, so an env prefix does not.
    const isScoped = (node: TsNode): boolean =>
        config.scope === "identity" ? isScopedByIdentity(node) || isGuardedByIdentityCheck(call, node) : isScopedByContext(node);

    // Some sinks (storage keys) only care about caller-controlled input reaching
    // the sink UNMODIFIED — a value rebuilt by an intervening call (a
    // content-addressed hash, an encoder) is no longer the bytes the caller chose,
    // even though it textually references `args`.
    // eslint-disable-next-line no-secrets/no-secrets -- the referenced helper name below, not a credential
    // See `isUnmodifiedArgumentPassthrough`.
    const isCallerChosen = (entry: TsNode): boolean =>
        (isArgumentDerived(entry) || readsMappedParameter(entry)) &&
        !isScoped(entry) &&
        (config.requireUnmodifiedReach !== true || isUnmodifiedArgumentPassthrough(entry));

    if (key === undefined) {
        return undefined;
    }

    // A list-taking sink (`getMany`) is judged entry by entry; every other sink's argument is one key, judged whole.
    // Either way a key held in a reassigned binding stands for each value that binding may hold.
    const splitsBatch = config.listMethods?.has(method) === true;
    // What is appended keeps the prefix of the value it extends, so it is only as scoped as that prefix: it is a
    // candidate of its own when some value it may extend is not scoped.
    const candidatesOf = (entry: TsNode): TsNode[] => {
        const held = reassignedValuesOf(entry);

        if (held === undefined) {
            return [entry];
        }

        const prefixScoped = held.values.length > 0 && held.values.every((value) => isScoped(value));

        return [...held.values, ...(prefixScoped ? [] : held.extensions)].flatMap((value) => (splitsBatch ? keyEntries(value, 0) : [value]));
    };
    const entries = (splitsBatch ? keyEntries(key) : [key]).flatMap((entry) => candidatesOf(entry));

    if (!entries.some((entry) => isCallerChosen(entry))) {
        return undefined;
    }

    return { scope: callSiteScopeOf(call), file: relativePath, line: call.getStartLineNumber(), method };
};

/**
 * One IR row shared by every argument-derived property-access sink feeder built
 * on {@link discoverArgumentDerivedAccesses}: the exported procedure performing
 * the call, its source location, and the sink method invoked. Structurally
 * identical to `KvKeyAccessIR` / `ContainerKeyAccessIR` / `StorageKeyAccessIR` /
 * `BrowserUrlAccessIR` in `./ir` — those per-binding names are kept (for
 * call-site readability and stable public IR naming) but are assignable to/from
 * this shape.
 */
export interface ArgumentDerivedAccessIR {
    /** Source file relative to `<projectRoot>/lunora/`, without extension. */
    file: string;
    /** 1-based line of the sink call, or `0` when unknown. */
    line: number;
    /** The sink method invoked (one of `config.methods`). */
    method: string;
    /** Who the site runs on behalf of — see {@link CallSiteScope}. */
    scope: CallSiteScope;
}

/**
 * Per-binding configuration for {@link discoverArgumentDerivedAccesses}: which
 * `<receiver>.<method>(...)` property-access calls count as this binding's
 * sink, and which call argument carries the potentially-tainted value.
 */
export interface ArgumentDerivedAccessConfig {
    /** 0-based index of the call argument checked for arg-derived, unscoped taint. */
    argIndex: number;

    /**
     * The subset of `methods` whose `argIndex` argument is an array of keys rather than one key. Such an
     * argument is read entry by entry, because the scoping predicates ask whether an expression contains a scoped
     * reference anywhere and so would let one identity-prefixed entry vouch for a caller's key beside it. The array
     * type is what makes `a.concat(b)` there an array operation and not a string's.
     */
    listMethods?: ReadonlySet<string>;
    /** `true` when `receiverText` — the property access's receiver, as source text — is this binding's sink receiver. */
    matchReceiver: (receiverText: string) => boolean;

    /** The sink methods this binding cares about (the property-access name). */
    methods: ReadonlySet<string>;

    /**
     * When `true`, also require the sink argument to reach the sink UNMODIFIED —
     * see {@link isUnmodifiedArgumentPassthrough}. A value rebuilt by an
     * intervening call (e.g. a content-addressed hash minted server-side) still
     * textually references `args` but is no longer caller-controlled input, so it
     * is not recorded. Off by default — most sinks want the broader, fail-open
     * "embeds `args.*` anywhere" match `isArgumentDerived` already gives.
     */
    requireUnmodifiedReach?: boolean;

    /**
     * What counts as scoping the key. The default (`"context"`) accepts any
     * server-trusted `ctx.*` value. `"identity"` accepts only the caller's own
     * `ctx.auth.*` identity, for IDOR sinks where a server-pinned prefix such as
     * `ctx.env.PREFIX` still leaves every caller on the same key.
     */
    scope?: "context" | "identity";
}

/**
 * Shared AST walk behind the argument-derived property-access sink feeders
 * (`ctx.kv`, `ctx.containers.*.get`, `ctx.storage.*`, `ctx.browser`): one IR row
 * per call in `lunora/` whose callee is a `<receiver>.<method>` property access
 * matching `config` and whose `config.argIndex` argument is derived from the
 * handler's `args` (directly, or through one local `const` hop) with no
 * server-side scoping. A fixed literal, or a value scoped by a server-trusted
 * `ctx.*` reference, is not recorded.
 *
 * Sinks whose tainted value is nested inside an object-literal argument
 * (Vectorize's `input.namespace`, the image-delivery-URL builder's `key`) or
 * whose callee is not a property access don't fit this shape and keep their own
 * hand-written feeder.
 */
export const discoverArgumentDerivedAccesses = (project: Project, lunoraDirectory: string, config: ArgumentDerivedAccessConfig): ArgumentDerivedAccessIR[] =>
    collectCallRows(project, lunoraDirectory, (call, file) => accessInCall(call, file, config));
