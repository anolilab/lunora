import { closeSync, constants, fstatSync, openSync, statSync } from "node:fs";
import { open, stat } from "node:fs/promises";
import { join } from "node:path";

import { claimOncePerProcessTree } from "./process-tree-once";

/**
 * Project-relative directory the Lunora agent skills ("rules") install into.
 * This is the portable [Agent Skills](https://tanstack.com/intent/latest/docs/registry)
 * location — Cursor, Claude Code, and GitHub Copilot all discover skills here.
 */
const AGENT_RULES_DIR = ".agents/skills";

/** Env var the once-per-process-tree hint guard ({@link claimAgentRulesHint}) sets. */
const AGENT_RULES_HINT_ENV = "LUNORA_RULES_HINT_SHOWN";

/**
 * The Lunora agent skills shipped by `@lunora/cli`. The first entry (`lunora`)
 * is the router skill — its presence is what {@link detectAgentRules} treats as
 * "rules installed", since every other skill is reachable through it.
 *
 * `lunora rules install` enumerates `@lunora/cli`'s `skills/` directory rather
 * than reading this list, so a skill missing here still installs — but
 * `lunora rules check` counts against it, and reported "9/9 skills" with an
 * empty "Missing:" line for a project holding all 14. The CLI's rules test
 * pins the two together, since this package cannot see that directory.
 */
const LUNORA_SKILL_NAMES: ReadonlyArray<string> = [
    "lunora",
    "lunora-quickstart",
    "lunora-functions",
    "lunora-realtime",
    "lunora-setup-auth",
    "lunora-setup-hyperdrive",
    "lunora-setup-hyperdrive-global",
    "lunora-setup-mail",
    "lunora-setup-scheduler",
    "lunora-setup-storage",
    "lunora-create-package",
    "lunora-migration-helper",
    "lunora-migrate",
    "lunora-deploy",
    "lunora-performance-audit",
    "lunora-cloudflare-audit",
    "lunora-report-bug",
];

/** The router skill whose presence marks the rule set as installed. */
const ROOT_SKILL_NAME = "lunora";

/**
 * The single "rules not installed" message shared by every surface (the CLI
 * `lunora dev` summary and the Vite dev plugin), so the wording and the
 * pointer at `lunora rules install` stay identical wherever it appears.
 */
const AGENT_RULES_HINT = "Lunora AI rules not installed — run `lunora rules install` so your coding agent knows how to use Lunora.";

/**
 * Process-tree guard so the hint is emitted at most once. The first surface to
 * print it sets {@link AGENT_RULES_HINT_ENV} on `process.env`; later surfaces (a
 * Vite dev-server restart, or a child process that inherited the env) read it
 * and stay quiet. Returns `true` the first time, `false` afterwards.
 */
const claimAgentRulesHint = (): boolean => claimOncePerProcessTree(AGENT_RULES_HINT_ENV);

interface AgentRulesStatus {
    /**
     * True when the `lunora` router skill is installed. We key on the router
     * (not "all nine present") so a project that intentionally trims the set
     * still counts as installed and isn't nagged.
     */
    readonly installed: boolean;
    /** Skill names with no `SKILL.md` under `<root>/.agents/skills/<name>/`. */
    readonly missing: ReadonlyArray<string>;

    /** Skill names found under `<root>/.agents/skills/<name>/SKILL.md`. */
    readonly present: ReadonlyArray<string>;
}

/**
 * Whether `<root>/.agents/skills/<name>/SKILL.md` is a file an agent can load: a directory at that path, or a
 * file the process may not read, is not.
 * A path that cannot be read (a permission error, a symlink loop) counts as missing, so one bad entry does not stop the scan or the dev server that runs it.
 */
const skillFilePath = (projectRoot: string, name: string): string => join(projectRoot, AGENT_RULES_DIR, name, "SKILL.md");

// Opening is the only probe Windows ACLs answer; an access check passes there on a file no one may read.
// Non-blocking, and checked again once open: the path may have become a FIFO or a directory since the stat.
// Windows has no O_NONBLOCK, though the type says it always does.
// eslint-disable-next-line no-bitwise -- open(2) flags combine as a bit mask
const skillOpenFlags = (): number => constants.O_RDONLY | (process.platform === "win32" ? 0 : constants.O_NONBLOCK);

const hasSkillFile = (projectRoot: string, name: string): boolean => {
    try {
        const path = skillFilePath(projectRoot, name);

        if (statSync(path, { throwIfNoEntry: false })?.isFile() !== true) {
            return false;
        }

        const descriptor = openSync(path, skillOpenFlags());

        try {
            return fstatSync(descriptor).isFile();
        } finally {
            closeSync(descriptor);
        }
    } catch {
        return false;
    }
};

/**
 * Whether the router skill is installed, as {@link detectAgentRules} decides it, without blocking the event loop:
 * the Studio hosts render on a request, where a slow project filesystem would stall every other request.
 */
const probeAgentRulesInstalled = async (projectRoot: string): Promise<boolean> => {
    const path = skillFilePath(projectRoot, ROOT_SKILL_NAME);

    try {
        const entry = await stat(path);

        if (!entry.isFile()) {
            return false;
        }

        const handle = await open(path, skillOpenFlags());

        try {
            const opened = await handle.stat();

            return opened.isFile();
        } finally {
            await handle.close();
        }
    } catch {
        return false;
    }
};

/**
 * Detect whether the Lunora agent skills are installed in `projectRoot` by
 * checking the skills folder for each `SKILL.md`. Pure filesystem reads, safe to
 * call on every dev-server / CLI startup — the CLI, the Vite plugin, and the
 * studio host all use it to decide whether to surface the "rules not installed"
 * hint.
 */
const detectAgentRules = (projectRoot: string): AgentRulesStatus => {
    const present: string[] = [];
    const missing: string[] = [];

    for (const name of LUNORA_SKILL_NAMES) {
        if (hasSkillFile(projectRoot, name)) {
            present.push(name);
        } else {
            missing.push(name);
        }
    }

    return { installed: hasSkillFile(projectRoot, ROOT_SKILL_NAME), missing, present };
};

export type { AgentRulesStatus };
export {
    AGENT_RULES_DIR,
    AGENT_RULES_HINT,
    AGENT_RULES_HINT_ENV,
    claimAgentRulesHint,
    detectAgentRules,
    LUNORA_SKILL_NAMES,
    probeAgentRulesInstalled,
    ROOT_SKILL_NAME,
};
