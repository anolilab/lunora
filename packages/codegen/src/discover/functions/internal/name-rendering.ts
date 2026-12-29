import { posix } from "node:path";

import type { ImportDeclaration, SourceFile, Symbol as TsSymbol, Type } from "ts-morph";
import { Node, SyntaxKind } from "ts-morph";

/** Path segment marking a generated file. */
const GENERATED_DIRECTORY_SEGMENT = "/_generated/";

/**
 * Whether every declaration of `type` lives in a script-mode file — i.e. the
 * name is GLOBAL, resolving from anywhere without an import. `lib.*.d.ts` and an
 * app's own ambient `declare global` are the whole population.
 *
 * A file with a module symbol declares module-scoped names, so a `.d.ts` inside
 * `node_modules` is emphatically not global. Assuming otherwise is what put
 * unimported package types into `_generated/` as TS2304 (issue #509).
 */
const isGloballyDeclared = (type: Type): boolean => {
    const declarations = [type.getSymbol(), type.getAliasSymbol()].flatMap((candidate) => candidate?.getDeclarations() ?? []);

    return declarations.length > 0 && declarations.every((declaration) => declaration.getSourceFile().getSymbol() === undefined);
};

/**
 * How `_generated/` can name a type the checker would print bare: the module
 * specifier to qualify it with, and the name that module exports it under.
 *
 * The two differ for a DEFAULT import, where the local binding is an alias the
 * exporting module never agreed to — `import Boxed from "./def"` has to be
 * written `import("./def").default`, not `import("./def").Boxed`.
 */
interface QualifiedImport {
    /** The name the module exports it under — `"default"` for a default export. */
    exportName: string;
    /** The specifier a package was written with, or the resolved file a relative import names (see {@link emittedSpecifierFor}). */
    specifier: string;
}

/**
 * `ModuleDeclaration.getName()` keeps the quotes for a string-literal module
 * name (`"virtual:thing"`), which is what distinguishes an ambient MODULE from a
 * `declare global` / namespace block.
 */
const AMBIENT_MODULE_NAME_RE = /^(?<quote>["'])(?<specifier>.*)\k<quote>$/su;

/**
 * The specifier of the ambient `declare module "…"` block `declaration` sits
 * inside, or `undefined` when it is not in one.
 *
 * A script-mode `.d.ts` normally declares globals — which is why one is exempt
 * from the bare-name rule — but it can also carry `declare module "spec" { … }`
 * blocks whose members are MODULE-scoped and reachable only through an import.
 * That is the ordinary packaging of `declare module "*.svg"`, of a hand-written
 * shim for an untyped dependency, and of older DefinitelyTyped layouts, so the
 * file-level test alone let those names out bare (issue #511).
 *
 * Nearest ancestor wins, and a `declare global` block is skipped by the quoting
 * rule rather than by name — `global` is an identifier there, never a literal.
 */
const ambientModuleSpecifier = (declaration: Node): string | undefined => {
    for (const ancestor of declaration.getAncestors()) {
        if (Node.isModuleDeclaration(ancestor)) {
            const match = AMBIENT_MODULE_NAME_RE.exec(ancestor.getName());

            if (match?.groups?.specifier !== undefined) {
                return match.groups.specifier;
            }
        }
    }

    return undefined;
};

/**
 * Per-module export lookup, memoised.
 *
 * `getExport` misses `export * from "…"` re-exports (how the umbrella republishes
 * `@lunora/server`), so fall back to the costly `getExportSymbols`. A namespace import makes the
 * caller's already-imported check always true, hence the cache. Keyed on the compiler symbol,
 * which a re-parse replaces, so an entry cannot outlive its program.
 */
const MODULE_EXPORT_CACHE = new WeakMap<object, Map<string, TsSymbol | undefined>>();

const moduleExport = (moduleFile: SourceFile, name: string): TsSymbol | undefined => {
    const moduleSymbol = moduleFile.getSymbol();

    if (moduleSymbol === undefined) {
        return undefined;
    }

    let byName = MODULE_EXPORT_CACHE.get(moduleSymbol.compilerSymbol);

    if (byName === undefined) {
        byName = new Map<string, TsSymbol | undefined>();
        MODULE_EXPORT_CACHE.set(moduleSymbol.compilerSymbol, byName);
    }

    if (!byName.has(name)) {
        byName.set(name, moduleSymbol.getExport(name) ?? moduleFile.getExportSymbols().find((symbol) => symbol.getName() === name));
    }

    return byName.get(name);
};

/** Whether `importDeclaration` reaches `name` by name — named, or through a namespace alias `_generated/` does not have either. */
const bindsByName = (importDeclaration: ImportDeclaration, name: string): boolean =>
    importDeclaration.getNamespaceImport() !== undefined || importDeclaration.getNamedImports().some((entry) => entry.getName() === name);

/**
 * Whether `importDeclaration` brings `name` in from an ambient
 * `declare module "…"` block.
 *
 * Matched on the specifier TEXT, because an ambient module declaration has no
 * source file for `getModuleSpecifierSourceFile()` to resolve to — the symbol
 * identity check every other path uses has nothing to compare against here.
 */
const matchesAmbientModule = (importDeclaration: ImportDeclaration, ambientSpecifier: string, name: string): string | undefined =>
    importDeclaration.getModuleSpecifierValue() === ambientSpecifier && bindsByName(importDeclaration, name) ? name : undefined;

/**
 * Whether `importDeclaration`'s DEFAULT binding resolves to `declaration`.
 *
 * A default import's local name says nothing about the export it came from, so
 * this matches by resolving the binding rather than by comparing names — and the
 * name it must be written under is `default`, whatever the local alias is.
 */
const matchesDefaultImport = (importDeclaration: ImportDeclaration, declaration: Node): string | undefined => {
    const defaultImport = importDeclaration.getDefaultImport();

    if (defaultImport === undefined) {
        return undefined;
    }

    const bound = defaultImport.getSymbol();

    return (bound?.getAliasedSymbol() ?? bound)?.getDeclarations().includes(declaration) === true ? "default" : undefined;
};

/** Whether `importDeclaration` brings `name` in from the module that declares it, through any re-export chain. */
const matchesNamedImport = (importDeclaration: ImportDeclaration, declaration: Node, name: string): string | undefined => {
    if (!bindsByName(importDeclaration, name)) {
        return undefined;
    }

    const moduleFile = importDeclaration.getModuleSpecifierSourceFile();
    const exported = moduleFile === undefined ? undefined : moduleExport(moduleFile, name);
    const target = exported?.getAliasedSymbol() ?? exported;

    return target?.getDeclarations().includes(declaration) === true ? name : undefined;
};

/** A specifier resolved from the handler's own directory rather than from a package name. */
const RELATIVE_SPECIFIER_RE = /^\.\.?(?:$|\/)/u;

/**
 * The extension a module is written as once emitted, keyed by the extension its
 * file has on disk. TypeScript's own resolution substitutes in this direction —
 * `.js` finds `.ts`, `.mjs` finds `.mts` — and only within a family, which is why
 * `.mts` and `.cts` cannot borrow the plain `.js` that `.ts`/`.tsx`/`.d.ts` use.
 *
 * `.d.ts` earns its own key because ts-morph reports it whole rather than as
 * `.ts`, so a declaration file misses a map that lists only the four source
 * extensions — and `index.d.ts` is a directory-index candidate under every
 * resolution mode, which is how a hand-written shim directory used to slip
 * through this with the blanket suffix still on it.
 */
const EMITTED_EXTENSIONS = new Map([
    [".cjs", ".cjs"],
    [".cts", ".cjs"],
    [".d.ts", ".js"],
    [".js", ".js"],
    [".jsx", ".jsx"],
    [".mjs", ".mjs"],
    [".mts", ".mjs"],
    [".ts", ".js"],
    [".tsx", ".js"],
]);

/**
 * Name the module a handler imported from by the file it RESOLVED to, with the extension that
 * file is emitted as.
 *
 * `emit/qualifiers.ts` only appends `.js` to an extensionless relative qualifier, and generated
 * files are consumed under NodeNext. That is wrong for a directory import (`index.ts`), a
 * `.mts`/`.cts` file (emitted `.mjs`/`.cjs`) and a written `.ts` extension, which is illegal
 * without `allowImportingTsExtensions`. So the specifier is rebuilt from the resolved path, not
 * edited as text.
 *
 * Left as written: a package specifier, an unresolved or ambient import, and a file in no family
 * we emit (a `.json` module's extension is part of its name).
 */
const emittedSpecifierFor = (handlerFile: SourceFile, importDeclaration: ImportDeclaration): string | undefined => {
    const written = importDeclaration.getModuleSpecifierValue();

    if (!RELATIVE_SPECIFIER_RE.test(written)) {
        return undefined;
    }

    const moduleFile = importDeclaration.getModuleSpecifierSourceFile();
    const extension = moduleFile === undefined ? undefined : EMITTED_EXTENSIONS.get(moduleFile.getExtension());

    if (moduleFile === undefined || extension === undefined) {
        return undefined;
    }

    // ts-morph normalises every path it reports to forward slashes, so the POSIX
    // helpers are the right ones here on Windows too.
    const target = `${posix.join(moduleFile.getDirectoryPath(), moduleFile.getBaseNameWithoutExtension())}${extension}`;
    const rebased = posix.relative(handlerFile.getDirectoryPath(), target);

    return rebased.startsWith(".") ? rebased : `./${rebased}`;
};

/**
 * The module specifier the handler's file imports `name` from, when that import
 * resolves to `declaration` — the literal string the user wrote, never a
 * resolved path. `undefined` when the module does not import it.
 *
 * Resolved through the alias chain, not by comparing source files: an umbrella re-export means
 * the file an import resolves to is rarely the one that declares the type.
 *
 * Do not use `type.getText(node).includes("import(")`: it renders type arguments too, so an
 * imported wrapper around an out-of-scope type would print bare (TS2304).
 */
const importSpecifierFor = (handlerFile: SourceFile, declaration: Node, name: string): QualifiedImport | undefined => {
    const ambientSpecifier = ambientModuleSpecifier(declaration);

    for (const importDeclaration of handlerFile.getImportDeclarations()) {
        // The matchers answer only WHICH EXPORT was reached. The specifier is
        // built once, here, so no matcher can be added later that forgets it.
        const exportName =
            ambientSpecifier === undefined
                ? (matchesDefaultImport(importDeclaration, declaration) ?? matchesNamedImport(importDeclaration, declaration, name))
                : matchesAmbientModule(importDeclaration, ambientSpecifier, name);

        if (exportName !== undefined) {
            return { exportName, specifier: emittedSpecifierFor(handlerFile, importDeclaration) ?? importDeclaration.getModuleSpecifierValue() };
        }
    }

    return undefined;
};

/**
 * Whether `specifier` is one the emitted file cannot resolve.
 *
 * A `tsconfig` `paths` alias resolves only under the authoring project's own config, not under
 * whatever compiles `_generated/`. Matched against the configured patterns, since an alias can be
 * spelled anything.
 */
const isUnresolvableSpecifier = (specifier: string, node: Node): boolean =>
    Object.keys(node.getProject().getCompilerOptions().paths ?? {}).some((pattern) => {
        const star = pattern.indexOf("*");

        return star === -1 ? specifier === pattern : specifier.startsWith(pattern.slice(0, star)) && specifier.endsWith(pattern.slice(star + 1));
    });

/**
 * How `_generated/` can name a declaration the handler refers to.
 *
 * One question, asked once, with three answers — because there are exactly three
 * things the emitter can do with a name.
 *
 * `verbatim` prints what the checker printed: either the name resolves from
 * anywhere (a global, or `Doc`/`Id`, which the generated files import), or the
 * checker already rendered it as a self-contained `import("…")` qualifier
 * because it is not in scope at the handler either.
 *
 * `qualify` means the checker prints it BARE, which does not resolve from
 * `_generated/`, but the handler's own import says which module to name it from,
 * so it can be rewritten as `import("<specifier>").<export>`.
 *
 * `expand` means it prints bare and no specifier can reach it — declared in the
 * handler's own module, or behind a `paths` alias that resolves nowhere else.
 * Only its structure can be reproduced.
 */
type NameRendering = { kind: "expand" } | { kind: "qualify"; qualified: QualifiedImport } | { kind: "verbatim" };

const VERBATIM: NameRendering = { kind: "verbatim" };
const EXPAND: NameRendering = { kind: "expand" };

/**
 * Every declaration kind the checker prints as a BARE name. Interfaces and type
 * aliases were the whole list once, which left `class` and `enum` — two ordinary
 * ways to declare a return type — printing as undeclared identifiers in
 * `api.ts`/`functions.ts` (TS2304) while `lunora codegen` exited 0. An enum
 * reaches the rule as its MEMBER declarations (`Status.Done` is an enum-literal
 * type), so the member is listed alongside the enum itself.
 *
 * Anything else the checker renders structurally already, so it needs no name.
 */
const BARE_NAMEABLE_KINDS: ReadonlySet<SyntaxKind> = new Set([
    SyntaxKind.ClassDeclaration,
    SyntaxKind.EnumDeclaration,
    SyntaxKind.EnumMember,
    SyntaxKind.InterfaceDeclaration,
    SyntaxKind.TypeAliasDeclaration,
]);

/**
 * Whether `declaration`'s own module publishes it under a name — the condition
 * for the checker being able to print `import("<module>").<name>` for it.
 *
 * `isExported()` covers all three spellings (an `export` modifier, a default
 * export, and a later `export { X }`). The ambient-module arm is separate because
 * a member of `declare module "spec" { … }` carries no `export` modifier and is
 * exported all the same.
 */
const isExportedFromItsModule = (declaration: Node): boolean =>
    ambientModuleSpecifier(declaration) !== undefined || (Node.isExportable(declaration) && declaration.isExported());

/**
 * Whether `printed` spells `name` as a whole identifier, i.e. the text carries a name that may
 * not resolve from `_generated/`. An alias the checker inlined prints no name and needs no rename.
 *
 * `name` is escaped because `$` is both a legal identifier character and a regex anchor. A false
 * positive only costs precision (expand); a false negative prints a name that does not resolve.
 */
const mentionsBareName = (printed: string, name: string): boolean =>
    new RegExp(String.raw`(?<![$\w])${name.replaceAll(/[$()*+.?[\\\]^{|}]/gu, String.raw`\$&`)}(?![$\w])`, "u").test(printed);

/**
 * Classify one declaration. {@link classifyType} lifts this to a type and
 * {@link annotationRendering} to a syntactic annotation; both defer here so the
 * rule has one statement rather than three that must agree.
 *
 * `printedText` is the text the checker produces at `node` for whatever is being
 * classified — the resolved type, or the annotation's own syntax. A THUNK,
 * because only the one branch that asks about a bare name needs it and
 * `Type.getText` is expensive enough to matter inside a per-property recursion.
 */
const classifyDeclaration = (declaration: Node, node: Node, handlerFilePath: string, printedText: () => string): NameRendering => {
    const declarationFile = declaration.getSourceFile();

    // A global prints bare and resolves anywhere. A module-scoped one in `.d.ts`/`node_modules`
    // does not, nor does a `declare module "spec"` member of a script-mode file.
    if (declarationFile.getSymbol() === undefined && ambientModuleSpecifier(declaration) === undefined) {
        return VERBATIM;
    }

    if (!BARE_NAMEABLE_KINDS.has(declaration.getKind())) {
        return VERBATIM;
    }

    const declarationPath = declarationFile.getFilePath();

    // The generated files import `Doc`/`Id`, and expanding a branded `Id` would end in `unknown`.
    // Keyed on the path, never the name: a user's own `Doc`/`Id` is a different type.
    if (declarationPath.includes(GENERATED_DIRECTORY_SEGMENT)) {
        return VERBATIM;
    }

    // Declared in the handler's own module, at any nesting depth. Nameable there
    // and nowhere else — no import exists to borrow a specifier from.
    if (declarationPath === handlerFilePath) {
        return EXPAND;
    }

    // An enum member is imported under its ENUM's name, never its own. A nameless
    // `export default class {}` has no name to ask about at all.
    const named = Node.isEnumMember(declaration) ? declaration.getParent() : declaration;

    if (!Node.hasName(named)) {
        return EXPAND;
    }

    const qualified = importSpecifierFor(node.getSourceFile(), named, named.getName());

    // Not imported here either. The checker can print its own `import("…")` qualifier only
    // when the declaring module exports it; otherwise it prints the bare name (TS2304), so expand.
    // An alias the checker already inlined needs no rename, and expanding it would erase
    // intersections (`Infer<v.object(…)>`) to `unknown`.
    if (qualified === undefined) {
        return isExportedFromItsModule(named) || !mentionsBareName(printedText(), named.getName()) ? VERBATIM : EXPAND;
    }

    return isUnresolvableSpecifier(qualified.specifier, node) ? EXPAND : { kind: "qualify", qualified };
};

/** Declarations the checker can print as `typeof <name>` — only these gate the (expensive) text check. */
const VALUE_DECLARATION_KINDS = new Set<SyntaxKind>([
    SyntaxKind.ClassDeclaration,
    SyntaxKind.EnumDeclaration,
    SyntaxKind.FunctionDeclaration,
    SyntaxKind.ModuleDeclaration,
]);

/** Whether every declaration of `symbol` is global — the script-mode test {@link isGloballyDeclared} applies to types. */
const isGlobalSymbol = (symbol: TsSymbol | undefined): boolean => {
    const declarations = symbol?.getDeclarations() ?? [];

    return declarations.length > 0 && declarations.every((declaration) => declaration.getSourceFile().getSymbol() === undefined);
};

/** The leftmost identifier of a computed key — `brand` in `[brand]`, `Symbol` in `[Symbol.iterator]`. */
const computedKeyRoot = (property: TsSymbol): Node | undefined => {
    for (const declaration of property.getDeclarations()) {
        const name = declaration.getFirstChildByKind(SyntaxKind.ComputedPropertyName);

        if (name !== undefined) {
            let root: Node = name.getExpression();

            while (Node.isPropertyAccessExpression(root)) {
                root = root.getExpression();
            }

            return root;
        }
    }

    return undefined;
};

/**
 * Whether the checker's text for `type` spells a module-scoped VALUE name — a
 * `[brand]` key of a `declare const brand: unique symbol`, or the `typeof helper`
 * it prints for a function, class, enum or namespace object.
 *
 * Neither resolves from `_generated/` (TS2304), and neither has a type-space
 * spelling to qualify with — so such a type needs renaming, which ends in the
 * `unknown` fallback because expansion declines both shapes. `unknown` compiles;
 * the text does not. This is what made an INLINED alias unsafe to print verbatim:
 * inlining removes the alias's own name, not the value names inside it.
 *
 * `[Symbol.iterator]` and a `typeof` of a global are printable from anywhere and
 * stay verbatim.
 */
const spellsModuleScopedValue = (type: Type, printedText: () => string): boolean => {
    // `__@name@id` is how the checker names a property keyed by a unique symbol.
    const symbolKeyed = type.getProperties().some((property) => {
        if (!property.getName().startsWith("__@")) {
            return false;
        }

        const root = computedKeyRoot(property);

        // No declaration to read the key from: nothing proves it global.
        return root === undefined || !isGlobalSymbol(root.getSymbol());
    });

    if (symbolKeyed) {
        return true;
    }

    const symbol = type.getSymbol();

    return (
        symbol !== undefined &&
        symbol.getDeclarations().some((declaration) => VALUE_DECLARATION_KINDS.has(declaration.getKind())) &&
        !isGlobalSymbol(symbol) &&
        printedText().startsWith("typeof ")
    );
};

/**
 * Classify a type by the declarations behind it.
 *
 * A `qualify` counts only from the symbol the checker actually PRINTS — the
 * alias when there is one, since that is the syntax that reaches the output.
 * Reachability is judged across both symbols, because either can drag in a name
 * that does not resolve.
 */
const classifyType = (type: Type, node: Node, handlerFilePath: string): NameRendering => {
    const aliasSymbol = type.getAliasSymbol();
    const symbol = type.getSymbol();
    const printedDeclarations = new Set<Node>((aliasSymbol ?? symbol)?.getDeclarations());

    let needsRenaming = false;
    // One render for the whole loop, and only if a branch asks for it — this
    // runs once per type in a per-property recursion.
    let printed: string | undefined;
    const printedText = (): string => {
        printed ??= type.getText(node);

        return printed;
    };

    for (const declaration of [symbol, aliasSymbol].flatMap((candidate) => candidate?.getDeclarations() ?? [])) {
        const rendering = classifyDeclaration(declaration, node, handlerFilePath, printedText);

        if (rendering.kind === "qualify" && printedDeclarations.has(declaration)) {
            return rendering;
        }

        needsRenaming ||= rendering.kind !== "verbatim";
    }

    return needsRenaming || spellsModuleScopedValue(type, printedText) ? EXPAND : VERBATIM;
};

/**
 * Classify a declaration's type ANNOTATION — the half of the printing rule that
 * the resolved type cannot reveal.
 *
 * TypeScript's node builder reuses the syntax of a declared annotation whenever
 * that syntax resolves at the printing location, so `{ action: AuditAction }`
 * prints the alias verbatim. The same property fetched back through the checker
 * (`getTypeAtLocation`, `getTypeOfSymbol`) comes back with no alias symbol at
 * all, fully resolved to its union — so walking resolved types alone reported
 * "nothing unreachable here" about text that names an alias on its face, and the
 * bare name reached `_generated/` as a TS2304 while `lunora codegen` exited 0.
 * An alias behind a conditional type (`Infer<typeof schema>`, the shape every
 * Standard Schema wrapper produces) leaked from every procedure that returned
 * one. Walking the annotation as well as the type it resolves to is what closes
 * that gap; it does not replace the resolved walk, because an inferred return
 * with no annotation anywhere still has to be caught by the type.
 */
const annotationRendering = (declaration: Node, node: Node, handlerFilePath: string): NameRendering => {
    const annotation = Node.isPropertySignature(declaration) || Node.isPropertyDeclaration(declaration) ? declaration.getTypeNode() : undefined;

    if (annotation === undefined) {
        return VERBATIM;
    }

    let needsRenaming = false;

    for (const reference of [annotation, ...annotation.getDescendantsOfKind(SyntaxKind.TypeReference)].filter((candidate) => Node.isTypeReference(candidate))) {
        // Resolved through `getAliasedSymbol()` for an `import type { X }`,
        // exactly as `resolveValidatorAlias` does — otherwise the symbol is the
        // `ImportSpecifier`, which is neither an interface nor a type alias, so
        // every imported name read as reachable and the leak this walk exists to
        // catch stayed open for the commonest spelling of it.
        const symbol = reference.getTypeName().getSymbol();

        for (const referenced of (symbol?.getAliasedSymbol() ?? symbol)?.getDeclarations() ?? []) {
            // The annotation's own syntax IS what the printer reuses here, so it
            // is the text to ask about — a reference written `AuditAction` spells
            // the name on its face.
            const rendering = classifyDeclaration(referenced, node, handlerFilePath, () => reference.getText());

            if (rendering.kind === "qualify") {
                return rendering;
            }

            needsRenaming ||= rendering.kind !== "verbatim";
        }
    }

    return needsRenaming ? EXPAND : VERBATIM;
};

export { annotationRendering, classifyType, isGloballyDeclared, mentionsBareName };
export type { QualifiedImport };
