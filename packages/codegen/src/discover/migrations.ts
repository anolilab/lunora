import type {
    ArrowFunction,
    CallExpression,
    FunctionDeclaration,
    FunctionExpression,
    Identifier,
    MethodDeclaration,
    ObjectLiteralExpression,
    Project,
    SourceFile,
    VariableDeclaration,
} from "ts-morph";
import { Node, SyntaxKind } from "ts-morph";

import { compareCodeUnits } from "../../../../shared/compare-code-units";
import { diagnosticAt } from "../diagnostics";
import type { MigrationIR } from "../ir";
import { isServerPackageModule } from "../module-specifiers";
import { findObjectProperty, listLunoraSourceFiles, lunoraRelativePath, unwrapToCallExpression } from "./ast";
import { addressableExportNameOf, exportedVariableDeclarationsOf } from "./attribution";
import { namespaceMemberOf } from "./callee";

/**
 * Decide whether a callee identifier refers to `@lunora/server`'s
 * `defineMigration` (granular or through the `lunorash/server` umbrella subpath —
 * an unrecognized specifier silently drops the migration from
 * `LUNORA_MIGRATIONS`, so `lunora migrate up` finds nothing). Mirrors
 * `resolveCalleeKind`: trust the import declaration when the type checker has one
 * (so `import { defineMigration as dm }` still resolves), and fall back to the
 * surface text when no symbol is available (no tsconfig wired up).
 */
const isDefineMigration = (identifier: Identifier): boolean => {
    const symbol = identifier.getSymbol();

    if (!symbol) {
        return identifier.getText() === "defineMigration";
    }

    for (const declaration of symbol.getDeclarations()) {
        if (!Node.isImportSpecifier(declaration)) {
            continue;
        }

        if (!isServerPackageModule(declaration.getImportDeclaration().getModuleSpecifierValue())) {
            return false;
        }

        return declaration.getNameNode().getText() === "defineMigration";
    }

    return false;
};

/** Whether a call's callee is `defineMigration`, imported by name or reached through a namespace import. */
const isDefineMigrationCallee = (callee: Node): boolean =>
    Node.isIdentifier(callee) ? isDefineMigration(callee) : namespaceMemberOf(callee, isServerPackageModule) === "defineMigration";

/** Read a static string-literal property off the `defineMigration({...})` argument, or undefined. */
const stringProperty = (object: ObjectLiteralExpression, name: string): string | undefined => {
    const property = findObjectProperty(object, name);

    if (!property || !Node.isPropertyAssignment(property)) {
        return undefined;
    }

    const initializer = property.getInitializer();

    return initializer && Node.isStringLiteral(initializer) ? initializer.getLiteralValue() : undefined;
};

/** The `ttl: { field, after? }` of a `covers`, when `field` is a string literal and `after` (if present) a numeric literal. */
const ttlOf = (property: Node | undefined): { after?: number; field: string } | undefined => {
    const value = Node.isPropertyAssignment(property) ? property.getInitializer() : undefined;

    if (value === undefined || !Node.isObjectLiteralExpression(value)) {
        return undefined;
    }

    const field = stringProperty(value, "field");
    const after = findObjectProperty(value, "after");
    const afterValue = Node.isPropertyAssignment(after) ? after.getInitializer() : undefined;

    if (field === undefined || (after !== undefined && !(afterValue !== undefined && Node.isNumericLiteral(afterValue)))) {
        return undefined;
    }

    return { ...(afterValue !== undefined && Node.isNumericLiteral(afterValue) ? { after: afterValue.getLiteralValue() } : {}), field };
};

/**
 * The `covers: { … }` a migration declares, when every value is a literal of the kind it takes. A `covers` that cannot be read this
 * way yields `undefined`, so the migration covers nothing: the gate cannot match a declaration it cannot see.
 */
const coversOf = (object: ObjectLiteralExpression): MigrationIR["covers"] => {
    const property = findObjectProperty(object, "covers");
    const value = Node.isPropertyAssignment(property) ? property.getInitializer() : undefined;

    if (value === undefined || !Node.isObjectLiteralExpression(value)) {
        return undefined;
    }

    const covers: NonNullable<MigrationIR["covers"]> = {};

    for (const key of ["jurisdiction", "shardMode", "table"] as const) {
        const text = stringProperty(value, key);

        if (text !== undefined) {
            covers[key] = text;
        }
    }

    const ttl = ttlOf(findObjectProperty(value, "ttl"));

    if (ttl !== undefined) {
        covers.ttl = ttl;
    }

    const memory = findObjectProperty(value, "memory");

    if (Node.isPropertyAssignment(memory) && memory.getInitializer()?.getKind() === SyntaxKind.TrueKeyword) {
        covers.memory = true;
    }

    return Object.keys(covers).length === 0 ? undefined : covers;
};

/** `node` with any wrapping parentheses removed. */
const unparenthesized = (node: Node): Node => (Node.isParenthesizedExpression(node) ? unparenthesized(node.getExpression()) : node);

type UpFunction = ArrowFunction | FunctionDeclaration | FunctionExpression | MethodDeclaration;

const isUpFunction = (node: Node): node is UpFunction =>
    Node.isArrowFunction(node) || Node.isFunctionExpression(node) || Node.isMethodDeclaration(node) || Node.isFunctionDeclaration(node);

/**
 * The function an `up` names. A name is followed to its declaration (through an import too) for a few hops; one that cannot be
 * resolved to a function yields `undefined`, which {@link upReturn} reads as a real transform: the side of "covers" that
 * keeps a migration whose body we cannot read from being called a no-op.
 */
const resolveUpFunction = (node: Node, hops = 4): UpFunction | undefined => {
    const target = unparenthesized(node);

    if (isUpFunction(target)) {
        return target;
    }

    if (hops === 0 || !Node.isIdentifier(target)) {
        return undefined;
    }

    // In `{ up }` the name's own symbol is the property; the value it stands for is the variable.
    const parent = target.getParent();
    const symbol = Node.isShorthandPropertyAssignment(parent) ? parent.getValueSymbol() : target.getSymbol();
    const resolved = symbol?.getAliasedSymbol() ?? symbol;
    const declaration = resolved?.getValueDeclaration() ?? resolved?.getDeclarations()[0];

    if (declaration === undefined) {
        return undefined;
    }

    if (Node.isVariableDeclaration(declaration)) {
        const initializer = declaration.getInitializer();

        return initializer === undefined ? undefined : resolveUpFunction(initializer, hops - 1);
    }

    return isUpFunction(declaration) ? declaration : undefined;
};

/** What an `up` that does no work hands back to the runner. */
type UpReturn = "document" | "nothing";

/**
 * Whether `up` does no work, and how: it returns its first parameter unchanged — `(document) => document`,
 * `async (doc) => doc`, or a body that is a single `return doc;` — or it returns nothing — `() => undefined`,
 * `() => {}`, a single `return;`. Written inline or given by name (a function declared in this file or imported).
 * Anything else, including an `up` that cannot be resolved to a function, is treated as a real transform.
 *
 * The two differ in what the runner does next: a returned document is written back, which stamps a commit sequence on a
 * `.commitOrdered()` table, while `undefined` leaves the row alone and writes nothing.
 */
const upReturn = (object: ObjectLiteralExpression): UpReturn | undefined => {
    const property = findObjectProperty(object, "up");
    let initializer: Node | undefined = property;

    if (Node.isPropertyAssignment(property)) {
        initializer = property.getInitializer();
    } else if (Node.isShorthandPropertyAssignment(property)) {
        initializer = property.getNameNode();
    }

    const up = initializer === undefined ? undefined : resolveUpFunction(initializer);
    const body = up?.getBody();

    if (up === undefined || body === undefined) {
        return undefined;
    }

    const parameter = up.getParameters()[0]?.getNameNode();
    const classify = (expression: Node | undefined): UpReturn | undefined => {
        const returned = expression === undefined ? undefined : unparenthesized(expression);

        if (returned === undefined || (Node.isIdentifier(returned) && returned.getText() === "undefined")) {
            return "nothing";
        }

        return parameter !== undefined && Node.isIdentifier(parameter) && Node.isIdentifier(returned) && returned.getText() === parameter.getText()
            ? "document"
            : undefined;
    };

    if (!Node.isBlock(body)) {
        return classify(body);
    }

    const [only, ...rest] = body.getStatements();

    if (rest.length > 0) {
        return undefined;
    }

    if (only === undefined) {
        return "nothing";
    }

    return Node.isReturnStatement(only) ? classify(only.getExpression()) : undefined;
};

/**
 * Lift one `defineMigration({...})` call, exported as `exportName`, into {@link MigrationIR}, or `undefined`
 * when it isn't a recognised migration. Throws when a recognised call lacks a static string-literal `id`.
 */
const migrationFromCall = (call: CallExpression | undefined, exportNameOf: () => string | undefined, relativePath: string): MigrationIR | undefined => {
    if (!call) {
        return undefined;
    }

    const callee = call.getExpression();

    if (!isDefineMigrationCallee(callee)) {
        return undefined;
    }

    const argument = call.getArguments()[0];

    if (!argument || !Node.isObjectLiteralExpression(argument)) {
        return undefined;
    }

    const id = stringProperty(argument, "id");
    const exportName = exportNameOf();

    if (exportName === undefined) {
        return undefined;
    }

    if (id === undefined || id.trim() === "") {
        throw diagnosticAt(
            argument,
            `Migration "${exportName}" in "${relativePath}" must declare \`id\` as a non-empty string literal so codegen can key the registry.`,
            {
                code: "MIGRATION_ID_NOT_STATIC",
                name: "LunoraError",
                status: 500,
            },
        );
    }

    const covers = coversOf(argument);
    const up = upReturn(argument);

    return {
        ...(covers === undefined ? {} : { covers }),
        exportName,
        filePath: relativePath,
        id,
        ...(up === undefined ? {} : { identity: true as const }),
        ...(up === "nothing" ? { skipsRows: true as const } : {}),
        table: stringProperty(argument, "table") ?? "",
    };
};

/** Lift one `export const x = defineMigration({...})` declaration into {@link MigrationIR}. */
const migrationFromDeclaration = (declaration: VariableDeclaration, relativePath: string): MigrationIR | undefined =>
    migrationFromCall(unwrapToCallExpression(declaration.getInitializer()), () => addressableExportNameOf(declaration, "member"), relativePath);

/** Reject duplicate migration ids — the registry keys on `id`, so collisions silently drop a migration. */
const assertUniqueIds = (migrations: ReadonlyArray<MigrationIR>): void => {
    const seenIds = new Map<string, string>();

    for (const migration of migrations) {
        const prior = seenIds.get(migration.id);

        if (prior !== undefined) {
            throw Object.assign(
                new Error(
                    `Duplicate migration id "${migration.id}": declared in both "${prior}" and "${migration.filePath}". Migration ids must be unique across the project.`,
                ),
                { code: "DUPLICATE_MIGRATION_ID", id: migration.id, name: "LunoraError", paths: [prior, migration.filePath], status: 500 },
            );
        }

        seenIds.set(migration.id, migration.filePath);
    }
};

/**
 * Scan all `.ts` files under `lunoraDir` for top-level
 * `export const x = defineMigration({...})` declarations and lift them into
 * {@link MigrationIR}. `id` must be a static string literal (it's the registry
 * key); `table` is best-effort and left `""` when not a literal.
 */
const discoverMigrations = (project: Project, lunoraDirectory: string): MigrationIR[] => {
    const filePaths = listLunoraSourceFiles(lunoraDirectory);
    const migrations: MigrationIR[] = [];

    for (const filePath of filePaths) {
        // discoverFunctions may have already added these files to the project;
        // reuse the existing SourceFile rather than re-adding (which throws).
        const source: SourceFile = project.getSourceFile(filePath) ?? project.addSourceFileAtPath(filePath);
        const relativePath = lunoraRelativePath(lunoraDirectory, filePath);

        for (const declaration of exportedVariableDeclarationsOf(source)) {
            const migration = migrationFromDeclaration(declaration, relativePath);

            if (migration) {
                migrations.push(migration);
            }
        }

        // `export default defineMigration({...})` registers under `default`, as `export default x` does for a declared one.
        const inlineDefault = migrationFromCall(
            unwrapToCallExpression(source.getExportAssignment((assignment) => !assignment.isExportEquals())?.getExpression()),
            () => "default",
            relativePath,
        );

        if (inlineDefault) {
            migrations.push(inlineDefault);
        }
    }

    migrations.sort((a, b) => compareCodeUnits(a.id, b.id));
    assertUniqueIds(migrations);

    return migrations;
};

export default discoverMigrations;
