import type { Symbol as TsSymbol, Type } from "ts-morph";
import { Node, SyntaxKind, ts } from "ts-morph";

import { compareCodeUnits } from "./canonical-type-text";
import { annotationRendering, classifyType, isGloballyDeclared, mentionsBareName } from "./name-rendering";

/** JS identifier allowlist — mirrors `emit/shared.ts`'s `IDENTIFIER_RE`, gating raw splice of a property name. */
const IDENTIFIER_RE = /^[A-Za-z_$][\w$]*$/u;

/**
 * Render an expanded object-type property key for splicing into generated TS:
 * bare when it's a JS identifier, otherwise JSON-quoted (a valid TS member name).
 * Mirrors `emit/shared.ts`'s `renderPropertyKey` so this expansion path can't inject a
 * non-identifier property name (e.g. `"a; b"`) verbatim into `_generated/*`.
 */
const renderExpandedPropertyKey = (propertyName: string): string => (IDENTIFIER_RE.test(propertyName) ? propertyName : JSON.stringify(propertyName));

/** Composite child types of `type` (type arguments + union/intersection members) to recurse into. */
const childTypes = (type: Type): Type[] => {
    const children = [...type.getTypeArguments()];

    if (type.isUnion()) {
        children.push(...type.getUnionTypes());
    }

    if (type.isIntersection()) {
        children.push(...type.getIntersectionTypes());
    }

    return children;
};

/** Whether `type` is a mapped type (`Omit`, `Pick`, `Record`, any `{ [K in …]: … }`). */
// eslint-disable-next-line no-bitwise -- ObjectFlags is a bit set
const isMappedType = (type: Type): boolean => (type.getObjectFlags() & ts.ObjectFlags.Mapped) !== 0;

/** The arguments a reference to `type` is written with: its alias's when it has one, otherwise its own. */
const referenceArguments = (type: Type): Type[] => (type.getAliasSymbol() === undefined ? type.getTypeArguments() : type.getAliasTypeArguments());

/** The alias type arguments of `type` when its printed text names the alias, else none — see {@link referencesUnreachableLocalType}. */
const printedAliasArguments = (type: Type, node: Node): Type[] => {
    const name = type.getAliasSymbol()?.getName();
    const aliasArguments = type.getAliasTypeArguments();

    return name !== undefined && aliasArguments.length > 0 && mentionsBareName(type.getText(node), name) ? aliasArguments : [];
};

/**
 * An object type whose members we can faithfully reproduce structurally: a plain
 * object/interface with no call/construct signatures, no index signatures, and
 * no symbol-keyed members (none of those can be re-expressed as
 * `{ name: type; … }` without losing meaning — a symbol key's name is the
 * checker's internal `__@brand@12`, which would render as a STRING key).
 *
 * A mapped type with no properties is declined too: its keys were not literals
 * (`Record<\`k${string}\`, T>`, `Record<symbol, T>`), so `{}` would drop them.
 */
const isExpandableObject = (type: Type): boolean => {
    if (!type.isObject() || type.isArray() || type.isTuple()) {
        return false;
    }

    if (isMappedType(type) && type.getProperties().length === 0) {
        return false;
    }

    if (type.getCallSignatures().length > 0 || type.getConstructSignatures().length > 0) {
        return false;
    }

    return (
        type.getStringIndexType() === undefined &&
        type.getNumberIndexType() === undefined &&
        !type.getProperties().some((property) => property.getName().startsWith("__@"))
    );
};

/**
 * Whether any name inside `type` needs renaming before it can go into
 * `_generated/` — i.e. anything in it classifies as other than `verbatim`.
 *
 * Descends type arguments, union/intersection members, **and** object property
 * types — the last so an anonymous object that embeds an unreachable interface
 * (`{ post: PostDoc }`) isn't mistaken for safe.
 *
 * An alias instantiation's arguments are walked too, when the checker prints
 * the alias. It prints `Omit<Post, "body">` with the arguments as written, while
 * `getTypeArguments()` of the mapped type it resolves to is empty — so without
 * them a local `Post` inside `Omit`/`Pick`/`Partial`/`Record` reached
 * `_generated/` bare. An alias the checker INLINED (`Infer<v.object(…)>`'s
 * non-exported `ObjectShapeType`) prints no arguments, so walking them would
 * only send a self-contained structure to the expander. Only this walk needs
 * them: it judges the printed text, the encodability walk the resolved structure.
 */
const referencesUnreachableLocalType = (type: Type, node: Node, handlerFilePath: string, seen = new Set<Type>()): boolean => {
    if (seen.has(type)) {
        return false;
    }

    seen.add(type);

    if (classifyType(type, node, handlerFilePath).kind !== "verbatim") {
        return true;
    }

    if ([...childTypes(type), ...printedAliasArguments(type, node)].some((child) => referencesUnreachableLocalType(child, node, handlerFilePath, seen))) {
        return true;
    }

    if (!isExpandableObject(type)) {
        return false;
    }

    return type.getProperties().some((property) => {
        // The annotation first: it is the syntax the printer reuses, and the
        // resolved type below has already lost the alias by the time we see it.
        if (property.getDeclarations().some((declaration) => annotationRendering(declaration, node, handlerFilePath).kind !== "verbatim")) {
            return true;
        }

        return referencesUnreachableLocalType(property.getTypeAtLocation(node), node, handlerFilePath, seen);
    });
};

/**
 * Is `property` optional (`name?: …`)? Read from the symbol, not the declaration:
 * a mapped property keeps its source declaration, so `Required<{ id?: string }>`
 * still carries the `?` token there while `-?` has removed it from the symbol.
 */
const isOptionalProperty = (property: TsSymbol, propertyType: Type): boolean => {
    if (property.hasFlags(ts.SymbolFlags.Optional)) {
        return true;
    }

    return propertyType.isUnion() && propertyType.getUnionTypes().some((member) => member.isUndefined());
};

/** The checker's description of `type`'s elements when it is a tuple, else `undefined`. */
const tupleTarget = (type: Type): ts.TupleType | undefined => (type.isTuple() ? (type.getTargetType()?.compilerType as ts.TupleType | undefined) : undefined);

/**
 * `rendered` — the text of `type` — parenthesised unless it is a plain object or
 * a primitive, the only renderings nothing can split.
 *
 * Needed wherever the text lands next to an operator that binds tighter than
 * something inside it: an array suffix or an intersection member. Unparenthesised,
 * `A & B[]` reads as `A & (B[])`, `A & B | C` as `(A & B) | C`, and
 * `() => void & { meta: M }` as a function returning `void & { meta: M }` —
 * each a DIFFERENT type that still compiles, which is the worst kind of wrong.
 * An allowlist rather than a list of the operators that bind loosely, so a
 * rendering this function has not met (a `readonly T[]`, a conditional) is
 * grouped rather than trusted.
 *
 * A mutable tuple is bracketed, so nothing splits it. A `readonly` one is not:
 * `readonly [A][]` reads as `readonly ([A][])`, a readonly array of tuples.
 */
const groupedUnlessAtomic = (type: Type | undefined, rendered: string): string => {
    const atomic =
        type !== undefined &&
        (isExpandableObject(type) ||
            tupleTarget(type)?.readonly === false ||
            type.isString() ||
            type.isNumber() ||
            type.isBigInt() ||
            type.isBoolean() ||
            type.isLiteral() ||
            type.isBooleanLiteral() ||
            type.isEnumLiteral() ||
            type.isTemplateLiteral() ||
            type.isNull() ||
            type.isUndefined() ||
            type.isAny() ||
            type.isUnknown() ||
            type.isNever() ||
            type.isVoid());

    return atomic ? rendered : `(${rendered})`;
};

/** Ceiling for the encodability walk — see `containsUnencodableMember` for why it is not `MAX_EXPANSION_DEPTH`, and what it is still load-bearing for. */
const ENCODABILITY_WALK_LIMIT = 32;

/** Depth ceiling so a pathological nested type can't blow the stack — beyond it we bail to `unknown`. */
const MAX_EXPANSION_DEPTH = 8;

/** Shared type alias for the recursive expand callback passed to branch helpers. */
type ExpandFunction = (type: Type, node: Node, handlerFilePath: string, depth: number, seen: Set<Type>) => string | undefined;

/**
 * Expand an array type; returns `undefined` when the element can't be reproduced.
 * Receives `expand` as a parameter to avoid a forward-reference cycle.
 */
const expandArrayType = (type: Type, node: Node, handlerFilePath: string, depth: number, nextSeen: Set<Type>, expand: ExpandFunction): string | undefined => {
    const element = type.getArrayElementType();
    const rendered = element ? expand(element, node, handlerFilePath, depth, nextSeen) : undefined;

    if (rendered === undefined) {
        return undefined;
    }

    return `${groupedUnlessAtomic(element, rendered)}[]`;
};

/**
 * The label every element of `tuple` is declared with, or `undefined` when any
 * element has none. All or nothing: a tuple that mixes labelled and unlabelled
 * elements is an error before TypeScript 5.2, which a consumer may still run.
 * A label from a spread parameter list (`Parameters<fn>`) can be a binding
 * pattern, which is no label at all.
 */
const tupleLabels = (tuple: ts.TupleType): string[] | undefined => {
    const labels: string[] = [];

    for (const declaration of tuple.labeledElementDeclarations ?? []) {
        if (declaration === undefined || !ts.isIdentifier(declaration.name)) {
            return undefined;
        }

        labels.push(declaration.name.text);
    }

    return labels.length === tuple.elementFlags.length ? labels : undefined;
};

/** One tuple element, `rendered` being its element type's text: `T`, `name: T`, `T?`, `name?: T`, `...T[]` or `...name: T[]`. */
const tupleElementText = (flag: ts.ElementFlags, label: string | undefined, element: Type | undefined, rendered: string): string => {
    const prefix = label === undefined ? "" : `${label}: `;

    if (flag === ts.ElementFlags.Rest) {
        return `...${prefix}${groupedUnlessAtomic(element, rendered)}[]`;
    }

    if (flag === ts.ElementFlags.Optional) {
        return label === undefined ? `${groupedUnlessAtomic(element, rendered)}?` : `${label}?: ${rendered}`;
    }

    return `${prefix}${rendered}`;
};

/**
 * An optional element's type with the checker's "missing" marker removed — the
 * members a value in that slot can actually hold.
 *
 * Under `exactOptionalPropertyTypes` the checker types `[T?]`'s element as `T`
 * plus a dedicated undefined type it never prints, while `[(T | undefined)?]`
 * carries the ordinary `undefined`, which it does. Keeping the marker would write
 * `(T | undefined)?` and accept `[undefined]`, which the handler's type rejects.
 * Without the flag the two are one type and both forms mean the same, so the
 * member stays — as the checker prints it.
 */
const presentMembers = (element: Type, node: Node): Type[] => {
    if (!element.isUnion()) {
        return [element];
    }

    const undefinedType = node.getProject().getTypeChecker().compilerObject.getUndefinedType();

    const members = element.getUnionTypes();
    const present = members.filter((member) => !member.isUndefined() || member.compilerType === undefinedType);

    // Nothing removed: hand back the union itself, so it renders through the union branch like any other.
    return present.length === members.length ? [element] : present;
};

/**
 * Expand a tuple type element by element; returns `undefined` when any element
 * can't be reproduced. Receives `expand` as a parameter to avoid a
 * forward-reference cycle.
 *
 * Writes the tuple the way the checker prints one it can name: labels kept,
 * `readonly` kept, an optional element's `| undefined` kept only where the
 * checker prints it (see {@link presentMembers}). A rest element's
 * argument is its ELEMENT type (`Tag` for `...Tag[]`), so the array suffix is
 * added back here. A variadic element (`...T` over an unresolved type
 * parameter) has no concrete shape to write and declines.
 */
const expandTupleType = (type: Type, node: Node, handlerFilePath: string, depth: number, nextSeen: Set<Type>, expand: ExpandFunction): string | undefined => {
    const tuple = tupleTarget(type);

    if (tuple === undefined) {
        return undefined;
    }

    const labels = tupleLabels(tuple);
    const elements = type.getTypeArguments();
    const parts: string[] = [];

    for (const [index, flag] of tuple.elementFlags.entries()) {
        const element = elements[index];

        if (element === undefined || flag === ts.ElementFlags.Variadic) {
            return undefined;
        }

        const members = flag === ts.ElementFlags.Optional ? presentMembers(element, node) : [element];
        const rendered: string[] = [];

        for (const member of members) {
            const text = expand(member, node, handlerFilePath, depth + 1, nextSeen);

            if (text === undefined) {
                return undefined;
            }

            rendered.push(text);
        }

        parts.push(tupleElementText(flag, labels?.[index], members.length === 1 ? members[0] : undefined, rendered.join(" | ")));
    }

    return `${tuple.readonly ? "readonly " : ""}[${parts.join(", ")}]`;
};

/**
 * Expand a union type; returns `undefined` when any member can't be reproduced.
 * Receives `expand` as a parameter to avoid a forward-reference cycle.
 */
const expandUnionType = (type: Type, node: Node, handlerFilePath: string, depth: number, nextSeen: Set<Type>, expand: ExpandFunction): string | undefined => {
    const parts: string[] = [];

    for (const member of type.getUnionTypes()) {
        const rendered = expand(member, node, handlerFilePath, depth, nextSeen);

        if (rendered === undefined) {
            return undefined;
        }

        parts.push(rendered);
    }

    // Distinct checker members can render to one text (two local aliases of the
    // same shape), and `X | X` is just noise in the generated type.
    return [...new Set(parts)].join(" | ");
};

/**
 * Expand an intersection type; returns `undefined` when any member can't be reproduced.
 * Receives `expand` as a parameter to avoid a forward-reference cycle.
 *
 * Without this branch an intersection fell through to {@link expandObjectType},
 * whose `isObject()` guard an intersection does not satisfy — so it declined and
 * the caller erased the whole type to `unknown`. That is not an exotic shape: a
 * mapped type split into optional and required halves is how `v.object(...)`
 * infers, so every `Infer<v.object(…)>` that reached expansion landed on it
 * (issue #810).
 */
const expandIntersectionType = (
    type: Type,
    node: Node,
    handlerFilePath: string,
    depth: number,
    nextSeen: Set<Type>,
    expand: ExpandFunction,
): string | undefined => {
    const parts: string[] = [];

    for (const member of type.getIntersectionTypes()) {
        const rendered = expand(member, node, handlerFilePath, depth, nextSeen);

        if (rendered === undefined) {
            return undefined;
        }

        parts.push(groupedUnlessAtomic(member, rendered));
    }

    return parts.join(" & ");
};

/**
 * `type`'s properties in a stable order: declaration order for a mapped type,
 * the checker's order for everything else.
 *
 * A mapped type (`Omit`, `Pick`, any homomorphic mapping) lists its properties in
 * the order of its key union, which is the order one checker created the key
 * literals in. The first inference pass runs on a checker earlier discovery
 * stages already used and later passes on a fresh one, so that order differed
 * between pass 1 and pass 2 and the fixpoint never settled on the first pass.
 * A homomorphic mapping links each property back to the declaration it maps, so
 * declaration order reproduces the source type; a property with no declaration
 * goes last, by name. Other types keep the checker's order, which does not depend
 * on literal creation (an interface lists its own members, then each base's).
 */
const propertiesInStableOrder = (type: Type): TsSymbol[] => {
    if (!isMappedType(type)) {
        return type.getProperties();
    }

    return type
        .getProperties()
        .map((property) => {
            const declaration = property.getDeclarations()[0];

            return { declaration, file: declaration?.getSourceFile().getFilePath(), property };
        })
        .toSorted((left, right) => {
            if (left.declaration === undefined || right.declaration === undefined) {
                if (left.declaration !== undefined) {
                    return -1;
                }

                return right.declaration === undefined ? compareCodeUnits(left.property.getName(), right.property.getName()) : 1;
            }

            return compareCodeUnits(left.file ?? "", right.file ?? "") || left.declaration.getStart() - right.declaration.getStart();
        })
        .map(({ property }) => property);
};

/**
 * Expand an object type's properties; returns `undefined` when any property can't be reproduced.
 * Receives `expand` as a parameter to avoid a forward-reference cycle.
 */
const expandObjectType = (type: Type, node: Node, handlerFilePath: string, depth: number, nextSeen: Set<Type>, expand: ExpandFunction): string | undefined => {
    if (!isExpandableObject(type)) {
        return undefined;
    }

    const parts: string[] = [];

    for (const property of propertiesInStableOrder(type)) {
        const propertyType = property.getTypeAtLocation(node);
        const optional = isOptionalProperty(property, propertyType);
        // Optionality re-adds `| undefined` to the resolved type; drop it so the
        // emitted property reads `name?: T`, not `name?: T | undefined`.
        const valueMembers = optional && propertyType.isUnion() ? propertyType.getUnionTypes().filter((member) => !member.isUndefined()) : [propertyType];

        const rendered: string[] = [];

        for (const member of valueMembers) {
            const text = expand(member, node, handlerFilePath, depth + 1, nextSeen);

            if (text === undefined) {
                return undefined;
            }

            rendered.push(text);
        }

        parts.push(`${renderExpandedPropertyKey(property.getName())}${optional ? "?" : ""}: ${rendered.join(" | ")}`);
    }

    return parts.length > 0 ? `{ ${parts.join("; ")} }` : "{}";
};

/**
 * An enum-literal member prints as `Status.Done` — the enum's name, bare. What
 * actually crosses the wire is the member's VALUE, so that is both the honest
 * rendering and a nameable one. A member is a string or a number and nothing
 * else; anything else declines, so the caller keeps the `unknown` fallback.
 */
const expandEnumLiteralType = (type: Type): string | undefined => {
    const value = type.getLiteralValue();

    if (typeof value === "string") {
        return JSON.stringify(value);
    }

    return typeof value === "number" ? String(value) : undefined;
};

/** Whether `type` is the INSTANCE type of a user-land `class` declaration. */
const isClassInstance = (type: Type): boolean =>
    [type.getSymbol(), type.getAliasSymbol()]
        .flatMap((candidate) => candidate?.getDeclarations() ?? [])
        .some((declaration) => Node.isClassDeclaration(declaration) || Node.isClassExpression(declaration));

/**
 * Whether `type` reaches a value `encodeWire` refuses — a user-land class
 * instance or anything with a call signature — at any depth.
 *
 * {@link expandUnreachableType} declines a class instance outright, and the
 * reasoning there (a method or a `#private` field is absent from the serialized
 * value, so a `result.format(...)` typed off one is a runtime TypeError with no
 * compile error anywhere) applies just as much when the class is a MEMBER of the
 * type being named. Printing `import("./money").Envelope` publishes
 * `at.format()` to every caller for a value that cannot cross the wire at all —
 * `packages/wire/src/wire-codec.ts` throws on it at the send site.
 *
 * Keyed on the same script-mode test the global exemption uses, so the built-ins
 * that DO round-trip (`Date`, `URL`, `Map`, `Set`, the typed arrays) are not
 * caught by it — they are declared in `lib.*.d.ts` and are exactly the set
 * `encodeWire` supports.
 *
 * An index signature is deliberately NOT a refusal: a `Record`-shaped return
 * encodes fine, and declining one is the collapse-to-`unknown` this whole path
 * exists to avoid.
 */
const containsUnencodableMember = (type: Type, node: Node, depth: number, seen: Set<Type>, encodable: Set<Type> = new Set<Type>()): boolean => {
    // Already on the stack: a cycle proves nothing either way, and the frame
    // that put it there is still deciding. Answering "not unencodable" here is
    // correct — it defers, it doesn't clear.
    if (seen.has(type)) {
        return false;
    }

    // Memo of types already walked to completion and cleared. `seen` is
    // per-PATH (it has to be — it answers "is this type on the current stack?"),
    // so without this a shared subtype is re-walked once per path that reaches
    // it, which is exponential in paths rather than linear in types. A 10-level
    // type with 4 properties each took 1.7s; 12 levels with 6 did not finish.
    // That went unnoticed while the ceiling was 8, because the ceiling was
    // capping the blowup rather than the depth.
    //
    // Only NEGATIVE results are memoised, which makes this sound by
    // construction: the depth bail below returns `true`, so a cached `false`
    // can never be a ceiling-derived answer being reused at a shallower depth.
    // A `true` short-circuits its `.some()` immediately anyway, so caching it
    // would buy little.
    if (encodable.has(type)) {
        return false;
    }

    // Out of depth is a refusal. This is a "can it round-trip?" check, so an
    // unexamined subtree has to count against the type: answering "encodable"
    // cleared everything below the ceiling, and a class nested deeper than it
    // reached `api.ts` verbatim — publishing its methods to clients for a value
    // `encodeWire` then throws on.
    //
    // Deliberately NOT `MAX_EXPANSION_DEPTH`. That ceiling bounds how much TEXT
    // the expansion path emits, so 8 is generous there. Here it bounded a walk
    // that spends two units per nesting level — one for the property, one for
    // the `T | undefined` union or the array element — which put the real budget
    // at four. Refusing at that depth erased ordinary return types: a five-level
    // optional settings blob came back `unknown`, with no diagnostic, which is
    // the same silent failure this check exists to prevent.
    //
    // `seen` terminates ORDINARY recursion (`interface Root { kids: Root[] }`,
    // mutual references, recursive generics) because the checker hands back the
    // same `Type` object each time. It does NOT terminate a recursive
    // conditional or mapped type — `type Deep<D = []> = D["length"] extends 40
    // ? string : { n: Deep<[...D, 0]> }` instantiates a distinct `Type` per
    // level, so `seen` never matches and this ceiling is the only thing that
    // stops it. So this is not purely stack insurance: it still carries
    // correctness weight, and raising it further widens the window in which such
    // a type collapses to `unknown` rather than closing it.
    if (depth > ENCODABILITY_WALK_LIMIT) {
        return true;
    }

    const nextSeen = new Set(seen).add(type);

    // Type arguments and union/intersection members first, so a supported
    // container carrying an unsupported payload (`Map<string, Money>`, an array
    // of them) is still caught — the container encodes, its contents do not.
    if (childTypes(type).some((child) => containsUnencodableMember(child, node, depth + 1, nextSeen, encodable))) {
        return true;
    }

    const element = type.getArrayElementType();

    if (element !== undefined) {
        return containsUnencodableMember(element, node, depth + 1, nextSeen, encodable);
    }

    // A GLOBAL type is trusted and NOT descended into. The globals a return type
    // realistically names are the built-ins `encodeWire` supports (`Date`, `Map`,
    // `Set`, `URL`, the typed arrays), and every one of them carries prototype
    // methods — walking their members would report `Date` itself as unencodable
    // on the strength of `getTime()`. Same script-mode test as the bare-name
    // exemption uses, for the same reason.
    //
    // A mapped type is the exception: `lib` declares `Omit`/`Pick`/`Partial`, but
    // the members are the user's own, so `Omit<Money, "x">` still carries the
    // class's methods and has to be walked.
    if (isGloballyDeclared(type) && !isMappedType(type)) {
        encodable.add(type);

        return false;
    }

    // A function/callable is not a plain object, so `encodeWire` throws on it.
    if (type.getCallSignatures().length > 0 || type.getConstructSignatures().length > 0) {
        return true;
    }

    const isUserLandClass = [type.getSymbol(), type.getAliasSymbol()]
        .flatMap((candidate) => candidate?.getDeclarations() ?? [])
        .some((declaration) => Node.isClassDeclaration(declaration) || Node.isClassExpression(declaration));

    if (isUserLandClass) {
        return true;
    }

    // Members are walked only for the plain objects `isExpandableObject` admits —
    // not arrays, tuples (their elements are type arguments, walked above), or
    // anything carrying call or index signatures, so a prototype method never
    // reaches the callable test above.
    const unencodable =
        isExpandableObject(type) &&
        type.getProperties().some((property) => containsUnencodableMember(property.getTypeAtLocation(node), node, depth + 1, nextSeen, encodable));

    if (!unencodable) {
        encodable.add(type);
    }

    return unencodable;
};

/**
 * Render `name<…type arguments>`. Type arguments go back through `expand`, so one
 * unreachable argument still decides the outcome for the whole reference.
 */
const genericReferenceText = (
    name: string,
    type: Type,
    node: Node,
    handlerFilePath: string,
    depth: number,
    seen: Set<Type>,
    expand: ExpandFunction,
): string | undefined => {
    const rendered: string[] = [];

    for (const argument of referenceArguments(type)) {
        const text = expand(argument, node, handlerFilePath, depth + 1, seen);

        if (text === undefined) {
            return undefined;
        }

        rendered.push(text);
    }

    return `${name}${rendered.length > 0 ? `<${rendered.join(", ")}>` : ""}`;
};

/**
 * A GLOBAL generic (`Record`, `Map`, `ReadonlySet`, …) whose structure expansion
 * cannot reproduce, written as its own name over expanded arguments:
 * `Record<string, Post>` → `Record<string, { … }>`. The name resolves from
 * anywhere; only an argument could not, and each one goes back through `expand`.
 * `undefined` for anything else, so the caller keeps the `unknown` fallback.
 *
 * "Global" means declared in a script-mode file outside any module block. A
 * member of a global `declare namespace` or of an ambient `declare module "…"`
 * also lives in a script file, and its bare name resolves nowhere from
 * `_generated/`.
 */
const globalGenericText = (type: Type, node: Node, handlerFilePath: string, depth: number, seen: Set<Type>, expand: ExpandFunction): string | undefined => {
    const symbol = type.getAliasSymbol() ?? type.getSymbol();
    const declarations = symbol?.getDeclarations() ?? [];
    const declaredGlobally =
        declarations.length > 0 &&
        declarations.every(
            (declaration) =>
                declaration.getSourceFile().getSymbol() === undefined && declaration.getFirstAncestorByKind(SyntaxKind.ModuleDeclaration) === undefined,
        );

    if (symbol === undefined || !declaredGlobally || !IDENTIFIER_RE.test(symbol.getName()) || referenceArguments(type).length === 0) {
        return undefined;
    }

    return genericReferenceText(symbol.getName(), type, node, handlerFilePath, depth, seen, expand);
};

/** Whether `type` is an `enum` or one of its members — the one named type deliberately rendered by VALUE rather than by name. */
const isEnumDeclared = (type: Type): boolean =>
    [type.getSymbol(), type.getAliasSymbol()]
        .flatMap((candidate) => candidate?.getDeclarations() ?? [])
        .some((declaration) => Node.isEnumDeclaration(declaration) || Node.isEnumMember(declaration));

/**
 * Structurally expand a return type that references a non-exported local type,
 * so the generated `FunctionReference` carries the real shape (`PostDoc[]` →
 * `{ _id: Id<"posts">; … }[]`) instead of erasing to `unknown`. Reachable names
 * (`Id`, `Doc`, primitives, library types) are printed verbatim; anything we
 * can't faithfully reproduce — recursion, call/index signatures, exotic types —
 * returns `undefined` so the caller keeps the `unknown` fallback. The result is
 * thus never worse than today, only more precise.
 */
const expandUnreachableType = (type: Type, node: Node, handlerFilePath: string, depth: number, seen: Set<Type>): string | undefined => {
    if (depth > MAX_EXPANSION_DEPTH || seen.has(type)) {
        return undefined;
    }

    const rendering = classifyType(type, node, handlerFilePath);

    // Reachable types already print correctly by name — leave them verbatim. The
    // type's OWN rendering gates the walk rather than the other way round: it is
    // the cheap half, it is implied by the walk anyway, and checking it first
    // means a type that already needs renaming never pays for the recursion.
    if (rendering.kind === "verbatim" && !referencesUnreachableLocalType(type, node, handlerFilePath)) {
        return type.getText(node);
    }

    const nextSeen = new Set(seen).add(type);

    // A CLASS INSTANCE is not reproducible, and expanding it would be worse than
    // declining. Answered before every branch below — including the qualifier —
    // so no path can publish one. `encodeWire` refuses a class instance outright (`packages/wire/src/wire-codec.ts`
    // — only plain objects and the supported built-ins round-trip), so no such value
    // ever reaches a caller; and the structural expansion would describe one wrongly
    // in three directions at once: methods and getters live on the prototype and are
    // absent from the serialized value, `#private` fields are absent too, and
    // `private`/`protected` members would be published into the client-facing type.
    // A `result.format(...)` typed from a method is then a runtime TypeError with no
    // compile error anywhere. Declining keeps `unknown` — which is the contract this
    // function opens with, and the only answer that is never wrong.
    if (isClassInstance(type)) {
        return undefined;
    }

    // An `enum` is the one named type rendered by VALUE rather than by name. The
    // value is what crosses the wire, and the type is NOMINAL — a caller
    // comparing `result.status === "done"` does not typecheck against `Status`,
    // and a caller without the enum installed cannot name it at all. A single
    // member answers here; a whole enum falls through to the union branch, which
    // expands each member the same way.
    if (type.isEnumLiteral()) {
        return expandEnumLiteralType(type);
    }

    // Nameable, just not BARE-nameable — qualify it with the module the handler
    // imports it from. Ahead of the structural branches because an alias for an
    // array or a union (`type Ids = Id<"x">[]`, `type Status = A | B`) is a
    // reference the checker prints by name, and expanding it loses the alias for
    // no gain — or declines outright on a member it cannot reproduce. Nothing but
    // `discover-functions.test.ts`'s alias-of-array and alias-of-union cases
    // enforces that order.
    //
    // The qualifier keeps the alias intact — a paginated page of `Doc`s stays
    // that — and keeps a type expansion cannot reproduce at all (an index
    // signature, a call signature, a generic the checker left unresolved) off the
    // `unknown` fallback.
    if (rendering.kind === "qualify" && !isEnumDeclared(type)) {
        const { exportName, specifier } = rendering.qualified;
        const qualified = genericReferenceText(`import("${specifier}").${exportName}`, type, node, handlerFilePath, depth, nextSeen, expandUnreachableType);

        if (qualified !== undefined) {
            return qualified;
        }
    }

    if (type.isArray()) {
        return expandArrayType(type, node, handlerFilePath, depth, nextSeen, expandUnreachableType);
    }

    if (type.isTuple()) {
        return expandTupleType(type, node, handlerFilePath, depth, nextSeen, expandUnreachableType);
    }

    if (type.isUnion()) {
        return expandUnionType(type, node, handlerFilePath, depth, nextSeen, expandUnreachableType);
    }

    if (type.isIntersection()) {
        return expandIntersectionType(type, node, handlerFilePath, depth, nextSeen, expandUnreachableType);
    }

    // After the structural attempt, not before: `Omit<Post, "body">` reads better
    // as the shape it resolves to, and that is what a local `type View = Omit<…>`
    // already expands to. Only what expansion declines — an index signature
    // (`Record<string, Post>`), a method-bearing built-in (`Map<string, Post>`) —
    // keeps its global name.
    return (
        expandObjectType(type, node, handlerFilePath, depth, nextSeen, expandUnreachableType) ??
        globalGenericText(type, node, handlerFilePath, depth, nextSeen, expandUnreachableType)
    );
};

export { containsUnencodableMember, expandUnreachableType, referencesUnreachableLocalType };
