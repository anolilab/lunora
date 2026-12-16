import { existsSync, readFileSync } from "node:fs";
import { basename } from "node:path";

import type { SourceFile } from "ts-morph";
import { Node, Project, SyntaxKind } from "ts-morph";

import join from "./path";

/** The directory every Lunora tool assumes when the project names none. */
const DEFAULT_SCHEMA_DIRECTORY = "lunora";

/** The config files Vite itself probes, in its order. */
const VITE_CONFIG_FILES = ["vite.config.js", "vite.config.mjs", "vite.config.ts", "vite.config.cjs", "vite.config.mts", "vite.config.cts"] as const;

/** The package the `lunora()` Vite plugin is imported from, and its export name. */
const PLUGIN_SPECIFIER = "@lunora/vite";
const PLUGIN_EXPORT = "lunora";

/**
 * The `schemaDir` one `lunora()` call passes, read the way an object literal resolves it (a later property or spread
 * overrides an earlier one); `undefined` when the parser cannot see the value that wins.
 */
const pluginSchemaDirectory = (options: Node | undefined): string | undefined => {
    if (options === undefined) {
        return DEFAULT_SCHEMA_DIRECTORY;
    }

    if (!Node.isObjectLiteralExpression(options)) {
        return undefined;
    }

    let directory: string | undefined = DEFAULT_SCHEMA_DIRECTORY;

    for (const entry of options.getProperties()) {
        if (Node.isSpreadAssignment(entry)) {
            directory = undefined;
            continue;
        }

        const name = entry.getNameNode();

        if (Node.isComputedPropertyName(name)) {
            directory = undefined;
            continue;
        }

        if ((Node.isStringLiteral(name) ? name.getLiteralValue() : name.getText()) !== "schemaDir") {
            continue;
        }

        const value = Node.isPropertyAssignment(entry) ? entry.getInitializer() : undefined;

        directory = Node.isStringLiteral(value) || Node.isNoSubstitutionTemplateLiteral(value) ? value.getLiteralValue() : undefined;
    }

    return directory;
};

/**
 * The callee texts that name the plugin: its named import (also through a relative module that re-exports it) and
 * `<namespace>.lunora`; `undefined` when the config imports the package in a form the parser cannot follow.
 */
const pluginCallNames = (sourceFile: SourceFile): Set<string> | undefined => {
    const pluginNames = new Set<string>();

    for (const declaration of sourceFile.getImportDeclarations()) {
        const specifier = declaration.getModuleSpecifierValue();

        // A relative module may re-export the plugin; one imported under its own name is read as the plugin.
        if (specifier !== PLUGIN_SPECIFIER && !specifier.startsWith(".")) {
            continue;
        }

        for (const named of declaration.getNamedImports()) {
            if (named.getName() === PLUGIN_EXPORT) {
                pluginNames.add(named.getAliasNode()?.getText() ?? PLUGIN_EXPORT);
            }
        }

        const namespace = declaration.getNamespaceImport();

        if (specifier === PLUGIN_SPECIFIER && namespace !== undefined) {
            pluginNames.add(`${namespace.getText()}.${PLUGIN_EXPORT}`);
        }
    }

    // A default import, `require("@lunora/vite")` or `import("@lunora/vite")` reaches the plugin through a value the
    // parser cannot follow.
    const defaultImported = sourceFile
        .getImportDeclarations()
        .some((declaration) => declaration.getModuleSpecifierValue() === PLUGIN_SPECIFIER && declaration.getDefaultImport() !== undefined);
    const loaded = sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression).some((call) => {
        const [specifier] = call.getArguments();

        return (Node.isStringLiteral(specifier) || Node.isNoSubstitutionTemplateLiteral(specifier)) && specifier.getLiteralValue() === PLUGIN_SPECIFIER;
    });

    return defaultImported || loaded ? undefined : pluginNames;
};

/**
 * The project's Lunora source directory (the plugin's `schemaDir`), read the way
 * `@lunora/vite` sees it: the `schemaDir` string literal passed to the `lunora()`
 * call in `vite.config.*`, else `"lunora"`. Parsed, never evaluated: a CLI command
 * must not run the project's build config.
 *
 * `undefined` when the config cannot be read, its `lunora()` call takes options
 * the parser cannot see into (a computed `schemaDir`, a spread, an options
 * variable), it reaches the plugin through `require`, `import()` or a default
 * import, or two calls name different directories: the plugin may then use
 * another directory than the one read.
 */
const readSchemaDirectory = (projectRoot: string): string | undefined => {
    const configPath = VITE_CONFIG_FILES.map((file) => join(projectRoot, file)).find((path) => existsSync(path));

    if (configPath === undefined) {
        return DEFAULT_SCHEMA_DIRECTORY;
    }

    let source: string;

    try {
        source = readFileSync(configPath, "utf8");
    } catch {
        return undefined;
    }

    const sourceFile = new Project({
        compilerOptions: { allowJs: true },
        skipFileDependencyResolution: true,
        skipLoadingLibFiles: true,
        useInMemoryFileSystem: true,
    }).createSourceFile(basename(configPath), source);
    const pluginNames = pluginCallNames(sourceFile);

    if (pluginNames === undefined) {
        return undefined;
    }

    const directories = new Set<string>();

    for (const call of sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression)) {
        if (!pluginNames.has(call.getExpression().getText())) {
            continue;
        }

        const directory = pluginSchemaDirectory(call.getArguments()[0]);

        if (directory === undefined) {
            return undefined;
        }

        directories.add(directory);
    }

    // Two calls with different directories sit in branches the parser cannot tell apart.
    if (directories.size > 1) {
        return undefined;
    }

    return [...directories][0] ?? DEFAULT_SCHEMA_DIRECTORY;
};

export default readSchemaDirectory;
