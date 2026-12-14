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
import { D1_ID_VARIABLE_PREFIX, d1IdVariable, isUnfinishedD1Id, suppliedD1Id } from "../doctor/fix";
import type { PreDeployCommand } from "./checks";
import { generatedConfigPath, sharedVariable } from "./hyperdrive";

interface D1Wrangler {
    d1_databases?: unknown;
    env?: Record<string, { d1_databases?: unknown } | undefined>;
}

interface ApplyD1IdsOptions {
    /** The command that is running, for the wording of a refusal. */
    command: PreDeployCommand;
    cwd: string;
    /** Where the variables are read from. Defaults to `process.env`. */
    environment?: NodeJS.ProcessEnv;

    /**
     * The generated copy a framework build points wrangler at, when this deploy built one: wrangler deploys that copy, not the source,
     * and it was already resolved for the one environment `built` names.
     */
    generated?: { built: string | undefined };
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

/** The copy a framework build left is already resolved for the one environment it was built for, so its array is the top-level one. */
const writeIdsIntoGenerated = (configPath: string, built: string | undefined, options: ApplyD1IdsOptions, environment: NodeJS.ProcessEnv): void => {
    const generatedPath = generatedConfigPath(configPath);

    if (generatedPath === undefined || generatedPath === configPath) {
        return;
    }

    const deployed = options.wranglerEnvironment;

    if (built === deployed) {
        writeIdsInto(generatedPath, undefined, options, environment);

        return;
    }

    options.logger.warn(
        `the build output ${generatedPath} was made for ${built === undefined ? "the default environment" : `"${built}"`}, not ${deployed === undefined ? "the default environment" : `"${deployed}"`}, so the D1 ids were not written there. Build with CLOUDFLARE_ENV set to the environment you deploy, then deploy again.`,
    );
};

/**
 * Write the ids the environment supplies into the config being deployed, so the guard that follows and wrangler both see them.
 * A binding with no variable is left alone. Returns the error that blocks the run: two bindings that would read one variable.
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
    const collision = sharedVariable(bindings, d1IdVariable);

    if (collision !== undefined) {
        const message = `${options.command} blocked: the D1 bindings ${collision.bindings.map((name) => `"${name}"`).join(" and ")} would both read ${collision.variable}. Rename one so their names differ in letters or digits, not only in punctuation.`;

        options.logger.error(message);

        return message;
    }

    warnUnmatched(bindings, environment, options.logger);

    if (!bindings.some((binding) => suppliedD1Id(environment, binding) !== undefined)) {
        return undefined;
    }

    for (const binding of writeIdsInto(configPath, scope, options, environment)) {
        options.logger.info(`D1 binding "${binding}": database_id set from ${d1IdVariable(binding)}`);
    }

    if (options.generated !== undefined) {
        writeIdsIntoGenerated(configPath, options.generated.built, options, environment);
    }

    return undefined;
};

export default applySuppliedD1Ids;
