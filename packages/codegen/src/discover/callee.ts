/**
 * What a call's callee is called:
 *
 * - {@link calleeName} — how is it spelled? Makes no claim about origin.
 * - {@link resolvesToImportedName} — does it name X, allowing an import alias?
 * - {@link resolveCalleeKind} — which surface export is it, by import?
 * - {@link isImportedFrom} / {@link isFactoryCallee} — is it `X` from an accepted module?
 * - {@link isServerImport} — is it that export, by import, with no fallback?
 *
 * They are not interchangeable (the signatures differ), so the question picks
 * the function. The asymmetry worth knowing: `resolvesToImportedName` and
 * `resolveCalleeKind` accept a plain matching name, or the raw text, when there
 * is no type information. `isServerImport` never does. It is the only one that
 * proves origin, and the security markers (`platformAdmin`, `defineIdentityGuard`)
 * use it for that reason.
 */
import type { CallExpression, ClassDeclaration, ExportDeclaration, FunctionDeclaration, Identifier, Node, SourceFile } from "ts-morph";
import { Node as TsNode } from "ts-morph";

import { isServerPackageModule, isServerSurfaceModule } from "../module-specifiers";

/**
 * The simple name of a callee — a bare identifier's text, or a property
 * access's member name (`guards.rls` → `"rls"`). `undefined` for anything else
 * (a call returning a function, an element access, a `new`).
 *
 * Makes no claim about where the name came from. Callers that need one should
 * use {@link resolvesToImportedName} or {@link resolveCalleeKind} instead of
 * comparing this against a known name.
 */
const calleeName = (callee: Node): string | undefined => {
    if (TsNode.isIdentifier(callee)) {
        return callee.getText();
    }

    return TsNode.isPropertyAccessExpression(callee) ? callee.getName() : undefined;
};

/**
 * Local names an import binds for `exportedName` in a source file.
 *
 * Purely syntactic — no `getSymbol()`, no type checker. Deliberate on two
 * counts: the detectors built on this have to keep working under degraded type
 * info (their whole reason for matching by name), and they run on every
 * `.use(...)` argument of every chain, where resolving a symbol per callee is
 * real type-checker work on a hot path. Scanning a file's import declarations
 * is a handful of syntactic children by comparison.
 *
 * `accepts` decides which module specifiers count; it defaults to the server
 * surface. Not cached: ts-morph reuses the `SourceFile` object when a file is
 * overwritten, so a cache keyed on it serves the previous content's aliases.
 */
const importAliases = (sourceFile: SourceFile, exportedName: string, accepts: (moduleSpecifier: string) => boolean = isServerSurfaceModule): Set<string> => {
    const aliases = new Set<string>();

    for (const declaration of sourceFile.getImportDeclarations()) {
        if (!accepts(declaration.getModuleSpecifierValue())) {
            continue;
        }

        for (const specifier of declaration.getNamedImports()) {
            if (specifier.getNameNode().getText() === exportedName) {
                aliases.add(specifier.getAliasNode()?.getText() ?? specifier.getName());
            }
        }
    }

    return aliases;
};

/**
 * True when a callee names `expectedName` — literally, or through an import
 * alias. The middleware detectors (RLS, mask) match with this.
 *
 * A deliberate RELAXATION of {@link resolveCalleeKind}: it matches by name
 * rather than by import origin so it keeps working when ts-morph has degraded
 * type info, where an origin check resolves to nothing and would drop every
 * policy. The cost is that `rls(...)` from anywhere counts — a pre-existing
 * trade, left alone.
 *
 * Only the ALIAS branch is gated on the module specifier; a plainly-imported
 * `rls` from any module still matches on text, as it always did. The gate is
 * there because these signals suppress lints as well as enable them (`usesRls`
 * short-circuits `rls-uncovered-table` and `normalize-id-used-as-authorization`),
 * so the new hop should not widen what silences a finding — it is not a claim
 * that this predicate proves origin.
 */
const resolvesToImportedName = (callee: Node, expectedName: string): boolean => {
    if (TsNode.isPropertyAccessExpression(callee)) {
        return callee.getName() === expectedName;
    }

    if (!TsNode.isIdentifier(callee)) {
        return false;
    }

    const text = callee.getText();

    return text === expectedName || importAliases(callee.getSourceFile(), expectedName).has(text);
};

/**
 * The name of a call whose callee is a BARE IDENTIFIER, or `undefined`.
 *
 * Unlike {@link calleeName} it does not answer for a property access
 * (`queues.defineQueue(...)`): the handler factories that gate on it are only
 * ever called bare, and accepting a member name would let an unrelated
 * `x.defineQueue(...)` register as one.
 */
const bareCalleeName = (call: CallExpression): string | undefined => {
    const expression = call.getExpression();

    return TsNode.isIdentifier(expression) ? expression.getText() : undefined;
};

/**
 * The exported name a Lunora-surface import binds `identifier` to, read off its
 * symbol: `query` for `import { query as q }`. `undefined` when no declaration is
 * such an import — a local binding, or an import from somewhere else. Trusts only
 * the public package and the generated `_generated/server` re-export.
 */
const surfaceImportNameOf = (identifier: Identifier): string | undefined => {
    for (const declaration of identifier.getSymbol()?.getDeclarations() ?? []) {
        // The NAME node, not the alias: the kind we care about is the exported name.
        if (TsNode.isImportSpecifier(declaration) && isServerSurfaceModule(declaration.getImportDeclaration().getModuleSpecifierValue())) {
            return declaration.getNameNode().getText();
        }
    }

    return undefined;
};

/**
 * Resolve a callee identifier through its import declaration, returning the
 * name as EXPORTED from the Lunora surface — so `import { query as q }` used as
 * `q(...)` answers `"query"`.
 *
 * `undefined` when the identifier resolves to something that is not a surface
 * import, so a local `const query = …` is not mistaken for a registration —
 * affordable here because a misidentified registration invents a route no
 * handler backs, and not affordable for the middleware detectors, which is why
 * {@link resolvesToImportedName} exists.
 *
 * That only holds WHEN THERE IS A SYMBOL. With no type-checker info at all (no
 * tsconfig wired up) there is nothing to resolve and this falls back to the raw
 * text — accepting the same local `const query = …` it otherwise refuses —
 * because the alternative is dropping every function in the project.
 */
const resolveCalleeKind = (identifier: Identifier): string | undefined => {
    // No symbol: nothing to resolve, so fall back to the text (see above).
    if (!identifier.getSymbol()) {
        return identifier.getText();
    }

    return surfaceImportNameOf(identifier);
};

/**
 * Whether `callee` is the surface export `exportName`, by import, with no
 * fallback to the text: an identifier whose symbol is a named import of that
 * export (an alias of it counts). A local function with the same name is not
 * one, so it cannot downgrade a finding.
 *
 * Deliberately narrow. A namespace call (`server.platformAdmin(...)`) or a
 * re-export through the project's own barrel does not match, so the procedure
 * is reported rather than trusted. That is the safe direction.
 */
const isServerImport = (callee: Node, exportName: string): boolean => TsNode.isIdentifier(callee) && surfaceImportNameOf(callee) === exportName;

/**
 * Whether `identifier` is `exportName` imported from a module `accepts` names. Trusts the import declaration when the
 * checker has a symbol, so an alias counts; with no symbol (no tsconfig wired up) it falls back to the text.
 */
const isImportedFrom = (identifier: Identifier, exportName: string, accepts: (moduleSpecifier: string) => boolean): boolean => {
    const symbol = identifier.getSymbol();

    if (!symbol) {
        return identifier.getText() === exportName;
    }

    const specifier = symbol.getDeclarations().find((declaration) => TsNode.isImportSpecifier(declaration));

    return specifier !== undefined && accepts(specifier.getImportDeclaration().getModuleSpecifierValue()) && specifier.getNameNode().getText() === exportName;
};

/** How far a chain of re-exports through the project's own modules is followed. */
const MAX_REEXPORT_HOPS = 4;

/**
 * Whether `sourceFile` declares `name` and puts the `export` keyword on that declaration, so it is exported as `name`.
 * `isExported()` is not that: it is also true for `export default function name` and for `export { name as other }`,
 * which export the binding under another name and leave a star export of `name` to pass through.
 */
const declaresExport = (sourceFile: SourceFile, name: string): boolean => {
    const exportedAsName = (declaration: ClassDeclaration | FunctionDeclaration | undefined): boolean =>
        declaration?.hasExportKeyword() === true && !declaration.hasDefaultKeyword();

    return (
        sourceFile.getVariableDeclaration(name)?.getVariableStatement()?.hasExportKeyword() === true ||
        exportedAsName(sourceFile.getFunction(name)) ||
        exportedAsName(sourceFile.getClass(name))
    );
};

/**
 * Whether the module `sourceFile` exports `exportedName` as the factory `exportName` of a module `accepts` names:
 * by re-exporting it (`export { x } from`, `export * from`), or by exporting an import of it (`import { x } from
 * "..."; export { x }`), directly or through another of the project's own modules.
 */
const exportsFactory = (
    sourceFile: SourceFile,
    exportedName: string,
    exportName: string,
    accepts: (moduleSpecifier: string) => boolean,
    hops: number,
): boolean => {
    if (hops > MAX_REEXPORT_HOPS) {
        return false;
    }

    const reaches = (declaration: ExportDeclaration, name: string): boolean => {
        const specifier = declaration.getModuleSpecifierValue();

        if (specifier === undefined) {
            // eslint-disable-next-line @typescript-eslint/no-use-before-define -- mutual recursion with `bindsFactory`: a local export names a binding of this file
            return bindsFactory(sourceFile, name, exportName, accepts, hops + 1);
        }

        const forwarded = declaration.getModuleSpecifierSourceFile();

        return accepts(specifier) ? name === exportName : forwarded !== undefined && exportsFactory(forwarded, name, exportName, accepts, hops + 1);
    };
    const declarations = sourceFile.getExportDeclarations();
    let supplied = false;

    for (const declaration of declarations) {
        for (const exported of declaration.getNamedExports()) {
            if ((exported.getAliasNode()?.getText() ?? exported.getName()) === exportedName) {
                supplied = true;

                if (reaches(declaration, exported.getName())) {
                    return true;
                }
            }
        }
    }

    // A name this module exports itself, by `export { x }` or by declaring it, shadows a star export of the same name.
    if (supplied || declaresExport(sourceFile, exportedName)) {
        return false;
    }

    // `export * from` passes every name through unchanged.
    return declarations.some(
        (declaration) =>
            declaration.getNamedExports().length === 0 &&
            declaration.getModuleSpecifierValue() !== undefined &&
            declaration.getNamespaceExport() === undefined &&
            reaches(declaration, exportedName),
    );
};

/** Whether `localName`, a binding of `sourceFile`, is the factory `exportName` of a module `accepts` names: imported from it, or from one of the project's own modules that re-exports it. */
const bindsFactory = (sourceFile: SourceFile, localName: string, exportName: string, accepts: (moduleSpecifier: string) => boolean, hops: number): boolean => {
    if (importAliases(sourceFile, exportName, accepts).has(localName)) {
        return true;
    }

    for (const declaration of sourceFile.getImportDeclarations()) {
        const forwarded = declaration.getModuleSpecifierSourceFile();

        if (forwarded === undefined || accepts(declaration.getModuleSpecifierValue())) {
            continue;
        }

        // `import configure from "./barrel"` binds the barrel's `default` export, the one `{ default as configure }` names.
        if (declaration.getDefaultImport()?.getText() === localName && exportsFactory(forwarded, "default", exportName, accepts, hops + 1)) {
            return true;
        }

        for (const specifier of declaration.getNamedImports()) {
            if (
                (specifier.getAliasNode()?.getText() ?? specifier.getName()) === localName &&
                exportsFactory(forwarded, specifier.getName(), exportName, accepts, hops + 1)
            ) {
                return true;
            }
        }
    }

    return false;
};

/**
 * Whether `call` invokes the factory `exportName` of a module `accepts` names, proven by the imports and never by the
 * name alone: a named import (an alias counts) or a member of a namespace import, and, with `followReexports`, either
 * reached through the project's own re-export (without it, by the call's own imports alone). A same-named function declared locally, or imported from anywhere else,
 * is not one, which is what separates it from {@link resolvesToImportedName}. Read syntactically (see {@link importAliases}),
 * so it answers without type information.
 */
const callsPackageFactory = (
    call: CallExpression,
    exportName: string,
    accepts: (moduleSpecifier: string) => boolean,
    { followReexports }: { followReexports: boolean },
): boolean => {
    const callee = call.getExpression();
    const sourceFile = call.getSourceFile();

    if (TsNode.isIdentifier(callee)) {
        return followReexports
            ? bindsFactory(sourceFile, callee.getText(), exportName, accepts, 0)
            : importAliases(sourceFile, exportName, accepts).has(callee.getText());
    }

    if (!TsNode.isPropertyAccessExpression(callee)) {
        return false;
    }

    const namespace = callee.getExpression().getText();
    const member = callee.getName();

    return sourceFile.getImportDeclarations().some((declaration) => {
        if (declaration.getNamespaceImport()?.getText() !== namespace) {
            return false;
        }

        // The package itself exports the factory under its own name; the project's barrel may have renamed it.
        if (accepts(declaration.getModuleSpecifierValue())) {
            return member === exportName;
        }

        const forwarded = followReexports ? declaration.getModuleSpecifierSourceFile() : undefined;

        return forwarded !== undefined && exportsFactory(forwarded, member, exportName, accepts, 1);
    });
};

/**
 * The member a callee reads off a namespace import of an accepted module (`define` for `pkg.define` after
 * `import * as pkg from "<accepted>"`), or `undefined` for any other callee. The bare-identifier form is each
 * discoverer's own, symbol-based check; this is its counterpart for the namespace form, read from the imports alone.
 */
const namespaceMemberOf = (callee: Node, accepts: (moduleSpecifier: string) => boolean): string | undefined => {
    if (!TsNode.isPropertyAccessExpression(callee) || !TsNode.isIdentifier(callee.getExpression())) {
        return undefined;
    }

    const namespace = callee.getExpression().getText();
    const imported = callee
        .getSourceFile()
        .getImportDeclarations()
        .some((declaration) => declaration.getNamespaceImport()?.getText() === namespace && accepts(declaration.getModuleSpecifierValue()));

    return imported ? callee.getName() : undefined;
};

/**
 * Whether `callee` is the factory `exportName` of a module `accepts` names: a bare identifier ({@link isImportedFrom})
 * or a member of a namespace import (`server.defineEnv(...)`).
 */
const isFactoryCallee = (callee: Node, exportName: string, accepts: (moduleSpecifier: string) => boolean): boolean =>
    TsNode.isIdentifier(callee) ? isImportedFrom(callee, exportName, accepts) : namespaceMemberOf(callee, accepts) === exportName;

/**
 * Whether `call` invokes the `@lunora/server` factory `exportName`, by its own imports only: a named import of it (an alias
 * counts) or a member of a namespace import. A re-export through the project's own module is not followed, so a wrapper a
 * project builds around the factory is not taken for it.
 */
const callsServerFactory = (call: CallExpression, exportName: string): boolean =>
    callsPackageFactory(call, exportName, isServerPackageModule, { followReexports: false });

export {
    bareCalleeName,
    calleeName,
    callsPackageFactory,
    callsServerFactory,
    importAliases,
    isFactoryCallee,
    isImportedFrom,
    isServerImport,
    namespaceMemberOf,
    resolveCalleeKind,
    resolvesToImportedName,
};
