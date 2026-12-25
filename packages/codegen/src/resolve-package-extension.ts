/**
 * Runtime resolution of a schema extension defined inside a published package
 * (Plan 056). When `.extend(pkg.extension)`'s `defineSchemaExtension(...)` lives
 * in `node_modules` (only a `.d.ts` is reachable by AST), `discover/schema.ts`
 * falls back here: we find the import that bound the receiver, `require()` the
 * package from the project root, read the RUNTIME `SchemaExtension` value, and
 * convert its tables to bare {@link TableIR}s — the same IR the AST path
 * produces — for the caller to namespace + merge.
 *
 * Why runtime introspection (not `.d.ts`/`.mjs` parsing): the runtime extension
 * value already carries everything. `defineSchemaExtension(key, { tables })`
 * returns `{ key, tables }` verbatim; each table is a `defineTable(...)` builder
 * exposing its column `shape` (validators) and `.indexes`; and `@lunora/values`
 * validators are runtime-introspectable via `.kind` + `._meta` (the surface this
 * module mirrors — see `@lunora/values` `to-json-schema`).
 *
 * Best-effort + fail-safe: ANY failure (unresolved specifier, un-importable
 * module, not-a-`SchemaExtension` shape) returns `undefined`, and the caller
 * keeps its existing "skip with a warning" behaviour. Codegen never throws here.
 *
 * Sync by design: uses `require()` (Node ≥22.12 supports `require()` of ESM), so
 * the AST-based, synchronous `discoverSchema` need not become async.
 */
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { createJiti } from "jiti";
import type { CallExpression, ImportDeclaration, Node as TsNode } from "ts-morph";
import { Node } from "ts-morph";

import type { ColumnMetaIR, IndexIR, RelationIR, TableIR, ValidatorIR, VectorIndexIR } from "./ir";
import { literalOf, NOT_LITERAL } from "./static-literal";

/** A runtime `@lunora/values` validator, duck-typed to the introspectable surface (`kind` + `_meta`). */
interface RuntimeValidator {
    _meta?: Record<string, unknown>;
    kind?: string;
}

/** A runtime `.source(...)` definition, duck-typed to the fields the IR records. */
interface RuntimeExternalSource {
    binding?: unknown;
    columns?: unknown;
    idColumn?: unknown;
    mode?: unknown;
    query?: unknown;
    reconcileEveryMs?: unknown;
    softDeleteColumn?: unknown;
    tenantBy?: unknown;
}

/** A runtime `defineTable(...)` builder, duck-typed to the fields the IR needs. */
interface RuntimeTableBuilder {
    aggregateIndexes?: ReadonlyArray<unknown>;
    commitOrderedMode?: boolean;
    externalSource?: RuntimeExternalSource;
    geoIndexes?: ReadonlyArray<{ field: string; name: string; precision?: number }>;
    indexes?: ReadonlyArray<{ fields: ReadonlyArray<string>; name: string; unique?: boolean }>;
    isComponentInternal?: boolean;
    isExternallyManaged?: boolean;
    isPublic?: boolean;
    memoryMode?: boolean;
    rankIndexes?: ReadonlyArray<{ name: string; partitionBy?: ReadonlyArray<string>; sortBy: ReadonlyArray<{ direction: "asc" | "desc"; field: string }> }>;
    relationMap?: Record<string, RuntimeRelation>;
    renamedFromTable?: string;
    searchIndexes?: ReadonlyArray<{
        field: string;
        filterFields?: ReadonlyArray<string>;
        language?: string;
        name: string;
        staged?: boolean;
        strategy?: string;
    }>;
    shape?: Record<string, RuntimeValidator>;
    shardMode?: { backend?: string; database?: string; field?: string; kind: string };
    softDeleteMode?: { field: string };
    ttlPolicy?: { after?: number; field: string };
    vectorIndexes?: ReadonlyArray<{ dimensions?: number; field: string; metadata?: ReadonlyArray<string>; metric?: VectorIndexIR["metric"]; name: string }>;
}

/** A runtime `.relations(...)` entry: keyed by a field, or many-to-many through a join table. */
type RuntimeRelation =
    | { field: string; kind: "many" | "one"; onDelete?: "cascade" | "restrict" | "set null"; references: string; table: string; through?: never }
    | { kind: "many"; table: string; through: { from: string; table: string; to: string } };

/** A runtime `defineSchemaExtension(...)` value, duck-typed. */
interface RuntimeSchemaExtension {
    key?: unknown;
    tables?: Record<string, RuntimeTableBuilder>;
    vectorIndexes?: Record<string, { dimensions?: number; field?: string; metadata?: ReadonlyArray<string>; metric?: VectorIndexIR["metric"]; table?: string }>;
}

/** The bare (un-namespaced) extension contents resolved from a package, ready for the caller to prefix + merge. */
interface ResolvedPackageExtension {
    bareTables: TableIR[];
    bareVectorIndexes: VectorIndexIR[];
    key: string;
}

/** The import binding behind a `.extend(...)` receiver: which module, which export, and the property path to the extension. */
interface ExtensionAccessPath {
    importedName: string;
    moduleSpecifier: string;
    propertyPath: ReadonlyArray<string>;
}

/** Render a runtime literal value as the source-text {@link ValidatorIR.literalValue} (matches the AST path's `v.literal(...)` text). */
const renderLiteralValue = (value: unknown): string | undefined => {
    switch (typeof value) {
        case "bigint": {
            return `${value.toString()}n`;
        }
        case "boolean":
        case "number": {
            return String(value);
        }
        case "string": {
            return JSON.stringify(value);
        }
        default: {
            return value === null ? "null" : undefined;
        }
    }
};

/** The `.renamedFrom()` a package's table builder declares, as the IR key; nothing for the table that declares none. */
const renamedFromIR = (builder: { renamedFromTable?: string }): { renamedFrom?: string } =>
    builder.renamedFromTable === undefined ? {} : { renamedFrom: builder.renamedFromTable };

/** Map a runtime `_meta.column` bag to {@link ColumnMetaIR} (presence-only for function-valued modifiers). */
const columnMetaToIR = (column: Record<string, unknown> | undefined): ColumnMetaIR => {
    const hasDefault = column?.["defaultValue"] !== undefined || column?.["defaultFn"] !== undefined || column?.["serverDefault"] !== undefined;

    return {
        ...(hasDefault ? { hasDefault: true } : {}),
        ...(column?.["onUpdateFn"] === undefined ? {} : { hasOnUpdate: true }),
        notNull: (column?.["notNull"] as boolean | undefined) ?? true,
        ...(typeof column?.["renamedFrom"] === "string" ? { renamedFrom: column["renamedFrom"] } : {}),
        ...(column?.["unique"] === true ? { unique: true } : {}),
    };
};

/**
 * Convert a runtime `@lunora/values` validator to a {@link ValidatorIR}, mirroring
 * the `validatorReader` in `@lunora/values` `to-json-schema` (children + metadata
 * live on `_meta`). Recurses for compound kinds. An absent/odd validator degrades
 * to `{ kind: "unknown" }` (emits `unknown`) rather than throwing.
 */
const runtimeValidatorToIR = (validator: RuntimeValidator | undefined): ValidatorIR => {
    const meta = validator?._meta ?? {};
    const kind = validator?.kind ?? "unknown";
    const ir: ValidatorIR = {
        column: columnMetaToIR(meta["column"] as Record<string, unknown> | undefined),
        kind,
        // Every schema emitter redacts on this flag; dropped, a `v.sensitive(v.literal(secret))` column prints the secret.
        ...(meta["sensitive"] === true ? { sensitive: true } : {}),
    };

    switch (kind) {
        case "array":
        case "optional": {
            ir.inner = runtimeValidatorToIR(meta["inner"] as RuntimeValidator | undefined);
            break;
        }
        case "from": {
            // Deliberately no `tsType`. The AST path recovers one by asking the
            // type checker for `~standard.types.output`, but that property is
            // types-only — it does not exist on the runtime validator object this
            // function reads, and a package extension contributes its tables as
            // runtime values with no source to inspect. `unknown` is the honest
            // answer here rather than a guess; declare the column with a concrete
            // `v.*` type if a package needs it typed for consumers.
            break;
        }
        case "id": {
            ir.tableName = meta["tableName"] as string | undefined;
            break;
        }
        case "literal": {
            ir.literalValue = renderLiteralValue(meta["value"]);
            break;
        }
        case "object": {
            const shape = (meta["shape"] as Record<string, RuntimeValidator> | undefined) ?? {};

            ir.shape = Object.fromEntries(Object.entries(shape).map(([name, child]) => [name, runtimeValidatorToIR(child)]));
            break;
        }
        case "record": {
            ir.valueType = runtimeValidatorToIR(meta["valueValidator"] as RuntimeValidator | undefined);

            if (meta["keyValidator"] !== undefined) {
                ir.keyType = runtimeValidatorToIR(meta["keyValidator"] as RuntimeValidator);
            }

            break;
        }
        case "storage": {
            // `v.storage("named-bucket")` carries its bucket on `_meta.bucket`; preserve
            // it so the generated `ctx.storage.bucket(name)` union stays accurate.
            if (typeof meta["bucket"] === "string") {
                ir.bucket = meta["bucket"];
            }

            break;
        }
        case "union": {
            const members = (meta["members"] as ReadonlyArray<RuntimeValidator> | undefined) ?? [];

            ir.members = members.map((member) => runtimeValidatorToIR(member));
            break;
        }
        default: {
            // Scalars (string/number/boolean/id-less) need only `kind`.
            break;
        }
    }

    // A `.check()` with a schema fragment (`.min()`, `.max()`, …) leaves it in `_meta.constraints`. Schema drift
    // compares `hasRefinement`, so without it a bound added to a package column would pass the deploy gate unseen.
    const constraints = meta["constraints"] as Record<string, unknown> | undefined;

    if (constraints !== undefined && Object.keys(constraints).length > 0) {
        ir.hasRefinement = true;

        if (kind === "string" && typeof constraints["maxLength"] === "number") {
            ir.stringMaxLength = constraints["maxLength"];
        }
    }

    return ir;
};

/** Map a runtime table builder's `shardMode` to the {@link TableIR} shape. */
// eslint-disable-next-line sonarjs/function-return-type -- the IR's `shardMode` is intentionally a `"global" | "root" | { … }` union.
const shardModeToIR = (shardMode: RuntimeTableBuilder["shardMode"]): TableIR["shardMode"] => {
    if (shardMode?.kind === "global") {
        return "global";
    }

    if (shardMode?.kind === "shardBy" && typeof shardMode.field === "string") {
        return { field: shardMode.field, kind: "shardBy" };
    }

    return "root";
};

/** A runtime `.source(...)` definition as the AST path reads it — the same fields, from the value instead of the literal. */
const externalSourceToIR = (source: RuntimeExternalSource): NonNullable<TableIR["externalSource"]> => {
    const text = (key: "binding" | "idColumn" | "mode" | "query"): string | undefined => (typeof source[key] === "string" ? source[key] : undefined);
    const columns = Array.isArray(source.columns) ? source.columns.filter((column): column is string => typeof column === "string") : undefined;

    return {
        binding: text("binding") ?? "",
        ...(columns === undefined ? {} : { columns }),
        hasReconcile: source.reconcileEveryMs !== undefined,
        hasSoftDelete: source.softDeleteColumn !== undefined,
        hasTenantBy: source.tenantBy !== undefined,
        ...(text("idColumn") === undefined ? {} : { idColumn: text("idColumn") }),
        ...(text("mode") === undefined ? {} : { mode: text("mode") }),
        ...(text("query") === undefined ? {} : { query: text("query") }),
    };
};

/** Where a `.global()` table's rows live. Normalised like the AST path: a table without a backend is D1, and one without a database is in the default one. */
const globalStorageToIR = (mode: { backend?: string; database?: string } | undefined): Pick<TableIR, "globalBackend" | "globalDatabase"> => {
    return {
        globalBackend: mode?.backend === "hyperdrive" ? "hyperdrive" : "d1",
        ...(mode?.database === undefined ? {} : { globalDatabase: mode.database }),
    };
};

/** Convert one runtime table builder to a BARE-named {@link TableIR} (the caller applies the extension-key prefix). */
const runtimeTableToIR = (builder: RuntimeTableBuilder, bareName: string): TableIR => {
    const shape = builder.shape ?? {};
    const indexes: IndexIR[] = (builder.indexes ?? []).map((index) => {
        return { fields: index.fields, name: index.name, ...(index.unique ? { unique: true } : {}) };
    });

    const shardMode = shardModeToIR(builder.shardMode);

    return {
        ...(builder.aggregateIndexes && builder.aggregateIndexes.length > 0 ? { aggregateIndexed: true as const } : {}),
        ...(builder.commitOrderedMode === true ? { commitOrdered: true } : {}),
        // Read by the advisor: a built-in component's `.public()` bookkeeping table is not the app's RLS gap.
        ...(builder.isComponentInternal === true ? { componentInternal: true as const } : {}),
        ...(builder.isExternallyManaged ? { externallyManaged: true } : {}),
        // Without it the shard has no sourced table, so its polling and bootstrap are never generated.
        ...(builder.externalSource ? { externalSource: externalSourceToIR(builder.externalSource) } : {}),
        // Under `.rls("required")` a table that lost `.public()` here would be refused at runtime.
        ...(builder.isPublic === true ? { isPublic: true } : {}),
        geoIndexes: (builder.geoIndexes ?? []).map(({ field, name, precision }) => {
            return { field, name, ...(precision === undefined ? {} : { precision }) };
        }),
        ...(shardMode === "global" ? globalStorageToIR(builder.shardMode) : {}),
        indexes,
        ...(builder.memoryMode === true ? { memory: true } : {}),
        name: bareName,
        ...renamedFromIR(builder),
        rankIndexes: (builder.rankIndexes ?? []).map(({ name, partitionBy, sortBy }) => {
            return {
                name,
                ...(partitionBy === undefined ? {} : { partitionBy }),
                sortBy: sortBy.map(({ direction, field }) => {
                    return { direction, field };
                }),
            };
        }),
        relations: Object.entries(builder.relationMap ?? {}).map(([name, relation]): RelationIR => {
            if (relation.through !== undefined) {
                return { kind: "many", name, table: relation.table, through: { ...relation.through } };
            }

            return {
                field: relation.field,
                kind: relation.kind,
                name,
                ...(relation.onDelete === undefined ? {} : { onDelete: relation.onDelete }),
                references: relation.references,
                table: relation.table,
            };
        }),
        searchIndexes: (builder.searchIndexes ?? []).map((index) => {
            return {
                field: index.field,
                ...(index.filterFields ? { filterFields: index.filterFields } : {}),
                ...(index.language === undefined ? {} : { language: index.language }),
                ...(index.staged === undefined ? {} : { staged: index.staged }),
                ...(index.strategy === undefined ? {} : { strategy: index.strategy }),
                name: index.name,
            };
        }),
        shape: Object.fromEntries(Object.entries(shape).map(([name, validator]) => [name, runtimeValidatorToIR(validator)])),
        shardMode,
        // The TTL sweep skips tombstones through this field; without it, expired deleted rows keep the alarm running.
        ...(builder.softDeleteMode ? { softDelete: { field: builder.softDeleteMode.field } } : {}),
        ...(builder.ttlPolicy
            ? { ttl: { field: builder.ttlPolicy.field, ...(builder.ttlPolicy.after === undefined ? {} : { after: builder.ttlPolicy.after }) } }
            : {}),
        // Inline `.vectorize()` stamps its owner, bare like every other name here; namespacing rewrites it.
        vectorIndexes: (builder.vectorIndexes ?? []).map((index) => {
            return {
                ...(index.dimensions === undefined ? {} : { dimensions: index.dimensions }),
                field: index.field,
                ...(index.metadata === undefined ? {} : { metadata: index.metadata }),
                ...(index.metric === undefined ? {} : { metric: index.metric }),
                name: index.name,
                table: bareName,
            };
        }),
    };
};

/** Convert a runtime `SchemaExtension` value to its bare tables + standalone vector indexes, or `undefined` if it isn't one. */
const resolvedExtensionToIR = (value: Record<string, unknown>): ResolvedPackageExtension | undefined => {
    const { key, tables } = value;

    if (typeof key !== "string" || typeof tables !== "object" || tables === null) {
        return undefined;
    }

    const bareTables = Object.entries(tables as Record<string, RuntimeTableBuilder>).map(([bareName, builder]) => runtimeTableToIR(builder, bareName));
    const vectorIndexes = (value["vectorIndexes"] ?? {}) as RuntimeSchemaExtension["vectorIndexes"];
    const bareVectorIndexes: VectorIndexIR[] = Object.entries(vectorIndexes ?? {}).map(([name, index]) => {
        return {
            ...(index.dimensions === undefined ? {} : { dimensions: index.dimensions }),
            ...(index.field === undefined ? {} : { field: index.field }),
            ...(index.metadata === undefined ? {} : { metadata: index.metadata }),
            ...(index.metric === undefined ? {} : { metric: index.metric }),
            name,
            table: index.table ?? "",
        };
    });

    return { bareTables, bareVectorIndexes, key };
};

/** The receiver identifier of a `.extend(arg)` argument: the whole identifier, or the object of `obj.prop`. */
const receiverIdentifierText = (argument: TsNode): string | undefined => {
    if (Node.isIdentifier(argument)) {
        return argument.getText();
    }

    if (Node.isPropertyAccessExpression(argument)) {
        const receiver = argument.getExpression();

        return Node.isIdentifier(receiver) ? receiver.getText() : undefined;
    }

    return undefined;
};

/**
 * Map a `.extend(arg)` argument to the import binding behind its receiver, by
 * scanning the source file's imports by LOCAL name (no type resolution, so a
 * `node_modules` target doesn't send us into a `.d.ts`). Handles the three import
 * shapes a package extension can arrive through:
 *
 * - named:     `import { plugin } from "x"; .extend(plugin.extension)` → export `plugin`, path `["extension"]`
 * - default:   `import plugin from "x"; .extend(plugin.extension)`     → export `default`, path `["extension"]`
 * - namespace: `import * as x from "x"; .extend(x.extension)`          → export `extension`, path `[]`
 *
 * (`.extend(ext)` with no property access works for named/default too.) Returns
 * `undefined` for any other shape — the caller falls back to warn+skip.
 */
const accessPathOf = (argument: TsNode): ExtensionAccessPath | undefined => {
    const receiverName = receiverIdentifierText(argument);

    if (receiverName === undefined) {
        return undefined;
    }

    const property = Node.isPropertyAccessExpression(argument) ? argument.getName() : undefined;
    const propertyPath = property === undefined ? [] : [property];

    for (const declaration of argument.getSourceFile().getImportDeclarations()) {
        const moduleSpecifier = declaration.getModuleSpecifierValue();

        for (const named of declaration.getNamedImports()) {
            const localName = named.getAliasNode()?.getText() ?? named.getName();

            if (localName === receiverName) {
                return { importedName: named.getName(), moduleSpecifier, propertyPath };
            }
        }

        if (declaration.getDefaultImport()?.getText() === receiverName) {
            return { importedName: "default", moduleSpecifier, propertyPath };
        }

        // `import * as ns` → the receiver IS the module namespace, so `ns.extension`'s
        // property is itself the export name (bare `.extend(ns)` is meaningless here).
        if (declaration.getNamespaceImport()?.getText() === receiverName && property !== undefined) {
            return { importedName: property, moduleSpecifier, propertyPath: [] };
        }
    }

    return undefined;
};

/** The call an initializer is, through `as` / `satisfies` / parentheses. */
const unwrapCall = (node: TsNode): CallExpression | undefined => {
    if (Node.isCallExpression(node)) {
        return node;
    }

    return Node.isParenthesizedExpression(node) || Node.isAsExpression(node) || Node.isSatisfiesExpression(node) ? unwrapCall(node.getExpression()) : undefined;
};

/**
 * The export of `importDeclaration` a factory call reaches: the named or default
 * import `binding` is, or — for `ns.defineX(...)` — the namespace import's
 * `defineX`. Matched by symbol, not by name, so a local function shadowing an
 * import's name is not taken for the package factory.
 */
const importedNameOf = (importDeclaration: ImportDeclaration, callee: TsNode, binding: TsNode): string | undefined => {
    const bound = binding.getSymbol()?.compilerSymbol;
    const isBinding = (node: TsNode | undefined): boolean => bound !== undefined && node?.getSymbol()?.compilerSymbol === bound;

    if (Node.isPropertyAccessExpression(callee)) {
        return isBinding(importDeclaration.getNamespaceImport()) ? callee.getName() : undefined;
    }

    if (isBinding(importDeclaration.getDefaultImport())) {
        return "default";
    }

    return importDeclaration
        .getNamedImports()
        .find((specifier) => isBinding(specifier.getAliasNode() ?? specifier.getNameNode()))
        ?.getName();
};

/** A component built by calling a package factory: which module and export to call, with what, and where its extension sits. */
interface FactoryAccess {
    args: unknown[];
    importedName: string;
    moduleSpecifier: string;
    propertyPath: ReadonlyArray<string>;
}

/**
 * Map `.extend(presence.extension)` to the factory call behind `presence` —
 * `const presence = definePresence({ ttlMs: 10_000 })`, in this file or in the
 * module it is imported from — when the factory is imported from a package,
 * every argument is a literal, and its declared return type carries a schema
 * extension there. The documented wiring for a published component has exactly
 * this shape, and no import binding names the extension itself.
 */
const factoryAccessOf = (argument: TsNode): FactoryAccess | undefined => {
    if (!Node.isPropertyAccessExpression(argument) || !Node.isIdentifier(argument.getExpression())) {
        return undefined;
    }

    const symbol = argument.getExpression().getSymbol();
    const declaration = (symbol?.getAliasedSymbol() ?? symbol)?.getValueDeclaration();
    const initializer = Node.isVariableDeclaration(declaration) ? declaration.getInitializer() : undefined;
    const call = initializer === undefined ? undefined : unwrapCall(initializer);
    const callee = call?.getExpression();

    // `defineThing(...)` names a named or default import; `pkg.defineThing(...)` a namespace import's export.
    const binding = callee !== undefined && Node.isPropertyAccessExpression(callee) ? callee.getExpression() : callee;

    if (call === undefined || callee === undefined || binding === undefined || !Node.isIdentifier(binding)) {
        return undefined;
    }

    const args = call.getArguments().map((node) => literalOf(node));

    // Codegen runs the call, so it must be a component factory by its declared type — an
    // `extension` with `tables` — not any package export the source happens to call.
    const extensionType = call.getReturnType().getProperty(argument.getName())?.getTypeAtLocation(call).getNonNullableType();

    if (args.includes(NOT_LITERAL) || extensionType?.getProperty("tables") === undefined) {
        return undefined;
    }

    for (const importDeclaration of call.getSourceFile().getImportDeclarations()) {
        const moduleSpecifier = importDeclaration.getModuleSpecifierValue();

        // A relative factory is the user's own module, and its source is already the AST path's to read.
        if (moduleSpecifier.startsWith(".")) {
            continue;
        }

        const importedName = importedNameOf(importDeclaration, callee, binding);

        if (importedName !== undefined) {
            return { args, importedName, moduleSpecifier, propertyPath: [argument.getName()] };
        }
    }

    return undefined;
};

/** Read `propertyPath` off a value, `undefined` when a step is not an object. */
const readPath = (value: unknown, propertyPath: ReadonlyArray<string>): unknown => {
    let current = value;

    for (const segment of propertyPath) {
        if (typeof current !== "object" || current === null) {
            return undefined;
        }

        current = (current as Record<string, unknown>)[segment];
    }

    return current;
};

/** Walk `exportName` + `propertyPath` on an imported module namespace to the candidate extension value. */
const readExtensionValue = (module_: Record<string, unknown>, access: ExtensionAccessPath): unknown =>
    readPath(module_[access.importedName], access.propertyPath);

/** Import `moduleSpecifier` from the PROJECT's node_modules (not codegen's). */
const loadProjectModule = (moduleSpecifier: string, projectRoot: string): Record<string, unknown> => {
    // Resolved with ESM conditions: `require.resolve` honours only `require`/`default`,
    // so it refuses every `@lunora/*` package (their `exports` carry `import` only).
    // `require()` of the resolved ESM file is supported on the Node versions Lunora targets.
    const resolved = createJiti(join(projectRoot, "noop.js")).esmResolve(moduleSpecifier);

    return createRequire(join(projectRoot, "noop.cjs"))(resolved.startsWith("file:") ? fileURLToPath(resolved) : resolved) as Record<string, unknown>;
};

/** The runtime extension value a `.extend(...)` argument names, by import binding or by a literal-argument factory call. */
const extensionValueOf = (argument: TsNode, projectRoot: string): unknown => {
    const access = accessPathOf(argument);

    // A relative import is the user's own module, not a package to load: follow it to the factory call instead.
    if (access && !access.moduleSpecifier.startsWith(".")) {
        return readExtensionValue(loadProjectModule(access.moduleSpecifier, projectRoot), access);
    }

    const factory = factoryAccessOf(argument);

    if (!factory) {
        return undefined;
    }

    const create = loadProjectModule(factory.moduleSpecifier, projectRoot)[factory.importedName];

    return typeof create === "function" ? readPath((create as (...args: unknown[]) => unknown)(...factory.args), factory.propertyPath) : undefined;
};

/**
 * Resolve a `.extend(...)` argument that the AST path could not (its extension
 * lives in a published package) by importing the package from `projectRoot` and
 * introspecting the runtime `SchemaExtension`. Returns the bare extension
 * contents, or `undefined` on any failure (caller falls back to warn+skip).
 *
 * Only attempted when `projectRoot` is provided (the real codegen run); the
 * AST-only test callers pass none and keep the pure-AST behaviour.
 */
const resolvePackageExtension = (argument: TsNode, projectRoot: string): ResolvedPackageExtension | undefined => {
    try {
        const value = extensionValueOf(argument, projectRoot);

        if (typeof value !== "object" || value === null) {
            return undefined;
        }

        return resolvedExtensionToIR(value as Record<string, unknown>);
    } catch {
        // Unresolvable / un-importable / wrong shape — fail safe.
        return undefined;
    }
};

export type { ResolvedPackageExtension };
export { resolvePackageExtension, runtimeTableToIR, runtimeValidatorToIR };
