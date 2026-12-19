import type { AccessOAuthDeps, SignInStatus } from "../../util/access-oauth";
import { AccessOAuthError, listSignIns, login, logout } from "../../util/access-oauth";
import type { CommandHandler } from "../../util/command";
import { defineHandler } from "../../util/command";
import { EXIT_CODE } from "../../util/exit-code";
import type { Logger } from "../../util/logger";
import type { AccessOptions } from "./index";

const CLIENT_ID_ENV = "CF_ACCESS_OAUTH_CLIENT_ID";

interface AccessCommandInputs {
    argument: ReadonlyArray<string>;
    clientId?: string;
    deps?: AccessOAuthDeps;
    env?: Readonly<Record<string, string | undefined>>;
    logger: Logger;
}

interface AccessCommandResult {
    code: number;
    data?: { origins?: string[]; signIns?: SignInStatus[] };
    error?: string;
}

const failure = (logger: Logger, error: string, code: number): AccessCommandResult => {
    logger.error(error);

    return { code, error };
};

const runLogin = async ({ argument, clientId, deps, env = process.env, logger }: AccessCommandInputs): Promise<AccessCommandResult> => {
    const [, url, ...extra] = argument;
    const id = clientId ?? env[CLIENT_ID_ENV];

    if (url === undefined || extra.length > 0) {
        return failure(logger, "access login: expected exactly one URL — `lunora access login https://app.example.com --client-id <id>`", EXIT_CODE.USAGE);
    }

    if (id === undefined || id === "") {
        return failure(logger, `access login: a client id is required — pass --client-id or set ${CLIENT_ID_ENV}`, EXIT_CODE.USAGE);
    }

    try {
        const origin = await login(
            {
                clientId: id,
                // The device code is never shown or logged: the user only needs the URL and the user code.
                onCode: (authorization) => {
                    logger.info(`Open ${authorization.verificationUri} in a browser on any device and enter the code: ${authorization.userCode}`);

                    if (authorization.verificationUriComplete !== undefined) {
                        logger.info(`Or open ${authorization.verificationUriComplete} (check that the code shown there matches).`);
                    }

                    logger.info("Waiting for approval — only approve a sign-in you started.");
                },
                url,
            },
            { ...deps, env },
        );

        logger.success(`signed in to ${origin}`);

        return { code: 0, data: { origins: [origin] } };
    } catch (error: unknown) {
        if (error instanceof AccessOAuthError) {
            return failure(logger, `access login: ${error.message}`, EXIT_CODE.AUTH);
        }

        throw error;
    }
};

const describeExpiry = (signIn: SignInStatus, now: number): string => {
    if (signIn.expiresAt === undefined) {
        return "no expiry reported";
    }

    const renewal = signIn.renewable ? "renews itself" : "sign in again after it lapses";

    return signIn.expiresAt > now ? `access token valid until ${new Date(signIn.expiresAt).toISOString()}, ${renewal}` : `access token lapsed, ${renewal}`;
};

const runStatus = ({ env = process.env, logger }: AccessCommandInputs): AccessCommandResult => {
    const signIns = listSignIns(env);

    if (signIns.length === 0) {
        logger.info("no stored Cloudflare Access sign-ins — run `lunora access login <url> --client-id <id>`");
    }

    for (const signIn of signIns) {
        logger.info(`${signIn.origin}: ${describeExpiry(signIn, Date.now())}`);
    }

    return { code: 0, data: { signIns } };
};

const runLogout = ({ argument, env = process.env, logger }: AccessCommandInputs): AccessCommandResult => {
    const [, url, ...extra] = argument;

    if (extra.length > 0) {
        return failure(logger, "access logout: expected at most one URL", EXIT_CODE.USAGE);
    }

    try {
        const origins = logout(url, env);

        if (origins.length === 0) {
            logger.info(url === undefined ? "no stored sign-ins to remove" : `no stored sign-in for ${url}`);
        }

        for (const origin of origins) {
            logger.success(`signed out of ${origin}`);
        }

        return { code: 0, data: { origins } };
    } catch (error: unknown) {
        if (error instanceof AccessOAuthError) {
            return failure(logger, `access logout: ${error.message}`, EXIT_CODE.USAGE);
        }

        throw error;
    }
};

/** The `lunora access` subcommand dispatcher (lazy-loaded via the command's `loader`). */
const execute: CommandHandler<AccessOptions> = defineHandler<AccessOptions, NonNullable<AccessCommandResult["data"]>>(async ({ argument, logger, options }) => {
    const inputs: AccessCommandInputs = { argument, clientId: options.clientId, logger };

    switch (argument[0]) {
        case "login": {
            return runLogin(inputs);
        }
        case "logout": {
            return runLogout(inputs);
        }
        case "status": {
            return runStatus(inputs);
        }
        default: {
            return failure(logger, `access: expected login <url>, logout [url] or status, got "${argument.join(" ")}"`, EXIT_CODE.USAGE);
        }
    }
});

export { execute, runLogin, runLogout, runStatus };
