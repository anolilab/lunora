/**
 * Report what the lint-ignore writers did, in one place.
 */
import type { LintIgnoreOutcome } from "@lunora/config";

import type { Logger } from "./logger";

/**
 * Log each outcome. Silent for `unchanged` — the writers are idempotent and run
 * on every `lunora add`, so "nothing to do" is the common case and does not
 * deserve a line.
 * @param outcomes What the writers reported, in the order they ran.
 * @param logger Where to write.
 */
const reportLintIgnoreOutcomes = (outcomes: ReadonlyArray<LintIgnoreOutcome>, logger: Logger): void => {
    for (const outcome of outcomes) {
        if (outcome.status === "created" || outcome.status === "updated") {
            logger.success(`${outcome.status} ${outcome.path} — ${outcome.tool} now skips Lunora's generated files`);
        }

        // A writer that could not run: the command itself succeeded, so this is a warning, never an exit code.
        if (outcome.status === "failed") {
            logger.warn(
                `could not configure ${outcome.tool} to skip Lunora's generated files: ${outcome.message ?? "unknown error"}. Add the entries by hand, or re-run once the path is writable.`,
            );
        }

        // An arbitrary-JS flat config or a monorepo-owned one is not safe to edit, so print what to add.
        if (outcome.status === "manual" && outcome.snippet !== undefined) {
            logger.warn(`${outcome.path} needs an entry so ${outcome.tool} skips Lunora's generated files — add:\n${outcome.snippet}`);
        }
    }
};

// eslint-disable-next-line import/prefer-default-export -- named export: the repo's convention is named-only, and a sibling export will land here as the reporting surface grows
export { reportLintIgnoreOutcomes };
