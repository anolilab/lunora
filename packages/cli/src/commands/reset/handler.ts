import { existsSync, rmSync } from "node:fs";

import { join, relative } from "@visulima/path";

import type { CommandHandler } from "../../util/command";
import { defineHandler } from "../../util/command";
import { EXIT_CODE } from "../../util/exit-code";
import type { Logger } from "../../util/logger";
import { clearPulledSnapshot } from "../../util/pulled-snapshot";
import { tuiConfirm } from "../../util/tui-prompts";
import type { ResetOptions } from "./index";

interface ResetCommandOptions {
    all?: boolean;
    /** Inject a custom confirmer (tests, non-TTY callers). Returns `true` on confirmation. */
    confirm?: (prompt: string) => Promise<boolean>;
    cwd?: string;
    logger: Logger;
    /** Skip confirmation. Required when stdin is not a TTY. */
    yes?: boolean;
}

interface ResetCommandResult {
    code: number;
    removed: ReadonlyArray<string>;
}

const runResetCommand = async (options: ResetCommandOptions): Promise<ResetCommandResult> => {
    const cwd = options.cwd ?? process.cwd();
    // Miniflare's state, and the shard databases `lunora dev --target node` keeps (`NODE_DEV_STATE_DIRECTORY`): either
    // can hold rows `lunora pull` copied, and the pulled-snapshot record below is cleared with them.
    const targets: string[] = [join(cwd, ".wrangler", "state"), join(cwd, ".lunora", "node")];

    if (options.all) {
        targets.push(join(cwd, ".lunora-cache"));
    }

    if (!options.yes) {
        // Named from `targets`, not hardcoded: both strings said ".wrangler/state"
        // while `--all` also deletes `.lunora-cache`, so the operator confirmed
        // less than the command was about to remove.
        const what = targets.map((target) => relative(cwd, target)).join(" and ");
        const isTty = process.stdin.isTTY;

        if (!isTty && options.confirm === undefined) {
            options.logger.error(`reset: stdin is not a TTY — re-run with --yes to confirm deleting ${what}`);

            return { code: EXIT_CODE.USAGE, removed: [] };
        }

        const confirmer = options.confirm ?? tuiConfirm;
        const confirmed = await confirmer(`This will delete ${what}. Continue?`);

        if (!confirmed) {
            options.logger.info("reset: aborted");

            return { code: EXIT_CODE.CANCELLED, removed: [] };
        }
    }

    const removed: string[] = [];

    for (const target of targets) {
        if (existsSync(target)) {
            rmSync(target, { force: true, recursive: true });
            removed.push(target);
            options.logger.success(`removed ${target}`);
        } else {
            options.logger.info(`skipped (not present): ${target}`);
        }
    }

    clearPulledSnapshot(cwd);

    return { code: 0, removed };
};

/** `lunora reset` handler (lazy-loaded via the command's `loader`). */
const execute: CommandHandler<ResetOptions> = defineHandler<ResetOptions>(({ cwd, logger, options }) =>
    runResetCommand({ all: options.all === true, cwd, logger, yes: options.yes === true }),
);

export { execute };
export type { ResetCommandOptions, ResetCommandResult };
export { runResetCommand };
