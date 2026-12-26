/**
 * `lunora migrate generate` — diff `lunora/schema.ts` (filtered to `.global()`
 * tables) against `lunora/migrations/.snapshot.json` and emit a timestamped
 * SQL migration file.
 *
 * ## How the emitted file is applied
 *
 * `lunora migrate apply` sends each file to the Worker's admin endpoint, which
 * runs its statements in one atomic batch and records the file's name and
 * SHA-256 in `__lunora_sql_migrations`. A file runs once per stage. A second
 * run is a no-op, and a file whose text changed after it ran is refused rather
 * than run again. `lunora deploy --migrate` runs the same step before the data
 * migrations, so a file applies from any deploy tool that calls it.
 *
 * It is a multi-statement file, so it is NOT a `@lunora/d1` `Migration`:
 * `MigrationRunner` rejects a migration holding more than one statement. The
 * endpoint splits the file itself, one statement at a time.
 *
 * ## What the file is worth applying for
 *
 * Not the creates: the runtime already provisions every `.global()` table on
 * first use (`runSqlGlobalTableMigrations`), idempotently and additively, so
 * `CREATE TABLE IF NOT EXISTS` / `ADD COLUMN` / `CREATE INDEX IF NOT EXISTS`
 * only restate what the worker does for itself. An `ADD COLUMN` the runtime
 * already provisioned is skipped, since SQLite has no `IF NOT EXISTS` for it.
 * The statements the runtime will never issue are the destructive ones —
 * `DROP TABLE`, `DROP INDEX`, and everything under the file's "NOT
 * auto-generated" comment block — and those are the reason to run it. The
 * snapshot it writes alongside is what makes the next diff see a dropped table
 * at all.
 */
import { randomUUID } from "node:crypto";
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

import type { SchemaIR } from "@lunora/codegen";
import { discoverMigrations, discoverSchema, globalDatabaseOf, namedGlobalDatabases, readPackageDependencies } from "@lunora/codegen";
import { resolveSchemaDirectory } from "@lunora/config";
import { isInteractive, promptSelect, promptText } from "@lunora/config/cli";
import { LunoraError } from "@lunora/errors";
import { join } from "@visulima/path";
import { Project } from "ts-morph";

import { DEFAULT_GLOBAL_DATABASE } from "../../../../../shared/global-database";
import { REPROJECTION_MIGRATION_PREFIX, reprojectionMigrationTable } from "../../../../../shared/reprojection-id";
import { resolveAdminCredential, targetsRemoteWorker } from "../../util/admin-token";
import { adminFetch, normalizeAdminBaseUrl, resolveAdminBaseUrl } from "../../util/admin-url";
import { acquirePidLock } from "../../util/checkout-lock";
import type { Refusal } from "../../util/exit-code";
import { EXIT_CODE, exitCodeForStatus, isRefusal } from "../../util/exit-code";
import type { Logger } from "../../util/logger";
import type { SchemaSnapshot } from "../../util/migration-diff";
import { diffSnapshots, renderMigrationFile } from "../../util/migration-diff";
import resolveSchemaDirectoryFile from "../../util/schema-directory-file";
import schemaIrToSnapshot from "../../util/schema-snapshot";
import { runExportCommand } from "../data-transfer/export";
import { runImportCommand } from "../data-transfer/import";
import type { ImportMode } from "../data-transfer/import-plan";
import type { FetchLike } from "../run/handler";
import { readAndLogBody } from "../run/handler";

interface MigrateGenerateCommandOptions {
    cwd?: string;
    logger: Logger;
    /** Migration name slug. Defaults to `auto`. */
    name?: string;
    /** Override the current time — used by tests for deterministic file names. */
    now?: () => Date;
}

interface MigrateGenerateCommandResult {
    code: number;
    /** Whether the diff was empty (no changes detected). */
    empty: boolean;
    /** Why it failed, when the reason is known — the shared `CommandResult` contract. */
    error?: string;
    /** Absolute path to the migration file (empty string when nothing was written). */
    migrationFile: string;
}

const SNAPSHOT_FILENAME = ".snapshot.json";

const NON_ALPHANUMERIC = /[^\da-z]+/gu;

/** Strip leading and trailing occurrences of `char` without a backtracking regex. */
const trimChar = (value: string, char: string): string => {
    let start = 0;
    let end = value.length;

    while (start < end && value[start] === char) {
        start += 1;
    }

    while (end > start && value[end - 1] === char) {
        end -= 1;
    }

    return value.slice(start, end);
};

const slugify = (input: string): string => {
    const slug = trimChar(input.toLowerCase().replaceAll(NON_ALPHANUMERIC, "_"), "_");

    return slug === "" ? "auto" : slug;
};

const formatTimestamp = (now: Date): string => {
    const pad = (n: number, w = 2): string => n.toString().padStart(w, "0");

    return `${String(now.getUTCFullYear())}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}${pad(now.getUTCHours())}${pad(
        now.getUTCMinutes(),
    )}${pad(now.getUTCSeconds())}`;
};

const loadSnapshot = (path: string): SchemaSnapshot | undefined => {
    if (!existsSync(path)) {
        return undefined;
    }

    try {
        const raw = readFileSync(path, "utf8");
        const parsed = JSON.parse(raw) as SchemaSnapshot;

        // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- parsed is untrusted file content cast to SchemaSnapshot; the version may be anything on disk
        if (parsed.version !== 1) {
            throw new LunoraError("INTERNAL", `unsupported snapshot version: ${parsed.version as unknown as string}`);
        }

        return parsed;
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);

        throw new LunoraError("INTERNAL", `failed to read ${path}: ${message}`, { cause: error });
    }
};

/**
 * A named database has no migration files yet, so none is generated for it. The writer still creates its tables when it
 * first runs, and this says so on every run rather than only when something would have changed.
 */
const warnSkippedDatabases = (logger: Logger, schemaIr: SchemaIR): void => {
    for (const database of namedGlobalDatabases(schemaIr.tables)) {
        logger.warn(
            `skipping the .global() database "${database}": migrate generate covers the default database only, and the tables of "${database}" are created by the runtime on first use`,
        );
    }
};

/**
 * The tables the previous snapshot holds that the schema now keeps in a named database. The default database's snapshot no
 * longer lists them, so the diff would read each as removed and write a `DROP TABLE` for it, with no copy of its rows into
 * the new database: a migration file is the wrong tool for that move.
 */
const tablesMovedToNamedDatabase = (schemaIr: SchemaIR, previous: SchemaSnapshot | undefined): string[] =>
    schemaIr.tables
        .filter((table) => previous?.tables[table.name] !== undefined && table.shardMode === "global" && globalDatabaseOf(table) !== DEFAULT_GLOBAL_DATABASE)
        .map((table) => `${table.name} (to "${globalDatabaseOf(table)}")`);

/** Refuses a generate that would turn a table's move into another database into a `DROP TABLE`. */
const assertNoTableMovedBetweenDatabases = (schemaIr: SchemaIR, previous: SchemaSnapshot | undefined): void => {
    const moved = tablesMovedToNamedDatabase(schemaIr, previous);

    if (moved.length > 0) {
        throw new Error(
            `migrate generate cannot move a table between databases: ${moved.join(", ")}. It would write a DROP TABLE for the default database and copy no rows. Keep the table in the default database until moving a table between databases is supported.`,
        );
    }
};

/** The diff, the migration file and the snapshot update; runs holding the generate lock. */
const generateMigration = (options: MigrateGenerateCommandOptions, cwd: string, schemaDirectory: string): MigrateGenerateCommandResult => {
    // Parse the current schema with ts-morph (reusing the codegen discoverer).
    const project = new Project({ skipAddingFilesFromTsConfig: true });
    const schemaIr = discoverSchema(project, join(cwd, schemaDirectory, "schema.ts"), cwd);
    const nextSnapshot = schemaIrToSnapshot(schemaIr);
    warnSkippedDatabases(options.logger, schemaIr);

    const migrationsDirectory = join(cwd, resolveSchemaDirectoryFile(cwd, schemaDirectory, "migrations", options.logger));
    const snapshotPath = join(migrationsDirectory, SNAPSHOT_FILENAME);

    let previousSnapshot: SchemaSnapshot | undefined;

    try {
        previousSnapshot = loadSnapshot(snapshotPath);
        assertNoTableMovedBetweenDatabases(schemaIr, previousSnapshot);
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);

        options.logger.error(message);

        return { code: EXIT_CODE.USAGE, empty: true, error: message, migrationFile: "" };
    }

    const diff = diffSnapshots(previousSnapshot, nextSnapshot);

    if (diff.empty) {
        options.logger.info("no schema changes detected — snapshot is already up to date");

        return { code: 0, empty: true, migrationFile: "" };
    }

    const nowFunction = options.now ?? (() => new Date());
    const now = nowFunction();
    const slug = slugify(options.name ?? "auto");
    const timestamp = formatTimestamp(now);
    const filename = `${timestamp}_${slug}.sql`;
    const migrationFile = join(migrationsDirectory, filename);

    mkdirSync(migrationsDirectory, { recursive: true });

    const body = renderMigrationFile(slug, diff, now.toISOString());

    // "wx": the file name has one-second resolution, so a same-second rerun must not replace a
    // migration whose diff the snapshot has already absorbed. The open is separate from the write:
    // an open can fail before it checks whether the file exists (ENFILE), so only a successful
    // exclusive open proves the file is this run's to remove after a failed write.
    let descriptor: number;

    try {
        descriptor = openSync(migrationFile, "wx");
    } catch (error: unknown) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
            throw error;
        }

        const message = `${filename} already exists — a migration with this name was generated in the same second; re-run, or pass a different --name`;

        options.logger.error(message);

        return { code: EXIT_CODE.USAGE, empty: true, error: message, migrationFile: "" };
    }

    // A partial or unclosed file left here would be applied as-is and could never be rewritten. A
    // close is attempted once: retrying one can close a descriptor another open has since reused.
    let closeAttempted = false;

    try {
        writeFileSync(descriptor, body, "utf8");
        closeAttempted = true;
        closeSync(descriptor);
    } catch (error: unknown) {
        if (!closeAttempted) {
            try {
                closeSync(descriptor);
            } catch {
                // The write error is the one to report.
            }
        }

        rmSync(migrationFile, { force: true });

        throw error;
    }

    // Temp file + rename so a crash cannot leave a torn snapshot; on failure the migration file is
    // removed so the retry diffs against the old snapshot instead of emitting the same diff twice.
    // A per-run name created with "wx" never follows a link planted in the project, and two runs
    // never rename each other's file into place.
    const temporarySnapshotPath = `${snapshotPath}.${randomUUID()}.tmp`;

    try {
        writeFileSync(temporarySnapshotPath, `${JSON.stringify(nextSnapshot, undefined, 4)}\n`, { encoding: "utf8", flag: "wx" });
        renameSync(temporarySnapshotPath, snapshotPath);
    } catch (error: unknown) {
        rmSync(migrationFile, { force: true });
        rmSync(temporarySnapshotPath, { force: true });

        throw error;
    }

    options.logger.success(`wrote ${migrationFile}`);

    if (diff.unsupported.length > 0) {
        options.logger.warn(`${String(diff.unsupported.length)} unsupported diff(s) — see the comment block in ${filename} and write the SQL manually`);
    }

    return { code: 0, empty: false, migrationFile };
};

const runMigrateGenerateCommand = (options: MigrateGenerateCommandOptions): MigrateGenerateCommandResult => {
    const cwd = options.cwd ?? process.cwd();
    const schemaDirectory = resolveSchemaDirectory(cwd);
    const schemaPath = join(cwd, schemaDirectory, "schema.ts");

    if (!existsSync(schemaPath)) {
        const error = `schema not found: ${schemaPath} — run \`vis generate lunora-table --name=<name>\` to create one`;

        options.logger.error(error);

        return { code: EXIT_CODE.NOT_FOUND, empty: true, error, migrationFile: "" };
    }

    // Two runs that read the same snapshot would both emit its diff, and the second rename would
    // drop the first's change from the snapshot: generation is serialized per project. The lock
    // lives in the gitignored `.lunora/`, beside the preview lock, so one an interrupted run leaves
    // can never be committed with the migrations.
    const lock = acquirePidLock(join(cwd, ".lunora", "migrate-generate.lock"), "`migrate generate`");

    if (lock.error !== undefined) {
        options.logger.error(lock.error);

        return { code: EXIT_CODE.USAGE, empty: true, error: lock.error, migrationFile: "" };
    }

    try {
        return generateMigration(options, cwd, schemaDirectory);
    } finally {
        lock.release();
    }
};

const DATA_MIGRATIONS_FILENAME = "migrations.ts";
const IDENTIFIER_PATTERN = /^[A-Za-z_]\w*$/u;

/**
 * JS reserved words that are syntactically invalid as a `const` binding name —
 * `export const default = …` / `export const return = …` won't compile. The
 * camelCase export identifier must not be one of these (nor digit-leading,
 * which {@link IDENTIFIER_PATTERN} already rejects).
 */
const RESERVED_WORDS = new Set([
    "await",
    "break",
    "case",
    "catch",
    "class",
    "const",
    "continue",
    "debugger",
    "default",
    "delete",
    "do",
    "else",
    "enum",
    "export",
    "extends",
    "false",
    "finally",
    "for",
    "function",
    "if",
    "implements",
    "import",
    "in",
    "instanceof",
    "interface",
    "let",
    "new",
    "null",
    "package",
    "private",
    "protected",
    "public",
    "return",
    "static",
    "super",
    "switch",
    "this",
    "throw",
    "true",
    "try",
    "typeof",
    "var",
    "void",
    "while",
    "with",
    "yield",
]);

/** An already-scaffolded `defineMigration` import, under EITHER supported specifier. */
const EXISTING_DEFINE_MIGRATION_IMPORT_RE = /^import\s*\{\s*defineMigration\s*\}\s*from\s*["'](?:@lunora\/server|lunorash\/server)["'][^\n]*$/mu;

/**
 * The `defineMigration` import the scaffold writes.
 *
 * `@lunora/server` is real, but it is NOT a declared dependency of a project
 * that depends on the `lunorash` umbrella — there the specifier that resolves is
 * `lunorash/server`, which re-exports it. Emitting the scoped form
 * unconditionally produced a file that did not resolve in exactly the setup the
 * docs recommend, so the choice follows the same rule codegen uses for every
 * other generated import: umbrella when the project declares it, scoped
 * otherwise.
 */
const defineMigrationImportFor = (projectRoot: string): string => {
    const dependencies = readPackageDependencies(projectRoot);
    const useUmbrella = dependencies?.has("lunorash") ?? false;

    return `import { defineMigration } from "${useUmbrella ? "lunorash/server" : "@lunora/server"}";`;
};
const RUN_MIGRATION_OP = "__lunora_admin__:runMigration";
const MIGRATION_STATUS_OP = "__lunora_admin__:migrationStatus";
const MIGRATE_ENDPOINT_PATH = "/_lunora/migrate";

/** Convert a free-text migration name to kebab-case — the `id` and per-shard run-state key. */
const kebabCase = (input: string): string => trimChar(input.trim().toLowerCase().replaceAll(NON_ALPHANUMERIC, "-"), "-");

/** Build a camelCase export identifier derived from the kebab slug. */
const camelCase = (slug: string): string =>
    slug
        .split("-")
        .filter((part) => part.length > 0)
        .map((part, index) => {
            if (index === 0) {
                return part;
            }

            return part.charAt(0).toUpperCase() + part.slice(1);
        })
        .join("");

interface MigrateCreateCommandOptions {
    cwd?: string;
    logger: Logger;
    /** Free-text migration name; slugified into the `id` and export identifier. */
    name: string;

    /**
     * Inject a custom table prompt (tests, non-TTY callers). Receives the
     * table names discovered in `lunora/schema.ts` (possibly empty) and
     * resolves to the chosen table, or `undefined` to abort.
     */
    promptTable?: (tables: ReadonlyArray<string>) => Promise<string | undefined>;
    /** Target table the migration iterates. Prompted for interactively when omitted. */
    table?: string;
}

interface MigrateCreateCommandResult {
    code: number;
    /** Absolute path to `lunora/migrations.ts` (empty string on failure). */
    file: string;
}

/** Table names declared in `lunora/schema.ts`, or `[]` when the schema is missing or unparsable. */
const discoverKnownTables = (cwd: string, schemaDirectory: string): string[] => {
    const schemaPath = join(cwd, schemaDirectory, "schema.ts");

    if (!existsSync(schemaPath)) {
        return [];
    }

    try {
        const project = new Project({ skipAddingFilesFromTsConfig: true });

        return discoverSchema(project, schemaPath, cwd).tables.map((table) => table.name);
    } catch {
        // Best-effort convenience only — an unparsable schema just means no suggestions.
        return [];
    }
};

/**
 * The `.global()` tables declared in `lunora/schema.ts` (either backend), or `undefined` when the schema
 * is missing or unparsable. Distinct from an empty list: "no schema" must not read as "nothing to move".
 */
const discoverGlobalTables = (cwd: string, schemaDirectory: string): string[] | undefined => {
    const schemaPath = join(cwd, schemaDirectory, "schema.ts");

    if (!existsSync(schemaPath)) {
        return undefined;
    }

    try {
        const project = new Project({ skipAddingFilesFromTsConfig: true });

        return discoverSchema(project, schemaPath, cwd)
            .tables.filter((table) => table.shardMode === "global")
            .map((table) => table.name);
    } catch {
        return undefined;
    }
};

/**
 * Default interactive table prompt: a numbered pick over the schema's known
 * tables when any were discovered, else a free-text question.
 */
const promptForTable = async (tables: ReadonlyArray<string>): Promise<string | undefined> => {
    if (tables.length > 0) {
        return promptSelect(
            "Which table does this migration iterate?",
            tables.map((name) => {
                return { label: name, value: name };
            }),
        );
    }

    return promptText("Target table for the migration: ");
};

/**
 * Resolve the target table for `migrate create`: the explicit `--table` when
 * given, else an interactive prompt (injected or the default). Returns
 * `undefined` after logging when the table cannot be resolved — omitted in a
 * non-interactive context, or the prompt was aborted.
 */
const resolveCreateTable = async (cwd: string, schemaDirectory: string, options: MigrateCreateCommandOptions): Promise<string | undefined> => {
    if (options.table !== undefined) {
        return options.table;
    }

    const prompt = options.promptTable ?? (isInteractive() ? promptForTable : undefined);

    if (prompt === undefined) {
        options.logger.error("migrate create requires a target table when not running interactively — re-run with --table <table>");

        return undefined;
    }

    const answer = await prompt(discoverKnownTables(cwd, schemaDirectory));
    const table = answer?.trim();

    if (table === undefined || table === "") {
        options.logger.error("no table selected — re-run with --table <table>");

        return undefined;
    }

    return table;
};

/**
 * `lunora migrate create <name>` — scaffold a `defineMigration({...})` block in
 * `lunora/migrations.ts`, appending to the file (and creating it with the
 * import) when it already exists. Refuses to clobber an existing migration of
 * the same id or export name. The target table comes from `--table`, or from
 * an interactive prompt when omitted (a non-interactive run without `--table`
 * fails instead of scaffolding a placeholder).
 */
const runMigrateCreateCommand = async (options: MigrateCreateCommandOptions): Promise<MigrateCreateCommandResult> => {
    const cwd = options.cwd ?? process.cwd();
    const slug = kebabCase(options.name);

    if (slug === "") {
        options.logger.error(`invalid migration name: "${options.name}" — must contain at least one alphanumeric character`);

        return { code: EXIT_CODE.USAGE, file: "" };
    }

    const exportName = camelCase(slug);

    // `exportName` is written verbatim as `export const ${exportName} = …`. A slug
    // that camelCases to a digit-leading value (e.g. `123-backfill` → `123Backfill`)
    // or a reserved word (`class`, `default`, …) yields uncompilable source that
    // breaks the whole lunora/migrations.ts module — reject before writing.
    if (!IDENTIFIER_PATTERN.test(exportName) || RESERVED_WORDS.has(exportName)) {
        options.logger.error(
            `invalid migration name: "${options.name}" derives the export \`${exportName}\`, which is not a valid identifier — pick a name that starts with a letter and isn't a reserved word`,
        );

        return { code: EXIT_CODE.USAGE, file: "" };
    }

    const schemaDirectory = resolveSchemaDirectory(cwd);
    const table = await resolveCreateTable(cwd, schemaDirectory, options);

    if (table === undefined) {
        return { code: EXIT_CODE.USAGE, file: "" };
    }

    // `table` is written verbatim into generated TypeScript (`table: "..."`),
    // so it must be a bare identifier — otherwise a crafted `--table` (or
    // prompted) value can inject arbitrary source into the migrations file.
    if (!IDENTIFIER_PATTERN.test(table)) {
        options.logger.error(`invalid table: "${table}" — must be a valid identifier ([A-Za-z_][A-Za-z0-9_]*)`);

        return { code: EXIT_CODE.USAGE, file: "" };
    }

    const lunoraDirectory = join(cwd, schemaDirectory);
    const file = join(lunoraDirectory, DATA_MIGRATIONS_FILENAME);

    let content = existsSync(file) ? readFileSync(file, "utf8") : "";

    if (content.includes(`id: "${slug}"`) || new RegExp(String.raw`\bexport const ${exportName}\b`, "u").test(content)) {
        options.logger.error(`a migration with id "${slug}" (export \`${exportName}\`) already exists in ${file}`);

        return { code: EXIT_CODE.CONFLICT, file: "" };
    }

    const defineMigrationImport = defineMigrationImportFor(cwd);

    if (content.trim() === "") {
        content = `${defineMigrationImport}\n`;
    } else if (EXISTING_DEFINE_MIGRATION_IMPORT_RE.test(content)) {
        // An existing scaffold may carry the OTHER specifier — a file written
        // before the project adopted the `lunorash` umbrella (or after it
        // dropped it). Matching only the specifier we would emit meant
        // prepending a second `defineMigration` import beside the first, and a
        // duplicate local binding does not compile.
        content = content.replace(EXISTING_DEFINE_MIGRATION_IMPORT_RE, defineMigrationImport);
    } else {
        content = `${defineMigrationImport}\n${content}`;
    }

    const block = `export const ${exportName} = defineMigration({
    id: "${slug}",
    table: "${table}",
    up: (document) => document,
});`;

    mkdirSync(lunoraDirectory, { recursive: true });
    writeFileSync(file, `${content.trimEnd()}\n\n${block}\n`, "utf8");

    options.logger.success(`scaffolded migration "${slug}" in ${file}`);

    return { code: 0, file };
};

interface MigrateDataCommandOptions {
    /** Rows per batch forwarded to the per-shard runner. */
    batchSize?: number;
    cwd?: string;
    /** Preview without rewriting rows (`up`/`down` only). */
    dryRun?: boolean;
    fetchImpl?: FetchLike;
    /** Migration id to run; resolved to its table via local discovery. */
    id: string;
    /** `url` was read from `.lunora/project.json`, not given as `--url`: a remote one then needs `--yes`. */
    linked?: boolean;
    logger: Logger;
    /** Cap on batches processed this invocation (the `--steps` flag → runner `maxBatches`). */
    maxBatches?: number;
    /** Guard: refuse to target the implicit localhost URL. */
    prod?: boolean;
    subcommand: "down" | "status" | "up";
    /** Admin bearer token; falls back to `LUNORA_ADMIN_TOKEN`. */
    token?: string;
    /** Worker URL (default `http://localhost:8787`). */
    url?: string;
    /** Required alongside `--prod` for `up`/`down` — confirms running against production. */
    yes?: boolean;
}

interface MigrateDataCommandResult {
    body: unknown;
    code: number;
    requestUrl: string;
}

/** Resolve a migration id to its declared table by scanning `lunora/`. */
const resolveMigrationTable = (lunoraDirectory: string, id: string): string | undefined => {
    const project = new Project({ skipAddingFilesFromTsConfig: true });
    const migrations = discoverMigrations(project, lunoraDirectory);

    return migrations.find((migration) => migration.id === id)?.table;
};

interface MigrateDataRequest {
    fetchImpl: FetchLike;
    requestUrl: string;
    table: string;
    token: string;
}

/** Resolve the table for `options.id`, logging and returning `undefined` on any failure. */
const resolveValidatedTable = (cwd: string, options: MigrateDataCommandOptions): string | undefined => {
    // The framework's re-projection backfill is not a `defineMigration` in the
    // user's `lunora/`, so the AST scan below can never find it and the
    // documented command would exit 1 without a network call. Its table is in
    // the id, and the shard validates the id anyway (an unaffected or unknown
    // table has no migration and answers MIGRATION_NOT_FOUND).
    const reserved = reprojectionMigrationTable(options.id);

    if (reserved !== undefined) {
        return reserved;
    }

    if (options.id.startsWith(REPROJECTION_MIGRATION_PREFIX)) {
        options.logger.error(`"${options.id}" names no table — use ${REPROJECTION_MIGRATION_PREFIX}<table>`);

        return undefined;
    }

    const schemaDirectory = resolveSchemaDirectory(cwd);
    let table: string | undefined;

    try {
        table = resolveMigrationTable(join(cwd, schemaDirectory), options.id);
    } catch (error: unknown) {
        options.logger.error(error instanceof Error ? error.message : String(error));

        return undefined;
    }

    if (table === undefined) {
        options.logger.error(`migration "${options.id}" not found under ${schemaDirectory}/ — declare it with defineMigration({ id: "${options.id}", ... })`);

        return undefined;
    }

    if (table === "") {
        options.logger.error(`migration "${options.id}" must declare \`table\` as a static string literal`);

        return undefined;
    }

    return table;
};

/**
 * Validate the guards (`--prod`/`--yes`), token, target table, and fetch impl
 * for a data migration. Returns `undefined` after logging when any check fails.
 */
const resolveMigrateDataRequest = async (options: MigrateDataCommandOptions): Promise<MigrateDataRequest | Refusal> => {
    const cwd = options.cwd ?? process.cwd();

    if (options.prod && options.url === undefined) {
        options.logger.error("--prod needs --url or a project linked to production with `lunora link` (refusing to migrate the implicit localhost worker)");

        return { refused: EXIT_CODE.USAGE };
    }

    const table = resolveValidatedTable(cwd, options);

    if (table === undefined) {
        // The migration id names no table in the project's schema.
        return { refused: EXIT_CODE.USAGE };
    }

    const baseUrl = resolveAdminBaseUrl(options.url, options.logger, options.cwd, { linked: options.linked, prod: options.prod, yes: options.yes });

    if (baseUrl === undefined) {
        // `resolveAdminBaseUrl` logged an invalid `--url`, or its refusal to put a
        // bearer on the wire in cleartext — both are the target you named.
        return { refused: EXIT_CODE.USAGE };
    }

    // Resolved after `baseUrl`, and through the shared resolver, because the
    // `.dev.vars` fallback is gated on the target being loopback — it needs to
    // know where the request is going. Reading only `--token`/the environment
    // made `migrate up/down/status` the one admin command that still demanded a
    // flag against the local worker, where `lunora dev` has already written the
    // token into `.dev.vars`.
    const { token } = await resolveAdminCredential({ cwd, token: options.token, url: baseUrl });

    if (!token) {
        options.logger.error(
            "admin token required — pass --token, set LUNORA_ADMIN_TOKEN, or add it to .dev.vars (local targets only); behind Cloudflare Access, `lunora access login <url> --client-id <id>`",
        );

        return { refused: EXIT_CODE.AUTH };
    }

    // Gated on the RESOLVED destination, not on `--prod`: the flag is the
    // operator's self-declaration, and omitting it against `--url https://…`
    // used to rewrite every row in production with no confirmation at all.
    if ((options.subcommand === "up" || options.subcommand === "down") && targetsRemoteWorker({ prod: options.prod, url: baseUrl }) && !options.yes) {
        options.logger.error(`migrate ${options.subcommand} runs the migration against ${baseUrl}, which is not local. Re-run with --yes to confirm.`);

        return { refused: EXIT_CODE.USAGE };
    }

    const fetchImpl: FetchLike = options.fetchImpl ?? adminFetch;

    return { fetchImpl, requestUrl: `${baseUrl}${MIGRATE_ENDPOINT_PATH}`, table, token };
};

/**
 * Why a migration fan-out failed according to its own response BODY, or
 * `undefined` when it did not.
 *
 * `/_lunora/migrate` answers `200` unconditionally: the coordinator folds every
 * per-shard outcome into the body (`{ status, ok, failed, shards }`) and the
 * route returns it verbatim. So `Response.ok` is `true` for a migration that
 * threw on every shard, and reading only the status line reported a clean
 * success over data nothing touched — with the post-deploy migration step then
 * advancing the committed `.lunora-schema.json` baseline past a breaking change
 * whose backfill ran nowhere.
 *
 * The identical trap on the identical roll-up shape is documented at the import
 * command's 207 Multi-Status branch (`../data-transfer/import.ts`).
 *
 * Two independent signals, because they mean different things: `failed` counts
 * shards the fan-out could not reach at all, while `status: "failed"` is the
 * roll-up over the shards it DID reach. Either one is a failed run.
 */
const migrationRollUpFailure = (body: unknown): string | undefined => {
    if (body === null || typeof body !== "object") {
        return undefined;
    }

    const rollUp = body as { failed?: unknown; status?: unknown };
    const unreachable = typeof rollUp.failed === "number" && rollUp.failed > 0 ? rollUp.failed : 0;

    if (unreachable > 0) {
        return `${String(unreachable)} shard(s) could not be reached — their rows were NOT migrated (see the per-shard errors above)`;
    }

    if (rollUp.status === "failed") {
        return "the migration reported `failed` on at least one shard — see the per-shard results above";
    }

    return undefined;
};

/** Rows processed so far when the roll-up says the run stopped before the end of the table, else `undefined`. */
const unfinishedAt = (body: unknown): number | undefined => {
    const rollUp = (body ?? {}) as { processed?: unknown; status?: unknown };

    return rollUp.status === "in_progress" ? Number(rollUp.processed ?? 0) : undefined;
};

/** Build the RPC args payload for a data migration. */
const buildMigrateArgs = (options: MigrateDataCommandOptions): Record<string, unknown> => {
    const args: Record<string, unknown> = { id: options.id };

    if (options.subcommand === "status") {
        return args;
    }

    args.direction = options.subcommand;

    if (options.dryRun) {
        args.dryRun = true;
    }

    if (options.batchSize !== undefined) {
        args.batchSize = options.batchSize;
    }

    if (options.maxBatches !== undefined) {
        args.maxBatches = options.maxBatches;
    }

    return args;
};

/**
 * `lunora migrate up|down|status <id>` — drive the cross-shard data-migration
 * orchestrator. Resolves the migration's table locally, then POSTs a migration
 * admin RPC to the Worker's `/_lunora/migrate` endpoint, which fans it out to
 * every live shard of that table and rolls up the per-shard outcomes.
 */
const runMigrateDataCommand = async (options: MigrateDataCommandOptions): Promise<MigrateDataCommandResult> => {
    const request = await resolveMigrateDataRequest(options);

    if (isRefusal(request)) {
        // `resolveMigrateDataRequest` logged the reason; its code says which kind.
        return { body: undefined, code: request.refused, requestUrl: "" };
    }

    const { fetchImpl, requestUrl, table, token } = request;
    const functionPath = options.subcommand === "status" ? MIGRATION_STATUS_OP : RUN_MIGRATION_OP;
    const args = buildMigrateArgs(options);

    options.logger.info(`POST ${requestUrl} -> ${options.subcommand} ${options.id} (table "${table}")`);

    const post = async (): Promise<{ body: unknown; failure: string | undefined; response: Awaited<ReturnType<FetchLike>> }> => {
        const answer = await fetchImpl(requestUrl, {
            body: JSON.stringify({ args, functionPath, table }),
            headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
            method: "POST",
        });
        const answerBody = await readAndLogBody(answer, options.logger);

        return { body: answerBody, failure: migrationRollUpFailure(answerBody), response: answer };
    };

    let { body, failure: rollUpFailure, response } = await post();
    // A `.global()` table is rewritten a bounded number of rows per call. `--steps` asks for a pause, and a dry run keeps no position to go on from.
    const drains = options.subcommand !== "status" && options.dryRun !== true && options.maxBatches === undefined;

    for (let reached = unfinishedAt(body); drains && response.ok && rollUpFailure === undefined && reached !== undefined;) {
        // eslint-disable-next-line no-await-in-loop -- each call goes on from the row the last one stopped at
        ({ body, failure: rollUpFailure, response } = await post());

        const next = unfinishedAt(body);

        if (next !== undefined && next <= reached) {
            rollUpFailure ??= "the run is not finished and made no progress; another one may hold it. Check `lunora migrate status`, then run this again";
        }

        reached = next;
    }

    if (rollUpFailure !== undefined) {
        options.logger.error(`migrate ${options.subcommand} "${options.id}": ${rollUpFailure}`);
    }

    // A transport failure carries the worker's status; a per-shard roll-up
    // failure came back 200 and is a genuine generic failure.
    const rollUpCode = rollUpFailure === undefined ? 0 : 1;

    return { body, code: response.ok ? rollUpCode : exitCodeForStatus(response.status), requestUrl };
};

type MigrateBackendDirection = "d1-to-hyperdrive" | "hyperdrive-to-d1";

interface MigrateBackendOptions {
    batchSize?: number;
    /** Project root whose `lunora/schema.ts` names the `.global()` tables moved when `tables` is omitted. Defaults to the cwd. */
    cwd?: string;
    /** Which way the `.global()` data moves; also picks the backend names the log lines use. */
    direction: MigrateBackendDirection;
    /** Injected fetch (tests); defaults to the global `fetch` inside the export/import helpers. */
    fetchImpl?: Parameters<typeof runExportCommand>[0]["fetchImpl"];
    fromToken?: string;
    /** Source deployment. Defaults to `--url`/localhost. */
    fromUrl?: string;
    logger: Logger;
    /** Keep the intermediate NDJSON dump at this path instead of a private temp dir. */
    out?: string;
    prod?: boolean;
    /** Overwrite rows the target already holds instead of reporting them as conflicts. */
    replace?: boolean;
    /** Comma-separated `.global()` tables to move. Required: without it the command refuses and suggests the tables `lunora/schema.ts` declares. */
    tables?: string;
    toToken?: string;
    /** Target deployment. Defaults to `--url`/localhost. */
    toUrl?: string;
    /** Confirm the bulk write into the target — forwarded to the import leg, which refuses a remote target without it. */
    yes?: boolean;
}

interface MigrateBackendResult {
    /** Bytes in the intermediate NDJSON dump (0 when the run failed before exporting). */
    bytes: number;
    code: number;
    /** Why it failed, when the reason is known — the shared `CommandResult` contract. */
    error?: string;
    /** Rows read out of the source. */
    exported: number;
    /** Rows the target newly inserted. */
    imported: number;
    /** Rows the target already held and `--replace` overwrote. */
    replaced: number;
}

/** Apply {@link normalizeAdminBaseUrl}, passing an absent URL straight through. */
const normalizeOptionalUrl = (url: string | undefined): string | undefined => (url === undefined ? undefined : normalizeAdminBaseUrl(url));

const BACKEND_NAMES: Record<MigrateBackendDirection, { source: string; target: string }> = {
    "d1-to-hyperdrive": { source: "D1", target: "Hyperdrive" },
    "hyperdrive-to-d1": { source: "Hyperdrive", target: "D1" },
};

/** Why a backend migration imported fewer rows than it exported, and what the operator can do about it. */
const shortfallWarning = (replace: boolean, counts: { exported: number; inserted: number; replaced: number }, source: string, target: string): string =>
    replace
        ? // With --replace an existing row is overwritten, so a shortfall is rows the import reported as errors.
          `Imported ${String(counts.inserted)} and replaced ${String(counts.replaced)} of ${String(counts.exported)} exported row(s). The rest were not written; see the errors reported above, then fix them and re-run.`
        : // Without --replace the import is insert-only: a row the target already holds is a conflict and keeps the
          // target's values. Said outright, because on a rollback those are exactly the rows edited since cutover.
          `Imported ${String(counts.inserted)} of ${String(counts.exported)} exported row(s). The rest already exist in the ${target} target and were left unchanged (reported as conflicts above), so this copied rows missing from ${target}, not later edits to rows it already holds. Re-run with --replace to overwrite them with the ${source} values, or keep the dump with --out and reconcile by hand.`;

/** `--replace` overwrites rows the target already holds; the copy never deletes one, so it is never `replace` mode. */
const copyMode = (replace: boolean | undefined): ImportMode => (replace === true ? "upsert" : "append");

/**
 * The table list for the export, which the caller must name. An export with no list also carries
 * shard-local rows, and static discovery cannot see every `.global()` table (one built by a function
 * spread such as `...authTables(options)`, or added by a package extension), so a list the command
 * picked itself could silently leave tables behind while the run reports success. The discovered
 * tables are offered as a starting point instead.
 */
const resolveBackendTables = (options: MigrateBackendOptions): { tables: string } | { error: string } => {
    // Parsed as the export parses it: a list such as "," that names no table would otherwise pass here
    // and reach the export as "every table".
    const named = (options.tables ?? "")
        .split(",")
        .map((table) => table.trim())
        .filter((table) => table !== "");

    if (named.length > 0) {
        return { tables: named.join(",") };
    }

    if (options.replace === true) {
        return {
            error: "--replace needs --tables naming the .global() tables to move: an export without a table list also carries shard-local rows, and --replace would overwrite them in the target",
        };
    }

    const cwd = options.cwd ?? process.cwd();
    const schemaDirectory = resolveSchemaDirectory(cwd);
    const discovered = discoverGlobalTables(cwd, schemaDirectory);
    const suggestion =
        discovered === undefined || discovered.length === 0
            ? ""
            : ` ${schemaDirectory}/schema.ts declares ${discovered.join(", ")}; add any .global() table it builds through a function or a package extension.`;

    return {
        error: `pass --tables naming every .global() table to move: without it the export also carries shard-local rows.${suggestion}`,
    };
};

/**
 * `lunora migrate d1-to-hyperdrive` — copy `.global()` table data from a
 * D1-backed deployment into a Hyperdrive-backed one; `hyperdrive-to-d1` is the
 * rollback. Export/import is direction-agnostic: the target's
 * `.global({ backend })` decides where the imported rows land. A thin, guided
 * orchestration over the existing admin export/import: it streams the source's
 * global rows to an NDJSON dump, imports them into the target (whose
 * `.global({ backend: "hyperdrive" })` tables route the writes to Hyperdrive
 * via the store core), and verifies the row counts match.
 *
 * Typical blue-green flow: deploy the new Hyperdrive-backed worker alongside
 * the old D1 one, then run this with `--from-url` (the D1 deployment) and
 * `--to-url` (the Hyperdrive deployment).
 * For an in-place switch, export first (this command, same `--from`/`--to`
 * URL before the schema swap is risky) — the skill documents both.
 */
const runMigrateBackendCommand = async (options: MigrateBackendOptions): Promise<MigrateBackendResult> => {
    const { logger } = options;
    const { source, target } = BACKEND_NAMES[options.direction];
    // Normalized with the SAME rule `resolveAdminBaseUrl` applies to the request
    // it sends, so the guard below compares what the two legs will actually
    // address rather than what the user typed — `https://w/` and `https://w` are
    // one deployment, and the raw comparison waved them through. The normalized
    // values are what the export/import legs are handed, so guard and work agree.
    const fromUrl = normalizeOptionalUrl(options.fromUrl ?? options.toUrl);
    const toUrl = normalizeOptionalUrl(options.toUrl ?? options.fromUrl);

    // Refuse a self-migration: with only one URL given, the source and target
    // resolve to the same deployment, so the export and import would run against
    // one database (a no-op that misreports "counts match"). Require distinct URLs.
    // No `!== undefined` precondition: with neither URL flag given both are
    // `undefined` and both default to the SAME worker, which is exactly the
    // self-migration this refuses — the guard used to skip that case.
    if (fromUrl === toUrl) {
        const error = `source and target are the same deployment — pass distinct --from-url and --to-url so the ${source} export and ${target} import don't run against one database`;

        logger.error(error);

        return { bytes: 0, code: EXIT_CODE.USAGE, error, exported: 0, imported: 0, replaced: 0 };
    }

    const resolved = resolveBackendTables(options);

    if ("error" in resolved) {
        logger.error(resolved.error);

        return { bytes: 0, code: EXIT_CODE.USAGE, error: resolved.error, exported: 0, imported: 0, replaced: 0 };
    }

    const { tables } = resolved;

    // When no --out is given, stage the (plaintext, cross-tenant) dump inside a
    // private 0700 temp dir so other local users can't read it through /tmp.
    const temporaryDirectory = options.out === undefined ? mkdtempSync(join(tmpdir(), "lunora-d1ps-")) : undefined;
    const dumpPath = options.out ?? join(temporaryDirectory as string, "dump.ndjson");

    try {
        logger.info(`Exporting .global() data from the ${source} source (${fromUrl ?? "http://localhost:8787"}) …`);

        const exportResult = await runExportCommand({
            fetchImpl: options.fetchImpl,
            logger,
            out: dumpPath,
            prod: options.prod,
            tables,
            token: options.fromToken,
            url: fromUrl,
        });

        if (exportResult.code !== 0) {
            return {
                bytes: exportResult.bytes,
                code: exportResult.code,
                exported: exportResult.rows,
                imported: 0,
                replaced: 0,
                ...(exportResult.error === undefined ? {} : { error: exportResult.error }),
            };
        }

        logger.info(`Exported ${String(exportResult.rows)} row(s) (${String(exportResult.bytes)} bytes).`);
        logger.info(`Importing into the ${target} target (${toUrl ?? "http://localhost:8787"}) …`);

        const importResult = await runImportCommand({
            batchSize: options.batchSize,
            fetchImpl: options.fetchImpl,
            file: dumpPath,
            logger,
            mode: copyMode(options.replace),
            prod: options.prod,
            token: options.toToken,
            url: toUrl,
            yes: options.yes,
        });
        const replaced = importResult.replaced ?? 0;

        if (importResult.code !== 0) {
            return {
                bytes: exportResult.bytes,
                code: importResult.code,
                exported: exportResult.rows,
                imported: importResult.inserted,
                replaced,
                ...(importResult.error === undefined ? {} : { error: importResult.error }),
            };
        }

        if (importResult.inserted + replaced === exportResult.rows) {
            // Insert and overwrite only: a row deleted on the source since cutover stays in the target, and saying so here
            // keeps a "counts match" from reading as "the target now mirrors the source".
            const overwritten =
                replaced > 0 ? ` (${String(replaced)} existing row(s) overwritten; rows deleted on ${source} since cutover are not removed)` : "";

            logger.info(
                `✓ Migrated ${String(exportResult.rows)} row(s)${overwritten} — counts match. Verify your app reads from ${target}, then decommission the ${source} binding.`,
            );
        } else {
            logger.warn(shortfallWarning(options.replace === true, { exported: exportResult.rows, inserted: importResult.inserted, replaced }, source, target));
        }

        return { bytes: exportResult.bytes, code: 0, exported: exportResult.rows, imported: importResult.inserted, replaced };
    } finally {
        // Always shred the private temp dir (and the plaintext, cross-tenant dump
        // inside it) — even when export/import throws or returns early — unless the
        // caller asked to keep the dump via --out. Leaving it behind would strand a
        // full plaintext export in /tmp until OS cleanup.
        if (temporaryDirectory !== undefined) {
            rmSync(temporaryDirectory, { force: true, recursive: true });
        }
    }
};

export type { MigrateBackendDirection, MigrateDataCommandOptions, MigrateGenerateCommandOptions, MigrateGenerateCommandResult };
export { runMigrateBackendCommand, runMigrateCreateCommand, runMigrateDataCommand, runMigrateGenerateCommand };
