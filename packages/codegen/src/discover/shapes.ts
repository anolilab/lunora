import { existsSync } from "node:fs";
import { join } from "node:path";

import type { CallExpression, Identifier, Node as TsNode, Project, SourceFile } from "ts-morph";
import { Node, SyntaxKind } from "ts-morph";

import { compareCodeUnits } from "../../../../shared/compare-code-units";
import { diagnosticAt } from "../diagnostics";
import type { ShapeIR } from "../ir";
import { isServerPackageModule } from "../module-specifiers";
import pascalCase from "../pascal-case";
import { declarationLineOf, findObjectProperty, unwrapToCallExpression } from "./ast";
import { addressableExportNameOf } from "./attribution";
import { argsFromCall } from "./functions/internal/expose";
import mayReadIp from "./ip-reads";

/** The only file shapes may be declared in — mirrors `lunora/queues.ts`. */
const SHAPES_FILENAME = "shapes.ts";

/**
 * Decide whether a callee identifier refers to `defineShape` from
 * `@lunora/server` (or its `lunorash/server` umbrella subpath). Mirrors
 * `isDefineQueue`: trust the import declaration when the checker has a symbol
 * (so aliasing survives), and fall back to the surface text when no symbol is
 * available.
 */
const isDefineShape = (identifier: Identifier): boolean => {
    const symbol = identifier.getSymbol();

    if (!symbol) {
        return identifier.getText() === "defineShape";
    }

    for (const declaration of symbol.getDeclarations()) {
        if (!Node.isImportSpecifier(declaration)) {
            continue;
        }

        if (!isServerPackageModule(declaration.getImportDeclaration().getModuleSpecifierValue())) {
            return false;
        }

        return declaration.getNameNode().getText() === "defineShape";
    }

    return false;
};

/**
 * Decide whether `identifier` is a namespace binding of an allowed shape module —
 * the `server` in `import * as server from "@lunora/server"`. Used to recognize
 * the member-access callee form `server.defineShape(...)`.
 */
const isShapeNamespaceImport = (identifier: Identifier): boolean => {
    const symbol = identifier.getSymbol();

    if (!symbol) {
        return false;
    }

    for (const declaration of symbol.getDeclarations()) {
        if (!Node.isNamespaceImport(declaration)) {
            continue;
        }

        const importDeclaration = declaration.getFirstAncestorByKind(SyntaxKind.ImportDeclaration);

        return importDeclaration !== undefined && isServerPackageModule(importDeclaration.getModuleSpecifierValue());
    }

    return false;
};

/**
 * Decide whether a call's callee is `defineShape` — either the bare imported
 * identifier (`defineShape(...)`) or a namespace member access
 * (`server.defineShape(...)`). Both are valid ES module syntax, so discovery
 * must see shapes declared either way.
 */
const isDefineShapeCallee = (callee: TsNode): boolean => {
    if (Node.isIdentifier(callee)) {
        return isDefineShape(callee);
    }

    if (Node.isPropertyAccessExpression(callee)) {
        const object = callee.getExpression();

        return callee.getName() === "defineShape" && Node.isIdentifier(object) && isShapeNamespaceImport(object);
    }

    return false;
};

/**
 * Read the `table` string literal from a `defineShape({ table: "…" })` config
 * object. Returns `undefined` when the argument isn't an object literal or
 * `table` isn't a plain string literal — advisor lints simply skip those.
 */
const tableLiteralFrom = (call: CallExpression): string | undefined => {
    const [config] = call.getArguments();

    if (!config || !Node.isObjectLiteralExpression(config)) {
        return undefined;
    }

    const tableProperty = findObjectProperty(config, "table");

    if (!tableProperty || !Node.isPropertyAssignment(tableProperty)) {
        return undefined;
    }

    const value = tableProperty.getInitializer();

    return value && Node.isStringLiteral(value) ? value.getLiteralValue() : undefined;
};

/**
 * Whether the shape's `where` may read `ctx.ip`. Failing closed: a `where` that is not an inline function (a reference,
 * a method) or whose context parameter is used under another name than `ctx` is a body or a binding the scan cannot follow.
 */
const shapeMayReadIp = (call: CallExpression): boolean => {
    const [config] = call.getArguments();
    const where = Node.isObjectLiteralExpression(config) ? findObjectProperty(config, "where") : undefined;
    const whereFunction = Node.isPropertyAssignment(where) ? where.getInitializer() : undefined;

    if (where === undefined) {
        return mayReadIp(call);
    }

    if (!Node.isArrowFunction(whereFunction) && !Node.isFunctionExpression(whereFunction)) {
        return true;
    }

    const name = whereFunction.getParameters()[0]?.getNameNode();
    // A context bound under another name and then used is one the scan cannot follow; an unused one reads nothing.
    const renamedAndUsed = Node.isIdentifier(name) && name.getText() !== "ctx" && name.findReferencesAsNodes().length > 0;

    return renamedAndUsed || mayReadIp(call);
};

/**
 * Refuse a shape whose generated `<Name>CollectionOptions` type is already taken by an earlier shape. Checked whether or
 * not the project depends on `@lunora/db`, so that adding the dependency later cannot turn a working schema into a
 * type error in generated code.
 */
const claimInterfaceName = (taken: Map<string, string>, exportName: string, nameNode: TsNode): void => {
    const interfaceName = pascalCase(exportName);

    // collections.ts imports `LunoraCollectionOptions` (type) and `lunoraCollectionOptions` (value) from @lunora/db.
    if (interfaceName === "Lunora") {
        throw diagnosticAt(
            nameNode,
            `shape "${exportName}" would generate \`${interfaceName}CollectionOptions\`, which collections.ts already imports from @lunora/db; rename it`,
        );
    }

    const clashing = taken.get(interfaceName);

    if (clashing !== undefined) {
        throw diagnosticAt(
            nameNode,
            `shapes "${clashing}" and "${exportName}" differ only in the case of their first letter and would generate the same \`${interfaceName}CollectionOptions\` type; rename one`,
        );
    }

    taken.set(interfaceName, exportName);
};

/** Collect exported `defineShape` declarations from one source file. */
const shapesFromSource = (source: SourceFile): ShapeIR[] => {
    const shapes: ShapeIR[] = [];
    // Keyed by the emitter's own casing rule: two shapes mapping to one key would emit the same
    // `<Name>CollectionOptions` interface twice into collections.ts.
    const byInterfaceName = new Map<string, string>();

    for (const declaration of source.getVariableDeclarations()) {
        const callExpression = unwrapToCallExpression(declaration.getInitializer());

        if (!callExpression) {
            continue;
        }

        const callee = callExpression.getExpression();

        if (!isDefineShapeCallee(callee)) {
            continue;
        }

        const nameNode = declaration.getNameNode();

        // Only the `export` keyword can export a destructuring; an unexported one is a local.
        if (!Node.isIdentifier(nameNode)) {
            if (declaration.getVariableStatement()?.hasExportKeyword() !== true) {
                continue;
            }

            throw diagnosticAt(nameNode, "defineShape exports must be plain named exports (no destructuring)");
        }

        const exportName = addressableExportNameOf(declaration, "binding");

        if (exportName === undefined) {
            continue;
        }

        claimInterfaceName(byInterfaceName, exportName, nameNode);

        shapes.push({
            args: argsFromCall(callExpression),
            exportName,
            filePath: "shapes",
            line: declarationLineOf(declaration),
            ...(shapeMayReadIp(callExpression) ? { readsIp: true as const } : {}),
            table: tableLiteralFrom(callExpression),
        });
    }

    return shapes;
};

/**
 * Discover every replication shape the project declares: exported
 * `defineShape()` calls in `lunora/shapes.ts`. Returns `[]` when the file
 * doesn't exist. Only the export binding is lifted — the runtime object carries
 * the authoritative `table`/`columns`/`compileWhere`, so codegen never
 * evaluates the predicate.
 */
const discoverShapes = (project: Project, lunoraDirectory: string): ShapeIR[] => {
    const shapesPath = join(lunoraDirectory, SHAPES_FILENAME);

    if (!existsSync(shapesPath)) {
        return [];
    }

    const source = project.getSourceFile(shapesPath) ?? project.addSourceFileAtPath(shapesPath);
    const shapes = shapesFromSource(source);

    shapes.sort((a, b) => compareCodeUnits(a.exportName, b.exportName));

    return shapes;
};

export { discoverShapes, SHAPES_FILENAME };
