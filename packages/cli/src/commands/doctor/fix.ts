import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { DEFAULT_TARGET, readProjectTarget } from "@lunora/codegen";
import {
    DEV_VARS_FILE,
    generateSecretValue,
    gitSecretFileStatus,
    inferLunoraBindings,
    isMintableSecretKey,
    isPlaceholderValue,
    mintableSecretKeysFor,
    parseDevVariableEntries,
    readAppSecretDeclarations,
    resolveSchemaDirectory,
    secretSourcesFromBindings,
    upsertDevVariableLine,
    writeDevVariablesFileAtomically,
} from "@lunora/config";
import { applyEdits, modify, parse as parseJsonc } from "jsonc-parser";

import { isSecretKeyName } from "../../../../../shared/secret-key";
import { resolveAdminBearer } from "../../util/admin-token";
import { detectPackageManager, toolchainExecArgs } from "../../util/detect-package-manager";
import type { Logger } from "../../util/logger";
import { defaultSpawner } from "../../util/spawn";

/** A `database_id` that is empty or an angle-bracket template such as `<replace-with-d1-create-id>`. */
const isTemplateD1Id = (databaseId: string): boolean => {
    const value = databaseId.trim();

    return value === "" || (value.startsWith("<") && value.endsWith(">"));
};

const REPLACE_STAND_IN = /replace[-_\s]?(?:with|me)(?![a-z])/iu;

/**
 * A `database_id` a celld project never finished: empty, an angle-bracket template, or a replace-with / replace-me
 * stand-in such as `REPLACE_WITH_ID`. A word that merely starts with "replace" (`replacement-orders`) is an identity.
 */
const isUnfinishedD1Id = (databaseId: string): boolean => isTemplateD1Id(databaseId) || REPLACE_STAND_IN.test(databaseId);

/**
 * A D1 `database_id` placeholder that still needs `wrangler d1 create` run: the same stand-ins as
 * {@link isUnfinishedD1Id}, so `--fix` never overwrites a real id that merely contains "replace".
 */
const isD1PlaceholderId = (databaseId: string): boolean => isUnfinishedD1Id(databaseId);

const D1_ID_VARIABLE_PREFIX = "LUNORA_D1_ID_";
const NON_VARIABLE_CHARACTER = /[^A-Za-z0-9]/gu;

/** The environment variable that supplies one D1 binding's `database_id`: `DB` reads `LUNORA_D1_ID_DB`, `my-db` reads `LUNORA_D1_ID_MY_DB`. */
const d1IdVariable = (binding: string): string => `${D1_ID_VARIABLE_PREFIX}${binding.replaceAll(NON_VARIABLE_CHARACTER, "_").toUpperCase()}`;

/** A D1 `database_id`: Cloudflare issues UUIDs, so anything else is a mistake and no database. */
const D1_DATABASE_ID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/iu;

/** The all-zero UUID: a local-only stand-in some projects put in a binding manifest, never a database. */
const NIL_D1_ID = "00000000-0000-0000-0000-000000000000";

/**
 * What the environment holds for `binding`'s variable, or `undefined` when it is unset, blank or itself a stand-in. A stand-in
 * is an unfinished value, not an id: written over the placeholder it would pass the gate.
 */
const d1IdFromEnvironment = (environment: NodeJS.ProcessEnv, binding: string): string | undefined => {
    const value = environment[d1IdVariable(binding)]?.trim();

    return value === undefined || value === NIL_D1_ID || isUnfinishedD1Id(value) ? undefined : value;
};

/**
 * The `database_id` the environment supplies for `binding`: {@link d1IdFromEnvironment} when it is a UUID. Anything else is not
 * supplied, so a mistyped value is never written over the id a config already has.
 */
const suppliedD1Id = (environment: NodeJS.ProcessEnv, binding: string): string | undefined => {
    const value = d1IdFromEnvironment(environment, binding);

    return value !== undefined && D1_DATABASE_ID.test(value) ? value : undefined;
};

const LINE_BREAK = /\r?\n/u;

interface WranglerRunnerResult {
    code: number;
    stderr: string;
    stdout: string;
}

/**
 * Runs `wrangler <args>` in the project. Injected in tests so no Cloudflare call is made.
 * `environment` is the `env` block the call is for: wrangler takes that block's account
 * from `CLOUDFLARE_ENV`, so a database is looked up and created in the right account.
 */
type WranglerRunner = (args: ReadonlyArray<string>, cwd: string, environment?: string) => Promise<WranglerRunnerResult>;

interface DoctorFixOptions {
    /** The wrangler config the D1 placeholders live in, as `findWranglerFile` returns it. */
    configPath: string | undefined;
    cwd: string;
    /** Report what would change without creating a resource or writing a file. */
    dryRun: boolean;
    logger: Logger;
    /** Injected wrangler runner; defaults to the project's package manager running wrangler. */
    runner?: WranglerRunner;
}

interface DoctorFixResult {
    /** One line per change applied (or that would be applied under `dryRun`). */
    applied: string[];
    /** One line per finding `--fix` could not resolve, with the reason. */
    skipped: string[];
}

interface D1Placeholder {
    binding: string;
    /** The `env` block the placeholder sits in, or `undefined` at the top level. */
    environment: string | undefined;
    name: string | undefined;
    /** Where the `database_id` sits in the config: the top level, or an `env` block's own array. */
    path: ReadonlyArray<string | number>;
    /** Another binding in the same array reads the same variable, whatever its `database_id` holds. */
    sharesVariableInScope: boolean;
}

const defaultRunner = async (args: ReadonlyArray<string>, cwd: string, environment?: string): Promise<WranglerRunnerResult> => {
    // `wrangler` is a project dependency, so it runs through the project's package manager.
    const { args: execArgs, command } = toolchainExecArgs(detectPackageManager(cwd), { args, tool: "wrangler" });

    try {
        const result = await defaultSpawner({
            args: execArgs,
            captureStderr: true,
            captureStdoutSilently: true,
            command,
            cwd,
            ...(environment === undefined ? {} : { env: { CLOUDFLARE_ENV: environment } }),
        });

        return { code: result.code, stderr: result.stderr ?? "", stdout: result.stdout ?? "" };
    } catch (error: unknown) {
        return { code: 1, stderr: error instanceof Error ? error.message : String(error), stdout: "" };
    }
};

/**
 * The D1 databases on the account, by name → uuid, from `wrangler d1 list --json`.
 * `undefined` when the list cannot be read, so a caller never creates a second
 * database because the first lookup failed.
 */
const listD1Databases = async (runner: WranglerRunner, cwd: string, environment: string | undefined): Promise<Map<string, string> | undefined> => {
    const result = await runner(["d1", "list", "--json"], cwd, environment);

    if (result.code !== 0) {
        return undefined;
    }

    let parsed: unknown;

    try {
        parsed = JSON.parse(result.stdout);
    } catch {
        return undefined;
    }

    if (!Array.isArray(parsed)) {
        return undefined;
    }

    const databases = new Map<string, string>();

    for (const entry of parsed as ReadonlyArray<{ name?: unknown; uuid?: unknown }>) {
        if (typeof entry.name === "string" && typeof entry.uuid === "string") {
            databases.set(entry.name, entry.uuid);
        }
    }

    return databases;
};

/** The placeholder entries of one `d1_databases` array, with the path that reaches it from the document root. */
const placeholdersInScope = (databasesValue: unknown, prefix: ReadonlyArray<string>, environment: string | undefined): D1Placeholder[] => {
    const databases = Array.isArray(databasesValue) ? databasesValue : [];
    const variables = databases.map((entry) => {
        const named = (entry as { binding?: unknown } | null)?.binding;

        return typeof named === "string" && named !== "" ? d1IdVariable(named) : undefined;
    });

    return databases.flatMap((entry, index): D1Placeholder[] => {
        if (entry === null || typeof entry !== "object") {
            return [];
        }

        const database = entry as { binding?: unknown; database_id?: unknown; database_name?: unknown };
        const databaseId = typeof database.database_id === "string" ? database.database_id : "";

        if (!isD1PlaceholderId(databaseId)) {
            return [];
        }

        const binding = typeof database.binding === "string" && database.binding !== "" ? database.binding : "<unnamed>";

        return [
            {
                binding,
                environment,
                path: [...prefix, "d1_databases", index],
                name: typeof database.database_name === "string" && database.database_name !== "" ? database.database_name : undefined,
                sharesVariableInScope: variables.filter((variable) => variable === d1IdVariable(binding)).length > 1,
            },
        ];
    });
};

/**
 * The `d1_databases` entries whose `database_id` is still a placeholder, at the
 * top level and in every `env` block: `deploy --env` reads those blocks, so a
 * placeholder there blocks the deploy that `doctor --fix` must be able to clear.
 * `topLevelOnly` (celld) skips the blocks: celld rejects `--env` and projects only the top level.
 */
const placeholdersIn = (text: string, topLevelOnly: boolean): D1Placeholder[] => {
    const parsed = parseJsonc(text) as { d1_databases?: unknown; env?: Record<string, { d1_databases?: unknown } | undefined> } | undefined;
    const scopes: { config: { d1_databases?: unknown } | undefined; environment: string | undefined; prefix: ReadonlyArray<string> }[] = [
        { config: parsed, environment: undefined, prefix: [] },
        ...Object.entries(topLevelOnly ? {} : (parsed?.env ?? {})).map(([name, block]) => {
            return { config: block, environment: name, prefix: ["env", name] };
        }),
    ];

    return scopes.flatMap(({ config, environment, prefix }) => placeholdersInScope(config?.d1_databases, prefix, environment));
};

/**
 * The uuid to write for one placeholder: the existing database of that name, or
 * a new one created first. `undefined` (with the reason recorded in `result`) when
 * the id cannot be known. Under `dryRun` a create is described, never run.
 */
const resolveD1Id = async (
    placeholder: D1Placeholder & { name: string },
    options: DoctorFixOptions,
    runner: WranglerRunner,
    result: DoctorFixResult,
): Promise<string | undefined> => {
    const existing = await listD1Databases(runner, options.cwd, placeholder.environment);

    if (existing === undefined) {
        result.skipped.push(
            `D1 "${placeholder.binding}": could not run \`wrangler d1 list --json\`. Check that wrangler is installed in this project and logged in (\`wrangler login\`), then retry.`,
        );

        return undefined;
    }

    const found = existing.get(placeholder.name);

    if (found !== undefined) {
        return found;
    }

    if (options.dryRun) {
        result.applied.push(`would run \`wrangler d1 create ${placeholder.name}\` and write its id into ${placeholder.binding}`);

        return undefined;
    }

    const created = await runner(["d1", "create", placeholder.name], options.cwd, placeholder.environment);

    if (created.code !== 0) {
        const reason = created.stderr.trim() || `exit ${String(created.code)}`;

        result.skipped.push(`D1 "${placeholder.binding}": \`wrangler d1 create ${placeholder.name}\` failed: ${reason}`);

        return undefined;
    }

    // Read the id back from the list: the create output is prose, not a contract.
    const listed = await listD1Databases(runner, options.cwd, placeholder.environment);
    const readBack = listed?.get(placeholder.name);

    if (readBack === undefined) {
        result.skipped.push(`D1 "${placeholder.binding}": created ${placeholder.name} but could not read back its id.`);
    }

    return readBack;
};

/**
 * Why the environment's variable cannot fill this placeholder, or `undefined` when it can or is not set. Either way nothing is
 * created: a database made instead would be the very resource the variable was meant to avoid.
 */
const suppliedIdRefusal = (placeholder: D1Placeholder, all: ReadonlyArray<D1Placeholder>, supplied: string | undefined, celld: boolean): string | undefined => {
    // celld takes its id from the file.
    if (celld) {
        return undefined;
    }

    const variable = d1IdVariable(placeholder.binding);

    // Set but no UUID: a typo.
    if (supplied === undefined) {
        return d1IdFromEnvironment(process.env, placeholder.binding) === undefined
            ? undefined
            : `D1 "${placeholder.binding}": ${variable} is not a D1 database id (a UUID), so nothing was written or created. Fix or unset it.`;
    }

    // One variable names one database, so it cannot fill two placeholders: the same binding in the top level and an environment or
    // in two environments, or a binding whose name differs from another in the same array only in punctuation, whether or not that
    // one is finished (`deploy` refuses those too, once the variable is set).
    // `--env` narrows deploy to one array, which clears the first case and cannot clear the second: deploy refuses that one itself.
    if (placeholder.sharesVariableInScope) {
        return `D1 "${placeholder.binding}" shares ${variable} with another binding in the same array, whose name differs only in punctuation, and one variable names a single database, so it is not written. Rename one so their names differ in letters or digits, or set each database_id yourself.`;
    }

    return all.filter(({ binding }) => d1IdVariable(binding) === variable).length > 1
        ? `D1 "${placeholder.binding}" shares ${variable} with the same binding in another environment, and one variable names a single database, so it is not written. Run \`lunora deploy --env <name>\` with it set, which fills only that environment, or set each database_id yourself.`
        : undefined;
};

/**
 * Replace each placeholder `database_id` with the uuid of the D1 database of the
 * same `database_name`, creating the database first when the account has none.
 * An existing database is reused, never recreated. Edits go through `jsonc-parser`
 * so the comments in `wrangler.jsonc` survive.
 */
const fixD1Placeholders = async (options: DoctorFixOptions, result: DoctorFixResult): Promise<void> => {
    if (options.configPath === undefined) {
        return;
    }

    const runner = options.runner ?? defaultRunner;
    const text = readFileSync(options.configPath, "utf8");
    const celld = (readProjectTarget(options.cwd) ?? DEFAULT_TARGET) === "celld";
    const placeholders = placeholdersIn(text, celld);
    let edited = text;

    for (const placeholder of placeholders) {
        // An id the environment supplies is the database's identity, so there is nothing to look up or create. celld takes its id from the file.
        const supplied = celld ? undefined : suppliedD1Id(process.env, placeholder.binding);

        const refusal = suppliedIdRefusal(placeholder, placeholders, supplied, celld);

        if (refusal !== undefined) {
            result.skipped.push(refusal);

            continue;
        }

        if (supplied !== undefined) {
            edited = applyEdits(
                edited,
                modify(edited, [...placeholder.path, "database_id"], supplied, { formattingOptions: { eol: "\n", insertSpaces: true, tabSize: 4 } }),
            );
            result.applied.push(`${placeholder.binding}: database_id set from ${d1IdVariable(placeholder.binding)}`);

            continue;
        }

        if (placeholder.name === undefined) {
            result.skipped.push(`D1 "${placeholder.binding}" has no database_name, so there is no database to create or reuse.`);

            continue;
        }

        // Sequential on purpose: each database must exist before the next lookup.
        // eslint-disable-next-line no-await-in-loop -- one wrangler call at a time, by design.
        const uuid = await resolveD1Id({ ...placeholder, name: placeholder.name }, options, runner, result);

        if (uuid !== undefined) {
            const edits = modify(edited, [...placeholder.path, "database_id"], uuid, {
                formattingOptions: { eol: "\n", insertSpaces: true, tabSize: 4 },
            });

            edited = applyEdits(edited, edits);
            result.applied.push(`${placeholder.binding}: database_id set to the id of D1 "${placeholder.name}"`);
        }
    }

    if (!options.dryRun && edited !== text) {
        writeFileSync(options.configPath, edited);
    }
};

/**
 * `.dev.vars` holds plaintext secrets, so it is written only when git already
 * ignores it. Git answers that for any ignore file in the tree (a root `.gitignore`
 * of a monorepo, a `/.dev.vars` pattern); outside a repository, the project's own
 * `.gitignore` must carry the exact line. A repository git cannot answer for is a refusal, never a write.
 * @returns Why no secret may be written, or `undefined` when git ignores the file.
 */
const devVariablesRefusal = (cwd: string): string | undefined => {
    const path = join(cwd, DEV_VARS_FILE);
    const status = gitSecretFileStatus(path);
    const notIgnored = `${DEV_VARS_FILE} is not in .gitignore, so no secret is written there. Add \`${DEV_VARS_FILE}\` to .gitignore first.`;

    if (status === "ignored") {
        return undefined;
    }

    // A timed-out git refuses too: the text match below cannot see that `.dev.vars` is tracked.
    if (status === "timed-out") {
        return `git did not say in time whether ${DEV_VARS_FILE} is ignored, so no secret is written there. Run \`lunora doctor --fix\` again.`;
    }

    if (status === "unverified") {
        return `git could not say whether ${DEV_VARS_FILE} is ignored (is git installed?), so no secret is written there. Run \`lunora doctor --fix\` again once \`git check-ignore ${DEV_VARS_FILE}\` works.`;
    }

    if (status === "tracked") {
        return `${DEV_VARS_FILE} is tracked by git, so no secret is written there. Run \`git rm --cached ${DEV_VARS_FILE}\` and make sure .gitignore lists it.`;
    }

    if (status === "not-ignored") {
        return notIgnored;
    }

    const gitignore = join(cwd, ".gitignore");
    const listed =
        existsSync(gitignore) &&
        readFileSync(gitignore, "utf8")
            .split(LINE_BREAK)
            .some((line) => line.trim() === DEV_VARS_FILE);

    return listed ? undefined : notIgnored;
};

/**
 * The keys this project's role may mint. A worker that only constructs the client takes the host's relay key, so it is not minted one.
 * When the bindings cannot be read, every registry key stays mintable, as before, and the fallback is reported.
 */
const mintableKeysFor = async (cwd: string, result: DoctorFixResult): Promise<ReadonlySet<string> | undefined> => {
    try {
        return mintableSecretKeysFor(secretSourcesFromBindings(await inferLunoraBindings({ projectRoot: cwd, schemaDir: resolveSchemaDirectory(cwd) })));
    } catch {
        result.skipped.push(`${DEV_VARS_FILE}: could not read the project's bindings, so the relay key was not checked against its role.`);

        return undefined;
    }
};

/** The keys `.dev.vars` needs minted: the admin token when absent, and mintable secrets still at a placeholder. */
const keysToMint = (
    cwd: string,
    content: string,
    entries: ReadonlyArray<{ key: string; value: string }>,
    result: DoctorFixResult,
    mintable: ReadonlySet<string> | undefined,
): string[] => {
    const minted: string[] = [];
    // A key with a real value anywhere in the file is never minted over, even when a later
    // duplicate line is a placeholder. The later line wins at read time, but the real value
    // is still the operator's, and the upsert would drop it.
    // Read every line: parseDevVariableEntries keeps only the last line for a key, which is the placeholder here.
    const realKeys = new Set(
        content.split(LINE_BREAK).flatMap((line) => {
            const [entry] = parseDevVariableEntries(line);

            return entry !== undefined && !isPlaceholderValue(entry.value) ? [entry.key] : [];
        }),
    );

    const { generate, optional } = readAppSecretDeclarations({ projectRoot: cwd });

    // The same resolver doctor uses for `admin-token-missing`, so an admin token
    // already exported in the environment is not shadowed by a second one in .dev.vars.
    if (resolveAdminBearer({ cwd }).source === undefined && !realKeys.has("LUNORA_ADMIN_TOKEN") && !optional.has("LUNORA_ADMIN_TOKEN")) {
        minted.push("LUNORA_ADMIN_TOKEN");
    }

    // A `# lunora:generate` key the example lists but the file lacks is missing, so it is minted like one the file holds.
    const present = new Set(entries.map((entry) => entry.key));
    const absent = [...generate]
        .filter((key) => !present.has(key))
        .map((key) => {
            return { key, value: "" };
        });

    for (const entry of [...entries, ...absent]) {
        // An optional key is left as the app wrote it, empty or not; `# lunora:generate` lets a key past the secret-name check.
        if (
            optional.has(entry.key) ||
            (!isSecretKeyName(entry.key) && !generate.has(entry.key)) ||
            !isPlaceholderValue(entry.value) ||
            realKeys.has(entry.key)
        ) {
            continue;
        }

        // `# lunora:generate` is the app saying a random hex is a valid value for this key.
        if (generate.has(entry.key) || isMintableSecretKey(entry.key, entry.value, mintable)) {
            minted.push(entry.key);
        } else {
            result.skipped.push(`${DEV_VARS_FILE}: ${entry.key} is a provider key and cannot be minted here; fill it in by hand.`);
        }
    }

    return minted;
};

/**
 * Mint the secrets doctor reports as missing in `.dev.vars`. Provider keys that
 * cannot be minted locally are left for the operator and reported. Existing
 * non-placeholder values are never touched.
 */
const fixDevVariables = async (options: DoctorFixOptions, result: DoctorFixResult): Promise<void> => {
    const path = join(options.cwd, DEV_VARS_FILE);
    const content = existsSync(path) ? readFileSync(path, "utf8") : "";
    const minted = keysToMint(options.cwd, content, parseDevVariableEntries(content), result, await mintableKeysFor(options.cwd, result));

    if (minted.length === 0) {
        return;
    }

    const refusal = devVariablesRefusal(options.cwd);

    if (refusal !== undefined) {
        result.skipped.push(refusal);

        return;
    }

    if (options.dryRun) {
        result.applied.push(`would mint ${minted.join(", ")} into ${DEV_VARS_FILE}`);

        return;
    }

    let next = content;

    for (const key of minted) {
        next = upsertDevVariableLine(next, key, generateSecretValue());
    }

    writeDevVariablesFileAtomically(path, next);
    result.applied.push(`minted ${minted.join(", ")} into ${DEV_VARS_FILE}`);
};

/**
 * `lunora doctor --fix`: resolve what the preflight can resolve on its own, and
 * say why for the rest. Only the findings doctor already reports are handled
 * (`d1-placeholder-id`, `admin-token-missing`, `dev-vars-missing-secret`); R2 and
 * queue resources have no machine-readable existence check, so they are not
 * created here. Under `dryRun` nothing is created or written.
 */
const applyDoctorFixes = async (options: DoctorFixOptions): Promise<DoctorFixResult> => {
    const result: DoctorFixResult = { applied: [], skipped: [] };

    await fixD1Placeholders(options, result);
    await fixDevVariables(options, result);

    return result;
};

export { applyDoctorFixes, D1_ID_VARIABLE_PREFIX, d1IdFromEnvironment, d1IdVariable, isD1PlaceholderId, isUnfinishedD1Id, suppliedD1Id };
export type { DoctorFixOptions, DoctorFixResult };
