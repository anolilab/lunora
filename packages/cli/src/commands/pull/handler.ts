import type { CommandHandler } from "../../util/command";
import { defineHandler } from "../../util/command";
import type { PullCommandData } from "../data-transfer/pull";
import { runPullCommand } from "../data-transfer/pull";
import type { PullOptions } from "./index";

/** `lunora pull` handler: a thin adapter over {@link runPullCommand}. */
const execute: CommandHandler<PullOptions> = defineHandler<PullOptions, PullCommandData>(({ cwd, format, logger, options }) =>
    runPullCommand({
        cwd,
        dryRun: options.dryRun === true,
        format,
        from: options.from,
        logger,
        tables: options.tables,
        token: options.token,
        url: options.url,
        yes: options.yes === true,
    }),
);

export { execute };
