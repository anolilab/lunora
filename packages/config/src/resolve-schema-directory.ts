import readSchemaDirectory from "./read-schema-directory";

/**
 * The project's Lunora source directory (the plugin's `schemaDir`), as {@link readSchemaDirectory} reads it. The
 * CLI commands that scan the project (`dev`, `deploy`, `doctor`, `env`, `codegen`) resolve it here, so a
 * project that moved its functions to `backend/` gets its `ctx.*` reads and schema facts read from `backend/`
 * instead of from a directory that does not exist. A `schemaDir` the parser cannot read falls back to the
 * default, `"lunora"`.
 */
const resolveSchemaDirectory = (projectRoot: string): string => readSchemaDirectory(projectRoot) ?? "lunora";

export default resolveSchemaDirectory;
