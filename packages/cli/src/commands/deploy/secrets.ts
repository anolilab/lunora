/**
 * The deploy's secrets gate: which secrets the deployed worker needs, the
 * reminder that `.dev.vars` is not pushed, and minting + pushing the ones that
 * are missing on the target.
 */
import { existsSync, readFileSync } from "node:fs";
import { stripVTControlCharacters } from "node:util";

import type { DeployDriver, DiscoveryCache } from "@lunora/config";
import {
    DEV_VARS_FILE,
    DEVELOPMENT_ONLY_SECRET_KEYS,
    generateSecretValue,
    inferLunoraBindings,
    isPlaceholderValue,
    mintableSecretKeysFor,
    parseDevVariableEntries,
    readAppSecretDeclarations,
    requiredSecrets,
    resolveSchemaDirectory,
    secretSourcesFromBindings,
    upsertDevVariableLine,
    writeDevVariablesFileAtomically,
} from "@lunora/config";
import { join } from "@visulima/path";

import { isDevelopmentMarker } from "../../../../../shared/dev-environment";
import { isSecretKeyName } from "../../../../../shared/secret-key";
import { detectPackageManager, toolchainExecArgs } from "../../util/detect-package-manager";
import {
    devVariablesFileFor,
    ensureDevVariablesIgnored,
    isDevVariablesFileTracked,
    refuseUnsafeSecretFile,
    removeUnconfirmedMint,
    UNCONFIRMED_MINT_MARKER,
} from "../../util/dev-variables-file";
import type { Logger } from "../../util/logger";
import shellWord from "../../util/shell-word";
import { defaultSpawner } from "../../util/spawn";
import { createTuiConfirm } from "../../util/tui-prompts";
import type { ListRemoteSecretsResult } from "../../util/wrangler-secrets";
import { listRemoteSecrets } from "../../util/wrangler-secrets";
import type { DeployCommandOptions } from "./types";

/**
 * Print a NON-BLOCKING reminder that `wrangler deploy` does not push secrets.
 * `lunora deploy` ships code + bindings but never uploads `.dev.vars` values —
 * those are pushed separately via `lunora env push`. So a user who edited
 * `.dev.vars` and then deployed would otherwise be left with stale/missing
 * deployed secrets and no signal that anything drifted (Supabase #45242).
 *
 * This only fires when a local `.dev.vars` actually exists and carries at least
 * one key — there's nothing to remind about otherwise. It is a warning only and
 * never aborts the deploy; it does not prompt, so it's safe under
 * `--yes`/non-interactive flows.
 */
const warnDevVariablesNotPushed = (cwd: string, logger: Logger, driver: DeployDriver): void => {
    const devVariablesPath = join(cwd, DEV_VARS_FILE);

    if (!existsSync(devVariablesPath)) {
        return;
    }

    let keyCount: number;

    try {
        // A development-only key is never pushed, so it is nothing to remind about.
        keyCount = parseDevVariableEntries(readFileSync(devVariablesPath, "utf8")).filter(
            ({ key, value }) => !DEVELOPMENT_ONLY_SECRET_KEYS.has(key) && !isDevelopmentMarker(key, value),
        ).length;
    } catch {
        // A read/parse failure here must never block a deploy — skip the reminder.
        return;
    }

    if (keyCount === 0) {
        return;
    }

    // `lunora env push` needs a secret store. Without one (celld), only the dev
    // server reads `.dev.vars` — a deployed value has to live in wrangler `vars`.
    const hasSecretStore = driver.toolchain?.secretPut !== undefined;

    logger.warn(
        hasSecretStore
            ? `Note: \`lunora deploy\` does not push secrets. ${DEV_VARS_FILE} has ${String(keyCount)} key(s); ` +
                  `if you changed them, run \`lunora env push --yes\` to update the deployed secrets.`
            : `Note: ${driver.name} deploys read no secrets. ${DEV_VARS_FILE} has ${String(keyCount)} key(s) that only the dev server sees; ` +
                  `a key the app reads from env must be a \`vars\` entry in the deployed config, one it loads from a secret manager at runtime need not.`,
    );
};

interface RequiredSecretOptions {
    cache?: DiscoveryCache;
    environment?: string;
    strict?: boolean;
    /** The target of the run. Defaults to the project's own, which a `--target` flag overrides. */
    target?: string;
}

/** The packages whose secrets the project's code implies. A failed scan yields none (the gate's fallback) and says why, or throws when `strict`. */
const packageSecretSources = async (cwd: string, options: RequiredSecretOptions): Promise<{ packages: ReadonlyArray<string>; scanError?: string }> => {
    const { cache, environment, strict, target } = options;

    try {
        const bindings = await inferLunoraBindings({ cache, environment, projectRoot: cwd, schemaDir: resolveSchemaDirectory(cwd), target });

        return { packages: secretSourcesFromBindings(bindings) };
    } catch (error) {
        if (strict === true) {
            throw error;
        }

        // Scan failure → fall back to the core secrets + whatever is declared locally.
        return { packages: [], scanError: error instanceof Error ? error.message : String(error) };
    }
};

/**
 * The secret keys this project requires on the deployed worker, by source: its packages', and the secret-typed local vars.
 * A named `environment` reads its own `.dev.vars.<name>` as well as the bare file, since `env set --env` declares keys there.
 * A scan that fails falls back to the app's own declarations, which is right for a gate that must not die on a project it cannot read;
 * `strict` rethrows it instead, for a document that would otherwise hand a deployer a list with the packages' secrets silently missing.
 */
const resolveRequiredSecretKeys = async (
    cwd: string,
    options: RequiredSecretOptions = {},
): Promise<{
    fromApp: string[];
    fromLocal: string[];
    fromPackages: string[];
    mintableKeys: ReadonlySet<string>;
    /** Every name in `secrets.required`, also one a package needs too. */
    requiredByWrangler: ReadonlySet<string>;
    /** Why the packages' secrets are missing from the result. */
    scanError?: string;
    suppliedByVars: ReadonlySet<string>;
}> => {
    const { environment } = options;
    const { packages, scanError } = await packageSecretSources(cwd, options);
    // The names the packages mint are credentials whatever they are called: a renamed signing key (`AUTH_MATERIAL`) is not a plain value.
    const declared = readAppSecretDeclarations({ credentials: mintableSecretKeysFor(packages), environment, projectRoot: cwd });
    // A development-only key (the dev payment provider's) lives in `.dev.vars`; a deployed worker never reads it. An optional key is
    // one the app says it does not need, which is how an app that reads a package's secret under another name drops the package's.
    const fromPackages = [...new Set(requiredSecrets(packages).map((entry) => entry.key))].filter(
        (key) => !DEVELOPMENT_ONLY_SECRET_KEYS.has(key) && !declared.optional.has(key),
    );
    // The app's own `secrets.required` names are kept apart from the packages': Lunora knows its packages read these from env, but
    // only the app knows how it reads its own, which on a host without a secret store may be a secret manager at runtime.
    // A name wrangler lists is required whatever it is called: the development-only exemption is for keys Lunora itself infers.
    const fromApp = [...new Set(declared.required)].filter((key) => !fromPackages.includes(key));

    const localFiles = new Set([DEV_VARS_FILE, devVariablesFileFor(environment)].filter((file) => file !== undefined));
    const fromLocal = new Set<string>();

    for (const file of localFiles) {
        try {
            const devVariablesPath = join(cwd, file);

            if (existsSync(devVariablesPath)) {
                // Only secret-typed local vars count as "required secrets" on the worker;
                // a non-secret var (e.g. a URL) belongs in wrangler.jsonc `vars`, not secrets.
                for (const { key } of parseDevVariableEntries(readFileSync(devVariablesPath, "utf8"))) {
                    // An optional key is empty by design, so the target does not need it.
                    if (isSecretKeyName(key) && !DEVELOPMENT_ONLY_SECRET_KEYS.has(key) && !declared.optional.has(key)) {
                        fromLocal.add(key);
                    }
                }
            }
        } catch {
            // Unreadable file → the keys of the others.
        }
    }

    return {
        fromApp,
        fromLocal: [...fromLocal].filter((key) => !fromPackages.includes(key) && !fromApp.includes(key)),
        fromPackages,
        mintableKeys: new Set([...mintableSecretKeysFor(packages), ...declared.generate]),
        requiredByWrangler: new Set(declared.required),
        scanError,
        suppliedByVars: declared.vars,
    };
};

/**
 * `wrangler secret put <name>` is Cloudflare's write-only channel — the
 * value never comes back. A previous version of this function minted a fresh
 * value for every key and piped it straight to `secret put`, without binding
 * it to anything the caller could see: the only trace was a key-name log
 * line, so the operator could never again use the secret it just created
 * (studio against prod, `lunora insights`, admin RPCs). Recovery meant minting
 * again, invalidating anything already holding the first value.
 *
 * Now: mint a fresh value for every missing key, push it, and return it in
 * `minted` so the caller can record it in `.dev.vars` — the only local record
 * of a value this function itself must never print, log, or return anywhere
 * else. Sequential; stops on first failure. `ok` is `false` the moment any
 * `secret put` fails — `minted` still holds whatever succeeded before that,
 * because those values are equally unrecoverable if discarded.
 *
 * When a failed `secret bulk` preceded that failure, `minted` is every
 * pending key and `uncertain` names the ones the per-key loop never confirmed:
 * the bulk call is one request whose non-zero exit does not prove nothing was
 * applied (a committed request whose response was lost exits non-zero too), so
 * any of them may be live with its value. Recording a value that was never
 * applied is harmless — the next deploy builds its missing list from the remote
 * secret names alone, so a key still missing is minted fresh and its stale
 * record replaced.
 *
 * Deliberately does NOT reuse an existing local `.dev.vars` value for a
 * missing key, even a non-placeholder one — an earlier version of this
 * function did, on the theory that a real local value needs no fresh
 * disclosure. That reasoning doesn't hold: `isPlaceholderValue` is a marker
 * heuristic (empty / `<…>` / `changeme` / `todo` / …), not a strength check,
 * so a real-but-weak shared dev secret (`AUTH_SECRET="devsecret"`) would
 * silently become the value protecting `--env production`, and the confirm
 * prompt never named which keys were about to be promoted that way. Minting
 * fresh for every missing key is the only choice that can't leak a weak
 * local value into a production credential.
 */
const pushMintableSecrets = async (
    cwd: string,
    options: DeployCommandOptions,
    keys: ReadonlyArray<string>,
    driver: DeployDriver,
): Promise<{ minted: ReadonlyArray<{ key: string; value: string }>; ok: boolean; uncertain: ReadonlyArray<string> }> => {
    const { logger } = options;
    const spawner = options.spawner ?? defaultSpawner;
    const manager = detectPackageManager(cwd);
    const environmentFlag = options.env === undefined ? "" : ` --env ${options.env}`;

    const secretPut = driver.toolchain?.secretPut;

    if (secretPut === undefined) {
        logger.error(`deploy target "${driver.id}" has no secret store; cannot push secrets`);

        return { minted: [], ok: false, uncertain: [] };
    }

    const pending = keys.map((key) => {
        return { key, value: generateSecretValue() };
    });
    // A spawn that rejects (the binary could not start, the child errored) is a failed push like a
    // non-zero exit: thrown out of here, the values already pushed would never be recorded.
    const exitCodeOf = async (descriptor: Parameters<typeof spawner>[0]): Promise<number | string> => {
        try {
            const result = await spawner(descriptor);

            return result.code;
        } catch (error) {
            return error instanceof Error ? error.message : String(error);
        }
    };
    const secretBulk = driver.toolchain?.secretBulk;
    let bulkFailed = false;

    // One `wrangler secret bulk` instead of K spawns. A failure falls through to
    // the per-key loop below (same values — a put is idempotent), which is what
    // gives the precise per-key error and the partial `minted` list.
    if (secretBulk !== undefined && pending.length >= 2) {
        const bulkExec = toolchainExecArgs(manager, secretBulk({ environment: options.env, temporary: options.temporary }));
        const bulkCode = await exitCodeOf({
            args: bulkExec.args,
            command: bulkExec.command,
            cwd,
            input: JSON.stringify(Object.fromEntries(pending.map((entry) => [entry.key, entry.value]))),
        });

        if (bulkCode === 0) {
            for (const { key } of pending) {
                logger.success(`generated + pushed ${key}`);
            }

            return { minted: pending, ok: true, uncertain: [] };
        }

        bulkFailed = true;
        logger.warn(`bulk secret push failed (exit ${String(bulkCode)}); retrying one key at a time`);
    }

    const minted: { key: string; value: string }[] = [];

    for (const [index, { key, value }] of pending.entries()) {
        const secretCommand = secretPut({ environment: options.env, key, temporary: options.temporary });
        const exec = toolchainExecArgs(manager, secretCommand);

        // `wrangler secret put <name>` reads the value from stdin, so the value
        // never lands on the command line, in env, or in shell history.
        // eslint-disable-next-line no-await-in-loop -- push sequentially so a failure aborts before the rest.
        const pushCode = await exitCodeOf({ args: exec.args, command: exec.command, cwd, input: value });

        if (pushCode !== 0) {
            logger.error(
                `failed to push secret ${key} (exit ${String(pushCode)}); set it manually with \`wrangler secret put ${shellWord(key)}${environmentFlag}\`.`,
            );

            if (bulkFailed) {
                return { minted: pending, ok: false, uncertain: pending.slice(index).map((entry) => entry.key) };
            }

            // A non-zero exit can follow a write that landed, as after a failed bulk push: keep the value as uncertain.
            return { minted: [...minted, { key, value }], ok: false, uncertain: [key] };
        }

        minted.push({ key, value });
        // Destination is `persistMintedSecrets`'s call — it knows the actual
        // path (bare `.dev.vars` vs. an `--env`-scoped sibling); don't claim
        // one here.
        logger.success(`generated + pushed ${key}`);
    }

    return { minted, ok: true, uncertain: [] };
};

/**
 * Fold newly-minted secret values into the right `.dev.vars`-shaped file, via
 * the same surgical upsert `env generate --set` uses, written atomically and
 * owner-only (`writeDevVariablesFileAtomically`, matching `@lunora/config`'s
 * own `.dev.vars` writers) — a plain `writeFileSync` would let a process
 * interrupted mid-write truncate the file, destroying every OTHER secret in
 * it alongside the new one, which for a value with no other recoverable copy
 * (Cloudflare secrets are write-only) is worse than not writing at all. A
 * no-op (returning `undefined`) when nothing was minted.
 *
 * Which file depends on `options.env`:
 * - No explicit `--env`: the deploy targets the account's one default environment — the same one `.dev.vars`/`lunora dev`/a plain `lunora env push` already treat as authoritative — so the minted value goes into `.dev.vars` itself, same as `env set`/`env generate --set` would.
 * - An explicit `--env <name>`: a DIFFERENT, named environment. Writing that secret into the bare, environment-agnostic `.dev.vars` would silently share it with local dev and with a later no-`--env` `env push` — the exact cross-environment leak an `--env`-scoped deploy is supposed to avoid. So it goes into a sibling `.dev.vars.<name>` instead ({@link devVariablesFileFor}), after {@link ensureDevVariablesIgnored} has made that filename un-committable. It is the same file `lunora env … --env <name>` reads and writes, so a later `env push --env <name>` re-pushes the recorded value rather than the local dev one.
 *
 * Returns the (relative) filename written, or `undefined` when nothing was
 * recorded — the caller threads this through the deploy result so the
 * end-of-deploy summary can point at it too, alongside the KEY-only success
 * log this function prints immediately (a single trailing line naming every
 * minted key once, rather than repeating the file per key).
 */
const persistMintedSecrets = (
    cwd: string,
    options: DeployCommandOptions,
    minted: ReadonlyArray<{ key: string; value: string }>,
    keepExisting: ReadonlySet<string> = new Set(),
): string | undefined => {
    if (minted.length === 0) {
        return undefined;
    }

    const keys = minted.map((entry) => entry.key).join(", ");

    const targetFile = devVariablesFileFor(options.env);

    if (targetFile === undefined) {
        options.logger.warn(
            `${keys}: minted and pushed for --env ${String(options.env)}, but "${String(options.env)}" isn't a safe filename fragment — the value could not be recorded. Capture it manually if you need it again.`,
        );

        return undefined;
    }

    // Same outcome as an unsafe name: a secret in a tracked file is one `git commit -a` from the repository.
    if (isDevVariablesFileTracked(cwd, targetFile)) {
        options.logger.warn(
            `${keys}: minted and pushed, but ${targetFile} is tracked by git, so the value was not recorded there. Capture it manually if you need it again, and run \`git rm --cached ${targetFile}\` before the next deploy.`,
        );

        return undefined;
    }

    ensureDevVariablesIgnored(cwd, options.logger);

    const devVariablesPath = join(cwd, targetFile);
    let raw = existsSync(devVariablesPath) ? readFileSync(devVariablesPath, "utf8") : "";
    const present = new Set(parseDevVariableEntries(raw).map((entry) => entry.key));
    // A value whose push may not have landed must not displace one the file already holds: nothing
    // proves the minted value is the live one. Nor may it be dropped: if the request did apply it, the
    // target now lists the key, no later deploy mints it again, and this is its only copy. So it is
    // kept beside the local value as a comment.
    const kept = minted.filter((entry) => keepExisting.has(entry.key) && present.has(entry.key));
    const written = minted.filter((entry) => !kept.includes(entry));

    // A confirmed push settles the key: a marker an earlier failed push left would otherwise make `env push` refuse it forever.
    for (const entry of written) {
        raw = upsertDevVariableLine(keepExisting.has(entry.key) ? raw : removeUnconfirmedMint(raw, entry.key), entry.key, entry.value);
    }

    for (const entry of kept) {
        raw = `${raw}${raw.endsWith("\n") || raw === "" ? "" : "\n"}${UNCONFIRMED_MINT_MARKER}${upsertDevVariableLine("", entry.key, entry.value).trim()}\n`;
    }

    if (kept.length > 0) {
        options.logger.warn(
            `${kept.map((entry) => entry.key).join(", ")}: left the existing value in ${targetFile} active and recorded the minted one beside it as a comment — the failed push may or may not have set it.`,
        );
    }

    if (written.length === 0 && kept.length === 0) {
        return undefined;
    }

    writeDevVariablesFileAtomically(devVariablesPath, raw);

    if (written.length === 0) {
        return targetFile;
    }

    const writtenKeys = written.map((entry) => entry.key).join(", ");

    options.logger.success(
        options.env === undefined
            ? `${writtenKeys}: value(s) recorded in ${targetFile}`
            : `${writtenKeys}: value(s) recorded in ${targetFile} (kept separate from ${DEV_VARS_FILE} so \`lunora dev\` and a plain \`lunora env push\` don't inherit the --env ${options.env} value)`,
    );

    return targetFile;
};

/** {@link offerMissingSecrets}'s outcome: an abort message (deploy must not proceed) and/or the file a minted secret was recorded into, if any. */
interface MissingSecretsOutcome {
    /** Set when the deploy must abort before reaching the wrangler spawn. */
    error?: string;
    /** The `.dev.vars`-shaped file a minted secret was recorded into this run, if any — set even alongside `error` (see the mint-failure branch below), so a partially-recorded secret is never dropped from the caller's view. */
    mintedSecretsFile?: string;
}

/** An angle-bracket template such as `<your-value>`: a placeholder the operator has not replaced. */
const ANGLE_TEMPLATE = /^<[^>]+>$/u;

const warnPackagesUnchecked = (logger: Logger, scanError: string): void => {
    logger.warn(`dry run: the secrets of the packages the app uses were not checked, its code could not be read: ${scanError}`);
};

/**
 * The secrets check for a target with no secret store: its only channel is the
 * `vars` of the config projection the deploy ships (for a Vite virtual entry,
 * the build's config, not the project's), sent as plain strings. An absent,
 * non-string, empty or placeholder value is a credential the worker cannot use.
 *
 * Only the packages' secrets abort the deploy: Lunora reads those from env, so
 * nothing but `vars` can supply them. A key that is required only because
 * `.dev.vars` names it may be one the app loads from a secret manager at
 * runtime, which this check cannot see, so it is a warning.
 */
const checkVariablesForSecrets = async (cwd: string, options: DeployCommandOptions, driver: DeployDriver): Promise<MissingSecretsOutcome> => {
    let deployed: Readonly<Record<string, unknown>>;

    try {
        deployed = driver.projectConfig?.(cwd, "deploy").vars ?? {};
    } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) };
    }

    const isUnset = (key: string): boolean => {
        const value = deployed[key];

        if (typeof value !== "string") {
            return true;
        }

        const trimmed = value.trim();

        if (trimmed === "" || ANGLE_TEMPLATE.test(trimmed)) {
            return true;
        }

        // The token heuristic is for secret-shaped keys: a real URL such as `https://todo.acme.com` is a value.
        return isSecretKeyName(key) && isPlaceholderValue(value);
    };
    const describe = (key: string): string => (Object.hasOwn(deployed, key) ? `${key} (empty or a placeholder)` : key);
    const { fromApp, fromLocal, fromPackages, scanError } = await resolveRequiredSecretKeys(cwd, {
        cache: options.discoveryCache,
        environment: options.env,
        target: driver.id,
    });

    if (options.dryRun === true && scanError !== undefined) {
        warnPackagesUnchecked(options.logger, scanError);
    }

    const appUnset = fromApp.filter((key) => isUnset(key));

    if (appUnset.length > 0) {
        options.logger.warn(
            `\`secrets.required\` name(s) not set in the wrangler vars: ${appUnset.map((key) => describe(key)).join(", ")}. ` +
                `${driver.name} has no secret store: a key the app reads from env must be a \`vars\` entry; one it loads from a secret manager at runtime need not.`,
        );
    }

    const localUnset = fromLocal.filter((key) => isUnset(key));

    if (localUnset.length > 0) {
        options.logger.warn(
            `${DEV_VARS_FILE} key(s) not set in the wrangler vars: ${localUnset.map((key) => describe(key)).join(", ")}. ` +
                `${driver.name} has no secret store: a key the app reads from env must be a \`vars\` entry; one it loads from a secret manager at runtime need not.`,
        );
    }

    const missing = fromPackages.filter((key) => isUnset(key));

    if (missing.length === 0) {
        return {};
    }

    return {
        error:
            `missing required secret(s) in the wrangler vars: ${missing.map((key) => describe(key)).join(", ")}. ` +
            `${driver.name} has no secret store and Lunora reads these from env, so each must be a real \`vars\` value in the config the deploy ships — ` +
            `write it there from your secret manager at deploy time rather than committing it. Add them, then re-deploy.`,
    };
};

/** The abort for a failed mint push, naming the keys a failed bulk request may still have set. */
const failedPushOutcome = (logger: Logger, uncertain: ReadonlyArray<string>, mintedSecretsFile: string | undefined): MissingSecretsOutcome => {
    if (uncertain.length === 0) {
        return { error: "failed to push required secret(s) — set them manually and re-deploy", mintedSecretsFile };
    }

    logger.warn(
        `${uncertain.join(", ")}: the failed push may already have set these on the target — their values are recorded ` +
            `${mintedSecretsFile === undefined ? "nowhere (see above)" : `in ${mintedSecretsFile}`} in case it did (as a comment where a local value already existed). The next deploy re-checks the target ` +
            `and replaces the record of any that are still missing with a fresh value; for one it finds set, the recorded value is the live one.`,
    );

    return {
        error: `failed to push required secret(s); ${uncertain.join(", ")} may or may not be set on the target — re-deploy to converge`,
        mintedSecretsFile,
    };
};

/**
 * Why minted values for `mintable` could not be recorded locally, or `undefined` when they can. Cloudflare secrets are
 * write-only, so a value pushed without a local copy is lost: the refusal must come before anything is asked or pushed.
 */
const unrecordableMintError = (cwd: string, options: DeployCommandOptions, mintable: ReadonlyArray<string>): string | undefined => {
    const { env: environment, logger } = options;
    const environmentFlag = environment === undefined ? "" : ` --env ${environment}`;
    const targetFile = devVariablesFileFor(environment);

    if (targetFile === undefined) {
        return (
            `missing required secret(s) on the deploy target: ${mintable.join(", ")}. --env ${String(environment)} names no file their values can be recorded in, ` +
            `so they cannot be recorded locally and none were generated. Set them with \`wrangler secret put <KEY>${environmentFlag}\`, then re-deploy.`
        );
    }

    const refusal = refuseUnsafeSecretFile(cwd, targetFile, logger, options.dryRun);

    return refusal === undefined
        ? undefined
        : `missing required secret(s) on the deploy target: ${mintable.join(", ")}. None were generated: ${refusal}, then re-deploy.`;
};

/**
 * Run {@link checkVariablesForSecrets}, whose failure is a warning on a dry run: the values are written into the config at deploy time, so the
 * committed config rightly lacks them, and failing on it would ask a pull request's job for production secrets.
 */
const gateOnVariables = async (cwd: string, options: DeployCommandOptions, driver: DeployDriver): Promise<MissingSecretsOutcome> => {
    const outcome = await checkVariablesForSecrets(cwd, options, driver);

    if (options.dryRun !== true || outcome.error === undefined) {
        return outcome;
    }

    options.logger.warn(`dry run: ${outcome.error} A real deploy stops here.`);

    return {};
};

/** A deploy's missing secrets, split by who can supply each, and the names `secrets.required` lists. */
interface MissingSecrets {
    mintable: ReadonlyArray<string>;
    names: ReadonlyArray<string>;
    providerIssued: ReadonlyArray<string>;
    requiredByWrangler: ReadonlyArray<string>;
}

/**
 * The abort for a deploy whose target lacks required secrets. Both modes name every missing key; they differ in the fix. A terminal can
 * mint the generatable ones on a re-run, while a pipeline has no terminal to go to, so it gets one command that sets them all.
 */
const missingOnTargetAbort = (missing: MissingSecrets, options: DeployCommandOptions, interactive: boolean): MissingSecretsOutcome => {
    const { mintable, names, providerIssued, requiredByWrangler } = missing;
    const flags = `${options.env === undefined ? "" : ` --env ${shellWord(options.env)}`}${options.temporary === true ? " --temporary" : ""}`;
    // Not in `flags`: wrangler has no `--target`.
    const target = options.target === undefined ? "" : ` --target ${shellWord(options.target)}`;
    const sentences = [`missing required secret(s) on the deploy target: ${names.join(", ")}.`];

    if (interactive) {
        const fixes = [
            ...providerIssued.map((key) => `\`wrangler secret put ${shellWord(key)}${flags}\``),
            ...(mintable.length === 0
                ? []
                : [`for ${mintable.join(", ")}, accept the offer of \`lunora deploy${target}${flags}\` to generate, push and record them`]),
        ];

        sentences.push(`Set them: ${fixes.join("; ")}.`);
    } else {
        const body = JSON.stringify(Object.fromEntries(names.map((key) => [key, "<value>"])));

        // Not `env generate --set` + `env push`: with no key named they mint every generatable secret and
        // upload the whole file, rotating the ones already live on the target.
        sentences.push(`Set them with \`wrangler secret bulk${flags} < secrets.json\`, where secrets.json is ${body} with the values from your secret store.`);

        if (mintable.length > 0) {
            sentences.push(`${mintable.join(", ")} can be any random value (\`openssl rand -hex 32\`).`);
        }
    }

    const excusable = names.filter((key) => !requiredByWrangler.includes(key));

    if (excusable.length > 0) {
        sentences.push(
            `If the app does not read ${excusable.join(", ")}, mark the key \`# lunora:optional\` in .dev.vars.example or list it in \`env.optional\` in lunora.config.ts.`,
        );
    }

    // Wrangler itself refuses a deploy without these, so the marker cannot excuse them.
    if (requiredByWrangler.length > 0) {
        sentences.push(
            `${requiredByWrangler.join(", ")}: required by \`secrets.required\` in the wrangler config; remove the name there if the app does not read it.`,
        );
    }

    return { error: `${sentences.join(" ")} Then re-deploy.` };
};

/** The one line of a tool's error that says what went wrong: wrangler's `[ERROR]` line, else the first with text. */
const errorLine = (error: string | undefined): string | undefined => {
    const lines = stripVTControlCharacters(error ?? "")
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line !== "");

    return lines.find((line) => line.includes("[ERROR]")) ?? lines[0];
};

const listTargetSecrets = async (cwd: string, options: DeployCommandOptions, driver: DeployDriver): Promise<ListRemoteSecretsResult> => {
    // Listing a temporary account's secrets would make wrangler create the account.
    if (options.dryRun === true && options.temporary === true) {
        return { error: "a temporary deploy creates its account when it runs", names: [], ok: false };
    }

    try {
        return await (options.secretLister ?? listRemoteSecrets)({ cwd, env: options.env, target: driver.id, temporary: options.temporary });
    } catch (error) {
        return { error: error instanceof Error ? error.message : String(error), names: [], ok: false };
    }
};

/** Says how far a dry run's check got. After a failed scan `missing` lacks the packages' secrets, so an empty list proves nothing. */
const reportDryRunCheck = (logger: Logger, missing: ReadonlyArray<string>, scanError: string | undefined): void => {
    if (scanError !== undefined) {
        warnPackagesUnchecked(logger, scanError);
    } else if (missing.length === 0) {
        logger.info("dry run: every required secret is set on the target");
    }
};

/**
 * Before a deploy, detect required secrets that are NOT yet set on the target
 * worker and resolve them. INTERACTIVE: offer to generate + push them when all
 * are mintable (`AUTH_SECRET`, `LUNORA_ADMIN_TOKEN`, …). Any other missing
 * secret stops the deploy in either mode, as does declining the offer: the
 * worker would start without a secret it reads, and a name the app does not
 * read has an opt-out (`# lunora:optional`, `env.optional`).
 *
 * A dry run makes the same check and stops where the real deploy would, as it
 * does for an Artifacts namespace, but never asks, mints or pushes. What a
 * terminal deploy would offer to mint is a warning there.
 *
 * Best-effort detection: if the worker doesn't exist yet (first deploy) or
 * wrangler isn't authenticated the secret list can't be read — we proceed
 * rather than guess, and a dry run says it did not check. Any pushing happens
 * BEFORE the deploy spawn so the new version boots with the secrets present.
 */
const offerMissingSecrets = async (cwd: string, options: DeployCommandOptions, interactive: boolean, driver: DeployDriver): Promise<MissingSecretsOutcome> => {
    // A preview uploads the secrets it was given with the deploy itself. `lunora build` is a dry run underneath, but what it makes is an
    // artifact for any target, and it must not need that target's credentials or secrets.
    if (options.isolatedPreview === true || options.commandName === "build") {
        return {};
    }

    // A host with no secret store (celld) takes its secrets as `vars`, so the check
    // is against the projection's `vars`, not a remote list.
    if (driver.toolchain?.secretList === undefined) {
        return gateOnVariables(cwd, options, driver);
    }

    const { logger } = options;
    const dryRun = options.dryRun === true;
    const remote = await listTargetSecrets(cwd, options, driver);

    // Can't enumerate (no worker yet / not authed) → nothing actionable to check.
    if (!remote.ok) {
        if (dryRun) {
            logger.warn(`dry run: required secrets not checked, the target's secrets could not be listed: ${errorLine(remote.error) ?? "no reason given"}`);
        }

        return {};
    }

    const remoteNames = new Set(remote.names);
    const { fromApp, fromLocal, fromPackages, mintableKeys, requiredByWrangler, scanError, suppliedByVars } = await resolveRequiredSecretKeys(cwd, {
        cache: options.discoveryCache,
        environment: options.env,
        target: driver.id,
    });
    // A name the config sets in `vars` reaches the Worker as a plain value, so it is never in the secret list.
    const isMissing = (key: string): boolean => !remoteNames.has(key) && !suppliedByVars.has(key);
    const names = [...fromPackages, ...fromApp, ...fromLocal].filter((key) => isMissing(key));

    if (dryRun) {
        reportDryRunCheck(logger, names, scanError);
    }

    if (names.length === 0) {
        return {};
    }

    const mintable = names.filter((key) => mintableKeys.has(key));
    const missing: MissingSecrets = {
        mintable,
        names,
        providerIssued: names.filter((key) => !mintableKeys.has(key)),
        requiredByWrangler: names.filter((key) => requiredByWrangler.has(key)),
    };

    // A terminal can mint the rest, but not a key only its provider issues.
    if (!interactive || missing.providerIssued.length > 0) {
        return missingOnTargetAbort(missing, options, interactive);
    }

    const unrecordable = unrecordableMintError(cwd, options, mintable);

    if (unrecordable !== undefined) {
        return { error: unrecordable };
    }

    if (dryRun) {
        logger.warn(
            `dry run: required secret(s) not set on the target: ${mintable.join(", ")}. A deploy from a terminal offers to generate them; one in CI stops.`,
        );

        return {};
    }

    const confirm = options.secretConfirm ?? createTuiConfirm();

    if (
        await confirm(`${String(mintable.length)} required secret(s) not set on the target (${mintable.join(", ")}). Generate strong values and push them now?`)
    ) {
        // `pushMintableSecrets` returns `ok: false` the moment any `secret put`
        // fails (e.g. auth expired mid-push). Discarding that result used to
        // deploy anyway, shipping a worker still missing the secret it just
        // failed to set — the exact outcome the non-interactive branch above
        // refuses to risk.
        const { minted, ok, uncertain } = await pushMintableSecrets(cwd, options, mintable, driver);

        // Persist whatever WAS minted even on a partial failure — a pushed
        // secret this function doesn't record is permanently lost (Cloudflare
        // secrets are write-only), so recording it is not conditional on the
        // rest of the batch succeeding. Its path is threaded into the returned
        // outcome even when `ok` is `false`, so an abort never drops a secret
        // that DID get recorded from the caller's view.
        const mintedSecretsFile = persistMintedSecrets(cwd, options, minted, new Set(uncertain));

        if (!ok) {
            return failedPushOutcome(logger, uncertain, mintedSecretsFile);
        }

        return { mintedSecretsFile };
    }

    return missingOnTargetAbort(missing, options, interactive);
};

export { offerMissingSecrets, resolveRequiredSecretKeys, warnDevVariablesNotPushed };
