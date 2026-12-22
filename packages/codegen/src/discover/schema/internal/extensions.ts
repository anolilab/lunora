import type { CallExpression, Expression, Node as TsNode, ObjectLiteralElementLike, ObjectLiteralExpression } from "ts-morph";
import { Node } from "ts-morph";

import { diagnosticAt } from "../../../diagnostics";
import type { TableIR, ValidatorIR, VectorIndexIR } from "../../../ir";
import { resolveObjectLiteral } from "../../../parse-validator";
import { resolvePackageExtension } from "../../../resolve-package-extension";
import { findObjectProperty, memberValueOf, propertyKeyName } from "../../ast";
import { settingsInSpread } from "../../static-settings";
import { asMetric, exportedSchemaChain, getNumberProperty, getStringProperty, objectPropertyInitializer } from "./properties";
import type { SiteLocator } from "./sites";
import { assertTableNameAllowed, parseTableBuilder, TABLE_NAME_IDENTIFIER_RE } from "./table-builder";

/** Read the `source.table` literal off a `defineVectorIndex({ source: { table } })` options object. */
const sourceTableOf = (optionsExpression: ObjectLiteralExpression): string => {
    const sourceProperty = findObjectProperty(optionsExpression, "source");

    if (sourceProperty && Node.isPropertyAssignment(sourceProperty)) {
        const sourceInitializer = sourceProperty.getInitializer();

        if (sourceInitializer && Node.isObjectLiteralExpression(sourceInitializer)) {
            return getStringProperty(sourceInitializer, "table") ?? "_unknown_";
        }
    }

    return "_unknown_";
};

/** Lift one `name: defineVectorIndex({...})` property into a {@link VectorIndexIR}, or `undefined`. */
const standaloneVectorIndexFromProperty = (property: Node, locate: SiteLocator): VectorIndexIR | undefined => {
    if (!Node.isPropertyAssignment(property)) {
        return undefined;
    }

    const initializer = property.getInitializer();

    if (!initializer || !Node.isCallExpression(initializer)) {
        return undefined;
    }

    const callee = initializer.getExpression();

    if (!Node.isIdentifier(callee) || callee.getText() !== "defineVectorIndex") {
        return undefined;
    }

    const optionsExpression = initializer.getArguments()[0];

    if (!optionsExpression || !Node.isObjectLiteralExpression(optionsExpression)) {
        return undefined;
    }

    const nameNode = property.getNameNode();
    const indexName = Node.isStringLiteral(nameNode) ? nameNode.getLiteralText() : nameNode.getText();
    const site = locate(initializer);

    return {
        dimensions: getNumberProperty(optionsExpression, "dimensions"),
        metric: asMetric(getStringProperty(optionsExpression, "metric")),
        name: indexName,
        ...(site === undefined ? {} : { site }),
        table: sourceTableOf(optionsExpression),
    };
};

/**
 * The members of a map as the runtime object holds them: a spread is followed when it names a readable map, and a
 * later member replaces an earlier one with the same key in that key's first position, as object spread does.
 * `enclosing` holds the maps being read, so a spread that refers back to one ends; a map spread again after it is read again.
 */
const effectiveMembers = (
    object: ObjectLiteralExpression,
    members = new Map<string, ObjectLiteralElementLike>(),
    enclosing = new Set<Node>(),
): Map<string, ObjectLiteralElementLike> => {
    enclosing.add(object);

    for (const property of object.getProperties()) {
        if (!Node.isSpreadAssignment(property)) {
            members.set(propertyKeyName(property), property);

            continue;
        }

        const spread = resolveObjectLiteral(property.getExpression());

        if (spread !== undefined && !enclosing.has(spread)) {
            effectiveMembers(spread, members, enclosing);
        }
    }

    enclosing.delete(object);

    return members;
};

/**
 * Parse the optional second argument to `defineSchema(...)` — a map of index
 * name -> `defineVectorIndex({...})` call (DSL Shape B). The embedded text
 * source is a `select` function, so `field`/`metadata` stay undefined here.
 */
const parseStandaloneVectorIndexes = (object: ObjectLiteralExpression, locate: SiteLocator): VectorIndexIR[] =>
    [...effectiveMembers(object).values()].flatMap((property) => standaloneVectorIndexFromProperty(property, locate) ?? []);

/** Parse an extension's `tables` map into bare-named {@link TableIR}s, each name checked where the user wrote it. */
const parseExtensionTables = (object: ObjectLiteralExpression, locate: SiteLocator): TableIR[] =>
    [...effectiveMembers(object)].flatMap(([name, property]) => {
        if (!Node.isPropertyAssignment(property) && !Node.isShorthandPropertyAssignment(property)) {
            return [];
        }

        const initializer = memberValueOf(property);

        if (initializer === undefined) {
            return [];
        }

        // The BARE name: the `${key}_` prefix is codegen's own, so an error about it would name something never typed.
        assertTableNameAllowed(name, property.getNameNode());

        return [parseTableBuilder(initializer, name, locate)];
    });

/**
 * Apply the extension `key` prefix to a bare table name. Mirrors the runtime
 * `prefixTableName` in `@lunora/server`'s `plugin.ts` so generated names match.
 */
const prefixTableName = (key: string, bareName: string): string => `${key}_${bareName}`;

/**
 * Reject an extension key that cannot survive {@link prefixTableName}.
 *
 * The key is concatenated into every table the extension contributes, so its
 * characters land in generated type names (`Doc_<name>`) and unquoted property
 * keys exactly as a table name's do. Nothing checked it: `defineSchemaExtension("rate-limit", …)`
 * discovered cleanly and then died in `emit/` with an unlocated `INTERNAL`
 * naming `rate-limit_buckets` — a table the user never typed, with no file, no
 * line and no mention of the call that composed it. Validating the KEY reports
 * what the user actually wrote, where they wrote it.
 * @param key the `defineSchemaExtension` key.
 * @param node the node to point the diagnostic at (the key literal, or the `.extend(...)` argument for a package extension).
 * @throws when the key is not a valid JS identifier.
 */
const assertExtensionKeyAllowed = (key: string, node: TsNode): void => {
    // The very gate `assertTableNameAllowed` applies — the key is a PREFIX of a
    // table name, so it can be no laxer, and one constant keeps it from drifting.
    if (TABLE_NAME_IDENTIFIER_RE.test(key)) {
        return;
    }

    throw diagnosticAt(
        node,
        `defineSchemaExtension key ${JSON.stringify(key)} is not a valid JS identifier — it is prefixed onto every table the extension contributes (\`${key}_<table>\`), and table names are used in generated type names (Doc_<name>) and must match [A-Za-z_$][A-Za-z0-9_$]*. Rename the extension key.`,
    );
};

/**
 * Rewrite a single intra-extension table reference to its prefixed name. A
 * reference is "intra-extension" only when its target is one of the extension's
 * own bare table names; references to base/app tables are returned untouched.
 * Mirrors the runtime `rewriteReference`.
 */
const rewriteReference = (target: string, key: string, bareNames: ReadonlySet<string>): string =>
    bareNames.has(target) ? prefixTableName(key, target) : target;

/**
 * Point every `v.id("table")` inside `validator` that names an extension table at its prefixed name, through the
 * wrappers an id column is declared under (`optional`, `array`, a union member, an object field, a record).
 */
const retargetIds = (validator: ValidatorIR, resolve: (name: string) => string): ValidatorIR => {
    const next = (child: ValidatorIR | undefined): ValidatorIR | undefined => (child === undefined ? undefined : retargetIds(child, resolve));

    return {
        ...validator,
        ...(validator.tableName === undefined ? {} : { tableName: resolve(validator.tableName) }),
        ...(validator.inner === undefined ? {} : { inner: next(validator.inner) }),
        ...(validator.keyType === undefined ? {} : { keyType: next(validator.keyType) }),
        ...(validator.valueType === undefined ? {} : { valueType: next(validator.valueType) }),
        ...(validator.members === undefined ? {} : { members: validator.members.map((member) => retargetIds(member, resolve)) }),
        ...(validator.shape === undefined
            ? {}
            : { shape: Object.fromEntries(Object.entries(validator.shape).map(([field, child]) => [field, retargetIds(child, resolve)])) }),
    };
};

/**
 * Apply the runtime namespacing transform to one parsed extension table:
 * prefix the table's own name, rewrite relation targets, and rewrite inline
 * vector-index `table` references. The inline-vectorize parser stamps the
 * owning (bare) table name onto each `vectorIndexes[].table`, which is always
 * an intra-extension reference, so it always resolves to the prefixed owner.
 *
 * Rank indexes (`table.rankIndexes`) are captured in the IR but carry no
 * cross-table reference — a rank index's owner is always the table it is
 * declared on, which is `ownPrefixed`. So the `...table` spread carries them
 * onto the prefixed table verbatim; there is nothing extra to rewrite, and the
 * emitted `RankIndexNamesByTable` keys them under the prefixed name for free.
 *
 * Aggregate indexes are not represented in the codegen IR (the table builder
 * walk doesn't capture them) and have no name consumer in the generated query
 * API (they resolve by `{op, field?, where?}`), so there is nothing to rewrite
 * here — unlike the runtime, which additionally rewrites their `on` fields.
 */
const namespaceExtensionTable = (table: TableIR, key: string, bareNames: ReadonlySet<string>, fromPackage: boolean): TableIR => {
    const ownPrefixed = prefixTableName(key, table.name);

    return {
        ...table,
        // Provenance for the generated `AppTableName` union — this table came from
        // an add-on, not from the app's own `defineSchema`.
        extensionKey: key,
        // A package component ships its code in `node_modules`; only a copy-in
        // (registry item) has code under `lunora/<key>/` for its module to own.
        ...(fromPackage ? { extensionFromPackage: true as const } : {}),
        name: ownPrefixed,
        // The hint names the table's old bare name; the old table was stored under the prefixed one too.
        ...(table.renamedFrom === undefined ? {} : { renamedFrom: prefixTableName(key, table.renamedFrom) }),
        // A column pointing at another extension table (`v.id("tags")`) names it bare inside the extension.
        shape: Object.fromEntries(
            Object.entries(table.shape).map(([field, validator]) => [field, retargetIds(validator, (name) => rewriteReference(name, key, bareNames))]),
        ),
        relations: table.relations.map((relation) => {
            const target = rewriteReference(relation.table, key, bareNames);

            // Two branches rather than one spread: a conditional `through` would widen the keyed variant's `through?: never`.
            return relation.through === undefined
                ? { ...relation, table: target }
                : { ...relation, table: target, through: { ...relation.through, table: rewriteReference(relation.through.table, key, bareNames) } };
        }),
        // Inline `.vectorize()` stamps `table` with the bare owner name, so it
        // is always one of `bareNames` and resolves to `ownPrefixed`.
        vectorIndexes: table.vectorIndexes.map((index) => {
            return { ...index, table: rewriteReference(index.table, key, bareNames) };
        }),
    };
};

/** The initializer expression a resolved declaration carries, or `undefined` for a declaration we don't follow. */
const declarationInitializer = (declaration: TsNode): Expression | undefined => {
    if (Node.isVariableDeclaration(declaration) || Node.isPropertyAssignment(declaration)) {
        return declaration.getInitializer();
    }

    if (Node.isShorthandPropertyAssignment(declaration)) {
        return declaration.getNameNode();
    }

    return undefined;
};

/** True when `argument` is a direct inline `defineSchemaExtension("k", {...})` call. */
const isInlineExtensionCall = (argument: TsNode): argument is CallExpression => {
    if (!Node.isCallExpression(argument)) {
        return false;
    }

    const callee = argument.getExpression();

    return Node.isIdentifier(callee) && callee.getText() === "defineSchemaExtension";
};

/**
 * The identifier to resolve for an identifier / property-access `.extend(...)`
 * argument, or `undefined`. For `.extend(plugin.extension)` we resolve the
 * RECEIVER (`plugin`), NOT the `.extension` name: a `definePlugin(...)` /
 * `defineSchemaExtension(...)` value has a return TYPE (declared in
 * `@lunora/server`) whose `extension` field would send symbol-resolution into
 * that package's `.d.ts`, losing the local object literal. Following the receiver
 * keeps us on the project's own `const plugin = definePlugin(...)` declaration,
 * which we then navigate structurally in {@link nextExpressionFromDeclaration}.
 */
const extensionTargetIdentifier = (argument: TsNode): TsNode | undefined => {
    if (Node.isIdentifier(argument)) {
        return argument;
    }

    if (Node.isPropertyAccessExpression(argument)) {
        const receiver = argument.getExpression();

        return Node.isIdentifier(receiver) ? receiver : undefined;
    }

    return undefined;
};

/**
 * The object literal a plugin/extension value exposes its properties on: the
 * literal itself (`const p = { extension: … }`), or the config object passed to a
 * `definePlugin("key", { extension: … })` wrapper (the shape the registry's
 * `ratelimit`/`presence` items ship). Returns `undefined` for anything else.
 */
const pluginConfigObject = (expression: Expression): ObjectLiteralExpression | undefined => {
    if (Node.isObjectLiteralExpression(expression)) {
        return expression;
    }

    if (Node.isCallExpression(expression)) {
        const callee = expression.getExpression();
        let name: string | undefined;

        if (Node.isIdentifier(callee)) {
            name = callee.getText();
        } else if (Node.isPropertyAccessExpression(callee)) {
            name = callee.getName();
        }

        if (name === "definePlugin") {
            const configArgument = expression.getArguments()[1];

            return configArgument && Node.isObjectLiteralExpression(configArgument) ? configArgument : undefined;
        }
    }

    return undefined;
};

/**
 * Resolve a `.extend(...)` argument expression to the `defineSchemaExtension`
 * call it ultimately denotes. Handles the inline call, a same-project
 * identifier (`.extend(myExt)`), and a property access (`.extend(plugin.extension)`)
 * by following symbols to their declarations. Returns `undefined` when the
 * argument resolves into another package (only a `.d.ts` / `node_modules`
 * declaration is reachable) or cannot be resolved locally.
 */

/**
 * Given a declaration the `.extend(...)` argument's symbol points at, return the
 * next expression to keep resolving toward the `defineSchemaExtension(...)` call:
 * the object's named property for `.extend(plugin.extension)`, or the
 * declaration's own initializer for `.extend(myExt)`. Returns `undefined` when
 * the declaration carries nothing further to follow.
 */
const nextExpressionFromDeclaration = (declaration: TsNode, argument: TsNode): Expression | undefined => {
    // `const myExt = defineSchemaExtension(...)`,
    // `const plugin = { extension: defineSchemaExtension(...) }`, or
    // `const plugin = definePlugin("key", { extension: defineSchemaExtension(...) })`.
    const initializer = declarationInitializer(declaration);

    if (!initializer) {
        return undefined;
    }

    // For `.extend(plugin.extension)`, dig the named property off the plugin's
    // config object — unwrapping a `definePlugin(...)` wrapper when present.
    if (Node.isPropertyAccessExpression(argument)) {
        const configObject = pluginConfigObject(initializer);

        return configObject ? objectPropertyInitializer(configObject, argument.getName()) : undefined;
    }

    return initializer;
};

const resolveSchemaExtensionCall = (argument: TsNode): CallExpression | undefined => {
    let current: TsNode | undefined = argument;
    // Bound the symbol-follow loop so a pathological `const a = b; const b = a;`
    // cycle can't spin forever.
    let hops = 0;

    while (current && hops < 32) {
        hops += 1;

        // Inline: `.extend(defineSchemaExtension("k", {...}))`.
        if (isInlineExtensionCall(current)) {
            return current;
        }

        const target = extensionTargetIdentifier(current);
        const symbol = target && Node.isIdentifier(target) ? target.getSymbol() : undefined;
        const declarations = symbol?.getAliasedSymbol()?.getDeclarations() ?? symbol?.getDeclarations() ?? [];
        const first = declarations[0];

        if (!first) {
            return undefined;
        }

        const declarationFile = first.getSourceFile();

        // Cross-package: only a `.d.ts` or a `node_modules` source is reachable.
        // We cannot read the real `defineSchemaExtension(...)` literal, so defer.
        if (declarationFile.isInNodeModules() || declarationFile.isDeclarationFile()) {
            return undefined;
        }

        current = nextExpressionFromDeclaration(first, current);
    }

    return undefined;
};

/** Read the `{ tables: {...}, vectorIndexes?: {...} }` options object off a `defineSchemaExtension(key, options)` call, with the key's node for diagnostics. */
const extensionPartsOf = (call: CallExpression): { key: string; keyNode: TsNode; options: ObjectLiteralExpression } | undefined => {
    const [keyArgument, optionsArgument] = call.getArguments();

    if (!keyArgument || !Node.isStringLiteral(keyArgument)) {
        return undefined;
    }

    if (!optionsArgument || !Node.isObjectLiteralExpression(optionsArgument)) {
        return undefined;
    }

    return { key: keyArgument.getLiteralText(), keyNode: keyArgument, options: optionsArgument };
};

/** A member of the extension options. With no `literal` it is absent, or `unreadable` when it is declared in a form codegen cannot read. */
interface ExtensionMember {
    literal?: ObjectLiteralExpression;
    unreadable: boolean;
}

/** Read the `tables` or `vectorIndexes` map off a `defineSchemaExtension` options object, warning about one that cannot be read. */
const extensionMember = (key: string, options: ObjectLiteralExpression, name: "tables" | "vectorIndexes"): ExtensionMember => {
    const property = findObjectProperty(options, name);
    const members = options.getProperties();
    // A spread after the member replaces it at runtime; one before it is replaced.
    const isHidden = members
        .slice(property === undefined ? 0 : members.indexOf(property) + 1)
        .some((member) => Node.isSpreadAssignment(member) && settingsInSpread(member, [name]).length > 0);

    if (property === undefined && !isHidden) {
        return { unreadable: false };
    }

    const value = isHidden ? undefined : memberValueOf(property);
    const literal = value === undefined ? undefined : resolveObjectLiteral(value);

    if (literal !== undefined) {
        return { literal, unreadable: false };
    }

    // eslint-disable-next-line no-console -- codegen surfaces a clear, actionable warning when part of an extension cannot be read.
    console.warn(
        `@lunora/codegen: cannot read the \`${name}\` of defineSchemaExtension("${key}", …), so they will be absent from the generated types. Declare them as an object literal, inline or in a \`const\`.`,
    );

    return { unreadable: true };
};

/** Result of merging one `.extend(...)` extension: prefixed tables + prefixed standalone vector indexes. */
interface MergedExtension {
    tables: TableIR[];
    /** Its `tables` could not be read, so a table it declares may be missing here. */
    unresolved?: true;
    vectorIndexes: VectorIndexIR[];
}

/**
 * Apply runtime namespacing (table prefixing + intra-extension reference
 * rewrite) to an extension's BARE tables + standalone vector indexes — the step
 * shared by the AST path and the package-runtime path ({@link resolvePackageExtension}).
 */
const namespaceExtension = (
    key: string,
    bareTables: ReadonlyArray<TableIR>,
    bareVectorIndexes: ReadonlyArray<VectorIndexIR>,
    node: TsNode,
    fromPackage: boolean,
): MergedExtension => {
    // The KEY is checked here because both paths reach the prefixing through
    // here and NEITHER checked it — an unchecked key ends up spliced into a
    // generated identifier the same way an unchecked table name does. The bare
    // TABLE names are not: the AST path validates each one at its own name node
    // in `parseExtensionTables` (a `file:line:column` the user can act on), so a
    // second, coarser check here would only ever fire for the package-runtime
    // path — which is where it now lives, in `mergeExtendCall`.
    assertExtensionKeyAllowed(key, node);

    const bareNames = new Set(bareTables.map((table) => table.name));
    const tables = bareTables.map((table) => namespaceExtensionTable(table, key, bareNames, fromPackage));

    // Standalone vector indexes carry their own bare map key plus a `table`
    // reference; prefix both, matching the runtime merge.
    const vectorIndexes = bareVectorIndexes.map((index) => {
        return { ...index, name: prefixTableName(key, index.name), table: rewriteReference(index.table, key, bareNames) };
    });

    return { tables, vectorIndexes };
};

/** Apply runtime namespacing to one AST-resolved `defineSchemaExtension(...)` options object. */
const mergeExtension = (key: string, keyNode: TsNode, options: ObjectLiteralExpression, locate: SiteLocator): MergedExtension => {
    const tables = extensionMember(key, options, "tables");
    const vectorIndexes = extensionMember(key, options, "vectorIndexes");
    const merged = namespaceExtension(
        key,
        tables.literal === undefined ? [] : parseExtensionTables(tables.literal, locate),
        vectorIndexes.literal === undefined ? [] : parseStandaloneVectorIndexes(vectorIndexes.literal, locate),
        keyNode,
        keyNode.getSourceFile().getFilePath().includes("/node_modules/"),
    );

    // Only missing tables leave a table name in doubt; a missing vector index adds none.
    return tables.unreadable ? { ...merged, unresolved: true } : merged;
};

/**
 * Resolve + merge one `.extend(...)` call into a {@link MergedExtension}, or
 * `undefined` (with a `console.warn`) when the extension can't be resolved from
 * local sources or is malformed. Mirrors how codegen elsewhere warns rather
 * than crashing on inputs it can't statically resolve.
 */
const mergeExtendCall = (extendCall: CallExpression, projectRoot: string | undefined, locate: SiteLocator): MergedExtension | undefined => {
    const rawArgument = extendCall.getArguments()[0];

    if (!rawArgument) {
        return undefined;
    }

    // `.extend(component.extension as SchemaExtension)`: the cast says nothing about which extension it is.
    let extendArgument: TsNode = rawArgument;

    while (Node.isParenthesizedExpression(extendArgument) || Node.isAsExpression(extendArgument) || Node.isSatisfiesExpression(extendArgument)) {
        extendArgument = extendArgument.getExpression();
    }

    const resolved = resolveSchemaExtensionCall(extendArgument);

    if (!resolved) {
        // AST resolution bailed (the extension lives in a published package, only
        // a `.d.ts` is reachable). When we know the project root, fall back to
        // importing the package and introspecting its runtime extension value
        // (Plan 056). Returns `undefined` on any failure → the warn+skip below.
        if (projectRoot !== undefined) {
            const fromPackage = resolvePackageExtension(extendArgument, projectRoot);

            if (fromPackage) {
                // The `.extend(...)` argument is the only node there is for a
                // package extension — the user cannot edit the package, but they
                // can at least see which extension is at fault and from where.
                //
                // This path builds its bare tables from `Object.entries` with no
                // name check at all — the AST path gets one per name node inside
                // `parseExtensionTables`, which is why the check is here and not
                // in `namespaceExtension`: there it sat behind the path that had
                // already thrown, and never ran for the path that had nothing.
                for (const table of fromPackage.bareTables) {
                    assertTableNameAllowed(table.name, extendArgument);
                }

                return namespaceExtension(fromPackage.key, fromPackage.bareTables, fromPackage.bareVectorIndexes, extendArgument, true);
            }
        }

        // eslint-disable-next-line no-console -- codegen surfaces a clear, actionable warning when an extension cannot be resolved.
        console.warn(
            `@lunora/codegen: skipping \`.extend(${extendArgument.getText()})\` — its \`defineSchemaExtension(...)\` could not be resolved from local sources, and ${projectRoot === undefined ? "no project root was available to resolve the package" : "the package could not be imported/introspected"}. Extension tables will be absent from the generated types. ` +
                "If the receiver is a component built with options codegen cannot evaluate (a function, a variable), extend with the standalone extension the package exports instead (e.g. `presenceExtension`, `actionCacheExtension` or `documentHistoryExtension` from `@lunora/server`).",
        );

        return undefined;
    }

    const parts = extensionPartsOf(resolved);

    if (!parts) {
        // eslint-disable-next-line no-console -- malformed extension call; warn rather than crash.
        console.warn(`@lunora/codegen: skipping \`.extend(...)\` — \`defineSchemaExtension\` requires a string \`key\` and an options object literal.`);

        return undefined;
    }

    return mergeExtension(parts.key, parts.keyNode, parts.options, locate);
};

/**
 * The `.extend(arg)` calls of the schema the file exports, innermost first, in source order:
 * `defineSchema({...}).extend(a).extend(b)` yields `[a-call, b-call]`. Followed through local
 * `const` bindings as {@link exportedSchemaChain} does, so `const base = defineSchema(...); export
 * default base.extend(a)` finds `a` too; any other builder link in between is stepped over.
 */
const extendCallsOf = (defineSchemaCall: CallExpression): CallExpression[] =>
    exportedSchemaChain(defineSchemaCall)
        .filter((link) => link.name === "extend")
        .map((link) => link.call);

/**
 * Merge every chained `.extend(...)` extension into `tables` (mutated in place)
 * and return the extension-contributed standalone vector indexes. Extension
 * tables are auto-prefixed with the extension key and intra-extension
 * references rewritten, mirroring the runtime `mergeSchemaExtension`.
 * Cross-package extensions (only reachable as a `.d.ts`) are skipped with a
 * warning — a deferred phase. Throws on a real post-prefix table collision.
 */
const applyExtensions = (
    defineSchemaCall: CallExpression,
    tables: TableIR[],
    projectRoot: string | undefined,
    locate: SiteLocator,
): { unresolved: boolean; vectorIndexes: VectorIndexIR[] } => {
    const existingTableNames = new Set(tables.map((table) => table.name));
    const vectorIndexes: VectorIndexIR[] = [];
    let unresolved = false;

    for (const extendCall of extendCallsOf(defineSchemaCall)) {
        const merged = mergeExtendCall(extendCall, projectRoot, locate);

        if (!merged) {
            // Its tables are missing from the schema, so a name that looks undeclared may be one of them.
            unresolved = true;

            continue;
        }

        unresolved ||= merged.unresolved === true;

        for (const table of merged.tables) {
            if (existingTableNames.has(table.name)) {
                throw diagnosticAt(
                    extendCall,
                    `defineSchema(...).extend(...): table "${table.name}" already exists — another extension with the same key already contributed it.`,
                );
            }

            existingTableNames.add(table.name);
            tables.push(table);
        }

        vectorIndexes.push(...merged.vectorIndexes);
    }

    return { unresolved, vectorIndexes };
};

export { applyExtensions, parseStandaloneVectorIndexes };
