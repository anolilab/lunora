import type { CallExpression, Identifier, PropertyAccessExpression, ts } from "ts-morph";
import { Node, SyntaxKind } from "ts-morph";

import { isServerSurfaceModule } from "../../module-specifiers";
import { isConstDeclaration, unwrapExpression } from "../ast";
import { builderChainSteps, walkBuilderChain, wrappedCallsWhere } from "../builder-chain";
import { isServerImport, resolveCalleeKind } from "../callee";
import staticBuilderChain from "./internal/static-builder-chain";

const FUNCTION_KINDS = new Set(["action", "mutation", "query", "stream"]);

/**
 * Internal factory names exported from `@lunora/server`, mapped to the kind
 * they register. A call to one of these marks the function `internal`: callable
 * server-side via `ctx.run*` but absent from the client-facing `api`.
 */
const INTERNAL_FACTORIES: Record<string, "action" | "mutation" | "query"> = {
    internalAction: "action",
    internalMutation: "mutation",
    internalQuery: "query",
};

/**
 * Lifecycle factory names exported from `@lunora/server`, mapped to the moment
 * they fire on. A call to one of these registers an internal function tagged
 * with its `lifecycle` so emit collects it into the `LUNORA_LIFECYCLE_HOOKS`
 * manifest: `connect`/`disconnect` are dispatched per socket, `init` once per
 * Durable Object instance before any handler runs, `reactor` after each write
 * flush whose tables the reactor's watched read touched, and `whisper` before a
 * socket joins or broadcasts to a whisper topic. `socket` is a `defineWebSocket`
 * registration, dispatched server-side when a socket opens, sends a typed frame,
 * or closes on the route's path — emit derives the `LUNORA_SOCKETS`
 * path→registration map from it.
 */
type LifecycleMoment = "connect" | "disconnect" | "init" | "reactor" | "socket" | "whisper";

const LIFECYCLE_FACTORIES: Record<string, LifecycleMoment> = {
    onConnect: "connect",
    onDisconnect: "disconnect",
    onQueryChange: "reactor",
    onShardInit: "init",
    onWhisper: "whisper",
    defineWebSocket: "socket",
};

/**
 * Channel factories: a socket reaches the registration by its name, not by a
 * lifecycle moment. A `defineRoom` is dispatched server-side when a socket joins,
 * leaves, or sends to the room's whisper topic; emit derives the `LUNORA_ROOMS`
 * topic→path map from it.
 */
type ChannelKind = "room";

const CHANNEL_FACTORIES: Record<string, ChannelKind> = {
    defineRoom: "room",
};

/**
 * `defineListener` registers an internal action the scheduler dispatches when its
 * event is emitted. The event name is read from the call by function discovery.
 */
const LISTENER_FACTORY = "defineListener";

/**
 * The registration kind a lifecycle moment dispatches as. All of them are
 * mutations except the whisper authorizer, which is a QUERY — it reports a
 * verdict the shard acts on and must not be able to write while deciding.
 * Getting this wrong is not cosmetic: `handleRpc` transaction-wraps a `mutation`,
 * so a misclassified authorizer would open a write span on every topic join.
 * A `room` handler is a mutation: its `ctx.db` writes must commit all-or-nothing.
 */
const lifecycleKind = (moment: LifecycleMoment): "mutation" | "query" => (moment === "whisper" ? "query" : "mutation");

/**
 * Walk a builder chain leftward to the identifier it roots at, or `undefined`
 * when some step isn't a `.method(...)` call on something.
 *
 * Unwraps at every hop: a `(…)` / `as T` / `satisfies T` / `!` anywhere along
 * the chain is not a builder step, and treating one as the end of the walk
 * dropped the whole procedure from `LUNORA_FUNCTIONS`, not merely its
 * middleware — while codegen still exited `ok`.
 */
const builderChainRoot = (receiver: Node): Identifier | undefined => {
    const { root } = walkBuilderChain(receiver);

    return root && Node.isIdentifier(root) ? root : undefined;
};

/**
 * Resolve a builder-terminal chain's root identifier (`query`/`mutation`/...) to
 * its visibility, via {@link builderChainRoot} then {@link resolveCalleeKind}.
 * Returns `"public"` / `"internal"` for a Lunora builder root, or `undefined`
 * when the chain doesn't root at one (so an unrelated `obj.query(...)` method call
 * isn't mistaken for a registration). Import-name based, so it doesn't depend on
 * the `@lunora/server` types being installed/resolvable.
 */
const resolveBuilderRootKind = (receiver: Node, followedLocal = false): "internal" | "public" | undefined => {
    const root = builderChainRoot(receiver);

    if (!root) {
        return undefined;
    }

    const rootName = resolveCalleeKind(root);

    if (rootName === undefined) {
        // The root identifier didn't resolve to an imported Lunora factory. It
        // may instead be a LOCAL const bound to a partially-applied builder
        // (`const b = mutation.input({...}); export const x = b.mutation(...)`).
        // Follow the const's initializer ONE hop and re-resolve, so the chain
        // is still discovered under degraded types (where the `__lunoraProcedure`
        // brand can't resolve). Bounded to a single hop so a `const a = b; const
        // b = a;` cycle can't loop.
        if (followedLocal) {
            return undefined;
        }

        const declaration = root.getSymbol()?.getValueDeclaration();

        if (declaration && Node.isVariableDeclaration(declaration)) {
            const initializer = declaration.getInitializer();

            return initializer ? resolveBuilderRootKind(initializer, true) : undefined;
        }

        return undefined;
    }

    if (FUNCTION_KINDS.has(rootName)) {
        return "public";
    }

    return INTERNAL_FACTORIES[rootName] ? "internal" : undefined;
};

/**
 * The factory call an imported `.use(teamAuthorize)` argument is bound to, in the module that declares it: one hop,
 * through the import alias to a `const` initializer. `wrappedCallsWhere` only follows same-file constants.
 */
const importedUseCall = (argument: Node): CallExpression | undefined => {
    if (!Node.isIdentifier(argument)) {
        return undefined;
    }

    const symbol = argument.getSymbol();
    const declaration = (symbol?.isAlias() ? symbol.getAliasedSymbol() : symbol)?.getValueDeclaration();

    // A `let` or `var` can be rebound after its initializer ran, so its initializer does not describe the middleware that runs.
    if (!isConstDeclaration(declaration)) {
        return undefined;
    }

    const initializer = unwrapExpression(declaration.getInitializer());

    return initializer && Node.isCallExpression(initializer) ? initializer : undefined;
};

/** Whether a chain's `.use(...)` step names an imported const that is bound to the `<exportName>` factory from `@lunora/server`. */
const importedUseCarriesMarker = (receiver: Node, exportName: string): boolean =>
    builderChainSteps(receiver).some((step) => {
        const argument = step.name === "use" ? step.call.getArguments()[0] : undefined;
        const call = argument === undefined ? undefined : importedUseCall(argument);

        return call !== undefined && isServerImport(call.getExpression(), exportName);
    });

/**
 * Whether a chain carries a `.use(<exportName>(...))` step imported from `@lunora/server`, such as
 * `platformAdmin` or `authorize`. Follows a local `const` (or an imported one) ONE hop, as
 * {@link resolveBuilderRootKind} does, so the common shape `const adminMutation = mutation.use(platformAdmin(...))`
 * marks every procedure built on it, including one imported from another module. Bounded to one hop so a
 * `const a = b; const b = a;` cycle ends.
 */
const chainCarriesServerMarker = (receiver: Node, exportName: string, followedLocal = false): boolean => {
    if (wrappedCallsWhere(receiver, "use", (callee) => isServerImport(callee, exportName)).length > 0) {
        return true;
    }

    if (importedUseCarriesMarker(receiver, exportName)) {
        return true;
    }

    if (followedLocal) {
        return false;
    }

    // An imported builder (`import { adminMutation } from "../lib/crpc"`) is an alias: follow it to the
    // declaration in the module that defines it. Without this, a builder shared across modules never marks.
    const symbol = builderChainRoot(receiver)?.getSymbol();
    const declaration = (symbol?.isAlias() ? symbol.getAliasedSymbol() : symbol)?.getValueDeclaration();

    // A `let` or `var` builder can be rebound after its initializer ran, so its marker does not describe the chain that runs.
    if (!isConstDeclaration(declaration)) {
        return false;
    }

    const initializer = unwrapExpression(declaration.getInitializer());

    return initializer !== undefined && chainCarriesServerMarker(initializer, exportName, true);
};

/**
 * The `adminOnly` flag for a builder chain, or nothing. The marker is the
 * `platformAdmin` import from `@lunora/server` used as a `.use(...)` step, matched
 * by its import origin and not by the name of the variable that holds the chain.
 */
const adminMarkerOf = (receiver: Node): { adminOnly: true } | Record<string, never> =>
    chainCarriesServerMarker(receiver, "platformAdmin") ? { adminOnly: true } : {};

/** Procedure classification — kind + visibility — produced by {@link classifyProcedureCall}. */
interface ProcedureClassification {
    /**
     * `true` when the builder chain carries `.use(platformAdmin(...))`: only a
     * platform admin can reach the procedure. Absent otherwise.
     */
    adminOnly?: true;

    /**
     * Set when the call registers a channel (`defineRoom`): the channel's kind. The
     * name is read from the call's options, not here. Absent otherwise.
     */
    channel?: ChannelKind;

    /** Registration kind: `query` | `mutation` | `action` | `stream`. */
    kind: string;

    /**
     * Set when the call is a lifecycle hook (`onConnect`/`onDisconnect`/
     * `onShardInit`/`onQueryChange`/`onWhisper`): the moment it fires on. The
     * classification is otherwise an internal mutation — or an internal query for
     * `whisper`. Absent for ordinary procedures.
     */
    lifecycle?: LifecycleMoment;

    /** Set when the call is a `defineListener` registration. The event name is read by discovery. */
    listener?: true;

    /**
     * Builder-terminal chain root — the expression to the left of the terminal
     * `.query(...)` (`c.use(...)`) — so callers can walk it further (e.g. to find
     * `.use(rls(...))`). Absent for the bare-factory form.
     */
    receiver?: Node;
    visibility: "internal" | "public";
}

/**
 * Classify a builder-terminal call (`c.use(...).query(handler)`), or `undefined`
 * when the receiver is not a Lunora builder.
 */
const classifyBuilderTerminal = (callee: PropertyAccessExpression, lazyFunctions: boolean): ProcedureClassification | undefined => {
    const method = callee.getName();

    if (!FUNCTION_KINDS.has(method)) {
        return undefined;
    }

    // Callers get the UNWRAPPED receiver: every chain walker built on this
    // (`rlsCallsInChain`, `maskCallsInChain`, `chainHasStep`, …) descends
    // from a call expression, so a `(…)` / `as T` wrapper would stop them at
    // the first hop.
    const wrapped = callee.getExpression();
    const receiver = unwrapExpression(wrapped) ?? wrapped;

    // Fast path: the runtime `__lunoraProcedure` brand. Internal builders
    // also carry `__lunoraVisibility: "internal"`, so its mere presence
    // marks the procedure internal. Works when `@lunora/server` types resolve.
    //
    // Read the brand off the ORIGINAL node first. `as T` and `!` are exactly
    // the operators that narrow, so the brand often lives only on the
    // wrapped type: `(maybeBuilder as Builder)` erases to `Builder |
    // undefined`, whose `getProperty` finds nothing because `undefined` has
    // no members. Checking only the unwrapped node dropped those
    // registrations from `LUNORA_FUNCTIONS` — silently, and only when the
    // chain also failed to root at an imported factory.
    // Only `wrapped === receiver` when there is no wrapper, which is the
    // overwhelmingly common case — so resolve lazily rather than typing both.
    const candidates = wrapped === receiver ? [receiver] : [wrapped, receiver];

    if (candidates.some((node) => node.getType().getProperty("__lunoraProcedure"))) {
        // Visibility is decided across BOTH types, with `internal` winning —
        // NOT read off whichever one answered the brand. Reading it off the
        // wrapper let an assertion downgrade the answer:
        // `(internalBuilder as PublicBuilder).query(h)` classified public,
        // which publishes the procedure into the client-facing `api` and
        // opens it to client dispatch. A cast must not be able to widen a
        // security classification, so the stricter of the two wins.
        const internal = candidates.some((node) => node.getType().getProperty("__lunoraVisibility"));

        return { kind: method, receiver, visibility: internal ? "internal" : "public", ...adminMarkerOf(receiver) };
    }

    // Robust fallback: walk the builder chain (`.input()`/`.use()`/`.output()`)
    // to its root identifier and resolve it by import name — exactly as the
    // bare-factory path does. This keeps discovery working when dependency
    // types aren't installed (e.g. a freshly-scaffolded project before
    // `pnpm install`, where the `__lunoraProcedure` brand can't resolve).
    const staticFactory = lazyFunctions ? staticBuilderChain(receiver).factory : undefined;
    const staticVisibility = staticFactory?.startsWith("internal") ? "internal" : "public";
    const rootKind = staticFactory ? staticVisibility : resolveBuilderRootKind(receiver);

    if (rootKind) {
        return { kind: method, receiver, visibility: rootKind, ...adminMarkerOf(receiver) };
    }

    return undefined;
};

/**
 * Classify an `export const x = …` initializer call as a Lunora registration —
 * its kind and visibility — or `undefined` when it isn't one. Handles both the
 * builder terminal (`c.query(...)`, brand-checked via `__lunoraProcedure` so we
 * don't pick up an unrelated method named `query` on some other object) and the
 * bare factory (`query({…})` / `internalQuery({…})`). The single source of truth
 * for "is this a Lunora procedure, and is it internal?" — shared by function
 * discovery here and the RLS-coverage feeder.
 */

/**
 * Whether an identifier is a namespace import of `@lunora/server` (`import * as lunora`).
 * Import-based, so a local object that happens to have a `defineRoom` method is not one.
 */
const isLunoraNamespace = (identifier: Identifier): boolean =>
    (identifier.getSymbol()?.getDeclarations() ?? []).some(
        (declaration) =>
            Node.isNamespaceImport(declaration) &&
            isServerSurfaceModule(declaration.getFirstAncestorByKind(SyntaxKind.ImportDeclaration)?.getModuleSpecifierValue() ?? ""),
    );

/** Whether a bare name is a channel or lifecycle factory, the two registrations that are not builder terminals. */
const isRegistrationFactory = (name: string): boolean =>
    name === LISTENER_FACTORY || Object.hasOwn(CHANNEL_FACTORIES, name) || Object.hasOwn(LIFECYCLE_FACTORIES, name);

/**
 * The registration a channel or lifecycle factory makes, however the factory was reached (bare identifier
 * or namespace property). Callers check {@link isRegistrationFactory} first.
 */
const registrationOfFactory = (name: string): ProcedureClassification | undefined => {
    if (Object.hasOwn(CHANNEL_FACTORIES, name)) {
        return { channel: CHANNEL_FACTORIES[name], kind: "mutation", visibility: "internal" };
    }

    if (name === LISTENER_FACTORY) {
        return { kind: "action", listener: true, visibility: "internal" };
    }

    const lifecycle = Object.hasOwn(LIFECYCLE_FACTORIES, name) ? LIFECYCLE_FACTORIES[name] : undefined;

    // A lifecycle hook is an internal registration tagged with its moment; it lands in LUNORA_FUNCTIONS for
    // path dispatch and in the lifecycle manifest emit derives from the `lifecycle` tag.
    return lifecycle ? { kind: lifecycleKind(lifecycle), lifecycle, visibility: "internal" } : undefined;
};

/** What a Lunora factory exported under `exportedName` registers, however the factory was reached. */
const classifyFactory = (exportedName: string): ProcedureClassification | undefined => {
    if (FUNCTION_KINDS.has(exportedName)) {
        return { kind: exportedName, visibility: "public" };
    }

    const internalKind = INTERNAL_FACTORIES[exportedName];

    if (internalKind) {
        return { kind: internalKind, visibility: "internal" };
    }

    return registrationOfFactory(exportedName);
};

const classifyUncached = (call: CallExpression, lazyFunctions: boolean): ProcedureClassification | undefined => {
    const callee = call.getExpression();

    if (Node.isPropertyAccessExpression(callee)) {
        // A factory reached through a namespace import (`lunora.query(...)`, `lunora.defineRoom(...)`,
        // `lunora.defineWebSocket(...)`) is a registration too, found by the same lookup as the identifier form.
        const receiver = callee.getExpression();
        const name = callee.getName();

        // The name is checked first: resolving the receiver's symbol is type-checker work, which
        // only a factory name is worth paying for.
        if (
            (isRegistrationFactory(name) || FUNCTION_KINDS.has(name) || Object.hasOwn(INTERNAL_FACTORIES, name)) &&
            Node.isIdentifier(receiver) &&
            isLunoraNamespace(receiver)
        ) {
            return classifyFactory(name);
        }

        return classifyBuilderTerminal(callee, lazyFunctions);
    }

    if (!Node.isIdentifier(callee)) {
        return undefined;
    }

    const exportedName = resolveCalleeKind(callee);

    return exportedName ? classifyFactory(exportedName) : undefined;
};

/**
 * {@link classifyUncached}'s answers, per type checker, then per call node and `lazyFunctions`
 * flag. Some fifteen feeders classify the same exported initializers every pass, and the
 * answer reads types and symbols across files, so it is only reused while the program is the
 * same one: an edit to ANY file builds a new program and checker, which starts empty. The
 * outer levels are weak, so a dropped program frees its answers.
 */
const CLASSIFIED = new WeakMap<ts.TypeChecker, WeakMap<ts.Node, Map<boolean, Readonly<ProcedureClassification> | undefined>>>();

const classifyProcedureCall = (call: CallExpression, lazyFunctions = false): Readonly<ProcedureClassification> | undefined => {
    const checker = call.getProject().getTypeChecker().compilerObject;
    let byNode = CLASSIFIED.get(checker);

    if (byNode === undefined) {
        byNode = new WeakMap();
        CLASSIFIED.set(checker, byNode);
    }

    let byFlag = byNode.get(call.compilerNode);

    if (byFlag === undefined) {
        byFlag = new Map();
        byNode.set(call.compilerNode, byFlag);
    }

    if (!byFlag.has(lazyFunctions)) {
        byFlag.set(lazyFunctions, classifyUncached(call, lazyFunctions));
    }

    return byFlag.get(lazyFunctions);
};

export { chainCarriesServerMarker, classifyProcedureCall };
export type { ChannelKind, LifecycleMoment, ProcedureClassification };
