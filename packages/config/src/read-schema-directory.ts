import { existsSync, readFileSync } from "node:fs";
import { basename } from "node:path";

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
 * The project's Lunora source directory (the plugin's `schemaDir`), read the way
 * `@lunora/vite` sees it: the `schemaDir` string literal passed to the `lunora()`
 * call in `vite.config.*`, else `"lunora"`. Parsed, never evaluated: a CLI command
 * must not run the project's build config.
 *
 * `undefined` when the config cannot be read, or its `lunora()` call takes options
 * the parser cannot see into (a computed `schemaDir`, a spread, an options
 * variable): the plugin may then use another directory than the default.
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
    const pluginNames = new Set(
        sourceFile
            .getImportDeclarations()
            .filter((declaration) => declaration.getModuleSpecifierValue() === PLUGIN_SPECIFIER)
            .flatMap((declaration) => declaration.getNamedImports())
            .filter((named) => named.getName() === PLUGIN_EXPORT)
            .map((named) => named.getAliasNode()?.getText() ?? PLUGIN_EXPORT),
    );

    for (const call of sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression)) {
        if (!pluginNames.has(call.getExpression().getText())) {
            continue;
        }

        const [options] = call.getArguments();

        if (options === undefined) {
            continue;
        }

        if (!Node.isObjectLiteralExpression(options)) {
            return undefined;
        }

        const property = options.getProperty("schemaDir");
        const value = Node.isPropertyAssignment(property) ? property.getInitializer() : undefined;

        if (Node.isStringLiteral(value) || Node.isNoSubstitutionTemplateLiteral(value)) {
            return value.getLiteralValue();
        }

        if (property !== undefined || options.getProperties().some((entry) => Node.isSpreadAssignment(entry))) {
            return undefined;
        }
    }

    return DEFAULT_SCHEMA_DIRECTORY;
};

export default readSchemaDirectory;
