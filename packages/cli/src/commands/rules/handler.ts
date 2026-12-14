import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { AGENT_RULES_DIR, detectAgentRules, LUNORA_SKILL_NAMES } from "@lunora/config/cli";
import { dirname, join, relative, resolve } from "@visulima/path";

import { findCliPackageRoot } from "../../util/cli-manifest";
import type { CommandHandler } from "../../util/command";
import { defineHandler } from "../../util/command";
import { EXIT_CODE } from "../../util/exit-code";
import type { Logger } from "../../util/logger";
import type { RulesOptions } from "./index";

interface RunRulesOptions {
    cwd?: string;
    /** Explicit install/check root, relative to `cwd`. Overrides workspace-root detection. */
    dir?: string;
    logger: Logger;
    /** Overwrite skill files that already exist in the project (default: skip them). */
    overwrite?: boolean;
    /** `check` only: exit non-zero when any Lunora skill is missing, so CI can gate on it. */
    strict?: boolean;
}

interface RunRulesResult {
    code: number;
    /** Skill names written this run (install). */
    installed: ReadonlyArray<string>;
    /** Skill names left untouched because they already existed (install, no `--overwrite`). */
    skipped: ReadonlyArray<string>;
}

/**
 * Resolve the `skills/` directory bundled with `@lunora/cli`: the package root
 * (see `findCliPackageRoot`) plus `skills`. Returns `undefined` when it can't be
 * located. `startDirectory` is injectable so the walk is unit-testable.
 */
const resolveBundledSkillsDirectory = (startDirectory: string = dirname(fileURLToPath(import.meta.url))): string | undefined => {
    const root = findCliPackageRoot(startDirectory);
    const skills = root === undefined ? undefined : join(root, "skills");

    return skills !== undefined && existsSync(skills) ? skills : undefined;
};

/** List the skill directories (those containing a `SKILL.md`) under the bundled `skills/` dir. */
const listBundledSkills = (skillsDirectory: string): string[] =>
    readdirSync(skillsDirectory).filter((name) => {
        const directory = join(skillsDirectory, name);

        return statSync(directory).isDirectory() && existsSync(join(directory, "SKILL.md"));
    });

/**
 * Starts the line that closes the Lunora-managed part of a bundled file. A file that carries it (the
 * router) is refreshed on every install, keeping whatever the user wrote below that line: the router
 * names every other skill, so a copy frozen at its first install never routes to the skills added since.
 * Only this prefix is matched, so rewording the rest of the line does not strand installed routers.
 */
const MANAGED_END_MARKER = "<!-- END lunora-managed";

/**
 * The whole marker line: one comment, named exactly `END lunora-managed` (a longer name such as
 * `END lunora-managed-by-team` is another comment), with nothing after its own `-->`.
 */
const MANAGED_END_LINE = /^<!-- END lunora-managed(?:[\s:](?:(?!-->).)*)?-->\s*$/u;

/** A Markdown fence opener or closer: up to three spaces, then three or more backticks or tildes. */
const FENCE_DELIMITER = /^ {0,3}(`{3,}|~{3,})/u;

/**
 * Index just past the line that is the {@link MANAGED_END_MARKER} comment: a whole, unindented line,
 * opened by the marker and closed by `-->`, outside a fenced code block. A mention in prose, an
 * indented example or a fenced one is not it. `undefined` without one.
 */
const managedPartEnd = (text: string): number | undefined => {
    let offset = 0;
    // The open fence's delimiter run (e.g. "````"); only a run of the same character, at least as long, closes it.
    let fence: string | undefined;

    for (const line of text.split("\n")) {
        const delimiter = FENCE_DELIMITER.exec(line)?.[1];

        if (fence === undefined && delimiter !== undefined) {
            fence = delimiter;
        } else if (
            fence !== undefined &&
            delimiter !== undefined &&
            delimiter[0] === fence[0] &&
            delimiter.length >= fence.length &&
            line.trim() === delimiter
        ) {
            fence = undefined;
        } else if (fence === undefined && MANAGED_END_LINE.test(line)) {
            return offset + line.length;
        }

        offset += line.length + 1;
    }

    return undefined;
};

/**
 * The bundled managed part plus the user's text after the marker line in `existing`; `undefined` when
 * `existing` has no marker, so there is no telling Lunora's lines from the user's.
 */
const mergeManagedFile = (bundled: string, existing: string): string | undefined => {
    const existingEnd = managedPartEnd(existing);

    if (existingEnd === undefined) {
        return undefined;
    }

    return bundled.slice(0, managedPartEnd(bundled) ?? bundled.length) + existing.slice(existingEnd);
};

/** Merge `bundled`'s managed part into the file at `to`; filesystem errors propagate to {@link refreshManagedFile}. */
const rewriteManagedPart = (bundled: string, to: string, warnings: string[]): boolean => {
    const existing = readFileSync(to, "utf8");
    const merged = mergeManagedFile(bundled, existing);

    if (merged === undefined) {
        warnings.push(
            `${to} predates the managed block, so it was left as it is and may route to fewer skills than this release has; to replace only it, copy any notes of your own, delete the file and run the same "lunora rules install" command again (with the same --dir, if you gave one), then put the notes below the "END lunora-managed" line (--overwrite would also replace every other skill file you edited).`,
        );

        return false;
    }

    // Compared without CR so a router checked out with CRLF endings is not rewritten on every install.
    if (merged.replaceAll("\r\n", "\n") === existing.replaceAll("\r\n", "\n")) {
        return false;
    }

    writeFileSync(to, merged);

    return true;
};

/**
 * Refresh the managed part of an existing `to` from `from`, returning whether it was rewritten. Only
 * a bundled file that carries {@link MANAGED_END_MARKER} is touched; an existing one without the
 * marker, something other than a file at its path, or one that cannot be read or written is reported
 * in `warnings` and left as it is, so one bad file does not stop the other skills from installing.
 */
const refreshManagedFile = (from: string, to: string, warnings: string[]): boolean => {
    const bundled = readFileSync(from, "utf8");

    if (managedPartEnd(bundled) === undefined) {
        return false;
    }

    try {
        return rewriteManagedPart(bundled, to, warnings);
    } catch (error) {
        warnings.push(`${to} could not be refreshed (${error instanceof Error ? error.message : String(error)}), so it was left as it is.`);

        return false;
    }
};

/**
 * Recursively copy a skill directory's files into the destination, returning whether any file was
 * written. An existing file is kept unless `overwrite` is set, except for the managed part of a file
 * that carries {@link MANAGED_END_MARKER} (see {@link refreshManagedFile}).
 */
const copySkill = (source: string, destination: string, overwrite: boolean, warnings: string[]): boolean => {
    mkdirSync(destination, { recursive: true });

    let wrote = false;

    for (const entry of readdirSync(source)) {
        const from = join(source, entry);
        const to = join(destination, entry);

        if (statSync(from).isDirectory()) {
            wrote = copySkill(from, to, overwrite, warnings) || wrote;

            continue;
        }

        let existing: ReturnType<typeof statSync>;

        try {
            existing = statSync(to, { throwIfNoEntry: false });
        } catch {
            // A symlink loop or an unreadable entry: leave it, and go on with the other skills.
            warnings.push(`${to} cannot be read, so it was left as it is. Move it, then run \`lunora rules install\` again.`);

            continue;
        }

        // Never written over or removed, even with --overwrite: a directory here may hold the user's own files.
        if (existing?.isFile() === false) {
            warnings.push(`${to} is not a file, so it was left as it is. Move it, then run \`lunora rules install\` again.`);

            continue;
        }

        if (existing !== undefined && !overwrite) {
            wrote = refreshManagedFile(from, to, warnings) || wrote;

            continue;
        }

        writeFileSync(to, readFileSync(from));
        wrote = true;
    }

    return wrote;
};

/**
 * Markers that identify a workspace/repository root, in the order they are
 * trusted. A lockfile or a workspace manifest is a far stronger signal than a
 * `package.json` (every package in a monorepo has one of those).
 */
const WORKSPACE_ROOT_MARKERS = ["pnpm-workspace.yaml", "pnpm-lock.yaml", "yarn.lock", "package-lock.json", "bun.lock", "bun.lockb", ".git"];

/**
 * Walk up from `start` to the nearest workspace/repository root.
 *
 * Skills belong to the repo, not to whichever package you happened to `cd`
 * into: running `lunora rules install` from a subdirectory dropped them in
 * `<pkg>/.agents/skills`, where the coding agent never looks. Falls back to `start` when no marker is found, so a standalone project
 * behaves exactly as before.
 */
const resolveWorkspaceRoot = (start: string): string => {
    let directory = start;

    for (;;) {
        if (WORKSPACE_ROOT_MARKERS.some((marker) => existsSync(join(directory, marker)))) {
            return directory;
        }

        const parent = dirname(directory);

        if (parent === directory) {
            return start;
        }

        directory = parent;
    }
};

/**
 * The directory `install` writes to and `check` reads from.
 *
 * Shared so the two cannot drift: if `check` resolved differently it would
 * report "missing" for skills `install` had just written one level up.
 */
const resolveRulesRoot = (invokedFrom: string, directory: string | undefined): string =>
    directory === undefined ? resolveWorkspaceRoot(invokedFrom) : resolve(invokedFrom, directory);

/**
 * `lunora rules install` — copy the bundled Lunora agent skills into the
 * project's `.agents/skills/`. Existing skill files are left untouched unless
 * `--overwrite` is set, so local edits survive a re-run.
 */
const runRulesInstall = (options: RunRulesOptions): RunRulesResult => {
    const invokedFrom = options.cwd ?? process.cwd();
    // `--dir` wins; otherwise install at the workspace root rather than wherever
    // the command was invoked from.
    const cwd = resolveRulesRoot(invokedFrom, options.dir);
    const overwrite = options.overwrite === true;
    const skillsDirectory = resolveBundledSkillsDirectory();

    if (skillsDirectory === undefined) {
        options.logger.error("rules: could not locate the bundled skills (is @lunora/cli installed correctly?).");

        return { code: 1, installed: [], skipped: [] };
    }

    const installed: string[] = [];
    const skipped: string[] = [];
    const warnings: string[] = [];

    for (const name of listBundledSkills(skillsDirectory)) {
        const destination = join(cwd, AGENT_RULES_DIR, name);
        const wrote = copySkill(join(skillsDirectory, name), destination, overwrite, warnings);

        if (wrote) {
            installed.push(name);
        } else {
            skipped.push(name);
        }
    }

    // Relative to where the user actually is, so a workspace-root install from a
    // package subdirectory reads as `../../.agents/skills` rather than looking
    // like it landed next to them.
    const target = relative(invokedFrom, join(cwd, AGENT_RULES_DIR)) || AGENT_RULES_DIR;

    if (installed.length > 0) {
        options.logger.success(`Installed ${String(installed.length)} Lunora skill(s) into ${target}/: ${installed.join(", ")}.`);
    }

    if (skipped.length > 0) {
        options.logger.info(
            `Kept ${String(skipped.length)} existing skill(s) as they are: ${skipped.join(", ")}. --overwrite replaces every file of every skill, edited or not.`,
        );
    }

    for (const warning of warnings) {
        options.logger.warn(warning);
    }

    options.logger.info("Your AI coding agent will pick these up automatically. Start with the `lunora` skill.");

    return { code: 0, installed, skipped };
};

/** `lunora rules check` — report which Lunora skills are installed in the project. */
const runRulesCheck = (options: RunRulesOptions): RunRulesResult => {
    const invokedFrom = options.cwd ?? process.cwd();
    // Must resolve the root exactly as `install` does, or `check` reports
    // "missing" for skills `install` just wrote one directory up.
    const cwd = resolveRulesRoot(invokedFrom, options.dir);
    const status = detectAgentRules(cwd);

    // A path that exists but is not a readable file is not fixed by `install`, which leaves it alone.
    for (const name of status.missing) {
        const skillFile = join(cwd, AGENT_RULES_DIR, name, "SKILL.md");
        // Relative to where the user is, as `install` reports, so the path to move works from their shell.
        const shown = relative(invokedFrom, skillFile);

        let entry: ReturnType<typeof lstatSync>;

        try {
            // lstat, so an entry that cannot be followed (a symlink loop) is still named.
            entry = lstatSync(skillFile, { throwIfNoEntry: false });
        } catch (error) {
            // A parent that is a file or cannot be read: the report below must still run.
            options.logger.warn(
                (error as NodeJS.ErrnoException).code === "ENOTDIR"
                    ? `${shown} cannot be created because a file is in the way of its directory. Move that file, then run \`lunora rules install\`.`
                    : `${shown} cannot be inspected. Check that its directory is readable, then run \`lunora rules install\`.`,
            );

            continue;
        }

        if (entry !== undefined) {
            options.logger.warn(`${shown} exists but cannot be loaded as a skill file. Move it, then run \`lunora rules install\`.`);
        }
    }

    if (status.installed) {
        options.logger.success(`Lunora agent rules are installed (${String(status.present.length)}/${String(LUNORA_SKILL_NAMES.length)} skills).`);

        if (status.missing.length > 0) {
            options.logger.info(`Missing: ${status.missing.join(", ")}. Run \`lunora rules install\` to add them.`);
        }

        // Under `--strict` a partial set fails too: after a CLI upgrade the router is there but the new skills are not.
        return { code: options.strict === true && status.missing.length > 0 ? 1 : 0, installed: status.present, skipped: [] };
    }

    options.logger.warn("Lunora agent rules are not installed. Run `lunora rules install` so your AI agent knows how to use Lunora.");

    // `--strict` turns a missing rule set into a non-zero exit so CI can gate on it.
    return { code: options.strict === true ? 1 : 0, installed: status.present, skipped: [] };
};

/** `lunora rules <install|check>` handler (lazy-loaded via the command's `loader`). */
const execute: CommandHandler<RulesOptions> = defineHandler<RulesOptions>(({ argument, cwd, logger, options }) => {
    const subcommand = argument[0] ?? "check";

    if (subcommand === "install") {
        return runRulesInstall({ cwd, dir: options.dir, logger, overwrite: options.overwrite === true });
    }

    if (subcommand === "check") {
        return runRulesCheck({ cwd, dir: options.dir, logger, strict: options.strict === true });
    }

    logger.error("rules: unknown subcommand. Usage: lunora rules <install|check>");

    return { code: EXIT_CODE.USAGE };
});

export { execute, listBundledSkills, MANAGED_END_MARKER, resolveBundledSkillsDirectory, runRulesCheck, runRulesInstall };
export type { RunRulesOptions, RunRulesResult };
