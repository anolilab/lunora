/**
 * Supplying D1 `database_id`s from the environment.
 *
 * When something other than `wrangler d1 create` provisions the database (an IaC program), the id is that
 * program's output. `LUNORA_D1_ID_<BINDING>` carries it into `lunora deploy` and `lunora prepare`, which write it
 * into the config wrangler reads: skipping the placeholder guard alone would let wrangler deploy the placeholder.
 */
import { readFileSync, writeFileSync } from "node:fs";

import { applyModify, findWranglerFile, readWranglerJsonc } from "@lunora/config/cloudflare";

import type { Logger } from "../../util/logger";
import { D1_ID_VARIABLE_PREFIX, d1IdFromEnvironment, d1IdVariable, isUnfinishedD1Id, suppliedD1Id } from "../doctor/fix";
import type { PreDeployCommand } from "./checks";
import { generatedConfigPath, sharedVariable } from "./hyperdrive";

interface D1Wrangler {
    d1_databases?: unknown;
    env?: Record<string, { d1_databases?: unknown } | undefined>;
}

interface ApplyD1IdsOptions {
    /**
     * Set when this run's client build made the generated copy a framework build points wrangler at, which wrangler deploys instead of
     * the source. It vouches for a copy that records no environment; a copy that records one is judged by that record alone.
     */
    clientBuilt?: boolean;
    /** The command that is running, for the wording of a refusal. */
    command: PreDeployCommand;
    cwd: string;

    /** Where the variables are read from. Defaults to `process.env`. */
    environment?: NodeJS.ProcessEnv;
    logger: Logger;
    /** The `--env` being deployed: its own `d1_databases` array is the one wrangler reads. */
    wranglerEnvironment?: string;
}

const entriesIn = (value: unknown): { binding: string; databaseId: string; index: number }[] =>
    (Array.isArray(value) ? (value as unknown[]) : []).flatMap((entry, index) => {
        const { binding, database_id: databaseId } = (typeof entry === "object" && entry !== null ? entry : {}) as { binding?: unknown; database_id?: unknown };

        return typeof binding === "string" && binding !== "" ? [{ binding, databaseId: typeof databaseId === "string" ? databaseId : "", index }] : [];
    });

/** The text with each supplied id written over its binding's `database_id`, and the bindings that changed. */
const withSuppliedIds = (
    text: string,
    entries: ReturnType<typeof entriesIn>,
    path: ReadonlyArray<number | string>,
    environment: NodeJS.ProcessEnv,
    logger: Logger,
): { changed: string[]; text: string } => {
    let next = text;
    const changed: string[] = [];

    for (const { binding, databaseId, index } of entries) {
        const supplied = suppliedD1Id(environment, binding);

        if (supplied === undefined || supplied === databaseId) {
            continue;
        }

        // A real id already in the file is replaced, not kept: a stage that deploys after another left its own id there would
        // otherwise bind this Worker to the other stage's database without a word.
        if (!isUnfinishedD1Id(databaseId)) {
            logger.warn(`${d1IdVariable(binding)} replaced the database_id the config already had for the "${binding}" D1 binding.`);
        }

        next = applyModify(next, [...path, index, "database_id"], supplied);
        changed.push(binding);
    }

    return { changed, text: next };
};

/** A file and the text it held before this run changed it, for {@link writeIdsIntoSource} to put back. */
interface Undo {
    path: string;
    text: string;
}

const writeIdsInto = (configPath: string, scope: string | undefined, options: ApplyD1IdsOptions, environment: NodeJS.ProcessEnv): string[] => {
    const { parsed } = readWranglerJsonc<D1Wrangler>(configPath);

    if (parsed === undefined) {
        return [];
    }

    const databases = scope === undefined ? parsed.d1_databases : parsed.env?.[scope]?.d1_databases;
    const path = scope === undefined ? ["d1_databases"] : ["env", scope, "d1_databases"];
    const { changed, text } = withSuppliedIds(readFileSync(configPath, "utf8"), entriesIn(databases), path, environment, options.logger);

    if (changed.length > 0) {
        writeFileSync(configPath, text, "utf8");
    }

    return changed;
};

const warnUnmatched = (bindings: ReadonlyArray<string>, environment: NodeJS.ProcessEnv, logger: Logger): void => {
    const known = new Set(bindings.map((binding) => d1IdVariable(binding)));

    for (const name of Object.keys(environment).filter((key) => key.startsWith(D1_ID_VARIABLE_PREFIX) && !known.has(key))) {
        logger.warn(`${name} is set but no D1 binding in the config reads it. Check the binding name: it is upper-cased, with punctuation as "_".`);
    }
};

/**
 * The environment a generated copy was resolved for, as the copy itself records it: the Vite plugin writes `definedEnvironments`
 * and, for a named environment, `targetEnvironment`, and wrangler refuses a deploy whose environment disagrees with the latter.
 * `known` is false for a copy without that record, whose environment nothing then says.
 */
const environmentOfCopy = (path: string): { environment: string | undefined; known: boolean } => {
    const { parsed } = readWranglerJsonc<{ definedEnvironments?: unknown; targetEnvironment?: unknown }>(path);

    return {
        environment: typeof parsed?.targetEnvironment === "string" ? parsed.targetEnvironment : undefined,
        known: Array.isArray(parsed?.definedEnvironments),
    };
};

const describeEnvironment = (name: string | undefined): string => (name === undefined ? "the default environment" : `"${name}"`);

/**
 * Ids are written only where an entry exists, so a copy built before a binding was added would ship without it, and a copy with two
 * entries that read one variable would give both the same database. The source config's own check says nothing about either.
 */
const whyCopyCannotTakeIds = (copyPath: string, supplied: ReadonlyArray<string>, environment: NodeJS.ProcessEnv): string | undefined => {
    const inCopy = entriesIn(readWranglerJsonc<D1Wrangler>(copyPath).parsed?.d1_databases).map(({ binding }) => binding);
    const present = new Set(inCopy);
    const missing = supplied.filter((binding) => !present.has(binding));

    if (missing.length > 0) {
        return `it has no D1 binding ${missing.map((name) => `"${name}"`).join(" and ")}, so wrangler would deploy a Worker without ${missing.length === 1 ? "it" : "them"}. Make sure the wrangler config declares ${missing.length === 1 ? "it" : "them"} before the build, then build and deploy again.`;
    }

    const collision = sharedVariable(
        inCopy.filter((binding) => suppliedD1Id(environment, binding) !== undefined),
        d1IdVariable,
    );

    return collision === undefined
        ? undefined
        : `its D1 bindings ${collision.bindings.map((name) => `"${name}"`).join(" and ")} would both read ${collision.variable}. Rebuild, then deploy again.`;
};

/**
 * The copy a framework build points wrangler at is resolved for the one environment it was built for, so its array is the top-level
 * one. It is written when it records the environment being deployed, or, with no record, when this run's build made it. Never on the
 * strength of the shell's `CLOUDFLARE_ENV`, and never over a record that names another environment: wrangler refuses that copy
 * whatever built it, so writing there would only leave the other stage's database in it.
 * Returns the error that blocks the run: the copy wrangler deploys exists and could not take the ids. A copy it changed is recorded in
 * `undo`, read in the same step as the write so it names the file that was written and nothing else.
 */
const writeIdsIntoGenerated = (
    configPath: string,
    supplied: ReadonlyArray<string>,
    options: ApplyD1IdsOptions,
    environment: NodeJS.ProcessEnv,
    undo: Undo[],
): string | undefined => {
    const generatedPath = generatedConfigPath(configPath);

    if (generatedPath === undefined || generatedPath === configPath) {
        return undefined;
    }

    // Only the variables the config being deployed reads: one that matches a binding the stale copy alone still has was warned about
    // as unused, and writing it there would ship the database of a binding the source dropped.
    const read = Object.fromEntries(supplied.map((binding) => [d1IdVariable(binding), environment[d1IdVariable(binding)]]));

    try {
        const built = environmentOfCopy(generatedPath);

        // Wrangler refuses a copy that names another environment only when the copy names one: a default-environment copy deployed with
        // `--env` is accepted, and would ship the default database. So a record that disagrees blocks, it does not just warn.
        if (built.known && built.environment !== options.wranglerEnvironment) {
            const message = `${options.command} blocked: the build output ${generatedPath} was built for ${describeEnvironment(built.environment)}, not ${describeEnvironment(options.wranglerEnvironment)}, so it cannot take the D1 ids. Build with CLOUDFLARE_ENV set to the environment you deploy, then deploy again.`;

            options.logger.error(message);

            return message;
        }

        if (!built.known && options.clientBuilt !== true) {
            options.logger.warn(
                `the build output ${generatedPath} was not made by this run and does not say which environment it was built for, so the D1 ids were not written there. Build with CLOUDFLARE_ENV set to the environment you deploy, then deploy again.`,
            );

            return undefined;
        }

        const unfit = whyCopyCannotTakeIds(generatedPath, supplied, read);

        if (unfit !== undefined) {
            const message = `${options.command} blocked: the build output ${generatedPath} cannot take the D1 ids: ${unfit}`;

            options.logger.error(message);

            return message;
        }

        const text = readFileSync(generatedPath, "utf8");

        if (writeIdsInto(generatedPath, undefined, options, read).length > 0) {
            undo.push({ path: generatedPath, text });
        }

        return undefined;
    } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);

        // A redirect left behind by a build whose output is gone: wrangler has nothing to deploy from it, and says so itself.
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
            options.logger.warn(`the build output ${generatedPath} could not be updated with the D1 ids: ${reason}`);

            return undefined;
        }

        // A copy that is there but cannot take the ids would be deployed with the ones it has: another stage's database.
        const message = `${options.command} blocked: the build output ${generatedPath} could not be updated with the D1 ids, so wrangler would deploy the ids it holds: ${reason}`;

        options.logger.error(message);

        return message;
    }
};

/**
 * The source config's write comes after the copy's, so when it fails a copy this run changed gets its text back: left with the ids,
 * the next prebuilt deploy would ship this run's database from a run that reported failure. Returns the error that blocks the run.
 */
const writeIdsIntoSource = (
    configPath: string,
    scope: string | undefined,
    options: ApplyD1IdsOptions,
    environment: NodeJS.ProcessEnv,
    undo: ReadonlyArray<Undo>,
): string | undefined => {
    try {
        for (const binding of writeIdsInto(configPath, scope, options, environment)) {
            options.logger.info(`D1 binding "${binding}": database_id set from ${d1IdVariable(binding)}`);
        }

        return undefined;
    } catch (error) {
        const restored = undo.map(({ path, text }) => {
            try {
                writeFileSync(path, text, "utf8");

                return `; the build output ${path} was restored`;
            } catch (restoreError) {
                return `; the build output ${path} could not be restored and still holds the supplied ids (${restoreError instanceof Error ? restoreError.message : String(restoreError)})`;
            }
        });

        const message = `${options.command} blocked: ${configPath} could not be updated with the D1 ids (${error instanceof Error ? error.message : String(error)})${restored.join("")}.`;

        options.logger.error(message);

        return message;
    }
};

/**
 * Write the ids the environment supplies into the config being deployed, so the guard that follows and wrangler both see them.
 * A binding with no variable is left alone. Returns the error that blocks the run: two bindings that would read one variable,
 * or a copy wrangler deploys that cannot take the ids.
 */
const applySuppliedD1Ids = (options: ApplyD1IdsOptions): string | undefined => {
    const environment = options.environment ?? process.env;
    const configPath = findWranglerFile(options.cwd);
    const { parsed } = configPath === undefined ? { parsed: undefined } : readWranglerJsonc<D1Wrangler>(configPath);

    if (configPath === undefined || parsed === undefined) {
        return undefined;
    }

    const scope = options.wranglerEnvironment;
    const bindings = entriesIn(scope === undefined ? parsed.d1_databases : parsed.env?.[scope]?.d1_databases).map(({ binding }) => binding);
    // A value that is no UUID is a typo, not a database: refused, since ignoring it would deploy the id the config has, or writing it
    // would replace a working one. The value is not echoed, as it may be a credential pasted into the wrong variable.
    const malformed = [
        ...new Set(
            bindings
                .filter((binding) => d1IdFromEnvironment(environment, binding) !== undefined && suppliedD1Id(environment, binding) === undefined)
                .map((binding) => d1IdVariable(binding)),
        ),
    ];

    if (malformed.length > 0) {
        const message = `${options.command} blocked: ${malformed.join(", ")} ${malformed.length === 1 ? "is" : "are"} not a D1 database id (a UUID like 0b8f1a52-6c1e-4f7d-9c53-1f2a3b4c5d6e). Fix or unset ${malformed.length === 1 ? "it" : "them"}.`;

        options.logger.error(message);

        return message;
    }

    // Only bindings an id is supplied for: two that share a variable nobody set each keep the id the config gives them.
    const collision = sharedVariable(
        bindings.filter((binding) => suppliedD1Id(environment, binding) !== undefined),
        d1IdVariable,
    );

    if (collision !== undefined) {
        const message = `${options.command} blocked: the D1 bindings ${collision.bindings.map((name) => `"${name}"`).join(" and ")} would both read ${collision.variable}. Rename one so their names differ in letters or digits, not only in punctuation.`;

        options.logger.error(message);

        return message;
    }

    warnUnmatched(bindings, environment, options.logger);

    const supplied = bindings.filter((binding) => suppliedD1Id(environment, binding) !== undefined);

    if (supplied.length === 0) {
        return undefined;
    }

    const undo: Undo[] = [];
    // The copy first: when it blocks the run, nothing has been written, so an aborted deploy leaves the source config as it was.
    const blocked = writeIdsIntoGenerated(configPath, supplied, options, environment, undo);

    if (blocked !== undefined) {
        return blocked;
    }

    return writeIdsIntoSource(configPath, scope, options, environment, undo);
};

export default applySuppliedD1Ids;
