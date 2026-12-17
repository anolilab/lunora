import { existsSync, rmSync } from "node:fs";

import { readLiveDevServerState } from "@lunora/config";
import { findWranglerFile, readWranglerJsonc } from "@lunora/config/cloudflare";
import { join, relative } from "@visulima/path";

import type { CommandHandler } from "../../util/command";
import { defineHandler } from "../../util/command";
import { EXIT_CODE } from "../../util/exit-code";
import type { Logger } from "../../util/logger";
import { clearPulledSnapshot, readPulledSnapshots } from "../../util/pulled-snapshot";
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

type HyperdriveEntries = ReadonlyArray<{ binding?: unknown } | null | undefined> | undefined;

/** Every Hyperdrive binding the wrangler config declares, in any environment, or none when it has no config it can read. */
const hyperdriveBindings = (cwd: string): string[] => {
    const configPath = findWranglerFile(cwd);

    if (configPath === undefined) {
        return [];
    }

    try {
        const { parsed } = readWranglerJsonc<{ env?: Record<string, { hyperdrive?: HyperdriveEntries } | undefined>; hyperdrive?: HyperdriveEntries }>(
            configPath,
        );
        const scopes = [parsed, ...Object.values(parsed?.env ?? {})];

        return [
            ...new Set(scopes.flatMap((scope) => (scope?.hyperdrive ?? []).flatMap((entry) => (typeof entry?.binding === "string" ? [entry.binding] : [])))),
        ];
    } catch {
        return [];
    }
};

/** What reset says and does about the pulled-snapshot record once the local state is gone. */
const settlePulledSnapshots = (cwd: string, logger: Logger): void => {
    // The embedded PGlite database lives in `.wrangler/state`, but a binding pointed at the developer's own database
    // keeps the pulled `.global()` rows, and reset must not delete rows from a database it does not own. Said for every
    // pull on record: the session that pulled may have run another config (a Vite `configPath`) than the one read here.
    const pulled = readPulledSnapshots(cwd).length > 0;

    if (pulled) {
        const hyperdrive = hyperdriveBindings(cwd);

        logger.warn(
            // eslint-disable-next-line no-secrets/no-secrets -- an environment variable name with a placeholder, not a credential
            `reset: if ${hyperdrive.length > 0 ? `Hyperdrive ${hyperdrive.join(", ")}` : "a Hyperdrive binding of the session that pulled"} uses your own database (localConnectionString, CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_<BINDING>, or DATABASE_URL on --target node), the pulled .global() rows are still there; clear them in that database`,
        );
    }

    clearPulledSnapshot(cwd);
};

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

    // A running server keeps the databases open: it goes on serving their rows after they are unlinked, and what it
    // writes from then on is lost when it stops. Checked before anything is deleted, so a refusal leaves no half reset.
    const refuseWhileLive = (): ResetCommandResult | undefined => {
        const live = readLiveDevServerState(cwd);

        if (live === undefined) {
            return undefined;
        }

        options.logger.error(`reset: lunora dev (pid ${String(live.pid)}) is running for this project; stop it, then run lunora reset again`);

        return { code: EXIT_CODE.USAGE, removed: [] };
    };

    const liveBefore = refuseWhileLive();

    if (liveBefore !== undefined) {
        return liveBefore;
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

        // Again after the prompt: a server started while it waited holds the databases just the same.
        const liveAfter = refuseWhileLive();

        if (liveAfter !== undefined) {
            return liveAfter;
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

    settlePulledSnapshots(cwd, options.logger);

    return { code: 0, removed };
};

/** `lunora reset` handler (lazy-loaded via the command's `loader`). */
const execute: CommandHandler<ResetOptions> = defineHandler<ResetOptions>(({ cwd, logger, options }) =>
    runResetCommand({ all: options.all === true, cwd, logger, yes: options.yes === true }),
);

export { execute };
export type { ResetCommandOptions, ResetCommandResult };
export { runResetCommand };
