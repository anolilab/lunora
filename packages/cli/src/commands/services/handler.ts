import type { FileHandle } from "node:fs/promises";
import { open, rm } from "node:fs/promises";
import { resolve } from "node:path";

import { gitSecretFileStatus } from "@lunora/config";

import {
    APP_ID_MAX_LENGTH,
    CALLER_KEYS_VARIABLE,
    formatCallerKeys,
    generateServiceKeyPair,
    KEY_ID_VARIABLE,
    SIGNING_KEY_VARIABLE,
} from "../../../../../shared/service-call-token";
import type { CommandHandler } from "../../util/command";
import { defineHandler } from "../../util/command";
import { EXIT_CODE } from "../../util/exit-code";
import type { Logger } from "../../util/logger";
import type { OutputFormat } from "../../util/output-format";
import type { ServicesOptions } from "./index";

/** The only subcommand today. */
const SERVICES_SUBCOMMANDS = ["keygen"] as const;

/** Owner read and write only: the file holds a live private key. */
const OUTPUT_MODE = 0o600;

/** What a callee accepts: a short name for the key, so a rotation can list the new one beside the old. */
const KEY_ID_PATTERN = /^[\w.-]{1,64}$/u;

interface ServicesCommandOptions {
    app?: string;
    format?: OutputFormat;
    /** Makes the key pair. Injectable so a test can fail it. */
    generateKeyPair?: typeof generateServiceKeyPair;
    kid?: string;
    logger: Logger;
    now?: () => Date;
    output?: string;
    /** Makes the key id unique within a day. Injectable so a test does not depend on chance. */
    randomSuffix?: () => string;
    subcommand: string | undefined;
}

/** What `keygen` made. `privateKey` is absent when it went to `--output`. */
interface ServiceKeyPairResult {
    /** The line the callee sets as `LUNORA_SERVICE_CALLER_KEYS`: this app's public key, to be merged with any other caller's. */
    callerKeys: string;
    kid: string;
    privateKey?: string;
    publicKey: string;
}

interface ServicesCommandResult {
    code: number;
    error?: string;
    result?: ServiceKeyPairResult;
}

const failure = (logger: Logger, error: string, code: number): ServicesCommandResult => {
    logger.error(error);

    return { code, error };
};

/**
 * The default key id: the day it was made and four random hex digits. Not the month alone: a callee holding two keys under one
 * id could not tell which a token was signed with, and rotating twice in a month is what a leaked key makes likely.
 */
const defaultKeyId = (now: Date, suffix: string): string =>
    `${String(now.getUTCFullYear())}-${String(now.getUTCMonth() + 1).padStart(2, "0")}-${String(now.getUTCDate()).padStart(2, "0")}-${suffix}`;

const randomHex = (): string => [...crypto.getRandomValues(new Uint8Array(2))].map((byte) => byte.toString(16).padStart(2, "0")).join("");

/**
 * Reserve `--output` before the key exists, so a path that cannot be used costs nothing. `wx` refuses an existing file and a
 * symlink, so the private key never lands in a file someone else prepared.
 */
const reserveOutput = async (output: string): Promise<{ error?: string; handle?: FileHandle }> => {
    // A private key written where `git add .` would pick it up is how one reaches a repository. Only a path git ignores, or one
    // outside any repository, is accepted; when git cannot say, the path is refused rather than guessed at.
    const status = gitSecretFileStatus(resolve(output));

    if (status !== "ignored" && status !== "outside-repository") {
        return {
            error: `--output ${output} is in a git repository and git does not ignore it, so the private key could be committed; write it outside the repository, or add it to .gitignore first (git said: ${status})`,
        };
    }

    try {
        return { handle: await open(output, "wx", OUTPUT_MODE) };
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "EEXIST") {
            return { error: `--output ${output} already exists; no key was made` };
        }

        return { error: `could not create --output ${output}: ${error instanceof Error ? error.message : String(error)}` };
    }
};

/**
 * A value as a `.dev.vars` line carries it. The value is JSON, so it is always quoted: an unquoted `#` (an app id may hold one)
 * starts a comment there, and the single quotes take the rest literally. A single quote inside the JSON is written as its
 * `\u0027` escape, which JSON reads back as the same character, so no app id needs a second kind of delimiter.
 */
const dotenvQuoted = (value: string): string => `'${value.replaceAll("'", String.raw`\u0027`)}'`;

/** Where the private key is, for the prose: on the line, in `--output`'s file, or only in the result document. */
const signingKeyLine = (output: string | undefined, showKey: boolean, privateKey: string): string => {
    if (output !== undefined) {
        return `  ${SIGNING_KEY_VARIABLE}: the contents of ${output}`;
    }

    return showKey ? `  ${SIGNING_KEY_VARIABLE}=${privateKey}` : `  ${SIGNING_KEY_VARIABLE}: in the \`privateKey\` of the result`;
};

const runServicesCommand = async (options: ServicesCommandOptions): Promise<ServicesCommandResult> => {
    const { app, logger, output, subcommand } = options;

    if (!SERVICES_SUBCOMMANDS.includes(subcommand as (typeof SERVICES_SUBCOMMANDS)[number])) {
        return failure(logger, `usage: lunora services keygen --app <id> [--kid <id>] [--output <file>] (got ${subcommand ?? "nothing"})`, EXIT_CODE.USAGE);
    }

    if (app === undefined || app === "") {
        return failure(logger, "--app is required: the calling app's id, its `serviceApp` or the `name` in its wrangler config", EXIT_CODE.USAGE);
    }

    // The verifier reads an issuer of at most this many characters; a longer id would set up cleanly and then never verify.
    if (app.length > APP_ID_MAX_LENGTH) {
        return failure(
            logger,
            `--app is ${String(app.length)} characters; a call token can name an app of at most ${String(APP_ID_MAX_LENGTH)}`,
            EXIT_CODE.USAGE,
        );
    }

    const kid = options.kid ?? defaultKeyId((options.now ?? ((): Date => new Date()))(), (options.randomSuffix ?? randomHex)());

    if (!KEY_ID_PATTERN.test(kid)) {
        return failure(logger, `--kid must be 1 to 64 letters, digits, dots, dashes or underscores (got ${kid})`, EXIT_CODE.USAGE);
    }

    const reserved = output === undefined ? undefined : await reserveOutput(output);

    if (reserved?.error !== undefined) {
        return failure(logger, reserved.error, EXIT_CODE.USAGE);
    }

    const handle = reserved?.handle;
    let keys: Awaited<ReturnType<typeof generateServiceKeyPair>>;

    try {
        keys = await (options.generateKeyPair ?? generateServiceKeyPair)();

        await handle?.writeFile(`${keys.privateKey}\n`, "utf8");
    } catch (error) {
        // The file this run created holds nothing usable (nothing, or part of a key), and would make the next run refuse as "already exists".
        await handle?.close().catch(() => undefined);

        if (output !== undefined) {
            await rm(output, { force: true });
        }

        return failure(logger, `could not make the key pair: ${error instanceof Error ? error.message : String(error)}`, EXIT_CODE.FAILURE);
    }

    await handle?.close();

    const { privateKey, publicKey } = keys;
    const callerKeys = formatCallerKeys(app, { key: publicKey, kid });

    // `--format json` carries the key in the result document, so the prose (which goes to stderr there) does not repeat it.
    const showKey = output === undefined && options.format !== "json";
    const keyLine = signingKeyLine(output, showKey, privateKey);

    logger.info(`Key pair for ${app} (key id ${kid}).`);
    logger.info("");
    logger.info("On the calling app, as a secret and a variable:");
    logger.info(keyLine);
    logger.info(`  ${KEY_ID_VARIABLE}=${kid}`);
    logger.info("");
    logger.info("On the callee (not secret), merged with the line of any other caller it accepts:");
    logger.info(`  ${CALLER_KEYS_VARIABLE}=${dotenvQuoted(callerKeys)}`);
    logger.info("");
    logger.info(
        "Make one pair per environment (staging, production): a callee accepts every key it is given, so a key set in two environments lets a call from one pass in the other.",
    );
    logger.info("To rotate: add the new public key beside the old one on the callee, switch the caller's key and key id, then remove the old one.");

    return { code: EXIT_CODE.SUCCESS, result: { callerKeys, kid, ...(output === undefined ? { privateKey } : {}), publicKey } };
};

/** `lunora services` handler (lazy-loaded via the command's `loader`). */
const execute: CommandHandler<ServicesOptions> = defineHandler<ServicesOptions, ServiceKeyPairResult>(async ({ argument, format, logger, options }) => {
    const result = await runServicesCommand({ app: options.app, format, kid: options.kid, logger, output: options.output, subcommand: argument[0] });

    return { code: result.code, data: result.result, error: result.error };
});

export { execute, runServicesCommand };
export type { ServiceKeyPairResult, ServicesCommandOptions, ServicesCommandResult };
