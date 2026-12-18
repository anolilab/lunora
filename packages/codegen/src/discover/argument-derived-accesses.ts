import type { CallExpression, Node as TsNode, Project } from "ts-morph";
import { Node } from "ts-morph";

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
import { callSiteScopeOf } from "./attribution";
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

/**
 * The key expressions a sink argument stands for. A batch (`getMany([a, b])`, literal or
 * through one local `const`) is judged entry by entry: the scoping predicates ask whether the
 * expression contains a scoped reference anywhere, so judged as a whole one identity-prefixed
 * entry would vouch for a caller's key beside it. Any other argument is its own single entry.
 */
const keyEntries = (key: TsNode, hopsLeft = 1): TsNode[] => {
    const direct = unwrapTypeWrappers(key);
    // The hop follows a plain `const`, or a `let` never reassigned, resolved by symbol: a spelling-based hop would
    // hand back the initial array of a reassigned binding, or the whole array behind a destructured scalar
    // (`const [key = args.key] = [...]`) and so lose the default that actually supplies the key.
    const initializer = hopsLeft > 0 ? unrepointedInitializerOf(direct) : undefined;
    const held = initializer === undefined ? undefined : unwrapTypeWrappers(initializer);
    const list = Node.isArrayLiteralExpression(direct) ? direct : held;

    if (list !== undefined && Node.isArrayLiteralExpression(list)) {
        const remaining = list === direct ? hopsLeft : hopsLeft - 1;

        return list.getElements().flatMap((element) => (Node.isSpreadElement(element) ? keyEntries(element.getExpression(), remaining) : [element]));
    }

    // `own.concat(args.keys)` is the batch `[...own, ...args.keys]`: `concat` flattens an array argument and appends
    // anything else as one entry, which is how `keyEntries` reads an argument. Only when the receiver or an argument is
    // itself a batch: a string's `concat` builds one key, and that is judged whole like a template literal. The caller's
    // list can be either side (`args.keys.concat([own])`, `own.concat(args.keys)`).
    if (Node.isCallExpression(direct)) {
        const callee = direct.getExpression();

        if (Node.isPropertyAccessExpression(callee) && callee.getName() === "concat") {
            const parts = [callee.getExpression(), ...direct.getArguments()];
            const groups = parts.map((part) => keyEntries(part, hopsLeft));

            if (groups.some((entries, index) => entries.length !== 1 || entries[0] !== parts[index])) {
                return groups.flat();
            }
        }
    }

    return [key];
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
        isArgumentDerived(entry) && !isScoped(entry) && (config.requireUnmodifiedReach !== true || isUnmodifiedArgumentPassthrough(entry));

    if (!key || !keyEntries(key).some((entry) => isCallerChosen(entry))) {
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
