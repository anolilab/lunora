/**
 * What runs after the host CLI shipped: the records of what is now live (the link,
 * the architecture and schema baselines), Vectorize metadata indexes, the health
 * check, and `--migrate`.
 */
import { discoverMigrations } from "@lunora/codegen";
import { discoverSchemaInfo, resolveSchemaDirectory } from "@lunora/config";
import { findWranglerFile } from "@lunora/config/cloudflare";
import { join } from "@visulima/path";
import { Project } from "ts-morph";

import autoLinkFromDeploy from "../../util/auto-link";
import type { DeployedOrigin } from "../../util/deployed-origin";
import { parseHostUrl, parseWorkersDevelopmentUrl, resolveDeployedOrigin } from "../../util/deployed-origin";
import { detectPackageManager, execArgsFor } from "../../util/detect-package-manager";
import { EXIT_CODE, exitCodeForError } from "../../util/exit-code";
import type { SpawnDescriptor } from "../../util/spawn";
import { defaultSpawner } from "../../util/spawn";
import type { VectorMetadataIndex } from "../../util/vectorize-metadata";
import { ensureVectorMetadataIndexes, metadataTypeFor } from "../../util/vectorize-metadata";
import readWranglerName from "../../util/wrangler-name";
import type { MigrateDataCommandOptions } from "../migrate/handler";
import { runMigrateDataCommand } from "../migrate/handler";
import { runMigrateSqlCommand } from "../migrate/sql";
import { logUncheckedPrerequisites } from "./account-preflight";
import { runHealthCheck } from "./health-check";
import { deployedConfig } from "./hyperdrive";
import type { DeployCommandOptions, DeployCommandResult, DeployedIdentity } from "./types";

/**
 * The generated SQL files (`lunora/migrations/*.sql`), applied against the now-live worker before any data migration.
 * A data migration can read a table a generated file creates, so the files go first. The worker records each file, so
 * a file that already ran is a no-op.
 */
const runPostDeploySqlMigrations = async (options: DeployCommandOptions, cwd: string): Promise<number> => {
    const result = await runMigrateSqlCommand({
        cwd,
        fetchImpl: options.fetchImpl,
        logger: options.logger,
        allowDestructive: options.migrateAllowDestructive === true,
        // `--migrate-yes` already accepted a linked URL in the deploy preflight, which named its host.
        linked: false,
        // Same production gate as the data migrations below: `--migrate-url` is set, and `--migrate-yes` confirms it.
        prod: true,
        token: options.migrateToken,
        url: options.migrateUrl,
        yes: options.migrateYes === true,
    });

    if (result.code !== 0) {
        options.logger.error("--migrate: the SQL migration files failed — see output above");
    }

    return result.code;
};

/**
 * Runs the generated SQL files first (`runPostDeploySqlMigrations`), then discovers migration ids from
 * `lunora/migrations.ts` and runs them in declared order against the now-live worker. The worker's `MigrationRunner` is
 * idempotent — running `up` on an already-applied migration is a no-op —
 * so iterating every declared id is safe even when some were previously applied.
 *
 * We do not attempt to parse the `status` RPC response to filter "pending"
 * ids, because the status response is shard-aggregated (each shard reports its
 * own applied set) and there is no guaranteed single boolean per migration id.
 * Running `up` unconditionally and relying on worker idempotency is simpler,
 * auditable, and safe.
 */
const runPostDeployMigrations = async (options: DeployCommandOptions, cwd: string): Promise<{ code: number; error?: string }> => {
    const sqlCode = await runPostDeploySqlMigrations(options, cwd);

    if (sqlCode !== 0) {
        return { code: sqlCode };
    }

    const project = new Project({ skipAddingFilesFromTsConfig: true });
    const schemaDirectory = resolveSchemaDirectory(cwd);
    let migrations: ReadonlyArray<{ id: string; table: string }>;

    try {
        migrations = discoverMigrations(project, join(cwd, schemaDirectory));
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);

        // The worker is already live: failing here is what keeps a pipeline from reading new code on
        // unmigrated data as a successful deploy-and-migrate.
        const reason = `--migrate: could not discover migrations (${message}); no data migration was run`;

        options.logger.error(reason);

        // Carried in the result as well as logged, so `--format json` reports why it failed.
        return { code: exitCodeForError(error), error: reason };
    }

    if (migrations.length === 0) {
        options.logger.info(`--migrate: no data migrations declared in ${schemaDirectory}/`);

        return { code: 0 };
    }

    options.logger.info(`--migrate: running ${String(migrations.length)} migration(s) against deployed worker`);

    for (const migration of migrations) {
        options.logger.info(`--migrate: up "${migration.id}" (table "${migration.table}")`);

        const migrateOptions: MigrateDataCommandOptions = {
            cwd,
            fetchImpl: options.fetchImpl,
            id: migration.id,
            // As for the SQL files above: a linked URL was accepted by `--migrate-yes` in the preflight.
            linked: false,
            logger: options.logger,
            // A `--migrate-url` is always set by this point (guarded above), so this
            // is a production migration — gate it behind the operator's explicit
            // `--migrate-yes`/`--yes` rather than auto-confirming.
            prod: true,
            subcommand: "up",
            token: options.migrateToken,
            url: options.migrateUrl,
            yes: options.migrateYes === true,
        };

        // eslint-disable-next-line no-await-in-loop -- sequential: each migration must finish before the next
        const migrateResult = await runMigrateDataCommand(migrateOptions);

        if (migrateResult.code !== 0) {
            options.logger.error(`--migrate: migration "${migration.id}" failed — see output above`);

            return { code: migrateResult.code };
        }

        options.logger.success(`--migrate: "${migration.id}" applied`);
    }

    return { code: 0 };
};

/**
 * Create the Vectorize metadata indexes the schema's `.vectorize({ metadata })`
 * declarations imply.
 *
 * Cloudflare will not filter on a metadata property that has no index, and it
 * says so by returning nothing rather than by failing — so a schema that
 * declares filterable metadata needs these provisioned or its filters quietly
 * match zero vectors. Idempotent, and non-fatal: the worker is already live, so
 * a failure here is reported with the command to run, not a failed deploy.
 */
const provisionVectorMetadataIndexes = async (options: DeployCommandOptions, cwd: string): Promise<void> => {
    const { info } = discoverSchemaInfo(cwd, resolveSchemaDirectory(cwd), options.discoveryCache);
    const declared = info?.vectorMetadata ?? [];

    if (declared.length === 0) {
        return;
    }

    const entries: VectorMetadataIndex[] = [];

    for (const declaration of declared) {
        const type = metadataTypeFor(declaration.kind);

        if (type === undefined) {
            options.logger.warn(
                `vector index "${declaration.index}" declares metadata "${declaration.property}", whose column type cannot be filtered on in Vectorize — it is stored with each vector but no filter will match it.`,
            );

            continue;
        }

        entries.push({ index: declaration.index, property: declaration.property, type });
    }

    if (entries.length === 0) {
        return;
    }

    const results = await ensureVectorMetadataIndexes({
        cwd,
        entries,
        exec: execArgsFor(detectPackageManager(cwd), "wrangler", []),
        logger: options.logger,
        spawner: options.spawner ?? defaultSpawner,
    });
    const provisioned = results.filter((result) => result.status !== "failed").length;

    if (provisioned > 0) {
        options.logger.success(`vectorize metadata indexes ready: ${String(provisioned)}/${String(entries.length)}`);
    }
};

/** Where the deploy published to. Only a Cloudflare deploy to the configured account is described by the config's routes. */
const publishedOrigin = (options: DeployCommandOptions, cwd: string, target: string, stdout: string | undefined): DeployedOrigin | undefined => {
    if (target === "cloudflare" && options.temporary !== true) {
        const source = findWranglerFile(cwd);

        return resolveDeployedOrigin({ ...(source === undefined ? { environment: undefined, path: undefined } : deployedConfig(source, options.env)), stdout });
    }

    // A `--temporary` account has none of the config's domains: there the configured one is production.
    const url = target === "cloudflare" ? parseWorkersDevelopmentUrl(stdout) : parseHostUrl(stdout);

    return url === undefined ? undefined : { customDomain: false, url };
};

interface CompleteDeployInputs {
    cwd: string;
    descriptor: SpawnDescriptor;
    mintedSecretsFile: string | undefined;
    options: DeployCommandOptions;
    reblessSchemaBaseline?: () => void;
    /** Records this deploy's architecture manifest as the next diff's baseline. */
    recordArchitecture?: () => void;
    /** The wrangler configs of the services this run deploys with the app. */
    servicePaths: ReadonlyArray<string>;
    /** Wrangler's captured stdout, or `undefined` when this run didn't capture it. */
    stdout: string | undefined;
    target: string;
    validation: DeployCommandResult["validation"];
}

/**
 * Everything that happens once `wrangler` has exited 0. What records the deploy
 * runs before the health check: the version is live whatever the probe says, and
 * a probe that fails on timing must not leave the records describing the old one.
 */
const completeDeploy = async ({
    cwd,
    descriptor,
    mintedSecretsFile,
    options,
    reblessSchemaBaseline,
    recordArchitecture,
    servicePaths,
    stdout,
    target,
    validation,
}: CompleteDeployInputs): Promise<DeployCommandResult> => {
    const dryRun = options.dryRun === true;
    // A dry run published nothing, so it has no origin.
    const origin = dryRun ? undefined : publishedOrigin(options, cwd, target, stdout);
    const deployment: DeployedIdentity = {
        deployedAt: new Date().toISOString(),
        dryRun,
        env: options.env,
        url: origin?.url,
        workerName: readWranglerName(cwd),
    };

    if (dryRun) {
        if (options.healthCheck === true) {
            options.logger.warn("--health-check skipped: a dry run publishes nothing");
        }

        logUncheckedPrerequisites(options, cwd, target, servicePaths);

        return { code: 0, deployment, descriptor, mintedSecretsFile, validation };
    }

    // Zero-effort linking: record the deployed URL, warn instead of clobbering
    // when an existing link disagrees. Skipped for `--temporary`: that account
    // is deleted in ~60 minutes, so its URL must never become the checkout's
    // recorded target — nor its architecture the next diff's baseline.
    // A preview is not the checkout's deployment either: its URL and architecture
    // belong to a throwaway copy.
    if (options.temporary !== true && options.isolatedPreview !== true) {
        recordArchitecture?.();
        autoLinkFromDeploy({ cwd, env: options.env, logger: options.logger, url: deployment.url });
    }

    // The indexes are named in the schema, not per Worker, so a preview would change production's, and a
    // `--temporary` deploy would change the configured account's, which its Worker is not in.
    // Before migrations: a data migration may write rows whose vectors are filtered on immediately afterwards.
    if (options.temporary !== true && options.isolatedPreview !== true) {
        await provisionVectorMetadataIndexes(options, cwd);
    }

    // The committed baseline describes what production runs; a preview shipping a
    // branch's schema must not advance it.
    const rebless = options.isolatedPreview === true ? undefined : reblessSchemaBaseline;

    // With `--migrate` the baseline waits for the migrations, also when a failed probe kept them from running.
    // The baseline records the migration ids and the gate treats an id in it as done, so advancing it here
    // would hide a data migration that never ran.
    if (options.migrate !== true) {
        rebless?.();
    }

    // Prove the new version answers BEFORE running migrations against it — a
    // worker that can't serve is not one to migrate.
    const healthCheck = await runHealthCheck(options, cwd, origin);
    const result = { deployment, descriptor, healthCheck, mintedSecretsFile, validation };

    if (healthCheck?.error !== undefined) {
        return { ...result, code: EXIT_CODE.UNAVAILABLE };
    }

    if (options.migrate !== true) {
        return { ...result, code: 0 };
    }

    const { code, error } = await runPostDeployMigrations(options, cwd);

    if (code === 0) {
        rebless?.();
    }

    return { ...result, code, ...(error === undefined ? {} : { error }) };
};

export default completeDeploy;
