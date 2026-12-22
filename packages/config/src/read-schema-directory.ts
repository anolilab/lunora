import { existsSync, readFileSync } from "node:fs";
import { basename } from "node:path";

import type { SourceFile } from "ts-morph";
import { Node, Project, SyntaxKind } from "ts-morph";

import join from "./path";

/** The directory every Lunora tool assumes when the project names none. */
const DEFAULT_SCHEMA_DIRECTORY = "lunora";

interface BundlerConfig {
    /** The config files the bundler itself probes, in its order. */
    files: ReadonlyArray<string>;
    /** Import specifier → the plugin exports that take `schemaDir`. */
    plugins: Readonly<Record<string, ReadonlyArray<string>>>;
}

/** Rsbuild also takes the Rspack plugin, under `tools.rspack.plugins`. */
const RSPACK_PLUGINS: BundlerConfig["plugins"] = {
    "@lunora/rspack": ["lunoraRspack", "LunoraRspackPlugin"],
    "@lunora/rspack/rsbuild": ["lunoraRsbuild"],
};

/** The bundlers with a Lunora plugin, in precedence order: the first config that calls the plugin names the directory. */
const BUNDLER_CONFIGS: ReadonlyArray<BundlerConfig> = [
    {
        files: ["vite.config.js", "vite.config.mjs", "vite.config.ts", "vite.config.cjs", "vite.config.mts", "vite.config.cts"],
        plugins: { "@lunora/vite": ["lunora"] },
    },
    {
        files: ["rsbuild.config.mjs", "rsbuild.config.ts", "rsbuild.config.js", "rsbuild.config.cjs", "rsbuild.config.mts", "rsbuild.config.cts"],
        plugins: RSPACK_PLUGINS,
    },
    {
        files: ["rspack.config.ts", "rspack.config.js", "rspack.config.mts", "rspack.config.mjs", "rspack.config.cts", "rspack.config.cjs"],
        plugins: RSPACK_PLUGINS,
    },
];

/**
 * The `schemaDir` one plugin call passes, read the way an object literal resolves it (a later property or spread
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
 * `<namespace>.<export>`; `undefined` when the config imports the package in a form the parser cannot follow.
 */
const pluginCallNames = (sourceFile: SourceFile, plugins: BundlerConfig["plugins"]): Set<string> | undefined => {
    const allExports = Object.values(plugins).flat();
    const pluginNames = new Set<string>();

    for (const declaration of sourceFile.getImportDeclarations()) {
        const specifier = declaration.getModuleSpecifierValue();

        // A relative module may re-export the plugin; one imported under its own name is read as the plugin.
        const exportNames = specifier.startsWith(".") ? allExports : (plugins[specifier] ?? []);

        for (const named of declaration.getNamedImports()) {
            if (exportNames.includes(named.getName())) {
                pluginNames.add(named.getAliasNode()?.getText() ?? named.getName());
            }
        }

        const namespace = declaration.getNamespaceImport();

        if (!specifier.startsWith(".") && namespace !== undefined) {
            for (const name of exportNames) {
                pluginNames.add(`${namespace.getText()}.${name}`);
            }
        }
    }

    // A default import, `require()` or `import()` of the package reaches the plugin through a value the
    // parser cannot follow.
    const defaultImported = sourceFile
        .getImportDeclarations()
        .some((declaration) => declaration.getModuleSpecifierValue() in plugins && declaration.getDefaultImport() !== undefined);
    const loaded = sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression).some((call) => {
        const [specifier] = call.getArguments();

        return (Node.isStringLiteral(specifier) || Node.isNoSubstitutionTemplateLiteral(specifier)) && specifier.getLiteralValue() in plugins;
    });

    return defaultImported || loaded ? undefined : pluginNames;
};

/** What one bundler config says. */
interface ConfigReading {
    /** The plugin's `schemaDir`, or `undefined` when the parser cannot tell. */
    directory?: string;
    /** `false` when the config never calls the plugin. */
    usesPlugin: boolean;
}

const UNREADABLE: ConfigReading = { usesPlugin: true };

const readConfig = (configPath: string, plugins: BundlerConfig["plugins"]): ConfigReading => {
    let source: string;

    try {
        source = readFileSync(configPath, "utf8");
    } catch {
        return UNREADABLE;
    }

    const sourceFile = new Project({
        compilerOptions: { allowJs: true },
        skipFileDependencyResolution: true,
        skipLoadingLibFiles: true,
        useInMemoryFileSystem: true,
    }).createSourceFile(basename(configPath), source);
    const pluginNames = pluginCallNames(sourceFile, plugins);

    if (pluginNames === undefined) {
        return UNREADABLE;
    }

    const directories = new Set<string>();

    // `new` too: `LunoraRspackPlugin` is a class.
    for (const call of [...sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression), ...sourceFile.getDescendantsOfKind(SyntaxKind.NewExpression)]) {
        if (!pluginNames.has(call.getExpression().getText())) {
            continue;
        }

        const directory = pluginSchemaDirectory(call.getArguments()[0]);

        if (directory === undefined) {
            return UNREADABLE;
        }

        directories.add(directory);
    }

    // Two calls with different directories sit in branches the parser cannot tell apart.
    return directories.size > 1 ? UNREADABLE : { directory: [...directories][0], usesPlugin: directories.size > 0 };
};

/**
 * The project's Lunora source directory (the plugin's `schemaDir`), read the way the bundler plugins see it: the
 * `schemaDir` string literal passed to `lunora()` in `vite.config.*`, `lunoraRsbuild()` in `rsbuild.config.*` or
 * `lunoraRspack()` in `rspack.config.*`, else `"lunora"`. Parsed, never evaluated: a CLI command
 * must not run the project's build config.
 *
 * `undefined` when the config cannot be read, its plugin call takes options
 * the parser cannot see into (a computed `schemaDir`, a spread, an options
 * variable), it reaches the plugin through `require`, `import()` or a default
 * import, or two calls name different directories: the plugin may then use
 * another directory than the one read.
 */
const readSchemaDirectory = (projectRoot: string): string | undefined => {
    for (const { files, plugins } of BUNDLER_CONFIGS) {
        const configPath = files.map((name) => join(projectRoot, name)).find((path) => existsSync(path));
        const reading = configPath === undefined ? undefined : readConfig(configPath, plugins);

        // A config without the plugin (a `vite.config.ts` kept for Vitest, say) leaves the answer to the next bundler's.
        if (reading?.usesPlugin === true) {
            return reading.directory;
        }
    }

    return DEFAULT_SCHEMA_DIRECTORY;
};

export default readSchemaDirectory;
