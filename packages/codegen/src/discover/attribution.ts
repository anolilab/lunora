/**
 * Call-site attribution: which exported function a discovered call site runs on
 * behalf of. Every per-call-site collector names its site through
 * {@link callSiteScopeOf}, so a write, read or call moved into a same-file helper
 * is attributed to the exports that call the helper instead of vanishing.
 *
 * The expensive part — one identifier pass per file, resolving references to
 * the file's non-exported top-level helpers — runs once per parsed file and is
 * cached on the compiler `SourceFile`, so the collectors share it and a file
 * re-parsed in watch mode (a new compiler node) is re-indexed.
 */
import { byCodepoint, callSiteCallers } from "@lunora/advisor";
import type {
    BindingElement,
    CallExpression,
    FunctionDeclaration,
    Identifier,
    Node as TsNode,
    ParameterDeclaration,
    SourceFile,
    Symbol as TsSymbol,
    VariableDeclaration,
    VariableDeclarationList,
} from "ts-morph";
import { Node, SyntaxKind, ts, VariableDeclarationKind } from "ts-morph";

import { compareCodeUnits } from "../../../../shared/compare-code-units";
import { diagnosticAt } from "../diagnostics";
import type { CallSiteScope, FunctionIR } from "../ir";
import { isBindingName } from "../reserved-words";
import { descendantsOfKind, isWriteTarget, outermostValueWrapper, unwrapExpression, unwrapToCallExpression } from "./ast";

type TopLevelDeclaration = FunctionDeclaration | VariableDeclaration;

/**
 * What code lexically belongs to: an export (by its exported name), a same-file
 * helper, or something attribution cannot follow — module scope (an inline
 * `http.route({ handler })`), a class body, a destructured declaration.
 */
type Owner = { declaration: TopLevelDeclaration; kind: "helper" } | { kind: "export"; name: string } | { kind: "untracked" };

/** How a helper is reached: the exports calling it, and whether untracked code also does. */
interface HelperReach {
    callers: ReadonlyArray<string>;
    untracked: boolean;
}

/** The per-file attribution index, keyed by compiler nodes so it never outlives a re-parse. */
interface FileAttribution {
    /** Exported top-level declaration → every name it is exported under, sorted. */
    exportNames: ReadonlyMap<ts.Node, ReadonlyArray<string>>;
    /** Non-exported top-level declaration (a helper) → how it is reached. */
    helperReach: ReadonlyMap<ts.Node, HelperReach>;
}

const INDEX_CACHE = new WeakMap<ts.SourceFile, FileAttribution>();

/** The top-level `function` / identifier-named `const` declarations of a file. */
const topLevelDeclarations = (sourceFile: SourceFile): TopLevelDeclaration[] =>
    sourceFile.getStatements().flatMap((statement): TopLevelDeclaration[] => {
        if (Node.isFunctionDeclaration(statement)) {
            return [statement];
        }

        return Node.isVariableStatement(statement) ? statement.getDeclarations().filter((declaration) => Node.isIdentifier(declaration.getNameNode())) : [];
    });

/** The value an export specifier's name node spells: `start` for `start`, `kebab-name` for `"kebab-name"`. */
const exportNameText = (node: TsNode): string => (Node.isStringLiteral(node) ? node.getLiteralValue() : node.getText());

/** The local names a top-level statement with the `export` keyword exports under their own names (`default` for an anonymous default). */
const keywordExportedNames = (statement: TsNode): [local: string, exported: string][] => {
    if (Node.isFunctionDeclaration(statement) || Node.isClassDeclaration(statement)) {
        const name = statement.getName();

        if (!statement.hasExportKeyword()) {
            return [];
        }

        return [[name ?? "default", statement.hasDefaultKeyword() ? "default" : (name ?? "default")]];
    }

    if (!Node.isVariableStatement(statement) || !statement.hasExportKeyword()) {
        return [];
    }

    return statement.getDeclarations().flatMap((declaration): [string, string][] => {
        const nameNode = declaration.getNameNode();

        if (Node.isIdentifier(nameNode)) {
            return [[nameNode.getText(), nameNode.getText()]];
        }

        return nameNode
            .getDescendantsOfKind(SyntaxKind.BindingElement)
            .flatMap((element): [string, string][] => (Node.isIdentifier(element.getNameNode()) ? [[element.getName(), element.getName()]] : []));
    });
};

/** The `[local, exported]` name pairs one top-level statement contributes: its `export` keyword, a local `export { … }`, `export default <identifier>`. */
const exportedNamesOfStatement = (statement: TsNode): [local: string, exported: string][] => {
    if (Node.isExportDeclaration(statement)) {
        return statement.hasModuleSpecifier() || statement.isTypeOnly()
            ? []
            : statement
                  .getNamedExports()
                  .filter((specifier) => !specifier.isTypeOnly())
                  .map((specifier): [string, string] => {
                      const local = exportNameText(specifier.getNameNode());
                      const alias = specifier.getAliasNode();

                      return [local, alias === undefined ? local : exportNameText(alias)];
                  });
    }

    const expression = Node.isExportAssignment(statement) && !statement.isExportEquals() ? statement.getExpression() : undefined;

    return Node.isIdentifier(expression) ? [[expression.getText(), "default"]] : keywordExportedNames(statement);
};

/** Per-file {@link exportNamesByLocalOf} indexes, keyed by the compiler node so a re-parse rebuilds them. */
const EXPORT_NAMES_CACHE = new WeakMap<ts.SourceFile, ReadonlyMap<string, ReadonlyArray<string>>>();

/**
 * Local top-level binding name → every name the module exports it under,
 * identifier names first, then code-point order, read syntactically (no type checker): the
 * `export` keyword on its declaration (`export const run`, `export function`,
 * a destructured `export const { check } = …`), each local specifier
 * (`export { run as start }` → `start`, `export { run as "kebab-name" }` →
 * `kebab-name`), and `export default run` → `default`. Re-exports
 * (`export { x } from "./other"`) and type-only specifiers name no local value.
 */
const exportNamesByLocalOf = (sourceFile: SourceFile): ReadonlyMap<string, ReadonlyArray<string>> => {
    const cached = EXPORT_NAMES_CACHE.get(sourceFile.compilerNode);

    if (cached !== undefined) {
        return cached;
    }

    const names = new Map<string, Set<string>>();

    for (const [local, exported] of sourceFile.getStatements().flatMap((statement) => exportedNamesOfStatement(statement))) {
        names.set(local, (names.get(local) ?? new Set()).add(exported));
    }

    // eslint-disable-next-line @typescript-eslint/no-use-before-define -- the ordering helper sits with the export-name helpers below
    const index = new Map([...names].map(([local, exported]) => [local, [...exported].toSorted(byExportPreference)] as const));

    EXPORT_NAMES_CACHE.set(sourceFile.compilerNode, index);

    return index;
};

/**
 * Every name a top-level `function`, variable or destructured binding is
 * exported under, sorted in code-point order (see {@link exportNamesByLocalOf});
 * `[]` for one the module does not export. A binding nested in a function is
 * never exported.
 */
const exportNamesOfDeclaration = (declaration: BindingElement | FunctionDeclaration | VariableDeclaration): ReadonlyArray<string> => {
    const statement = Node.isBindingElement(declaration) ? declaration.getFirstAncestorByKind(SyntaxKind.VariableStatement) : undefined;
    const variableStatement = Node.isVariableDeclaration(declaration) ? declaration.getVariableStatement() : undefined;
    const holder = Node.isFunctionDeclaration(declaration) ? declaration : (statement ?? variableStatement);

    if (holder === undefined || !Node.isSourceFile(holder.getParent())) {
        return [];
    }

    const name = Node.isFunctionDeclaration(declaration) ? (declaration.getName() ?? "default") : declaration.getName();

    return exportNamesByLocalOf(declaration.getSourceFile()).get(name) ?? [];
};

/**
 * Exported top-level declaration → every name it is exported under, sorted;
 * the attribution names an export site by the first, so the choice is stable.
 */
const exportNamesOf = (declarations: ReadonlyArray<TopLevelDeclaration>): Map<ts.Node, ReadonlyArray<string>> =>
    new Map(
        declarations.flatMap((declaration) => {
            const names = exportNamesOfDeclaration(declaration);

            return names.length === 0 ? [] : [[declaration.compilerNode, names] as const];
        }),
    );

/** A function literal, through parentheses and casts. Only such a binding is a helper; any other initializer runs code at module load. */
const isFunctionValued = (initializer: TsNode | undefined): boolean => {
    const expression = unwrapExpression(initializer);

    return expression !== undefined && (Node.isArrowFunction(expression) || Node.isFunctionExpression(expression));
};

/**
 * The ONE mapping from where code sits to who owns it. Walks to the top-level
 * container: an `export default <expression>` is the `default` export; a
 * top-level `function` or identifier-named `const` is its export, or a helper
 * when it is a function. Anything else is untracked: module scope, a class, a
 * destructured declaration, and a top-level `const` whose initializer runs code
 * (`const x = http.route({...})`), because that code runs at module load, not
 * when a caller reaches it.
 */
const ownerOf = (node: TsNode, exportNames: ReadonlyMap<ts.Node, ReadonlyArray<string>>): Owner => {
    for (const ancestor of node.getAncestors()) {
        if (Node.isExportAssignment(ancestor) && !ancestor.isExportEquals()) {
            return { kind: "export", name: "default" };
        }

        const isTopLevel =
            (Node.isFunctionDeclaration(ancestor) && Node.isSourceFile(ancestor.getParent())) ||
            (Node.isVariableDeclaration(ancestor) &&
                Node.isSourceFile(ancestor.getVariableStatement()?.getParent()) &&
                Node.isIdentifier(ancestor.getNameNode()));

        if (isTopLevel && (Node.isFunctionDeclaration(ancestor) || Node.isVariableDeclaration(ancestor))) {
            const name = exportNames.get(ancestor.compilerNode)?.[0];

            if (name !== undefined) {
                return { kind: "export", name };
            }

            return Node.isFunctionDeclaration(ancestor) || isFunctionValued(ancestor.getInitializer())
                ? { declaration: ancestor, kind: "helper" }
                : { kind: "untracked" };
        }
    }

    return { kind: "untracked" };
};

/**
 * A reference that only names the helper's TYPE — `typeof helper`,
 * `Parameters<typeof helper>`, an annotation, an `implements` / interface
 * heritage clause — not a use of its value, so it is not a call. A value passed
 * on (`run(helper)`, `{ helper }`) is kept, and so is a class's `extends`
 * expression (`extends mixin(helper)`), which runs.
 */
const isTypePosition = (identifier: Identifier): boolean => {
    for (const ancestor of identifier.getAncestors()) {
        if (Node.isExpressionWithTypeArguments(ancestor)) {
            const clause = ancestor.getParent();
            const isClassExtends =
                Node.isHeritageClause(clause) &&
                clause.getToken() === SyntaxKind.ExtendsKeyword &&
                (Node.isClassDeclaration(clause.getParent()) || Node.isClassExpression(clause.getParent()));

            return !isClassExtends;
        }

        if (ts.isTypeNode(ancestor.compilerNode)) {
            return true;
        }
    }

    return false;
};

/**
 * Whether `identifier` names a VALUE: not the member name of `x.k`, not the key
 * of `{ k: v }` or of a method `{ k() {} }`, and not in a type position
 * (`typeof x`, an annotation).
 */
const isValueIdentifier = (identifier: Identifier): boolean => {
    const parent = identifier.getParent();
    const isMemberName = Node.isPropertyAccessExpression(parent) && parent.getNameNode() === identifier;
    const isKey = (Node.isPropertyAssignment(parent) || Node.isMethodDeclaration(parent)) && parent.getNameNode() === identifier;

    return !isMemberName && !isKey && !isTypePosition(identifier);
};

/** The symbol an identifier refers to — a shorthand property (`{ helper }`) names its value, not the property. */
const referencedSymbolOf = (identifier: Identifier): TsSymbol | undefined => {
    const parent = identifier.getParent();

    return Node.isShorthandPropertyAssignment(parent) && parent.getNameNode() === identifier ? parent.getValueSymbol() : identifier.getSymbol();
};

/** The declaration an identifier's {@link referencedSymbolOf} symbol points at, or `undefined` when it has none. */
const declarationOf = (identifier: Identifier): TsNode | undefined => {
    const symbol = referencedSymbolOf(identifier);

    return symbol?.getValueDeclaration() ?? symbol?.getDeclarations()[0];
};

/** Per-binding {@link isReassignedBinding} verdicts, keyed on the compiler node so a re-parse recomputes. */
const REASSIGNED_CACHE = new WeakMap<ts.Node, boolean>();

/** A TypeScript standard-library declaration file (`…/typescript/lib/lib.es2015.d.ts`). */
const TYPESCRIPT_LIB_FILE = /\/typescript\/lib\/lib\.[^/]+\.d\.ts$/u;

/**
 * Whether `sourceFile` declares the platform: TypeScript's own `lib.*.d.ts` or
 * `@types/node`. Matched by path, not by `isDeclarationFile()` alone — since
 * TS 5 that is also true for a user's `keys.d.v2.ts`, which codegen discovers
 * and which holds real code.
 */
const isLibraryDeclarationFile = (sourceFile: SourceFile): boolean => {
    const path = sourceFile.getFilePath();

    return sourceFile.isDeclarationFile() && (TYPESCRIPT_LIB_FILE.test(path) || path.includes("/@types/node/"));
};

/** A declaration that creates a named binding whose writes {@link isReassignedBinding} can look for. */
type Binding = BindingElement | FunctionDeclaration | ParameterDeclaration | VariableDeclaration;

/**
 * The `const` / `let` / `var` list `binding` belongs to through its own
 * destructuring pattern, or `undefined` for a parameter, a `catch` binding or a
 * `function`. Read from the binding's own declaration: the nearest enclosing
 * list is wrong for a parameter of a callback that a `const` initializer holds
 * (`const rows = q.filter(({ m }) => …)`).
 */
const declarationListOf = (binding: Binding): VariableDeclarationList | undefined => {
    let declaration: TsNode = binding;

    while (Node.isBindingElement(declaration)) {
        // A binding element's parent is its pattern; the pattern's parent is what declares it.
        declaration = declaration.getParentOrThrow().getParentOrThrow();
    }

    const list = Node.isVariableDeclaration(declaration) ? declaration.getParent() : undefined;

    return Node.isVariableDeclarationList(list) ? list : undefined;
};

/** The function (or file) whose body can hold a write to `binding`: the whole of it, not only the part after the declaration. */
const writeScopeOf = (binding: Binding): TsNode =>
    Node.isFunctionDeclaration(binding)
        ? binding.getSourceFile()
        : (binding.getFirstAncestor((ancestor) => Node.isFunctionLikeDeclaration(ancestor) || Node.isArrowFunction(ancestor)) ?? binding.getSourceFile());

/**
 * Whether the binding a declaration creates is assigned after it: a parameter,
 * a `let` / `var` (or an element of either) or a `function` declaration whose
 * name is written anywhere in its scope (`x = other`, `({ x } = other)`,
 * `x++`). A `const` never is.
 *
 * Neither is a platform global (`declare var URL`, `console`): a
 * {@link isLibraryDeclarationFile} holds no assignment, and its scope is the
 * whole file, so scanning it walked every identifier of the ~40k-line
 * `lib.dom.d.ts` on each codegen run — ~1s per run, ~15s under v8 coverage.
 */
const isReassignedBinding = (binding: Binding): boolean => {
    const nameNode = binding.getNameNode();

    if (
        !Node.isIdentifier(nameNode) ||
        declarationListOf(binding)?.getDeclarationKind() === VariableDeclarationKind.Const ||
        isLibraryDeclarationFile(binding.getSourceFile())
    ) {
        return false;
    }

    let reassigned = REASSIGNED_CACHE.get(binding.compilerNode);

    if (reassigned === undefined) {
        const scope = writeScopeOf(binding);
        const name = nameNode.getText();

        reassigned = scope
            .getDescendantsOfKind(SyntaxKind.Identifier)
            .some(
                (identifier) =>
                    identifier !== nameNode &&
                    identifier.getText() === name &&
                    isWriteTarget(identifier) &&
                    declarationOf(identifier)?.compilerNode === binding.compilerNode,
            );
        REASSIGNED_CACHE.set(binding.compilerNode, reassigned);
    }

    return reassigned;
};

/** What {@link assignedValuesOf} found: the values written, and whether every write to the binding was understood. */
interface AssignedValues {
    /** `false` when a write was not modelled (a destructuring target, a `for…of` target), so `values` may be partial. */
    complete: boolean;
    /** What a write appends to the value the binding already held (`key + x`, `key += x`): the appended expression. */
    extensions: ReadonlyArray<TsNode>;
    values: ReadonlyArray<TsNode>;
}

/** Per-binding {@link assignedValuesOf} results, keyed on the compiler node so a re-parse recomputes. */
const ASSIGNED_VALUES_CACHE = new WeakMap<ts.Node, AssignedValues>();

/** The assignment operators whose right side becomes (or, for `||=` / `??=` / `&&=`, may become) the binding's value. */
const VALUE_ASSIGNMENT_OPERATORS: ReadonlySet<SyntaxKind> = new Set([
    SyntaxKind.AmpersandAmpersandEqualsToken,
    SyntaxKind.BarBarEqualsToken,
    SyntaxKind.EqualsToken,
    SyntaxKind.QuestionQuestionEqualsToken,
]);

/**
 * Whether `value` is the binding's own value with something appended (`key + x`, `` `${key}x` ``): it keeps whatever
 * prefix the binding held, so it is no new source, like a `+=`.
 */
const extendsOwnValue = (value: TsNode, isBinding: (node: TsNode | undefined) => boolean): boolean => {
    const unwrapped = unwrapExpression(value);

    if (Node.isBinaryExpression(unwrapped)) {
        return unwrapped.getOperatorToken().getKind() === SyntaxKind.PlusToken && isBinding(unwrapExpression(unwrapped.getLeft()));
    }

    if (Node.isTemplateExpression(unwrapped)) {
        const [first] = unwrapped.getTemplateSpans();

        return unwrapped.getHead().getLiteralText() === "" && first !== undefined && isBinding(unwrapExpression(first.getExpression()));
    }

    return false;
};

/** How one write to a binding counts: a value it takes, one derived from its old value, or one the scan does not model. */
type WriteKind = { kind: "derived" } | { kind: "extension"; value: TsNode } | { kind: "unmodelled" } | { kind: "value"; value: TsNode };

/** Classify the write `reference` (an identifier that is a write target) makes. */
const classifyWrite = (reference: TsNode, isBinding: (node: TsNode | undefined) => boolean): WriteKind => {
    const target = outermostValueWrapper(reference);
    const parent = target.getParent();

    if (Node.isBinaryExpression(parent) && parent.getLeft() === target) {
        const right = parent.getRight();
        const operator = parent.getOperatorToken().getKind();

        if (operator === SyntaxKind.PlusEqualsToken || (VALUE_ASSIGNMENT_OPERATORS.has(operator) && extendsOwnValue(right, isBinding))) {
            return { kind: "extension", value: right };
        }

        return VALUE_ASSIGNMENT_OPERATORS.has(operator) ? { kind: "value", value: right } : { kind: "derived" };
    }

    return Node.isPrefixUnaryExpression(parent) || Node.isPostfixUnaryExpression(parent) ? { kind: "derived" } : { kind: "unmodelled" };
};

/**
 * The right-hand side of every plain assignment to the `let` / `var` `binding` creates, anywhere in its scope
 * (`key = args.key`, `(key) = args.key`, `key ??= args.key`). The same symbol-resolved scan and target normalization
 * as {@link isReassignedBinding}, so loops and closures are covered wherever the write sits.
 *
 * A write that appends to the old value (`+=`, an assignment that extends the binding's own value, see
 * {@link extendsOwnValue}) is collected as an `extension` instead: it keeps the prefix the binding held, so it is only
 * as scoped as that prefix. The other compound operators and `++` / `--` derive from the old value and are not
 * collected. A write that is not modelled at all (destructuring assignment, a `for…of` / `for…in` target) makes the result `complete: false`, so
 * a caller keeps the check it had before rather than treat `values` as everything the binding may hold.
 */
const assignedValuesOf = (binding: VariableDeclaration): AssignedValues => {
    const nameNode = binding.getNameNode();

    if (!Node.isIdentifier(nameNode) || isLibraryDeclarationFile(binding.getSourceFile())) {
        return { complete: true, extensions: [], values: [] };
    }

    let found = ASSIGNED_VALUES_CACHE.get(binding.compilerNode);

    if (found === undefined) {
        const name = nameNode.getText();
        const isBinding = (node: TsNode | undefined): boolean =>
            Node.isIdentifier(node) && node.getText() === name && declarationOf(node)?.compilerNode === binding.compilerNode;
        const extensions: TsNode[] = [];
        const values: TsNode[] = [];
        let complete = true;

        for (const reference of writeScopeOf(binding).getDescendantsOfKind(SyntaxKind.Identifier)) {
            if (reference === nameNode || !isBinding(reference) || !isWriteTarget(reference)) {
                continue;
            }

            const write = classifyWrite(reference, isBinding);

            switch (write.kind) {
                case "extension": {
                    extensions.push(write.value);

                    break;
                }

                case "unmodelled": {
                    complete = false;

                    break;
                }

                case "value": {
                    values.push(write.value);

                    break;
                }

                default: {
                    // "derived": a write from the old value, no new source.
                    break;
                }
            }
        }

        found = { complete, extensions, values };
        ASSIGNED_VALUES_CACHE.set(binding.compilerNode, found);
    }

    return found;
};

/** The symbols and spellings of the helpers' own names, for the one identifier pass. */
const helperNamesOf = (helpers: ReadonlyArray<TopLevelDeclaration>): { bySymbol: Map<ts.Symbol, ts.Node>; nameNodes: Set<ts.Node>; spellings: Set<string> } => {
    const bySymbol = new Map<ts.Symbol, ts.Node>();
    const nameNodes = new Set<ts.Node>();
    const spellings = new Set<string>();

    for (const helper of helpers) {
        const nameNode = helper.getNameNode();
        const symbol = nameNode?.getSymbol()?.compilerSymbol;

        if (nameNode !== undefined && symbol !== undefined) {
            bySymbol.set(symbol, helper.compilerNode);
            nameNodes.add(nameNode.compilerNode);
            spellings.add(nameNode.getText());
        }
    }

    return { bySymbol, nameNodes, spellings };
};

/**
 * Every value reference to each helper, as the {@link Owner} of the code making
 * it — ONE identifier pass over the file, with the type checker consulted only
 * for identifiers spelled like a helper.
 */
const helperReferencesOf = (
    sourceFile: SourceFile,
    helpers: ReadonlyArray<TopLevelDeclaration>,
    exportNames: ReadonlyMap<ts.Node, ReadonlyArray<string>>,
): Map<ts.Node, Owner[]> => {
    const { bySymbol, nameNodes, spellings } = helperNamesOf(helpers);
    const references = new Map<ts.Node, Owner[]>();

    for (const identifier of descendantsOfKind(sourceFile, SyntaxKind.Identifier)) {
        if (!spellings.has(identifier.getText()) || nameNodes.has(identifier.compilerNode) || isTypePosition(identifier)) {
            continue;
        }

        const symbol = referencedSymbolOf(identifier)?.compilerSymbol;
        const helper = symbol === undefined ? undefined : bySymbol.get(symbol);

        if (helper !== undefined) {
            references.set(helper, [...(references.get(helper) ?? []), ownerOf(identifier, exportNames)]);
        }
    }

    return references;
};

/**
 * Helper → how it is reached: the fixed point of "an export referencing a helper
 * calls it; untracked code referencing it makes it untracked; a helper
 * referencing a helper passes its callers (and untracked-ness) on". Cycles
 * converge because both only grow.
 */
const helperReachOf = (helpers: ReadonlyArray<TopLevelDeclaration>, references: ReadonlyMap<ts.Node, Owner[]>): Map<ts.Node, HelperReach> => {
    const callers = new Map<ts.Node, Set<string>>(helpers.map((helper) => [helper.compilerNode, new Set<string>()]));
    const untracked = new Set<ts.Node>();
    const sizeOf = (helper: ts.Node): number => (callers.get(helper)?.size ?? 0) + (untracked.has(helper) ? 1 : 0);
    // Fold one reference into `helper`'s reach; true when that grew it.
    const absorb = (helper: ts.Node, owner: Owner): boolean => {
        const before = sizeOf(helper);
        const reached = callers.get(helper);
        const inherited = owner.kind === "helper" ? owner.declaration.compilerNode : undefined;

        if (owner.kind === "export") {
            reached?.add(owner.name);
        }

        for (const name of inherited === undefined ? [] : (callers.get(inherited) ?? [])) {
            reached?.add(name);
        }

        if (owner.kind === "untracked" || (inherited !== undefined && untracked.has(inherited))) {
            untracked.add(helper);
        }

        return sizeOf(helper) !== before;
    };
    let changed = true;

    while (changed) {
        changed = false;

        for (const [helper, owners] of references) {
            for (const owner of owners) {
                changed = absorb(helper, owner) || changed;
            }
        }
    }

    return new Map([...callers].map(([helper, names]) => [helper, { callers: [...names].toSorted(compareCodeUnits), untracked: untracked.has(helper) }]));
};

/** Build (or reuse) the attribution index of one parsed file. */
const attributionOf = (sourceFile: SourceFile): FileAttribution => {
    const cached = INDEX_CACHE.get(sourceFile.compilerNode);

    if (cached !== undefined) {
        return cached;
    }

    const declarations = topLevelDeclarations(sourceFile);
    const exportNames = exportNamesOf(declarations);
    const helpers = declarations.filter((declaration) => !exportNames.has(declaration.compilerNode));
    const index: FileAttribution = {
        exportNames,
        helperReach: helpers.length === 0 ? new Map() : helperReachOf(helpers, helperReferencesOf(sourceFile, helpers, exportNames)),
    };

    INDEX_CACHE.set(sourceFile.compilerNode, index);

    return index;
};

/**
 * The {@link CallSiteScope} of a call site: the export it sits in, the same-file
 * helper it sits in together with how that helper is reached, or module scope
 * (which covers every container attribution cannot follow).
 */
const callSiteScopeOf = (node: TsNode): CallSiteScope => {
    const index = attributionOf(node.getSourceFile());
    const owner = ownerOf(node, index.exportNames);

    switch (owner.kind) {
        case "export": {
            return { kind: "export", name: owner.name };
        }
        case "helper": {
            const name = owner.declaration.getName();
            const reach = index.helperReach.get(owner.declaration.compilerNode);

            // A helper is never an unnamed `function` (that only parses as `export default`).
            if (name === undefined || reach === undefined) {
                throw new Error(`call-site attribution: helper at ${owner.declaration.getSourceFile().getFilePath()} is not indexed`);
            }

            return { callers: reach.callers, kind: "helper", name, ...(reach.untracked ? { untracked: true as const } : {}) };
        }
        default: {
            return { kind: "module" };
        }
    }
};

type Visibility = FunctionIR["visibility"];

/**
 * The exported names reaching a scope, when they are ALL of its callers. `undefined`
 * when untracked code also reaches it (its named callers are not the whole story),
 * or when nothing does. Every "only admins / only internal callers" rule reads this,
 * so a helper that module-scope code also calls is never judged by its named callers alone.
 */
const completeCallersOf = (scope: CallSiteScope): ReadonlyArray<string> | undefined => {
    if (scope.kind === "helper" && scope.untracked === true) {
        return undefined;
    }

    const callers = callSiteCallers(scope);

    return callers.length === 0 ? undefined : callers;
};

/**
 * The visibility a site is reachable at through its callers, failing toward
 * reporting: `public` when any caller is public; `undefined` — report as if
 * public — when any caller is not a registered function, when untracked code
 * reaches the helper, or when nothing does; else `internal`.
 */
const callerVisibilityOf = (scope: CallSiteScope, visibilityOf: (exportName: string) => Visibility | undefined): Visibility | undefined => {
    const visibilities = new Set(callSiteCallers(scope).map((exportName) => visibilityOf(exportName)));

    if (visibilities.has("public")) {
        return "public";
    }

    return completeCallersOf(scope) === undefined || visibilities.has(undefined) ? undefined : "internal";
};

/** Stamp each row with its {@link callerVisibilityOf} visibility, read off the registered functions of its file. */
const withCallerVisibility = <Row extends { file: string; scope: CallSiteScope }>(
    rows: ReadonlyArray<Row>,
    functions: ReadonlyArray<Pick<FunctionIR, "exportName" | "filePath" | "visibility">>,
): (Row & { visibility?: Visibility })[] => {
    // Keyed on file + export because two modules may export the same name.
    const visibilityByKey = new Map(functions.map((entry) => [`${entry.filePath}:${entry.exportName}`, entry.visibility]));

    return rows.map((row) => {
        const visibility = callerVisibilityOf(row.scope, (exportName) => visibilityByKey.get(`${row.file}:${exportName}`));

        return visibility === undefined ? row : { ...row, visibility };
    });
};

/** An ASCII JavaScript identifier, the names emit can spell as `lunora_x.<name>`. */
const IDENTIFIER_NAME = /^[$A-Z_a-z][\w$]*$/u;

/**
 * Whether `name` can be emitted as a property access on the generated module
 * namespace (`lunora_x.<name>`): an identifier, reserved words included. A
 * string-literal export alias (`export { run as "kebab-name" }`) is not, so it
 * is never registered.
 */
const isAddressableExportName = (name: string): boolean => IDENTIFIER_NAME.test(name);

/**
 * The name a lint row or call site names an exported top-level declaration
 * by: its first ADDRESSABLE export name — the one procedures register under
 * and attribution names its sites by — or, for a declaration without one (a
 * destructured `export const { … }`, a string-only alias), its own name.
 * `undefined` when the module does not export it at all.
 */
const exportedNameOf = (declaration: TopLevelDeclaration): string | undefined => {
    const names = exportNamesOfDeclaration(declaration);

    if (names.length === 0) {
        return Node.isVariableDeclaration(declaration) && declaration.getVariableStatement()?.hasExportKeyword() === true ? declaration.getName() : undefined;
    }

    return names.find((name) => isAddressableExportName(name)) ?? declaration.getName();
};

/**
 * The top-level variable declarations `sourceFile` exports, however it spells
 * the export: the `export` keyword, a local `export { a as b }` specifier, or
 * `export default a`. The per-procedure feeders walk these, so a procedure
 * exported only by a specifier gets the same lints as `export const`.
 */
const exportedVariableDeclarationsOf = (sourceFile: SourceFile): VariableDeclaration[] =>
    sourceFile
        .getVariableStatements()
        .flatMap((statement) => statement.getDeclarations())
        .filter((declaration) => exportedNameOf(declaration) !== undefined);

/**
 * The name a registration that is NOT a procedure (an agent, container,
 * workflow, queue, shape, migration, identity, env) registers under, or
 * `undefined` when it must not register:
 *
 * - with the `export` keyword, its own (local) name — whatever other aliases
 * it also has, so adding `export { zeta as alpha }` never renames a deployed
 * class, queue, workflow or container;
 * - otherwise (a pure rename, `const x = …; export { x as y }`), the first
 * alias the emitted code can use: for a `"binding"` kind — whose name the
 * generated code imports, declares or derives a class / binding name from —
 * an identifier that is not a reserved word and not `default`; for a
 * `"member"` kind — read off the module namespace (`lunora_x.<name>`) — any
 * identifier, `default` included;
 * - with no such name (only `export default x`, or only a reserved or string
 * name for a binding kind): `undefined`, and `procedure_not_registered` names
 * the cause.
 */
const addressableExportNameOf = (declaration: VariableDeclaration, use: "binding" | "member"): string | undefined => {
    if (!Node.isIdentifier(declaration.getNameNode())) {
        return undefined;
    }

    if (declaration.getVariableStatement()?.hasExportKeyword() === true) {
        return declaration.getName();
    }

    return exportNamesOfDeclaration(declaration).find((name) => (use === "binding" ? isBindingName(name) : isAddressableExportName(name)));
};

/**
 * The exported `const x = factory(...)` declarations of `source` whose callee `isFactory` accepts, each under its
 * {@link addressableExportNameOf} name. Throws on an exported destructuring of such a call.
 */
const exportedFactoryCalls = function* (
    source: SourceFile,
    factory: string,
    isFactory: (callee: TsNode) => boolean,
    use: "binding" | "member",
): Generator<{ call: CallExpression; declaration: VariableDeclaration; exportName: string; nameNode: TsNode }> {
    for (const declaration of source.getVariableDeclarations()) {
        const call = unwrapToCallExpression(declaration.getInitializer());

        if (!call || !isFactory(call.getExpression())) {
            continue;
        }

        const nameNode = declaration.getNameNode();

        // Only the `export` keyword can export a destructuring; an unexported one is a local.
        if (!Node.isIdentifier(nameNode)) {
            if (declaration.getVariableStatement()?.hasExportKeyword() !== true) {
                continue;
            }

            throw diagnosticAt(nameNode, `${factory} exports must be plain named exports (no destructuring)`);
        }

        const exportName = addressableExportNameOf(declaration, use);

        if (exportName !== undefined) {
            yield { call, declaration, exportName, nameNode };
        }
    }
};

/**
 * Export-name order: identifier names first (the ones registrations and lint
 * rows can address), then code-point order, so the first name is stable and
 * never a string-literal alias while an identifier one exists.
 */
const byExportPreference = (left: string, right: string): number =>
    Number(IDENTIFIER_NAME.test(right)) - Number(IDENTIFIER_NAME.test(left)) || byCodepoint(left, right);

export {
    addressableExportNameOf,
    assignedValuesOf,
    callSiteScopeOf,
    completeCallersOf,
    declarationOf,
    exportedFactoryCalls,
    exportedNameOf,
    exportedVariableDeclarationsOf,
    exportNamesByLocalOf,
    exportNamesOfDeclaration,
    isAddressableExportName,
    isLibraryDeclarationFile,
    isReassignedBinding,
    isTypePosition,
    isValueIdentifier,
    referencedSymbolOf,
    withCallerVisibility,
};
