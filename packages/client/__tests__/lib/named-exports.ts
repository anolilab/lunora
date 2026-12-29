import { Node, Project, ts } from "ts-morph";

/**
 * The named VALUE exports of a TypeScript/TSX barrel, read through the AST so that
 * `export * from` and `export { a as b }` resolve to the names an importer writes.
 */

// One `Project` across calls: `addSourceFileAtPath` is idempotent, so it doubles as a parse cache.
//
// Barrels re-export from `.tsx` and decorator-based files. Without `jsx`/`experimentalDecorators`
// the checker yields an empty declaration list with no diagnostic, and the name is silently dropped.
const project = new Project({
    compilerOptions: { experimentalDecorators: true, jsx: ts.JsxEmit.ReactJSX },
    skipAddingFilesFromTsConfig: true,
});

/** True for a declaration that exists only at the type level (never at runtime). */
const isTypeOnlyDeclaration = (node: Node): boolean => {
    if (Node.isInterfaceDeclaration(node) || Node.isTypeAliasDeclaration(node)) {
        return true;
    }

    if (Node.isExportSpecifier(node)) {
        return node.isTypeOnly() || node.getExportDeclaration().isTypeOnly();
    }

    if (Node.isImportSpecifier(node)) {
        return node.isTypeOnly() || node.getImportDeclaration().isTypeOnly();
    }

    return false;
};

/**
 * Every name `filePath` exports as a VALUE (never `export type`), following
 * `export { a as b }` aliases and `export * from` / `export { x } from`
 * re-export chains through to the name an importer would actually write.
 *
 * Throws if `filePath` does not exist. Callers that need to treat "this
 * module doesn't exist yet" as a soft failure (a feature that hasn't been
 * ported to this adapter at all) should catch around the call.
 */
export const namedValueExportsOf = (filePath: string): Set<string> => {
    const source = project.addSourceFileAtPath(filePath);
    const names = new Set<string>();

    for (const [name, declarations] of source.getExportedDeclarations()) {
        if (name !== "default" && declarations.some((declaration) => !isTypeOnlyDeclaration(declaration))) {
            names.add(name);
        }
    }

    return names;
};
