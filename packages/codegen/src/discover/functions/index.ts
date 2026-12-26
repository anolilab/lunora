import { join } from "node:path";

import { LunoraError } from "@lunora/errors";
import type {
    BindingElement,
    CallExpression,
    ElementAccessExpression,
    Expression,
    ObjectLiteralElementLike,
    ObjectLiteralExpression,
    Project,
    PropertyAccessExpression,
    SourceFile,
    VariableDeclaration,
    VariableStatement,
} from "ts-morph";
import { Node, SyntaxKind, VariableDeclarationKind } from "ts-morph";

import { compareCodeUnits } from "../../../../../shared/compare-code-units";
import declaredOutputWins from "../../declared-output";
import type { ExposeCacheIR, FunctionIR, ValidatorIR } from "../../ir";
import { parseFrom, parseValidatorReadingShapes, resolveObjectLiteral } from "../../parse-validator";
import { sanitizeNamespace } from "../../paths";
import {
    declaredCallOf,
    defaultExportDeclaration,
    findObjectProperty,
    isSameNode,
    listLunoraSourceFiles,
    lunoraRelativePath,
    outermostValueWrapper,
} from "../ast";
import { exportNamesByLocalOf, isAddressableExportName } from "../attribution";
import { collectErasures, reportErasures } from "../erased-returns";
import mayReadIp from "../ip-reads";
import { staticPropertyName } from "../property-name";
import type { LifecycleMoment, ProcedureClassification } from "./classify-procedure-call";
import { classifyProcedureCall } from "./classify-procedure-call";
import { procedureHandler } from "./handler";
import { argsFromBuilderChain, outputFromBuilderChain, returnTypeFromBuilderCall, returnTypeFromCall } from "./internal/builder-chain";
import { isDefineEventsCall } from "./internal/event-catalog";
import { argsFromCall, exposeFromBuilderChain, x402FromBuilderChain } from "./internal/expose";
import lazyMetadataFromBuilderChain from "./internal/lazy-metadata";
import publishedFunctionIr from "./internal/published-function";
import {
    exportCallsOfDeclaration,
    exportPublishedBindingsOfDeclaration,
    factoryCallOf,
    objectLiteralOf,
    resolveExpressionToCall,
} from "./internal/resolve-call";

interface DiscoveredFunction {
    /** Set when the builder chain carries `.use(platformAdmin(...))` — see `classifyProcedureCall`. */
    adminOnly?: true;
    args: Record<string, ValidatorIR>;
    /** A channel registration (`defineRoom`): its kind and literal name. */
    channel?: { kind: "room"; name: string };
    /** Set when the builder chain includes `.expose({ rest: true })` (plan 167). */
    expose?: { cache?: ExposeCacheIR; rest?: boolean };
    kind: string;
    lifecycle?: LifecycleMoment;
    /** A `defineListener` registration: the event it listens to, and whether its argument was traced to the catalog. */
    listener?: { event: string; untraced?: true };
    /** The chain's literal `.meta(...)`, lazy builds only — see `FunctionIR.meta`. */
    meta?: FunctionIR["meta"];
    /** The `.output(validator)` declaration, when the chain has one. */
    output?: ValidatorIR;
    returnType: string;
    /** A `defineWebSocket` route: its literal path and auth requirement (see `socketRouteOf`). */
    socket?: { auth: boolean; origin?: string; path: string };
    visibility: "internal" | "public";
    x402?: { price?: number | string };
}

/**
 * Classify a top-level `export const x = …` initializer call as a Lunora
 * registration, or `undefined` when it isn't one. Handles both the bare-factory
 * form (`query({...})` / `internalQuery({...})`) and the builder terminal
 * (`c.query(...)`).
 */

/**
 * The literal `name` of a `defineRoom({ name: "…" })` call. The name is the room's
 * whisper-topic key and the `connectRoom` reference, so codegen must read it at
 * build time: a computed name cannot be typed or deduplicated.
 */
const roomNameOf = (call: CallExpression): string => {
    const options = call.getArguments()[0];
    const name = Node.isObjectLiteralExpression(options) ? findObjectProperty(options, "name") : undefined;
    const initializer = Node.isPropertyAssignment(name) ? name.getInitializer() : undefined;

    if (!initializer || !Node.isStringLiteral(initializer)) {
        throw new LunoraError(
            "ROOM_NAME_NOT_LITERAL",
            'defineRoom needs a string-literal `name` (e.g. `defineRoom({ name: "chat", … })`) so codegen can type its reference.',
        );
    }

    return initializer.getLiteralValue();
};

const isConstVariable = (node: Node | undefined): node is VariableDeclaration =>
    Node.isVariableDeclaration(node) && node.getVariableStatement()?.getDeclarationKind() === VariableDeclarationKind.Const;

/** A `v.<builder>(…)` call, matched by the namespace's conventional name as the validator parser matches it. */
const isValidatorBuilderCall = (call: CallExpression): boolean => {
    const callee = call.getExpression();

    return Node.isPropertyAccessExpression(callee) && Node.isIdentifier(callee.getExpression()) && callee.getExpression().getText() === "v";
};

/** `node` without the parentheses, `!` and type assertions that leave its value as it is. */
const unwrapExpression = (node: Node | undefined): Node | undefined => {
    let current = node;

    while (
        Node.isParenthesizedExpression(current) ||
        Node.isNonNullExpression(current) ||
        Node.isAsExpression(current) ||
        Node.isSatisfiesExpression(current) ||
        Node.isTypeAssertion(current)
    ) {
        current = current.getExpression();
    }

    return current;
};

/** The member of `literal` that sets `key` last, unless a spread, computed key or accessor after it may set it too. */
const lastMemberOf = (literal: ObjectLiteralExpression, key: string): ObjectLiteralElementLike | undefined => {
    let member: ObjectLiteralElementLike | undefined;

    for (const candidate of literal.getProperties()) {
        const name = Node.isSpreadAssignment(candidate) ? undefined : staticPropertyName(candidate.getNameNode());

        if (name === undefined || name === key) {
            member = name === key && (Node.isPropertyAssignment(candidate) || Node.isShorthandPropertyAssignment(candidate)) ? candidate : undefined;
        }
    }

    return member;
};

/** Whether `access` only reads its member's value: as a call's argument or a `const`'s initializer. */
const isPlainMemberRead = (access: Node): boolean => {
    const outer = outermostValueWrapper(access);
    const parent = outer.getParent();

    return (
        ((Node.isCallExpression(parent) || Node.isNewExpression(parent)) && parent.getArguments().includes(outer)) ||
        (isConstVariable(parent) && isSameNode(parent.getInitializer(), outer))
    );
};

/**
 * Whether no code can change the object `binding` holds: it is not exported, and each reference
 * to it in a value reads one member (see {@link isPlainMemberRead}), destructures it into a
 * `const`, or is the initializer of a `const` alias that holds to the same rule. Any other
 * reference (a write, `delete`, a method call that may use `this`, an argument to a helper,
 * `Object.assign`, an export) may change a member, so the member it was written with is not
 * trusted.
 */
const isUnchangedBinding = (binding: VariableDeclaration, depth = 0): boolean => {
    const name = binding.getNameNode();

    if (Node.isObjectBindingPattern(name)) {
        // A literal destructured where it is written has no other reference.
        return true;
    }

    if (!Node.isIdentifier(name) || binding.getVariableStatement()?.isExported() !== false || depth > 8) {
        return false;
    }

    return name.findReferencesAsNodes().every((reference) => {
        if (reference === name || reference.getFirstAncestorByKind(SyntaxKind.TypeQuery) !== undefined) {
            return true;
        }

        const outer = outermostValueWrapper(reference);
        const parent = outer.getParent();

        if ((Node.isPropertyAccessExpression(parent) || Node.isElementAccessExpression(parent)) && parent.getExpression() === outer) {
            return isPlainMemberRead(parent);
        }

        return isConstVariable(parent) && isSameNode(parent.getInitializer(), outer) && isUnchangedBinding(parent, depth + 1);
    });
};

/** Whether reading a member of `literal` can run code: a getter, or a `__proto__` that may supply one, can write to the literal on any read. */
const mayRunOnRead = (literal: ObjectLiteralExpression): boolean =>
    literal
        .getProperties()
        .some(
            (member) =>
                Node.isGetAccessorDeclaration(member) ||
                (Node.isPropertyAssignment(member) &&
                    !Node.isComputedPropertyName(member.getNameNode()) &&
                    staticPropertyName(member.getNameNode()) === "__proto__"),
        );

/**
 * Whether no code can change `literal`: it has no member whose read runs code (see {@link mayRunOnRead}), and a `const`
 * holds it under the rule of {@link isUnchangedBinding}, or it is read where it is written.
 */
const isUnchangedLiteral = (literal: ObjectLiteralExpression): boolean => {
    if (mayRunOnRead(literal)) {
        return false;
    }

    const outer = outermostValueWrapper(literal);
    const holder = outer.getParent();

    if (isConstVariable(holder)) {
        return isSameNode(holder.getInitializer(), outer) && isUnchangedBinding(holder);
    }

    return (Node.isPropertyAccessExpression(holder) || Node.isElementAccessExpression(holder)) && holder.getExpression() === outer;
};

/**
 * The expression the member `key` of the object literal `object` holds is written as, when `object`
 * is that literal or a `const` bound to it and no code can change it (see {@link isUnchangedLiteral}
 * and {@link lastMemberOf}). A shorthand member answers its name, which reads the binding it names.
 */
const constMemberOf = (object: Node, key: string | undefined): Node | undefined => {
    const literal = key === undefined ? undefined : objectLiteralOf(object);
    const member = literal === undefined || key === undefined || !isUnchangedLiteral(literal) ? undefined : lastMemberOf(literal, key);

    if (Node.isPropertyAssignment(member)) {
        return member.getInitializer();
    }

    return Node.isShorthandPropertyAssignment(member) ? member.getNameNode() : undefined;
};

/** The literal key an element access reads, as `route["event"]`; undefined when it is computed. */
const literalKeyOf = (access: ElementAccessExpression): string | undefined => {
    const key = access.getArgumentExpression();

    return key !== undefined && (Node.isStringLiteral(key) || Node.isNoSubstitutionTemplateLiteral(key)) ? key.getLiteralValue() : undefined;
};

/** The value a member access of a `const` object literal reads; undefined for any other expression. */
const constMemberAccessOf = (node: Node): Node | undefined => {
    if (Node.isPropertyAccessExpression(node)) {
        return constMemberOf(node.getExpression(), node.getName());
    }

    return Node.isElementAccessExpression(node) ? constMemberOf(node.getExpression(), literalKeyOf(node)) : undefined;
};

/** The declaration an identifier's value comes from; a shorthand member's name reads the binding it names, not the member. */
const valueDeclarationOf = (identifier: Node): Node | undefined => {
    const parent = identifier.getParent();
    const symbol = Node.isShorthandPropertyAssignment(parent) && parent.getNameNode() === identifier ? parent.getValueSymbol() : identifier.getSymbol();

    return symbol?.getValueDeclaration();
};

/** One step of a listener's event argument back to its source: the expression to read next, or where the walk ends. */
type SourceStep = { done: BindingElement | undefined } | { next: Node | undefined };

/**
 * Where a `const` destructure leads: the member a `const` object literal it reads holds (`next`),
 * or the binding itself when it reads anything else (`done`), or nothing when a `let` holds it.
 */
const destructuredSourceOf = (declaration: BindingElement): SourceStep => {
    const pattern = declaration.getParent();
    const holder = pattern.getParent();

    if (!Node.isObjectBindingPattern(pattern) || !isConstVariable(holder)) {
        return { done: undefined };
    }

    const initializer = holder.getInitializer();
    const member =
        initializer === undefined || declaration.getDotDotDotToken() !== undefined
            ? undefined
            : constMemberOf(initializer, staticPropertyName(declaration.getPropertyNameNode() ?? declaration.getNameNode()));

    return member === undefined ? { done: declaration } : { next: member };
};

/** Where an identifier's value is read from: the `const` it names, or the destructure that binds it. */
const identifierSourceOf = (identifier: Node): SourceStep => {
    const declaration = valueDeclarationOf(identifier);

    if (Node.isBindingElement(declaration)) {
        return destructuredSourceOf(declaration);
    }

    return { next: isConstVariable(declaration) ? declaration.getInitializer() : undefined };
};

/**
 * Where a listener's event argument comes from: the `events.<name>` access it holds, or the
 * `const { userSignedUp } = events` binding it destructures. An identifier is followed through the
 * `const` it is bound to, since a `const` holds the value it was initialised with, and a member of
 * an object literal (`route.event` over `const route = { event: events.userSignedUp }`) through
 * the member it was written with, while no code can change the literal (see
 * {@link isUnchangedLiteral}). A `let` may be reassigned and is not followed.
 */
const listenerEventSourceOf = (argument: Node | undefined): BindingElement | ElementAccessExpression | PropertyAccessExpression | undefined => {
    let node = unwrapExpression(argument);

    for (let hop = 0; node !== undefined && hop < 8; hop += 1) {
        if (Node.isIdentifier(node)) {
            const step = identifierSourceOf(node);

            if ("done" in step) {
                return step.done;
            }

            node = unwrapExpression(step.next);
        } else {
            const member = constMemberAccessOf(node);

            if (member === undefined) {
                break;
            }

            node = unwrapExpression(member);
        }
    }

    return Node.isPropertyAccessExpression(node) || Node.isElementAccessExpression(node) ? node : undefined;
};

/** The event name the written `events.<name>` access or destructured binding spells; undefined when it is computed. */
const writtenEventName = (event: ReturnType<typeof listenerEventSourceOf>): string | undefined => {
    if (Node.isBindingElement(event)) {
        return event.getDotDotDotToken() === undefined ? staticPropertyName(event.getPropertyNameNode() ?? event.getNameNode()) : undefined;
    }

    if (Node.isPropertyAccessExpression(event)) {
        return event.getName();
    }

    const key = event?.getArgumentExpression();

    if (key && (Node.isStringLiteral(key) || Node.isNoSubstitutionTemplateLiteral(key))) {
        return key.getLiteralValue();
    }

    // `defineEvents` registers a numeric key under its string form. The scanner's literal text is that
    // form (`0x10` is "16", `1e21` is "1e+21"); ts-morph's getLiteralValue() reads `1e21` as 1.
    return key && Node.isNumericLiteral(key) ? key.getLiteralText() : undefined;
};

/** The catalog a listener's event argument is read from; a destructured binding's catalog is checked like any other. */
const listenerCatalogOf = (argument: Node | undefined): Node | undefined => {
    const source = listenerEventSourceOf(argument);

    if (Node.isBindingElement(source)) {
        const declaration = source.getParent().getParent();

        return Node.isVariableDeclaration(declaration) ? unwrapExpression(declaration.getInitializer()) : undefined;
    }

    return unwrapExpression(source?.getExpression());
};

/** The declaration of the catalog a listener's event argument is read from, through an imported alias. */
const listenerCatalogDeclarationOf = (argument: Node | undefined): Node | undefined => {
    const symbol = listenerCatalogOf(argument)?.getSymbol();

    return (symbol?.isAlias() ? symbol.getAliasedSymbol() : symbol)?.getDeclarations()[0];
};

/** Whether `declaration` is the one the default export of lunora/events.ts names. */
const isWiredDeclaration = (declaration: Node | undefined, wiredSource: SourceFile | undefined): boolean =>
    declaration !== undefined && wiredSource !== undefined && declaration === defaultExportDeclaration(wiredSource);

/**
 * The event a `defineListener(events.userSignedUp, …)` call listens to. Read at build
 * time because the emitted event → listener map must not evaluate the listener's
 * module. The registration's type carries the event's name as a literal, whatever
 * expression reached it. The written `events.<name>`, or the `const` alias or
 * destructured binding holding it, is the fallback for a checker that cannot type
 * `defineListener` (no `@lunora/server` it can resolve); it holds because
 * `defineEvents` names each event after its key.
 */
const listenerEventOf = (call: CallExpression, eventsFile: string): string => {
    const typed = call.getType().getProperty("listener")?.getTypeAtLocation(call).getProperty("event")?.getTypeAtLocation(call);

    if (typed?.isStringLiteral()) {
        return typed.getLiteralValue() as string;
    }

    // A type that names no single event (a union, or a widened `string`) is refused: the
    // written property would be a guess, and a wrong guess wires the listener to no event.
    if (typed !== undefined && !typed.isAny() && !typed.isNever()) {
        throw new LunoraError(
            "LISTENER_EVENT_UNRESOLVED",
            `defineListener's event has the type ${typed.getText(call)}, which names no single event. Pass one \`events.<name>\` so codegen can wire it to that event.`,
        );
    }

    const argument = call.getArguments()[0];
    const catalog = listenerCatalogDeclarationOf(argument);
    // Only a catalog names its members after events: the member of any other object (`route.event`
    // over a literal codegen will not trace) is that object's key, and would wire no event.
    const written =
        declaredCallOf(catalog) !== undefined || isWiredDeclaration(catalog, call.getProject().getSourceFile(eventsFile))
            ? writtenEventName(listenerEventSourceOf(argument))
            : undefined;

    if (written !== undefined) {
        return written;
    }

    throw new LunoraError(
        "LISTENER_EVENT_UNRESOLVED",
        "defineListener needs its event written as `events.<name>` (the default export of lunora/events.ts) so codegen can wire it to that event.",
    );
};

/**
 * What a `defineEvents` shape says about one event: its validator, or `known: false` when codegen
 * cannot tell. `sealed: false` when code may replace the member after the shape is written.
 */
interface CatalogEntry {
    known: boolean;
    sealed?: boolean;
    value?: Expression;
}

const UNREAD_ENTRY: CatalogEntry = { known: false };

/** One lookup's walk: the shapes on the current path, for cycles, and each finished shape's entry. */
interface CatalogWalk {
    done: Map<ObjectLiteralExpression, CatalogEntry | undefined>;
    visiting: Set<ObjectLiteralExpression>;
}

/** What one shape member says about `event`; undefined when it names another event. */
const entryOfMember = (member: ObjectLiteralElementLike, event: string, walk: CatalogWalk): CatalogEntry | undefined => {
    if (Node.isSpreadAssignment(member)) {
        const spread = resolveObjectLiteral(member.getExpression());

        // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutual recursion: a spread's members are read by the same walk
        return spread === undefined ? UNREAD_ENTRY : catalogEntryOf(spread, event, walk);
    }

    if (!Node.isPropertyAssignment(member) && !Node.isShorthandPropertyAssignment(member)) {
        return UNREAD_ENTRY;
    }

    const name = staticPropertyName(member.getNameNode());

    if (name === undefined) {
        return UNREAD_ENTRY;
    }

    if (name !== event) {
        return undefined;
    }

    return { known: true, value: Node.isShorthandPropertyAssignment(member) ? member.getNameNode() : member.getInitializer() };
};

/** The node `expression` is read as, past the parentheses and type assertions around it. */
const outermostWrapper = (expression: Node): Node => {
    let current = expression;

    for (
        let parent = current.getParent();
        (Node.isParenthesizedExpression(parent) ||
            Node.isNonNullExpression(parent) ||
            Node.isAsExpression(parent) ||
            Node.isSatisfiesExpression(parent) ||
            Node.isTypeAssertion(parent)) &&
        parent.getExpression() === current;
        parent = current.getParent()
    ) {
        current = parent;
    }

    return current;
};

/**
 * Whether no code but the catalog itself reads `shape`: it is written in a `defineEvents` call, a
 * `v.*` builder call or a spread, or a `const` holds it that only such calls and spreads read. Any
 * other read (`shape.hit = …`, a helper it is passed to) may replace a member, and a parser compiled
 * from the written member would then stand in for the live validator on an internal call.
 */
const isSealedShape = (shape: ObjectLiteralExpression): boolean => {
    const isCatalogRead = (node: Node): boolean => {
        const outer = outermostWrapper(node);
        const parent = outer.getParent();

        return (
            Node.isSpreadAssignment(parent) ||
            // Where another module imports it, the reads checked are that module's.
            Node.isImportSpecifier(parent) ||
            Node.isExportSpecifier(parent) ||
            (Node.isCallExpression(parent) && parent.getArguments().includes(outer) && (isDefineEventsCall(parent) || isValidatorBuilderCall(parent)))
        );
    };

    if (isCatalogRead(shape)) {
        return true;
    }

    const holder = outermostWrapper(shape).getParent();

    if (!isConstVariable(holder)) {
        return false;
    }

    const name = holder.getNameNode();

    return Node.isIdentifier(name) && name.findReferencesAsNodes().every((reference) => reference === name || isCatalogRead(reference));
};

/**
 * The entry `event` has in a `defineEvents({ … })` shape: the last member that sets it,
 * in source order, as the object literal resolves it. Not known when a spread or a
 * computed key codegen cannot read may set it, since a stale entry would hand the
 * listener a compiled parser for a validator the catalog no longer uses.
 *
 * A finished shape's entry is reused: shapes that spread one shape twice, level after level, would
 * otherwise be walked once per path, which doubles with every level.
 */
const catalogEntryOf = (shape: ObjectLiteralExpression, event: string, walk: CatalogWalk): CatalogEntry | undefined => {
    if (walk.done.has(shape)) {
        return walk.done.get(shape);
    }

    if (walk.visiting.has(shape)) {
        return UNREAD_ENTRY;
    }

    walk.visiting.add(shape);

    let entry: CatalogEntry | undefined;

    for (const member of shape.getProperties()) {
        entry = entryOfMember(member, event, walk) ?? entry;
    }

    if (entry === undefined) {
        // Code that reads the shape may add the event to it, so a shape that does not write the
        // event proves it absent only while sealed; an earlier member must not stand for the added one.
        if (!isSealedShape(shape)) {
            entry = UNREAD_ENTRY;
        }
    } else if (entry.known && entry.sealed !== false && !isSealedShape(shape)) {
        entry = { ...entry, sealed: false };
    }

    walk.visiting.delete(shape);
    walk.done.set(shape, entry);

    return entry;
};

/** Whether any node of `validator` stands for source codegen could not model. */
const holdsOpaqueValidator = (validator: ValidatorIR): boolean => {
    if (validator.sourceText !== undefined || validator.unresolvedShape === true) {
        return true;
    }

    const children = [validator.inner, validator.keyType, validator.valueType, ...(validator.members ?? []), ...Object.values(validator.shape ?? {})];

    return children.some((child) => child !== undefined && holdsOpaqueValidator(child));
};

/**
 * The payload validator a listener's event declares, read from the `defineEvents` call
 * its `events.<name>` argument comes from, so the generated internal reference, lazy
 * stub and redaction metadata describe the `payload` argument the listener parses.
 *
 * When that entry cannot be read statically the payload is recorded as an unread
 * value marked sensitive: the listener still parses it at run time, the request log
 * masks it rather than guessing it holds no secret, and `sourceText` keeps the AOT
 * compiler from installing a pass-through parser over the real validator.
 *
 * A catalog other than the default export of `lunora/events.ts` is refused: the shard
 * schedules listeners off that catalog alone, so an emit would never reach this one.
 *
 * `untraced` marks an argument codegen could not follow to any catalog (a function's parameter or
 * result), which is reported, since writing the event as `events.<name>` would unmask the payload.
 */
const listenerPayloadOf = (call: CallExpression, event: string, eventsFile: string): { payload: ValidatorIR; untraced?: true } => {
    const argument = call.getArguments()[0];
    // The event's type names the validator the catalog holds when the listener runs, which the
    // written member need not be. An unread payload is typed from it where the checker has it, so a
    // typed call cannot leave out a field the listener refuses; it stays masked and uncompiled.
    const payloadType = argument?.getType().getProperty("payload")?.getTypeAtLocation(argument);
    const sourceText = argument?.getText() ?? "payload";
    const unread = (): ValidatorIR =>
        argument === undefined || payloadType === undefined
            ? { kind: "any", sensitive: true, sourceText }
            : { ...parseFrom(argument, payloadType), sensitive: true, sourceText };
    const catalogDeclaration = listenerCatalogDeclarationOf(argument);
    const catalogCall = declaredCallOf(catalogDeclaration);
    const wiredSource = call.getProject().getSourceFile(eventsFile);

    if (catalogCall === undefined) {
        // A wired catalog codegen cannot read (a `let`) is no fault of the listener's.
        return isWiredDeclaration(catalogDeclaration, wiredSource) ? { payload: unread() } : { payload: unread(), untraced: true };
    }
    const isDefineEvents = isDefineEventsCall(catalogCall);

    // Compared by the call each resolves to, so a `const` copy of the wired catalog is that catalog.
    // A factory's call is checked too: another call can build a catalog with the same event names.
    // With no lunora/events.ts, a factory's listener is left for the collector to refuse.
    if ((isDefineEvents || wiredSource !== undefined) && (wiredSource === undefined || catalogCall !== declaredCallOf(defaultExportDeclaration(wiredSource)))) {
        throw new LunoraError(
            "LISTENER_EVENT_UNRESOLVED",
            `defineListener listens to "${event}" from the event catalog in ${catalogCall.getSourceFile().getBaseName()}, but only the default export of lunora/events.ts is wired. Declare the event there.`,
        );
    }

    // A factory's shape is out of reach.
    if (!isDefineEvents) {
        return { payload: unread() };
    }

    const shapeArgument = catalogCall.getArguments()[0];
    const shape = shapeArgument !== undefined && Node.isExpression(shapeArgument) ? resolveObjectLiteral(shapeArgument) : undefined;
    const entry = shape === undefined ? UNREAD_ENTRY : catalogEntryOf(shape, event, { done: new Map(), visiting: new Set() });

    if (entry === undefined) {
        throw new LunoraError("LISTENER_EVENT_UNRESOLVED", `defineListener listens to "${event}", which lunora/events.ts does not declare.`);
    }

    if (!entry.known || entry.value === undefined) {
        return { payload: unread() };
    }

    // A payload's own object shapes are checked like the catalog's: `fields.secret = v.sensitive(…)`
    // after `v.object(fields)` is written changes what the listener parses.
    const { shapes, validator: payload } = parseValidatorReadingShapes(entry.value);

    if (entry.sealed !== false && [...shapes].every((read) => isSealedShape(read)) && !holdsOpaqueValidator(payload)) {
        return { payload };
    }

    // A member code may replace after its shape is written, or a validator codegen reads only in
    // part (a helper's return, an unreadable shape), may carry a `v.sensitive` marker the IR cannot
    // see, so the payload is masked as a whole. Its type comes from the event's Standard Schema
    // types, since one rendered from the partial IR would let a typed call leave out a field the
    // listener refuses, and the written member's may not be the one a replaced member accepts;
    // `sourceText` keeps the compiler off it.
    const typed = argument === undefined || payloadType === undefined ? parseFrom(entry.value) : parseFrom(argument, payloadType);

    return { payload: { ...typed, sensitive: true, sourceText: entry.value.getText() } };
};

/** Whether `path` is its own URL pathname and outside the reserved `/_lunora` prefix (the `defineWebSocket` rule). */
const isPlainRoutePath = (path: string): boolean =>
    path.startsWith("/") && new URL(path, "https://lunora.invalid").pathname === path && path !== "/_lunora" && !path.startsWith("/_lunora/");

/**
 * The literal `path` and `auth` of a `defineWebSocket({ … })` call. The path is the URL the worker upgrades and the
 * key of the `LUNORA_SOCKETS` map, so codegen reads it at build time, as it does a room name.
 *
 * `auth` fails closed. Only an absent `auth` property means `false`; a literal `true`/`false` is read; anything else
 * (shorthand, a variable, a spread that could hide it, a computed key) is refused, because a guess that fell to `false`
 * would open an `auth: true` route to anonymous sockets.
 */
const socketRouteOf = (call: CallExpression): { auth: boolean; path: string } => {
    const options = call.getArguments()[0];

    if (!Node.isObjectLiteralExpression(options)) {
        throw new LunoraError("SOCKET_PATH_NOT_LITERAL", "defineWebSocket needs an object-literal options argument so codegen can read its `path` and `auth`.");
    }

    const path = findObjectProperty(options, "path");
    const pathValue = Node.isPropertyAssignment(path) ? path.getInitializer() : undefined;

    if (!pathValue || !Node.isStringLiteral(pathValue)) {
        throw new LunoraError(
            "SOCKET_PATH_NOT_LITERAL",
            'defineWebSocket needs a string-literal `path` (e.g. `defineWebSocket({ path: "/chat", … })`) so codegen can route its upgrade.',
        );
    }

    const routePath = pathValue.getLiteralValue();

    // The same rule `defineWebSocket` applies at load: a path the worker's pathname match could never reach, or one under
    // the framework prefix, would otherwise be emitted as a registry key that no upgrade resolves.
    if (!isPlainRoutePath(routePath)) {
        throw new LunoraError(
            "SOCKET_PATH_INVALID",
            `defineWebSocket path "${routePath}" must be a plain URL path starting with "/" (no "?", "#", ".." or unencoded characters) and not under "/_lunora".`,
        );
    }

    const hidden = options
        .getProperties()
        .some((property) => Node.isSpreadAssignment(property) || (Node.isPropertyAssignment(property) && Node.isComputedPropertyName(property.getNameNode())));

    if (hidden) {
        throw new LunoraError(
            "SOCKET_AUTH_NOT_LITERAL",
            "defineWebSocket cannot spread its options or use a computed key: codegen must read `auth` as a literal `auth: true` or `auth: false`.",
        );
    }

    const authProperty = findObjectProperty(options, "auth");

    if (authProperty === undefined) {
        return { auth: false, path: routePath };
    }

    const authValue = Node.isPropertyAssignment(authProperty) ? authProperty.getInitializer() : undefined;

    if (authValue === undefined || !(Node.isTrueLiteral(authValue) || Node.isFalseLiteral(authValue))) {
        throw new LunoraError(
            "SOCKET_AUTH_NOT_LITERAL",
            "defineWebSocket needs a literal `auth: true` or `auth: false`, so codegen can read whether the route requires a session. A shorthand or a variable is not read.",
        );
    }

    return { auth: Node.isTrueLiteral(authValue), path: routePath };
};

const discoverBuilderTerminal = (call: CallExpression, receiver: Node, classified: ProcedureClassification, lazyFunctions: boolean): DiscoveredFunction => {
    const metadata = lazyFunctions ? lazyMetadataFromBuilderChain(receiver) : undefined;
    const expose = lazyFunctions ? metadata?.expose : exposeFromBuilderChain(receiver);
    const x402 = lazyFunctions ? metadata?.x402 : x402FromBuilderChain(receiver);
    // Both types are computed, but `api.ts` carries only one of them — see
    // `declaredOutputWins`. An erasure in the other reaches nothing, so it is
    // not reported: the handler behind a declared output, or the inert
    // `.output()` of a `stream`.
    const output = collectErasures(() => outputFromBuilderChain(receiver));
    const returnType = collectErasures(() => returnTypeFromBuilderCall(call));
    const outputWins = declaredOutputWins({ kind: classified.kind, output: output.value });

    reportErasures(outputWins ? output.erased : returnType.erased);

    return {
        args: argsFromBuilderChain(receiver),
        ...(expose ? { expose } : {}),
        ...(x402 ? { x402 } : {}),
        ...(metadata?.meta === undefined ? {} : { meta: metadata.meta }),
        ...(classified.adminOnly ? { adminOnly: true as const } : {}),
        kind: classified.kind,
        ...(output.value ? { output: output.value } : {}),
        returnType: returnType.value,
        visibility: metadata?.visibility === "internal" || classified.visibility === "internal" ? "internal" : "public",
    };
};

const discoverFromCall = (call: CallExpression, lazyFunctions: boolean, eventsFile: string): DiscoveredFunction | undefined => {
    const classified = classifyProcedureCall(call, lazyFunctions);

    if (!classified) {
        return undefined;
    }

    if (classified.channel) {
        return {
            args: {},
            channel: { kind: classified.channel, name: roomNameOf(call) },
            kind: classified.kind,
            returnType: "void",
            visibility: classified.visibility,
        };
    }

    if (classified.listener) {
        const event = listenerEventOf(call, eventsFile);
        const { payload, untraced } = listenerPayloadOf(call, event, eventsFile);

        return {
            args: { payload },
            kind: classified.kind,
            listener: untraced ? { event, untraced } : { event },
            returnType: "void",
            visibility: classified.visibility,
        };
    }

    // Builder terminal: pull args/return type from the chain; bare factory: from the call.
    const { receiver } = classified;

    if (receiver) {
        return discoverBuilderTerminal(call, receiver, classified, lazyFunctions);
    }

    // Lifecycle hooks (`onConnect`/`onDisconnect`) take a bare handler, not the
    // `{ args, handler }` literal — their args are framework-fixed (empty) and
    // their return is void, so skip the object-literal extraction.
    if (classified.lifecycle) {
        return {
            args: {},
            kind: classified.kind,
            lifecycle: classified.lifecycle,
            returnType: "void",
            ...(classified.lifecycle === "socket"
                ? { socket: { ...socketRouteOf(call), origin: `${call.getSourceFile().getFilePath()}@${String(call.getStart())}` } }
                : {}),
            visibility: classified.visibility,
        };
    }

    return {
        args: argsFromCall(call),
        kind: classified.kind,
        returnType: returnTypeFromCall(call),
        visibility: classified.visibility,
    };
};

/**
 * The JSDoc description of the statement that declares a registration, so the
 * spec can describe the function to a model. Read from the doc comment placed
 * above `export const name = query(...)`; tags are dropped. `export default`
 * carries no statement JSDoc, so it yields nothing.
 */
const descriptionOfStatement = (statement: VariableStatement | undefined): string | undefined => {
    const text = statement?.getJsDocs().at(-1)?.getDescription().trim();

    return text === "" ? undefined : text;
};

const documentDescriptionOf = (call: CallExpression): string | undefined =>
    descriptionOfStatement(call.getFirstAncestor((ancestor): ancestor is VariableStatement => Node.isVariableStatement(ancestor)));

/**
 * The JSDoc of the exported statement that names each export. A re-export such as
 * `export const query = bundle.query` is documented there, while the registration call
 * sits in an earlier declaration of the bundle, so the call's own comment is the wrong one.
 * Indexed once per file: a lookup per export would rescan every statement.
 */
const exportedDescriptionsOf = (source: SourceFile): ((exportName: string) => string | undefined) => {
    const statements = new Map<string, VariableStatement>();

    for (const statement of source.getVariableStatements()) {
        if (!statement.isExported()) {
            continue;
        }

        for (const declaration of statement.getDeclarations()) {
            if (!statements.has(declaration.getName())) {
                statements.set(declaration.getName(), statement);
            }
        }
    }

    return (exportName) => descriptionOfStatement(statements.get(exportName));
};

/** Build a {@link FunctionIR} entry from one classified registration call, or `undefined` when it isn't a Lunora registration. */
const functionIrFromCall = (
    call: CallExpression,
    exportName: string,
    relativePath: string,
    lazyFunctions: boolean,
    eventsFile: string,
    exportedDescription?: string,
): FunctionIR | undefined => {
    const discovered = discoverFromCall(call, lazyFunctions, eventsFile);

    if (!discovered) {
        return undefined;
    }

    const description = exportedDescription ?? documentDescriptionOf(call);

    return {
        args: discovered.args,
        ...(description ? { description } : {}),
        exportName,
        filePath: relativePath,
        kind: discovered.kind as FunctionIR["kind"],
        returnType: discovered.returnType,
        ...(discovered.output ? { output: discovered.output } : {}),
        ...(discovered.meta === undefined ? {} : { meta: discovered.meta }),
        visibility: discovered.visibility,
        ...(discovered.adminOnly ? { adminOnly: true as const } : {}),
        // Only a query is ever resumed, so only a query needs the mark. A handler passed by reference is a body the scan never sees.
        ...(discovered.kind === "query" && (procedureHandler(call) === undefined || mayReadIp(call)) ? { readsIp: true as const } : {}),
        ...(discovered.expose ? { expose: discovered.expose } : {}),
        ...(discovered.x402 ? { x402: discovered.x402 } : {}),
        ...(discovered.lifecycle ? { lifecycle: discovered.lifecycle } : {}),
        ...(discovered.listener ? { listener: discovered.listener } : {}),
        ...(discovered.channel ? { channel: discovered.channel } : {}),
        ...(discovered.socket ? { socket: discovered.socket } : {}),
    };
};

/**
 * Lift `export default <procedure>` into a `<module>.default` registration,
 * matching Convex.
 *
 * Only named exports used to be walked, so a module whose sole registration was
 * a default export did not merely lose that entry — the whole module was absent
 * from `api.ts`, and the caller's error read "Property '<module>' does not
 * exist", pointing at a file that was entirely correct.
 *
 * `export = x` is CJS and never a Lunora registration. Non-procedure defaults
 * (`export default cronJobs()`, a workflow registry) classify to `undefined`
 * and are skipped like any other non-registration call.
 */
const defaultExportFunctions = (
    source: SourceFile,
    relativePath: string,
    lazyFunctions: boolean,
    eventsFile: string,
): { call: CallExpression; entry: FunctionIR }[] => {
    const found: { call: CallExpression; entry: FunctionIR }[] = [];

    for (const assignment of source.getExportAssignments()) {
        if (assignment.isExportEquals()) {
            continue;
        }

        const call = resolveExpressionToCall(assignment.getExpression());
        const entry = call ? functionIrFromCall(call, "default", relativePath, lazyFunctions, eventsFile) : undefined;

        if (call && entry) {
            found.push({ call, entry });
        }
    }

    return found;
};

/**
 * Lift every Lunora registration in one source file into {@link FunctionIR}
 * entries, each under every name the module exports its binding under
 * ({@link exportNamesByLocalOf}): `export const x = …` as `x`,
 * `const run = query(…); export { run as start }` as `start`,
 * `export { run as default }` / `export default run` as `default`. Those are the
 * names the emitted `api.ts` and dispatch table read off the module namespace.
 * A name that is not an identifier (`export { run as "kebab-name" }`) cannot be
 * emitted that way and is left to `procedure_not_registered`.
 *
 * `listenerCalls` holds the `defineListener` calls this discovery pass already registered, each
 * with the factory calls ({@link factoryCallOf}) it was reached through. Two export names of one
 * call through the same factory call, or none, in one module or re-exported from another, are
 * one listener: only the first is wired to the event, so an emit schedules it once; the alias is
 * marked so it keeps the payload masking a listener's eager registry entry carries. Each call of
 * a factory builds a listener of its own, so each is wired.
 */
const discoverFileFunctions = (
    source: SourceFile,
    relativePath: string,
    lazyFunctions: boolean,
    eventsFile: string,
    listenerCalls: Map<CallExpression, Set<Node | undefined>>,
): FunctionIR[] => {
    const exportNames = exportNamesByLocalOf(source);
    const exportedDescriptionOf = exportedDescriptionsOf(source);
    // The call each room name was first registered by. Two export names of one call are aliases of
    // one room; two different calls under one name are a clash, which the emitters cannot represent.
    const roomCalls = new Map<string, CallExpression>();
    const rememberRoomCall = (entry: FunctionIR | undefined, call: CallExpression): void => {
        if (entry?.channel?.kind !== "room") {
            return;
        }

        const prior = roomCalls.get(entry.channel.name);

        if (prior !== undefined && prior !== call) {
            throw new LunoraError(
                "DUPLICATE_ROOM_NAME",
                `Duplicate room name "${entry.channel.name}" in ${relativePath}: two defineRoom calls share it. Room names must be unique.`,
            );
        }

        roomCalls.set(entry.channel.name, call);
    };
    const oneListenerPerCall = (entry: FunctionIR | undefined, call: CallExpression, factoryCall: Node | undefined): FunctionIR | undefined => {
        if (entry?.listener === undefined) {
            return entry;
        }

        const instances = listenerCalls.get(call) ?? new Set<Node | undefined>();

        if (instances.has(factoryCall)) {
            return { ...entry, listener: { ...entry.listener, alias: true } };
        }

        instances.add(factoryCall);
        listenerCalls.set(call, instances);

        return entry;
    };
    const found = source
        .getVariableStatements()
        .flatMap((statement) => statement.getDeclarations())
        .flatMap((declaration) =>
            exportCallsOfDeclaration(declaration, (localName) => exportNames.has(localName)).map(
                ([localName, call]) => [localName, call, factoryCallOf(declaration, localName, call)] as const,
            ),
        )
        .flatMap(([localName, call, factoryCall]) =>
            (exportNames.get(localName) ?? [])
                .filter((name) => isAddressableExportName(name))
                .flatMap((name) => {
                    const entry = oneListenerPerCall(
                        functionIrFromCall(call, name, relativePath, lazyFunctions, eventsFile, exportedDescriptionOf(name)),
                        call,
                        factoryCall,
                    );
                    rememberRoomCall(entry, call);

                    return entry ? [entry] : [];
                }),
        );
    const named = new Set(found.map((entry) => entry.exportName));

    // A component published to `node_modules` has no call to follow — read its functions off their type.
    for (const declaration of source.getVariableStatements().flatMap((statement) => statement.getDeclarations())) {
        for (const [localName, at] of exportPublishedBindingsOfDeclaration(declaration, (name) => exportNames.has(name))) {
            for (const name of (exportNames.get(localName) ?? []).filter((candidate) => isAddressableExportName(candidate) && !named.has(candidate))) {
                const entry = publishedFunctionIr(at, name, relativePath, exportedDescriptionOf(name));

                if (entry) {
                    found.push(entry);
                    named.add(name);
                }
            }
        }
    }

    // `export default <expression>`, including a local registration alias.
    for (const { call, entry } of defaultExportFunctions(source, relativePath, lazyFunctions, eventsFile)) {
        if (named.has(entry.exportName)) {
            continue;
        }

        rememberRoomCall(entry, call);

        // A default export's factory call is not traced, so any registration of its call is one it may alias.
        const known = listenerCalls.get(call);

        found.push(oneListenerPerCall(entry, call, known === undefined ? undefined : [...known][0]) ?? entry);
    }

    return found;
};

/**
 * Detect namespace collisions: two distinct file paths that sanitize to the
 * same identifier (e.g. `foo/bar.ts` and `foo-bar.ts` both → `foo_bar`).
 * Without this guard, emit silently produces duplicate `ApiTypes` keys and an
 * ambiguous dispatch table.
 *
 * Migrations are intentionally NOT considered here: the emitted `LUNORA_MIGRATIONS`
 * table keys on the migration `id` (uniqueness-checked separately during migration
 * discovery), not on the sanitized namespace, and `emitServer` aliases imports by
 * exact `filePath`. So a migration-only file that sanitizes to the same namespace
 * as a function file cannot collide — only function↔function pairs can.
 */

/**
 * Two `defineRoom`s under one name would share a whisper topic, and the generated
 * room map would keep whichever came last. Caught here, at build time, naming both.
 *
 * Two exports of one module under one name are an alias of a single registration
 * (`export const lobby = chat`), so they are not a clash here; the generated room
 * map checks that they are one object at load. Across modules the same name is a
 * clash, since a re-export is not visible to discovery.
 */
const assertUniqueRoomNames = (functions: ReadonlyArray<FunctionIR>): void => {
    const origins = new Map<string, { file: string; origin: string }>();

    for (const entry of functions) {
        if (entry.channel?.kind !== "room") {
            continue;
        }

        const prior = origins.get(entry.channel.name);

        if (prior !== undefined && prior.file !== entry.filePath) {
            throw new LunoraError(
                "DUPLICATE_ROOM_NAME",
                `Duplicate room name "${entry.channel.name}": defined in ${prior.origin} and ${entry.filePath}:${entry.exportName}. Room names must be unique across the project.`,
            );
        }

        if (prior === undefined) {
            origins.set(entry.channel.name, { file: entry.filePath, origin: `${entry.filePath}:${entry.exportName}` });
        }
    }
};

const assertNoNamespaceCollision = (functions: ReadonlyArray<FunctionIR>): void => {
    const namespaceOrigins = new Map<string, string>();

    for (const entry of functions) {
        const namespace = sanitizeNamespace(entry.filePath);
        const prior = namespaceOrigins.get(namespace);

        if (prior && prior !== entry.filePath) {
            throw Object.assign(
                new Error(
                    `Namespace collision: "${prior}" and "${entry.filePath}" both resolve to "${namespace}". Rename one of the files so the JS-identifier-sanitized names differ. (note: case-insensitive filesystems may also cause this — \`foo\` and \`FOO\` map to the same identifier)`,
                ),
                { code: "NAMESPACE_COLLISION", name: "LunoraError", paths: [prior, entry.filePath], status: 500 },
            );
        }

        namespaceOrigins.set(namespace, entry.filePath);
    }
};

/**
 * Scan all .ts files under `lunoraDir` (skipping `_generated/` and `schema.ts`)
 * for top-level `export const x = query/mutation/action({...})` registrations.
 */
const discoverFunctions = (project: Project, lunoraDirectory: string, options: { lazyFunctions?: boolean } = {}): FunctionIR[] => {
    const filePaths = listLunoraSourceFiles(lunoraDirectory);
    const functions: FunctionIR[] = [];
    const listenerCalls = new Map<CallExpression, Set<Node | undefined>>();

    // Sorted, so which module keeps a re-exported listener's event does not depend on the walk order.
    for (const filePath of filePaths.toSorted(compareCodeUnits)) {
        const source: SourceFile = project.getSourceFile(filePath) ?? project.addSourceFileAtPath(filePath);
        const relativePath = lunoraRelativePath(lunoraDirectory, filePath);

        functions.push(...discoverFileFunctions(source, relativePath, options.lazyFunctions === true, join(lunoraDirectory, "events.ts"), listenerCalls));
    }

    functions.sort((a, b) => compareCodeUnits(`${a.filePath}:${a.exportName}`, `${b.filePath}:${b.exportName}`));

    assertNoNamespaceCollision(functions);
    assertUniqueRoomNames(functions);

    return functions;
};

export default discoverFunctions;
