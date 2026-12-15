/**
 * The name of the dev-vars file for a wrangler environment, and which environment names may name one.
 *
 * `.dev.vars.<environment>` is the file wrangler reads for an active environment, and the file `lunora env push --env
 * <environment>` uploads. The environment comes from the shell (`CLOUDFLARE_ENV`, `--env`), so it is untrusted input to a
 * path: a name with a separator or `..` would reach another file, and a reserved name would be the checked-in template.
 * Everything that builds the file name goes through here, so the CLI and the startup helper cannot disagree about it.
 *
 * Like the sibling `shared/*` helpers this is inlined by each consumer's bundler, so keep it dependency-free.
 */

/** The dev-vars file for no environment. */
const DEV_VARS_FILE_NAME = ".dev.vars";

/** A name safe to use as one path component: word characters and hyphens only. */
const SAFE_ENVIRONMENT_NAME = /^[\w-]+$/u;

/** Names that would collide with a file that is not an environment's: `.dev.vars.example` is the committed template. */
const RESERVED_ENVIRONMENT_NAMES: ReadonlySet<string> = new Set(["example"]);

/**
 * `.dev.vars` for no environment, `.dev.vars.<environment>` for a safe, non-reserved name, and `undefined` for any other
 * name: the caller must then touch no file at all.
 */
const devVariablesFileFor = (environment: string | undefined): string | undefined => {
    if (environment === undefined) {
        return DEV_VARS_FILE_NAME;
    }

    return SAFE_ENVIRONMENT_NAME.test(environment) && !RESERVED_ENVIRONMENT_NAMES.has(environment.toLowerCase())
        ? `${DEV_VARS_FILE_NAME}.${environment}`
        : undefined;
};

export { devVariablesFileFor };
