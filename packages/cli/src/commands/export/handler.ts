import type { CommandHandler } from "../../util/command";
import { defineHandler } from "../../util/command";
import { resolveProductionTarget } from "../../util/resolve-target";
import type { ExportCommandData } from "../data-transfer/export";
import { runExportCommand } from "../data-transfer/export";
import type { ExportOptions } from "./index";

/**
 * `lunora export` handler. The positional path (alias for `--out`) takes
 * precedence over the flag. Streams via {@link runExportCommand}.
 */
const execute: CommandHandler<ExportOptions> = defineHandler<ExportOptions, ExportCommandData>(({ argument, cwd, format, logger, options }) =>
    runExportCommand({
        cwd,
        format,
        logger,
        // The runner refuses after its own usage checks, so `--format json` with no file is reported first.
        missingUrlHint: "--prod needs --url or a project linked to production with `lunora link` (refusing to export from the implicit localhost worker)",
        out: argument[0] ?? options.out,
        prod: options.prod === true,
        tables: options.tables,
        token: options.token,
        ...resolveProductionTarget({ cwd, prod: options.prod === true, url: options.url }),
        yes: options.yes === true,
    }),
);

export { execute };
