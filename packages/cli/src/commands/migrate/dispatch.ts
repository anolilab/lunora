/**
 * `lunora migrate <subcommand>` — the cerebro adapter and the subcommand
 * shells it routes to.
 *
 * Split from `./handler`, which holds the migration operations themselves and is
 * the library entry point (`runMigrateGenerateCommand` is re-exported from the
 * package root). The dependency runs one way — dispatch reads handler — so the
 * file that grows a subcommand is not the file an embedder imports.
 */
import type { CommandHandler } from "../../util/command";
import { defineHandler } from "../../util/command";
import { EXIT_CODE } from "../../util/exit-code";
import type { Logger } from "../../util/logger";
import type { CommandResult } from "../../util/output-format";
import { resolveProductionWorkerUrl } from "../../util/resolve-target";
import type { MigrateBackendDirection } from "./handler";
import { runMigrateBackendCommand, runMigrateCreateCommand, runMigrateDataCommand, runMigrateGenerateCommand } from "./handler";
import type { MigrateOptions } from "./index";
import type { MigrateSqlFilePlan } from "./sql";
import { runMigrateSqlCommand } from "./sql";

/**
 * The `--format json` payload, discriminated by `subcommand`: the verbs
 * answer different questions. There is no `ok` — the envelope's `code` is
 * the verdict.
 */
type MigrateCommandData =
    | { bytes: number; exported: number; imported: number; replaced: number; subcommand: MigrateBackendDirection }
    | { empty: boolean; migrationFile?: string; subcommand: "generate" }
    | { file?: string; name: string; subcommand: "create" }
    | { files: MigrateSqlFilePlan[]; subcommand: "apply" | "status-sql" }
    | { id: string; result: unknown; subcommand: "down" | "status" | "up" };

/** What every `migrate` subcommand shell below needs: the parsed invocation. */
interface MigrateDispatchContext {
    argument: string[];
    cwd: string;
    /** Already routed for the format — stderr in json mode. */
    logger: Logger;
    options: MigrateOptions;
}

/** `migrate generate`: diff the schema and emit a SQL migration. */
const dispatchGenerate = (context: MigrateDispatchContext): CommandResult<MigrateCommandData> => {
    const { argument, cwd, logger, options } = context;
    const result = runMigrateGenerateCommand({ cwd, logger, name: argument[1] ?? options.name });

    return {
        code: result.code,
        // `migrationFile` is omitted when nothing was written (an empty diff, or a failure).
        data: { empty: result.empty, migrationFile: result.migrationFile === "" ? undefined : result.migrationFile, subcommand: "generate" },
        ...(result.error === undefined ? {} : { error: result.error }),
    };
};

/** `migrate d1-to-hyperdrive | hyperdrive-to-d1`: copy `.global()` data between two deployments. */
const dispatchBackend = async (context: MigrateDispatchContext, direction: MigrateBackendDirection): Promise<CommandResult<MigrateCommandData>> => {
    const { cwd, logger, options } = context;
    const result = await runMigrateBackendCommand({
        batchSize: options.batchSize,
        cwd,
        direction,
        fromToken: options.fromToken ?? options.token,
        fromUrl: options.fromUrl ?? options.url,
        logger,
        out: options.out,
        prod: options.prod === true,
        replace: options.replace === true,
        tables: options.tables,
        toToken: options.toToken ?? options.token,
        toUrl: options.toUrl ?? options.url,
        yes: options.yes === true,
    });

    return {
        code: result.code,
        data: { bytes: result.bytes, exported: result.exported, imported: result.imported, replaced: result.replaced, subcommand: direction },
        ...(result.error === undefined ? {} : { error: result.error }),
    };
};

/** `migrate create`: scaffold a data migration. */
const dispatchCreate = async (context: MigrateDispatchContext): Promise<CommandResult<MigrateCommandData>> => {
    const { argument, cwd, logger, options } = context;
    const name = argument[1] ?? options.name;

    if (!name) {
        const message = "migrate create requires a name. Usage: lunora migrate create <name> [--table <table>]";

        logger.error(message);

        return { code: EXIT_CODE.USAGE, error: message };
    }

    const result = await runMigrateCreateCommand({ cwd, logger, name, table: options.table });

    return { code: result.code, data: { file: result.file === "" ? undefined : result.file, name, subcommand: "create" } };
};

/** `migrate apply` runs the generated SQL files; `migrate status --sql` reports them without running anything. */
const dispatchSql = async (
    context: MigrateDispatchContext,
    mode: { baseline: boolean; baselineThrough?: string; dryRun: boolean; subcommand: "apply" | "status-sql" },
): Promise<CommandResult<MigrateCommandData>> => {
    const { cwd, logger, options } = context;
    const result = await runMigrateSqlCommand({
        allowDestructive: options.allowDestructive === true,
        baseline: mode.baseline,
        baselineThrough: mode.baselineThrough,
        cwd,
        dryRun: mode.dryRun,
        logger,
        prod: options.prod === true,
        token: options.token,
        url: resolveProductionWorkerUrl({ cwd, prod: options.prod === true, url: options.url }),
        yes: options.yes === true,
    });

    return {
        code: result.code,
        data: { files: result.files, subcommand: mode.subcommand },
        ...(result.error === undefined ? {} : { error: result.error }),
    };
};

/** `migrate up|down|status`: drive the cross-shard data-migration orchestrator. */
const dispatchData = async (context: MigrateDispatchContext, subcommand: "down" | "status" | "up"): Promise<CommandResult<MigrateCommandData>> => {
    const { argument, cwd, logger, options } = context;
    const id = argument[1] ?? options.name;

    if (!id) {
        const message = `migrate ${subcommand} requires a migration id. Usage: lunora migrate ${subcommand} <id>`;

        logger.error(message);

        return { code: EXIT_CODE.USAGE, error: message };
    }

    const result = await runMigrateDataCommand({
        batchSize: options.batchSize,
        cwd,
        dryRun: options.dryRun === true,
        id,
        logger,
        maxBatches: options.steps,
        prod: options.prod === true,
        subcommand,
        token: options.token,
        url: resolveProductionWorkerUrl({ cwd, prod: options.prod === true, url: options.url }),
        yes: options.yes === true,
    });

    // The orchestrator's own per-shard roll-up is the document.
    return { code: result.code, data: { id, result: result.body, subcommand } };
};

/**
 * `lunora migrate <subcommand>` handler (lazy-loaded via the command's `loader`).
 *
 * The document is assembled here rather than inside each `run*` function: the
 * subcommands are different operations sharing one command name, and each
 * already returns the structured result its payload is built from.
 */
const execute: CommandHandler<MigrateOptions> = defineHandler<MigrateOptions, MigrateCommandData>(async ({ argument, cwd, logger, options }) => {
    const sub = argument[0];
    const context: MigrateDispatchContext = { argument, cwd, logger, options };

    switch (sub) {
        case "apply": {
            return await dispatchSql(context, {
                baseline: options.baseline === true,
                baselineThrough: options.baselineThrough,
                dryRun: options.dryRun === true,
                subcommand: "apply",
            });
        }
        case "create": {
            return await dispatchCreate(context);
        }
        case "d1-to-hyperdrive":
        case "hyperdrive-to-d1": {
            return await dispatchBackend(context, sub);
        }
        case "down":
        case "up": {
            return await dispatchData(context, sub);
        }
        case "generate": {
            return dispatchGenerate(context);
        }
        case "status": {
            return options.sql === true
                ? await dispatchSql(context, { baseline: false, dryRun: true, subcommand: "status-sql" })
                : await dispatchData(context, sub);
        }
        default: {
            const message = `unknown migrate subcommand: "${sub ?? ""}" — expected generate | apply | create | up | down | status | d1-to-hyperdrive | hyperdrive-to-d1`;

            context.logger.error(message);

            // Same class as an unknown top-level command, which `cli.ts` already
            // exits USAGE for. A misspelled subcommand is a wrong invocation, not
            // a failed run.
            return { code: EXIT_CODE.USAGE, error: message };
        }
    }
});

export { execute };
export type { MigrateCommandData };
