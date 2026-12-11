import type { CommandHandler } from "../../util/command";
import { defineHandler } from "../../util/command";
import { EXIT_CODE } from "../../util/exit-code";
import { resolveProductionWorkerUrl } from "../../util/resolve-target";
import type { ExportCommandData } from "../data-transfer/export";
import { runExportCommand } from "../data-transfer/export";
import type { ExportOptions } from "./index";

/**
 * `lunora export` handler. The positional path (alias for `--out`) takes
 * precedence over the flag. Streams via {@link runExportCommand}.
 */
const execute: CommandHandler<ExportOptions> = defineHandler<ExportOptions, ExportCommandData>(({ argument, cwd, format, logger, options }) => {
    const url = resolveProductionWorkerUrl({ cwd, prod: options.prod === true, url: options.url });
    const out = argument[0] ?? options.out;
    // `--format json` with no file is a usage error the runner reports first; this check must not hide it.
    const jsonToStdout = format === "json" && (out === undefined || out === "-");

    if (options.prod === true && url === undefined && !jsonToStdout) {
        const error = "--prod needs --url or a project linked to production with `lunora link` (refusing to export from the implicit localhost worker)";

        logger.error(error);

        return { code: EXIT_CODE.USAGE, error };
    }

    return runExportCommand({
        cwd,
        format,
        logger,
        out,
        prod: options.prod === true,
        tables: options.tables,
        token: options.token,
        url,
    });
});

export { execute };
