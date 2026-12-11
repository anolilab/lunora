import type { CommandHandler } from "../../util/command";
import { defineHandler } from "../../util/command";
import { EXIT_CODE } from "../../util/exit-code";
import { resolveProductionWorkerUrl } from "../../util/resolve-target";
import type { ImportCommandData } from "../data-transfer/import";
import { runImportCommand } from "../data-transfer/import";
import { IMPORT_MODES, parseImportMode } from "../data-transfer/import-plan";
import type { ImportSourceName } from "../data-transfer/import-source";
import { IMPORT_SOURCE_NAMES } from "../data-transfer/import-source";
import type { ImportOptions } from "./index";

/**
 * `lunora import <path>` handler. The positional is either an NDJSON file or a
 * `npx convex export --path <dir>` directory; {@link runImportCommand} detects
 * which and bulk-inserts either way.
 */
const execute: CommandHandler<ImportOptions> = defineHandler<ImportOptions, ImportCommandData>(({ argument, cwd, format, logger, options }) => {
    const file = argument[0];

    if (!file) {
        const error = "import requires a path. Usage: lunora import <file.ndjson | convex-export-dir> [--table <name>]";

        logger.error(error);

        return { code: EXIT_CODE.USAGE, error };
    }

    if (options.from !== undefined && !IMPORT_SOURCE_NAMES.includes(options.from as ImportSourceName)) {
        const error = `--from ${options.from} is not a known source. Expected one of: ${IMPORT_SOURCE_NAMES.join(", ")}.`;

        logger.error(error);

        return { code: EXIT_CODE.USAGE, error };
    }

    const mode = parseImportMode(options.mode, "append");

    if (mode === undefined) {
        const error = `--mode ${String(options.mode)} is not a known mode. Expected one of: ${IMPORT_MODES.join(", ")}.`;

        logger.error(error);

        return { code: EXIT_CODE.USAGE, error };
    }

    const url = resolveProductionWorkerUrl({ cwd, prod: options.prod === true, url: options.url });

    // A scan reads the dump and writes a local mapping, so it needs no Worker.
    if (options.prod === true && url === undefined && options.scan !== true) {
        const error = "--prod needs --url or a project linked to production with `lunora link` (refusing to import to the implicit localhost worker)";

        logger.error(error);

        return { code: EXIT_CODE.USAGE, error };
    }

    return runImportCommand({
        batchSize: options.batchSize,
        cwd,
        dryRun: options.dryRun === true,
        file,
        format,
        from: options.from as ImportSourceName | undefined,
        logger,
        mode,
        prod: options.prod === true,
        scan: options.scan === true,
        storageDir: options.storageDir,
        table: options.table,
        token: options.token,
        url,
        verify: options.verify === true,
        withStorage: options.withStorage === true,
        yes: options.yes === true,
    });
});

export { execute };
