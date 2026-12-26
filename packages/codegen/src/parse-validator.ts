import { LunoraError } from "@lunora/errors";
import type { CallExpression, Expression, Identifier, ObjectLiteralExpression, Type } from "ts-morph";
import { Node, SyntaxKind, VariableDeclarationKind } from "ts-morph";

import { diagnosticAt } from "./diagnostics";
import { staticPropertyName } from "./discover/property-name";
import type { ColumnMetaIR, ValidatorIR } from "./ir";
import LITERAL_VALUE_RE from "./literal-value";

/** One side of a wrapped Standard Schema's declared `~standard.types`. */
interface StandardSchemaSide {
    /**
     * `undefined extends` the type: `Infer` makes such a key optional and the
     * parser accepts the field absent. Known even when `text` is not, because an
     * unrenderable type still decides optionality.
     */
    acceptsUndefined: boolean;
    /** The type as TS source valid inside `_generated/`; `undefined` when it cannot be rendered safely. */
    text: string | undefined;
}

/**
 * Resolves a `v.from(...)` argument expression to one side of the wrapped
 * Standard Schema's inferred type; `undefined` when the schema declares none.
 * `schemaType` stands in for the node's own type when the schema is only reachable
 * through it, such as an event definition's `payload`.
 */
type StandardTypeResolver = (node: Node, side: "input" | "output", schemaType?: Type) => StandardSchemaSide | undefined;

/**
 * Registered by the codegen run, because recovering the type needs the type
 * checker AND the same "is this renderable in a generated file?" guards the
 * handler-return path uses — both of which live in `discover/functions`. A
 * module-level hook rather than a threaded parameter keeps the recursive
 * parse functions' signatures unchanged, and importing it the other way would
 * make a cycle (`discover/functions` already imports this module).
 *
 * Unset (a bare parser, a test) simply means `v.from()` stays `unknown`, which
 * is the behaviour that predates the recovery.
 */
let standardTypeResolver: StandardTypeResolver | undefined;

const setStandardTypeResolver = (resolver: StandardTypeResolver | undefined): void => {
    standardTypeResolver = resolver;
};

const FIELD_NAME_RE = /^[A-Za-z_$][\w$]*$/u;

/**
 * Column-modifier methods that hang off a base `v.*` validator inside
 * `defineTable`. They unwrap to the base validator's IR with the constraint
 * recorded under `column`, rather than counting as their own validator kind.
 */
const COLUMN_MODIFIERS = new Set(["$defaultFn", "$onUpdateFn", "$type", "default", "defaultNow", "nullable", "renamedFrom", "serverDefault", "unique"]);

const applyColumnModifier = (base: ValidatorIR, modifier: string, call: CallExpression): ValidatorIR => {
    const column: ColumnMetaIR = { notNull: true, ...base.column };

    switch (modifier) {
        // `.serverDefault(fn)` joins the defaults: it stamps the column from the
        // request auth on every write and returns `TInsert | undefined`, so the
        // field is optional on insert for the same reason as the others. It is
        // also the documented way to make a field non-client-controllable, so
        // refusing to parse it took a security control down with the build.
        case "$defaultFn":
        case "default":
        case "defaultNow":
        case "serverDefault": {
            column.hasDefault = true;

            break;
        }
        case "$onUpdateFn": {
            column.hasOnUpdate = true;

            break;
        }
        case "$type": {
            // Type-only override, deliberately a no-op here: the runtime parser is
            // unchanged, so the base kind is what a stored value is guaranteed to
            // be, and emitting the caller's `T` would mean rendering an arbitrary
            // (possibly module-local) user type into `_generated/`.
            break;
        }
        case "nullable": {
            column.notNull = false;

            break;
        }
        case "renamedFrom": {
            const [source] = call.getArguments();

            // A literal only: a computed name would make codegen guess which column to rename, and a wrong
            // guess is a dropped column.
            if (source === undefined || !Node.isStringLiteral(source)) {
                throw diagnosticAt(
                    source ?? call,
                    "`.renamedFrom()` takes the previous column name as a string literal; codegen cannot evaluate a variable or an expression here.",
                );
            }

            column.renamedFrom = source.getLiteralText();

            break;
        }
        case "unique": {
            column.unique = true;

            break;
        }
        default: {
            // The caller only routes known modifiers here; ignore anything else.
            break;
        }
    }

    return { ...base, column };
};

/**
 * Scalar `v.*` kinds that map to a bare `{ kind }` IR with no further parsing.
 * `geoPoint` is arg-less like the scalars (it renders to a fixed `{ lat, lng }`
 * object type in `emit/shared.ts`), so it rides this fast path too.
 */
const SCALAR_KINDS = new Set(["any", "bigint", "boolean", "bytes", "date", "geoPoint", "null", "number", "string", "timestamp"]);

/**
 * Modifiers that carry a RUNTIME PREDICATE: `.check(...)` spelled out, and every
 * named refinement `@lunora/values` puts on the column surfaces —
 * `v.string().max(200)`, `v.number().int()`, `v.string().email()`, and the rest of
 * `StringColumnValidator` / `NumberColumnValidator` / `ArrayColumnValidator`.
 *
 * Each is a `self.check(...)` at runtime (see `v.ts`), so it refines the value
 * without changing the validator's kind, and each records `hasRefinement` for the
 * same reason: the predicate is a closure the IR cannot represent, so the AOT
 * compiler must decline the node rather than emit a fast path that accepts a
 * 10,000-character string the interpreted parser rejects.
 *
 * Absent from this set the named ones reached {@link parseBuilderMember} as if
 * `.max` were a validator factory, and codegen ABORTED with `Unsupported
 * validator kind: max` — on a schema column as readily as on an `.input()` arg,
 * so a published, publicly-typed API made the whole app ungeneratable.
 *
 * Kept in sync with `packages/values/src/v.ts` by a test that reads the three
 * interfaces and asserts set equality in both directions — the failure mode of
 * drift here is that hard abort, not a degraded type.
 */
const REFINEMENT_MODIFIERS = new Set(["check", "email", "int", "length", "max", "min", "pattern", "positive", "url"]);

/**
 * Modifiers that are pure ANNOTATION: they attach metadata (a JSON Schema
 * fragment) and leave both the kind and the accepted values alone, so the IR
 * passes through untouched and the AOT compiler may still compile the node.
 */
const METADATA_MODIFIERS = new Set(["meta"]);

/**
 * Modifiers that change only how a value is PARSED at runtime, never the
 * inferred type or the set of accepted values — so the IR passes through
 * untouched, exactly like a metadata modifier, and the AOT compiler may still
 * compile the node.
 *
 * `.strip()` marks an object as narrowing on purpose, which only has an effect
 * under `.output()` (where undeclared keys are otherwise an error). Args
 * validation — the only thing the AOT compiler emits — is unaffected either way,
 * so there is nothing here for it to model.
 *
 * Kept separate from {@link METADATA_MODIFIERS} rather than folded in: that set
 * is defined as attaching a JSON Schema fragment, and `.strip()` attaches
 * nothing. Same handling, different reason — and the reason is what the next
 * person needs.
 */
const PARSE_BEHAVIOR_MODIFIERS = new Set(["strip"]);

/**
 * Identifiers currently being followed to their declaration, so a self- or
 * mutually-referential `const` (`const a = b; const b = a;`) terminates instead
 * of recursing forever. Parsing is synchronous and single-threaded, so one
 * module-level set is enough; every entry is removed in a `finally`.
 */
const resolvingAliases = new Set<Identifier>();

/**
 * Object literals currently being merged into a shape through a spread, so a
 * cycle terminates with a diagnostic instead of a stack overflow. Same
 * single-threaded, `finally`-cleared discipline as {@link resolvingAliases}.
 */
const spreadingShapes = new Set<ObjectLiteralExpression>();

/** The object literals {@link resolveObjectLiteral} found during a {@link parseValidatorReadingShapes} call. */
let shapesRead: Set<ObjectLiteralExpression> | undefined;

/**
 * Follow a bare identifier to the validator expression its `const` holds.
 *
 * A validator written once and reused — `const vDocumentDoc = v.object({…})`,
 * then `.output(v.union(vDocumentDoc, v.null()))` — used to reach the parser as
 * an `Identifier`, which is not a `CallExpression`, so it fell through to the
 * `{ kind: "any" }` catch-all and rendered `unknown` in the generated api. That
 * left consumers narrowing `unknown` to `{}` and erroring on every property
 * access, and pushed authors toward inlining a 20-field object literal at every
 * call site rather than keeping one source of truth for a table's public shape.
 *
 * Resolved through the SYMBOL (with `getAliasedSymbol` for an import) rather
 * than `getDefinitionNodes`, so a validator imported from a sibling module
 * resolves the same as a local one — go-to-definition would stop at the
 * `ImportSpecifier`.
 *
 * Applies to every validator position, not just `.output()`: `.input()` shapes,
 * table columns, and nested `v.array(vRow)` / `v.optional(vRow)` arguments all
 * route through {@link parseValidator}, and all degraded the same way.
 */
const resolveValidatorAlias = (identifier: Identifier): Expression | undefined => {
    const symbol = identifier.getSymbol();
    let declaration = (symbol?.getAliasedSymbol() ?? symbol)?.getValueDeclaration();

    // A shorthand property (`{ bounded }`) is its own initializer, so the
    // identifier reaching here IS the property name — and its symbol is the
    // PROPERTY, whose declaration is the shorthand assignment rather than the
    // const it stands for. Resolution stopped there and the field degraded to
    // `unknown` in the public api surface, while the longhand `{ bounded: bounded }`
    // spelling of the same thing resolved fine. Silent, and the wrong way round:
    // `object-shorthand` autofixes the working spelling into the broken one.
    // `getValueSymbol` is the checker's answer to "what does this shorthand
    // stand for"; the aliased hop after it covers an imported validator.
    if (declaration !== undefined && Node.isShorthandPropertyAssignment(declaration)) {
        const valueSymbol = declaration.getValueSymbol();

        declaration = (valueSymbol?.getAliasedSymbol() ?? valueSymbol)?.getValueDeclaration();
    }

    if (declaration === undefined || !Node.isVariableDeclaration(declaration)) {
        return undefined;
    }

    return declaration.getInitializer();
};

/**
 * Whether an expression reached through {@link resolveValidatorAlias} is held by
 * a `const`. The resolver hands back a declaration's initializer, so its parent
 * is that declaration; anything that is not a variable declaration at all (a
 * property assignment, say) is not a rebindable binding and passes.
 */
const isConstBinding = (initializer: Expression): boolean => {
    const declaration = initializer.getParent();

    return !Node.isVariableDeclaration(declaration) || declaration.getVariableStatement()?.getDeclarationKind() === VariableDeclarationKind.Const;
};

/**
 * The object literal an expression stands for: the literal itself, the one a
 * `const` holds (local or imported, via {@link resolveValidatorAlias}), or
 * `undefined` when it cannot be read statically.
 *
 * Sharing an argument record between two procedures — `const sharedArgs = {…}`,
 * then `.input({ ...sharedArgs, extra })` — is the most ordinary thing there is,
 * and the fields behind the spread used to vanish from the generated types with
 * no diagnostic. Callers that cannot resolve one must say so rather than emit a
 * shape that disagrees with the validator the runtime enforces.
 *
 * A property access (`sharedSchema.args`) resolves through the checker to the
 * property's own initializer, so a record reached off an object resolves like
 * one held in a `const`. Values assembled at RUNTIME — `defineListArgs(...).args`,
 * which `lunora introspect` generates — have no literal to find and correctly
 * come back `undefined`.
 */
const resolveObjectLiteral = (expression: Expression): ObjectLiteralExpression | undefined => {
    if (Node.isParenthesizedExpression(expression) || Node.isAsExpression(expression) || Node.isSatisfiesExpression(expression)) {
        return resolveObjectLiteral(expression.getExpression());
    }

    if (Node.isObjectLiteralExpression(expression)) {
        shapesRead?.add(expression);

        return expression;
    }

    if (Node.isPropertyAccessExpression(expression)) {
        const declaration = expression.getSymbol()?.getValueDeclaration();
        const initializer = declaration !== undefined && Node.isPropertyAssignment(declaration) ? declaration.getInitializer() : undefined;

        return initializer === undefined ? undefined : resolveObjectLiteral(initializer);
    }

    if (!Node.isIdentifier(expression) || resolvingAliases.has(expression)) {
        return undefined;
    }

    const target = resolveValidatorAlias(expression);

    // `const` only. A `let`/`var` holding an args record can be reassigned
    // between its initializer and the `.input(…)` that names it, and the shape
    // emitted from the initializer would then be a type the runtime validator
    // disagrees with — the exact mismatch this resolution exists to remove.
    if (target === undefined || !isConstBinding(target)) {
        return undefined;
    }

    resolvingAliases.add(expression);

    try {
        return resolveObjectLiteral(target);
    } finally {
        resolvingAliases.delete(expression);
    }
};

/**
 * The conventional local name of the validator factory namespace.
 *
 * Matched by name rather than by resolving the import, deliberately: a project
 * that aliases it (`import { v as val }`) simply does not get alias resolution
 * and keeps the previous `unknown` rendering — a smaller, safer failure than
 * mis-classifying an arbitrary call as a validator and throwing on it.
 */
const VALIDATOR_NAMESPACE = "v";

/**
 * Whether `expression` is shaped like a validator: a `v.*(…)` chain, or another
 * identifier that {@link parseValidator} will resolve in turn (`const b = a;`).
 *
 * This is the gate that lets a const reference be followed WITHOUT a catch. A
 * const holding something unrelated — `const merged = lodash.merge(a, b)` used
 * where a validator was expected — is left to the `{ kind: "any" }` fallback,
 * exactly as before alias resolution existed.
 */
const rootsAtValidatorFactory = (expression: Expression): boolean => {
    if (Node.isIdentifier(expression)) {
        return true;
    }

    let node: Node = expression;

    while (Node.isCallExpression(node)) {
        const callee = node.getExpression();

        if (!Node.isPropertyAccessExpression(callee)) {
            return false;
        }

        node = callee.getExpression();
    }

    return Node.isIdentifier(node) && node.getText() === VALIDATOR_NAMESPACE;
};

/**
 * Convert a v.* call expression (or any other expression) into a {@link ValidatorIR}.
 * Used by both schema discovery and function-args discovery so the rendered
 * TS types are identical regardless of where a validator appears.
 */
const parseValidator = (expression: Expression): ValidatorIR => {
    if (Node.isIdentifier(expression) && !resolvingAliases.has(expression)) {
        const target = resolveValidatorAlias(expression);

        // Gated on the target LOOKING like a validator rather than wrapped in a
        // try/catch. A catch around the recursive parse would also swallow
        // `Unsupported validator kind` raised by a typo INSIDE a hoisted
        // validator — so `const vRow = v.object({ x: v.strng() })` would quietly
        // render `unknown` while the identical expression written inline aborted
        // the run. Two forms that are supposed to be interchangeable must not
        // diverge on the error path, so the check happens before the parse and
        // anything that gets past it throws exactly as the inline form does.
        // `const` only, as for an args record: a `let` reassigned after its initializer holds
        // another validator, and the initializer's would be compiled in place of the one in use.
        if (target !== undefined && isConstBinding(target) && rootsAtValidatorFactory(target)) {
            resolvingAliases.add(expression);

            try {
                return parseValidator(target);
            } finally {
                resolvingAliases.delete(expression);
            }
        }

        // A `let` or `var` holding a validator is left unread, and masked: what it holds when the
        // procedure runs may be a `v.sensitive` codegen cannot see.
        // Its type is the binding's declared one, which every validator it may hold satisfies, so a
        // typed call still has to pass a field the live validator requires.
        if (target !== undefined && rootsAtValidatorFactory(target)) {
            const declared = expression.getSymbol()?.getValueDeclaration()?.getType();
            // eslint-disable-next-line @typescript-eslint/no-use-before-define -- parseFrom is defined with the builder parsers below
            const typed = declared === undefined ? undefined : parseFrom(expression, declared);

            return { ...(typed?.tsType === undefined ? { kind: "any" } : typed), sensitive: true, sourceText: expression.getText() };
        }
    }

    if (Node.isCallExpression(expression)) {
        // parseValidatorCall <-> parseValidator/parseObjectShape are mutually
        // recursive, so one forward reference is unavoidable here. Arrow consts
        // are all defined before any is called, so this is safe at runtime.
        // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutual recursion between validator parsers
        return parseValidatorCall(expression);
    }

    return { kind: "any", sourceText: expression.getText() };
};

/**
 * The fields `{ ...sharedArgs }` or `v.object(sharedFields)` names, or `{}` when
 * they cannot be read.
 *
 * Unreadable is deliberately NOT fatal. `defineSchema({ ...authTables(options) })`
 * is the documented way to consume `@lunora/auth`, and the record it spreads is
 * built at runtime from the better-auth plugin list — there is no inline form to
 * fall back to, so aborting would leave that path unable to generate at all.
 * What the shape loses is reported instead, by the pass that knows which
 * procedure the shape belongs to (`discover/unreadable-arguments.ts`).
 *
 * `spreadingShapes` catches a cycle (`const a = { ...b }; const b = { ...a }`):
 * the alias guard is released before the shape is parsed, so without it the two
 * literals recurse into each other until the stack gives out.
 */
const parseResolvedShape = (expression: Expression): Record<string, ValidatorIR> => {
    const spread = resolveObjectLiteral(expression);

    if (spread === undefined || spreadingShapes.has(spread)) {
        return {};
    }

    spreadingShapes.add(spread);

    try {
        // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutual recursion: a spread's shape is parsed by the same parser that found it
        return parseObjectShape(spread);
    } finally {
        spreadingShapes.delete(spread);
    }
};

/**
 * Whether `parseResolvedShape` read every member of the shape `expression` names.
 * It reads `{}` for a shape it could not resolve, which is indistinguishable from
 * a real empty shape; a consumer that must not mistake one for the other (the
 * deploy-time stored-row check) reads this instead.
 */
const isCompleteShape = (expression: Expression, visiting: Set<ObjectLiteralExpression> = new Set()): boolean => {
    const literal = resolveObjectLiteral(expression);

    if (literal === undefined || visiting.has(literal)) {
        return false;
    }

    visiting.add(literal);

    try {
        return literal
            .getProperties()
            .every((property) =>
                Node.isSpreadAssignment(property)
                    ? isCompleteShape(property.getExpression(), visiting)
                    : Node.isPropertyAssignment(property) || Node.isShorthandPropertyAssignment(property),
            );
    } finally {
        visiting.delete(literal);
    }
};

const parseObjectValidator = (argument: Node | undefined): ValidatorIR => {
    if (argument === undefined || !Node.isExpression(argument)) {
        return { kind: "object", shape: {}, unresolvedShape: true };
    }

    const shape = parseResolvedShape(argument);

    return isCompleteShape(argument) ? { kind: "object", shape } : { kind: "object", shape, unresolvedShape: true };
};

const unresolvableKey = (nameNode: Node): never => {
    throw diagnosticAt(nameNode, `computed property name ${nameNode.getText()} must be a string literal — codegen resolves object keys statically.`);
};

const parseObjectShape = (object: ObjectLiteralExpression): Record<string, ValidatorIR> => {
    const out: Record<string, ValidatorIR> = {};

    for (const property of object.getProperties()) {
        // Merged in source order, so spread semantics hold: a key written after
        // the spread wins, one written before it loses.
        if (Node.isSpreadAssignment(property)) {
            Object.assign(out, parseResolvedShape(property.getExpression()));

            continue;
        }

        // A shorthand property (`{ status }`, where `status` is a validator held
        // in a const) is its own initializer. Treating it as "not a property
        // assignment" dropped the field from the shape with no error anywhere —
        // the column vanished from `Doc_*`, and an index over it only surfaced
        // as a confusing `index_references_unknown_field` advisory. Every caller
        // of this parser (table shapes, `.input()` args, http routes, mutators)
        // was affected, and `object-shorthand` autofixes plain assignments into
        // this form, so the loss could arrive from a lint run.
        const shorthand = Node.isShorthandPropertyAssignment(property);

        if (!shorthand && !Node.isPropertyAssignment(property)) {
            continue;
        }

        const initializer = shorthand ? property.getNameNode() : property.getInitializer();

        if (!initializer) {
            continue;
        }

        // A literal computed name (`["id"]`) resolves to its key. Any other one
        // aborts the run: the key still exists at runtime, so dropping it from the
        // IR would let the compiled args validator commit records the interpreted
        // parser rejects (the soundness contract in `@lunora/values`
        // `validator-map.ts`), or silently drop a table column from `Doc_*`.
        const nameNode = property.getNameNode();
        const fieldName = staticPropertyName(nameNode) ?? unresolvableKey(nameNode);

        if (!FIELD_NAME_RE.test(fieldName)) {
            throw new LunoraError("INTERNAL", `@lunora/codegen: field name is not a valid JS identifier: ${JSON.stringify(fieldName)}`);
        }

        out[fieldName] = parseValidator(initializer);
    }

    return out;
};

/** Parse an argument node as a nested validator, or fall back when it isn't an expression. */
const parseArgument = (argument: Node | undefined, fallback: ValidatorIR): ValidatorIR =>
    argument && Node.isExpression(argument) ? parseValidator(argument) : fallback;

/**
 * True when the IR tree rooted at `validator` holds a `v.sensitive(...)` marker
 * anywhere. Mirrors `containsSensitive` in `@lunora/values` on the build-time side:
 * an argument with a secret inside it is treated as a secret as a whole.
 */
const validatorContainsSensitive = (validator: ValidatorIR): boolean => {
    if (validator.sensitive === true) {
        return true;
    }

    const children = [validator.inner, validator.keyType, validator.valueType, ...(validator.members ?? []), ...Object.values(validator.shape ?? {})];

    return children.some((child) => child !== undefined && validatorContainsSensitive(child));
};

/**
 * True when the IR tree rooted at `validator` holds a `v.object(...)` whose field map could not be read, so the type
 * generated for it says `unknown` where the runtime enforces a shape.
 */
const holdsUnresolvedShape = (validator: ValidatorIR): boolean => {
    if (validator.unresolvedShape === true) {
        return true;
    }

    const children = [validator.inner, validator.keyType, validator.valueType, ...(validator.members ?? []), ...Object.values(validator.shape ?? {})];

    return children.some((child) => child !== undefined && holdsUnresolvedShape(child));
};

const LEADING_DIGIT = /^\d/u;

/**
 * Render a `v.literal(...)` argument as the IR's `literalValue` source text.
 *
 * String and no-substitution template literals are normalized to canonical JSON
 * (`JSON.stringify` of the runtime value) so escapes, backticks, and single
 * quotes survive as a valid, safely-emittable double-quoted literal — splicing
 * the raw source text instead would carry an unescaped backtick/quote or a stray
 * backslash that fails `LITERAL_VALUE_RE` and aborts the whole codegen run with a
 * spurious INTERNAL error.
 *
 * A numeric spelling `LITERAL_VALUE_RE` already accepts (`1.50`, `5n`) keeps its text,
 * so the schema-drift baseline does not see a change. The rest (`1_000`, `1e3`,
 * `0xff`, `-0x1fn`) is rendered from its VALUE to plain decimal text (`1000`,
 * `255`, `-31n`). `true`/`false`/`null` and any non-literal expression keep their
 * text; the latter is rejected downstream by `LITERAL_VALUE_RE` where a TS type
 * is emitted, and stays as-is where the IR never becomes one (REST bodies).
 */
const renderLiteralSource = (node: Node | undefined): string => {
    if (node === undefined) {
        return "undefined";
    }

    if (Node.isStringLiteral(node) || Node.isNoSubstitutionTemplateLiteral(node)) {
        return JSON.stringify(node.getLiteralValue());
    }

    if (Node.isNumericLiteral(node) || Node.isBigIntLiteral(node)) {
        const text = node.getText();

        // A spelling the allowlist already accepts stays as written, so `1.50` is not rewritten
        // in the committed schema snapshot.
        if (LITERAL_VALUE_RE.test(text)) {
            return text;
        }

        // Separators, exponents and hex/octal/binary are rendered from the value; `BigInt` parses every base prefix.
        return Node.isNumericLiteral(node) ? String(node.getLiteralValue()) : `${BigInt(text.slice(0, -1).replaceAll("_", "")).toString()}n`;
    }

    if (Node.isPrefixUnaryExpression(node) && node.getOperatorToken() === SyntaxKind.MinusToken) {
        const operand = renderLiteralSource(node.getOperand());

        // `-true` / `-FOO` are not literals: keep the source text so the allowlist rejects them.
        return LEADING_DIGIT.test(operand) ? `-${operand}` : node.getText();
    }

    return node.getText();
};

/**
 * `v.from(externalSchema)` — recover the wrapped schema's inferred type through
 * the registered resolver (`~standard.types.output`, the same property the
 * runtime's `InferStandardOutput` reads).
 *
 * Without this, every argument behind a `v.from()` typed as `unknown` in the
 * generated api, which broke `ctx.run*` calls, made handler args implicitly
 * `any` under `noImplicitAny`, and gave generated clients untyped arguments.
 * Falls back to a bare `from` node when unrecoverable, so
 * the emitted type is `unknown` exactly as before.
 */
const parseFrom = (schemaArgument: Node | undefined, schemaType?: Type): ValidatorIR => {
    if (!schemaArgument || !standardTypeResolver) {
        return { kind: "from" };
    }

    const output = standardTypeResolver(schemaArgument, "output", schemaType);
    const input = standardTypeResolver(schemaArgument, "input", schemaType);
    const node: ValidatorIR = {
        ...(output?.acceptsUndefined ? { acceptsUndefined: true } : {}),
        ...(input?.acceptsUndefined ? { inputAcceptsUndefined: true } : {}),
        kind: "from",
    };

    // Each side falls back to `unknown` on its own: a transform's output says nothing about what it accepts.
    const outputText = output?.text ?? "unknown";
    const inputText = input?.text ?? "unknown";

    return {
        ...node,
        ...(outputText === "unknown" ? {} : { tsType: outputText }),
        ...(inputText === outputText ? {} : { inputTsType: inputText }),
    };
};

/**
 * Parse as {@link parseValidator} does, and collect every object literal a shape was read from, so a
 * caller can check that no code replaces a member of one after it is written.
 */
const parseValidatorReadingShapes = (expression: Expression): { shapes: ReadonlySet<ObjectLiteralExpression>; validator: ValidatorIR } => {
    const outer = shapesRead;
    const shapes = new Set<ObjectLiteralExpression>();

    shapesRead = shapes;

    try {
        return { shapes, validator: parseValidator(expression) };
    } finally {
        shapesRead = outer;
    }
};

/**
 * Parse a single `v.NAME(...)` builder call, dispatching on the member name.
 * `call` anchors a `diagnosticAt` when a member requires a static argument it
 * did not get (e.g. `v.id(...)`'s table-name literal) — it is the whole call
 * expression, used as a fallback pinpoint when the offending argument itself
 * is absent.
 */
const parseBuilderMember = (member: string, args: ReadonlyArray<Node>, call: CallExpression): ValidatorIR => {
    if (SCALAR_KINDS.has(member)) {
        return { kind: member };
    }

    const [first, second] = args;

    switch (member) {
        case "array": {
            return { inner: parseArgument(first, { kind: "any" }), kind: "array" };
        }

        case "from": {
            return parseFrom(first);
        }

        case "id": {
            // The table name feeds straight into the generated `Id<"...">` type
            // (see `emit/shared.ts`), so codegen must resolve it statically — a
            // non-literal (or missing) argument must fail loudly rather than
            // degrade to a placeholder that still compiles.
            if (!first || !Node.isStringLiteral(first)) {
                throw diagnosticAt(
                    first ?? call,
                    `v.id(...) target table must be a string literal — codegen resolves foreign-key targets statically. Got ${first ? first.getText() : "no argument"}.`,
                );
            }

            return { kind: "id", tableName: first.getLiteralText() };
        }

        case "literal": {
            return {
                kind: "literal",
                // Canonical source text — strings/templates are re-encoded via
                // JSON.stringify and numbers/bigints are rendered from their value
                // (see renderLiteralSource).
                literalValue: renderLiteralSource(first),
            };
        }

        case "object": {
            return parseObjectValidator(first);
        }

        case "optional": {
            return { inner: parseArgument(first, { kind: "any" }), kind: "optional" };
        }

        case "record": {
            return {
                keyType: parseArgument(first, { kind: "string" }),
                kind: "record",
                valueType: parseArgument(second, { kind: "any" }),
            };
        }

        case "sensitive": {
            // The inner kind is kept, so the compiled parser, the arg types and the
            // schema are the wrapped validator's; the marker only rides along.
            return { ...parseArgument(first, { kind: "any" }), sensitive: true };
        }

        case "storage": {
            return first && Node.isStringLiteral(first) ? { bucket: first.getLiteralText(), kind: "storage" } : { kind: "storage" };
        }

        case "union": {
            return {
                kind: "union",
                members: args.filter((argument): argument is Expression => Node.isExpression(argument)).map((argument) => parseValidator(argument)),
            };
        }

        default: {
            // Loud failure — silently emitting `unknown` masks codegen bugs.
            // `emit/shared.ts` keeps a fallback case for safety, but this parser
            // must call out validator kinds it does not recognise.
            throw new LunoraError("INTERNAL", `Unsupported validator kind: ${member}`);
        }
    }
};

/**
 * The single numeric literal a modifier was called with, or `undefined` for
 * anything else — no argument, several, or an expression whose value this pass
 * cannot know (`v.string().max(LIMIT)`). Underscore separators are stripped, so
 * `max(100_000)` reads as 100000.
 */
const numericLiteralArgument = (args: ReadonlyArray<Node>): number | undefined => {
    const [only] = args;

    if (args.length !== 1 || only === undefined || !Node.isNumericLiteral(only)) {
        return undefined;
    }

    const value = Number(only.getText().replaceAll("_", ""));

    return Number.isSafeInteger(value) && value >= 0 ? value : undefined;
};

const parseValidatorCall = (call: CallExpression): ValidatorIR => {
    const callee = call.getExpression();

    if (!Node.isPropertyAccessExpression(callee)) {
        return { kind: "any", sourceText: call.getText() };
    }

    const member = callee.getName();
    const args = call.getArguments();

    // Every modifier unwraps to its receiver's IR; the three sets differ only in
    // what they then record. Partitioned by EFFECT so adding a modifier means
    // choosing which list it belongs in — a single `member === …` comparison
    // standing in for one of the sets is how the next addition silently gets the
    // wrong treatment.
    if (COLUMN_MODIFIERS.has(member) || REFINEMENT_MODIFIERS.has(member) || METADATA_MODIFIERS.has(member) || PARSE_BEHAVIOR_MODIFIERS.has(member)) {
        const receiver = callee.getExpression();
        const base = Node.isExpression(receiver) ? parseValidator(receiver) : { kind: "any" };

        if (COLUMN_MODIFIERS.has(member)) {
            return applyColumnModifier(base, member, call);
        }

        if (!REFINEMENT_MODIFIERS.has(member)) {
            return base;
        }

        // A `.max(<literal>)` on a string is the one refinement whose predicate
        // the IR CAN represent — `value.length <= n` and nothing else — so it is
        // recorded rather than left opaque, and the AOT compiler keeps its fast
        // path over it (see `stringMaxLength`). Every other refinement stays a
        // runtime closure and sets `unmodelledRefinement`, which is what the
        // compiler declines on. `hasRefinement` is set either way: it is what
        // `schema-drift` hashes, and a bound is still a refinement there.
        const bound = member === "max" && base.kind === "string" ? numericLiteralArgument(args) : undefined;

        if (bound !== undefined) {
            // The TIGHTER of the two on a repeated bound: the runtime applies every
            // `.check()` in the chain, so `v.string().max(5).max(10)` accepts 5.
            // Keeping the later one would emit a guard that lets a 7-character
            // value through the fast path that the interpreted parser rejects.
            return { ...base, hasRefinement: true, stringMaxLength: Math.min(base.stringMaxLength ?? bound, bound) };
        }

        return { ...base, hasRefinement: true, unmodelledRefinement: true };
    }

    return parseBuilderMember(member, args, call);
};

export {
    COLUMN_MODIFIERS,
    holdsUnresolvedShape,
    METADATA_MODIFIERS,
    PARSE_BEHAVIOR_MODIFIERS,
    parseFrom,
    parseObjectShape,
    parseValidator,
    parseValidatorReadingShapes,
    REFINEMENT_MODIFIERS,
    resolveObjectLiteral,
    setStandardTypeResolver,
    validatorContainsSensitive,
};
export type { StandardSchemaSide, StandardTypeResolver };
