import { existsSync, lstatSync, mkdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, sep } from "node:path";

import type { WranglerConfigShape } from "@lunora/config/cloudflare";
import { findWranglerFile, readWranglerJsonc, wranglerToAlchemy } from "@lunora/config/cloudflare";

import type { CommandHandler } from "../../util/command";
import { defineHandler } from "../../util/command";
import { EXIT_CODE } from "../../util/exit-code";
import type { Logger } from "../../util/logger";
import { writeAtomic } from "../../util/mcp-config-file";
import isInsideDirectory from "../../util/path-containment";
import { d1IdVariable } from "../doctor/fix";
import type { AlchemyOptions } from "./index";

const DEFAULT_OUTPUT = "alchemy.run.ts";

interface AlchemyInitOptions {
    cwd?: string;
    /** Replace the output file when it exists. */
    force?: boolean;
    logger: Logger;
    /** The program's path, relative to the project. */
    out?: string;
    resourcesOnly?: boolean;
}

interface AlchemyInitData {
    file: string;
    resourcesOnly: boolean;
    unsupported: ReadonlyArray<string>;
}

interface AlchemyInitResult {
    code: number;
    data?: AlchemyInitData;
}

/** The parsed wrangler config, or the reason there is none, so the program is never generated from an empty stand-in. */
const readProjectConfig = (cwd: string, resourcesOnly: boolean): { config: WranglerConfigShape } | { problem: string } => {
    const wranglerPath = findWranglerFile(cwd);

    if (wranglerPath === undefined) {
        return { problem: "no wrangler.jsonc found in the project" };
    }

    const { parsed } = readWranglerJsonc<WranglerConfigShape>(wranglerPath);

    if (parsed === undefined || Array.isArray(parsed)) {
        return { problem: `${wranglerPath} did not parse to a config object` };
    }

    // The Worker program points at the entry, so it must name one; a resources-only program never does.
    return !resourcesOnly && (typeof parsed.main !== "string" || parsed.main === "")
        ? { problem: "wrangler.jsonc has no `main` entry (a non-empty string), which the Worker in the program needs" }
        : { config: parsed };
};

/** Where the ids Alchemy returns go: each D1 id into its variable, and any other id (a KV namespace's) into wrangler.jsonc. */
const resourceIdHint = (d1Ids: ReadonlyArray<string>): string => {
    const variables = d1Ids.map((binding) => d1IdVariable(binding));

    return variables.length === 0
        ? "the ids it returns pasted into wrangler.jsonc"
        : `${variables.join(", ")} set to the D1 ids it returns (any other id it returns goes into wrangler.jsonc)`;
};

/** The deepest directory of `path` that exists, resolved through links: where a write into it would really land. */
const realAncestor = (path: string): string => {
    let current = path;

    while (!existsSync(current)) {
        current = dirname(current);
    }

    return realpathSync(current);
};

/** Always said, even when empty: a binding the program drops reaches the Worker as an undefined `env` entry. */
const reportUnsupported = (logger: Logger, unsupported: ReadonlyArray<string>): void => {
    if (unsupported.length === 0) {
        logger.info("alchemy init: nothing from wrangler.jsonc was left out");
    } else {
        logger.warn(`alchemy init: not carried over, or carried with a caveat: ${unsupported.join("; ")}`);
    }
};

/** Whether `target` is the wrangler config this reads: the same file, however either path is spelled or linked. */
const isWranglerConfig = (cwd: string, target: string): boolean => {
    const wranglerPath = findWranglerFile(cwd);

    if (wranglerPath === undefined) {
        return false;
    }

    const config = statSync(wranglerPath, { throwIfNoEntry: false });
    const output = statSync(target, { throwIfNoEntry: false });

    if (config === undefined || output === undefined) {
        return false;
    }

    return output.dev === config.dev && output.ino === config.ino;
};

/**
 * Creates `target` with `source`, or returns `false` when a file already has that name. A write that fails part way removes the file
 * it created, so a partial program is never left behind.
 */
const createFile = (target: string, source: string): boolean => {
    try {
        // `wx` fails when the file appeared since the check, so an unforced run never replaces one.
        writeFileSync(target, source, { encoding: "utf8", flag: "wx" });

        return true;
    } catch (error: unknown) {
        if ((error as NodeJS.ErrnoException).code === "EEXIST") {
            return false;
        }

        rmSync(target, { force: true });

        throw error;
    }
};

const runAlchemyInit = (options: AlchemyInitOptions): AlchemyInitResult => {
    const cwd = options.cwd ?? process.cwd();
    const { logger } = options;
    const resourcesOnly = options.resourcesOnly === true;
    const out = options.out ?? DEFAULT_OUTPUT;
    const target = join(cwd, out);
    const outside = relative(cwd, target);

    // A program written outside the project would be read from a different working directory than the one Alchemy resolves paths against.
    if (isAbsolute(out) || outside === ".." || outside.startsWith(`..${sep}`)) {
        logger.error(`alchemy init: --out must stay inside the project, got "${out}"`);

        return { code: EXIT_CODE.USAGE };
    }

    // `--force` would otherwise replace the deployment config this command just read with TypeScript.
    if (isWranglerConfig(cwd, target)) {
        logger.error(`alchemy init: ${out} is the wrangler config this reads, so it is not replaced; choose another --out`);

        return { code: EXIT_CODE.USAGE };
    }

    const read = readProjectConfig(cwd, resourcesOnly);

    if ("problem" in read) {
        logger.error(`alchemy init: ${read.problem}`);

        return { code: EXIT_CODE.USAGE };
    }

    // The path check above is lexical: a link in a parent folder would still carry the write into another project.
    const root = realpathSync(cwd);

    if (!isInsideDirectory(root, realAncestor(dirname(target)))) {
        logger.error(`alchemy init: ${out} resolves outside the project through a link; choose a path inside it`);

        return { code: EXIT_CODE.USAGE };
    }

    const existing = lstatSync(target, { throwIfNoEntry: false });

    // A second name for the same file (a hard link) would be truncated along with this one.
    if (existing !== undefined && (existing.isSymbolicLink() || !existing.isFile() || existing.nlink > 1)) {
        logger.error(`alchemy init: ${out} is a link, shared with another name, or not a regular file, so it is not replaced`);

        return { code: EXIT_CODE.USAGE };
    }

    if (existing !== undefined && options.force !== true) {
        logger.error(`alchemy init: ${out} already exists. Re-run with --force to replace it, or --out to write another file.`);

        return { code: EXIT_CODE.USAGE };
    }

    const { d1Ids, source, unsupported } = wranglerToAlchemy(read.config, { resourcesOnly });

    mkdirSync(dirname(target), { recursive: true });

    if (options.force === true) {
        // Written beside the file and renamed over it, so a write that fails part way leaves the previous program in place.
        writeAtomic(target, source);
    } else if (!createFile(target, source)) {
        logger.error(`alchemy init: ${out} was created while this ran, so it is not replaced. Re-run with --force to replace it.`);

        return { code: EXIT_CODE.USAGE };
    }

    logger.success(`alchemy init: wrote ${out}${resourcesOnly ? " (resources only)" : ""}`);

    reportUnsupported(logger, unsupported);
    logger.info(
        resourcesOnly
            ? `alchemy init: next, deploy it with Alchemy, then run \`lunora deploy\` as usual with ${resourceIdHint(d1Ids)}`
            : "alchemy init: this program deploys the Worker itself and skips what `lunora deploy` does around it; see Deploying with Alchemy in the docs",
    );

    return { code: 0, data: { file: out, resourcesOnly, unsupported } };
};

/**
 * What is wrong with the positional arguments, or `undefined` when they name `init` and nothing else. A stray word after `init` is
 * kept by the parser, and must not fall through to the full program, which deploys the Worker. An unknown option never reaches here:
 * the parser drops it, since the CLI does not set `strictOptions`.
 */
const argumentProblem = (argument: ReadonlyArray<string>): string | undefined => {
    const [subcommand, ...extra] = argument;

    if (subcommand !== "init") {
        return `alchemy: unknown subcommand "${subcommand ?? ""}" — expected init`;
    }

    return extra.length === 0 ? undefined : `alchemy init: unexpected argument "${extra.join(" ")}", so nothing was written. Check the spelling of the options`;
};

/** `lunora alchemy` handler (lazy-loaded via the command's `loader`). */
const execute: CommandHandler<AlchemyOptions> = defineHandler<AlchemyOptions, AlchemyInitData>(({ argument, cwd, logger, options }) => {
    const problem = argumentProblem(argument);

    if (problem !== undefined) {
        logger.error(problem);

        return { code: EXIT_CODE.USAGE };
    }

    return runAlchemyInit({ cwd, force: options.force === true, logger, out: options.out, resourcesOnly: options.resourcesOnly === true });
});

export { argumentProblem, execute, runAlchemyInit };
export type { AlchemyInitData, AlchemyInitOptions, AlchemyInitResult };
