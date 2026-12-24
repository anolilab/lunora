/** The options `lunora deploy` takes and the result it reports — shared by `build`, `prepare` and the package API. */
import type { CelldToolchainProbe, CelldToolchainProbeOptions, DevProcessSpawner, DiscoveryCache } from "@lunora/config";

import type { ApiSpec } from "../../util/api-spec";
import type { DockerProbe } from "../../util/docker";
import type { HealthFetch } from "../../util/health-probe";
import type { Logger } from "../../util/logger";
import type { OutputFormat } from "../../util/output-format";
import type { SpawnDescriptor, Spawner } from "../../util/spawn";
import type { ListRemoteSecretsInputs, ListRemoteSecretsResult } from "../../util/wrangler-secrets";
import type { StreamingFetchLike } from "../data-transfer/shared";
import type { PreDeployCommand } from "./checks";

interface DeployCommandOptions {
    /** Deploy even though the app enables the open-shard option (the `open_shard_access` gate). */
    allowOpenShards?: boolean;

    /** Override the schema-drift gate — deploy even with breaking drift and no new migration. */
    allowSchemaDrift?: boolean;

    /** Which API spec(s) codegen emits. Defaults to codegen's `"openapi"` when omitted. */
    apiSpec?: ApiSpec;

    /** The Vite metafile path this run's client build keeps for `lunora build`'s copy; unset, the build's metafile is discarded. */
    bundleMetaPath?: string;

    /** The celld toolchain check a celld deploy runs before codegen; injected in tests. Defaults to `probeCelldToolchain`. */
    celldToolchain?: (options: CelldToolchainProbeOptions) => Promise<CelldToolchainProbe>;

    /**
     * The `--env` this run's client build was given as `CLOUDFLARE_ENV`. Set only when a client build ran, so the generated config
     * it wrote is for that environment; without it the environment's Hyperdrive id is not written into that config.
     */
    clientBuildEnvironment?: string;

    /**
     * Set when the caller's stdout must stay a single JSON document but `format` is
     * not `"json"`. `lunora build` sets it, since it hands deploy `format: undefined`.
     */
    clientBuildOutputJson?: boolean;

    /** Set when this run's client build ran, so the spec it recorded is the one to emit. */
    clientBuildRan?: boolean;

    /**
     * Set when this run's client build wrote the generated config wrangler deploys: the redirect is cleared before the build, so a
     * redirect present afterwards is its. Unlike `clientBuildEnvironment`, which is `undefined` for both the default environment and no
     * build. A generated config that records no environment is then taken to be this run's; one that records an environment is judged
     * by that record alone.
     */
    clientBuilt?: boolean;

    /**
     * The command the operator actually ran. `build` delegates here with
     * `dryRun: true`; without this the gate names the wrong command in its
     * blocked message and offers flags the real caller does not accept.
     */
    commandName?: PreDeployCommand;

    cwd?: string;

    /** Docker-availability probe injected in tests. Defaults to a real `docker info` check. */
    /** Memoises project discovery for this invocation; `executeDeploy` creates one, and codegen clears it. */
    discoveryCache?: DiscoveryCache;

    dockerAvailable?: DockerProbe;

    /**
     * Validate, bundle, and run all pre-deploy gates without publishing
     * (`wrangler deploy --dry-run`). Post-deploy steps (data migrations, schema
     * baseline re-bless) are skipped since nothing shipped.
     */
    dryRun?: boolean;

    /**
     * Write the binding manifest (`build --emit-bindings`) to this path once the
     * bundle exists. Owned here rather than by the caller because it is the last
     * artifact that has to read the PROVISIONED `wrangler.jsonc`, and the dry-run
     * rollback below closes that window as soon as this function returns.
     * Relative paths resolve against the project root.
     */
    emitBindings?: string;
    env?: string;

    /** Fetch implementation injected in tests for `--migrate` RPC calls and the drift gate's stored-row read. */
    fetchImpl?: StreamingFetchLike;

    /** Output format: `pretty` (default) or `json`. */
    format?: OutputFormat;

    /**
     * `false` (`--no-framework-build`) skips the vite/rsbuild client build that
     * runs before wrangler when wrangler reads its output. `--prebuilt` skips it
     * too: that artifact was built earlier.
     */
    frameworkBuild?: boolean;

    /**
     * After a successful live deploy, probe the new version's health route
     * (`/_lunora/health/ready`, falling back to `/_lunora/health`) and fail the
     * command when it never answers. Opt-in, not default-on: a worker whose
     * health route is admin-gated or unreachable from CI must still be
     * deployable, and a default network step would turn a successful deploy
     * into a red build for an unrelated reason.
     */
    healthCheck?: boolean;

    /**
     * `--health-check-timeout`: the ceiling on the whole health check, in seconds. Defaults to 10, or 120 when the deploy's
     * origin is a custom domain, since a new one has no DNS record or certificate yet.
     */
    healthCheckTimeout?: number;
    /** Injectable fetch for `--health-check`; defaults to the global `fetch`. */
    healthFetch?: HealthFetch;
    /** Injectable inter-attempt delay for `--health-check`; injected in tests to skip the real wait. */
    healthSleep?: (ms: number) => Promise<void>;

    /**
     * `--image <name>`: with `--target node`, also `docker build` the written container context under this tag when a Docker engine
     * answers. Nothing is pushed.
     */
    image?: string;
    /** Set to `false` to disable interactive spinners (test injection). */
    interactive?: boolean;

    /**
     * Set by `lunora preview deploy`: this run ships an isolated preview copy under its own `--env`. It leaves
     * production's records alone (the project link, the schema baseline, the architecture baseline) and skips the
     * missing-secret gate, because the preview passes its own secrets in {@link DeployCommandOptions.secretsFile}.
     */
    isolatedPreview?: boolean;
    /** Opt into per-module lazy function imports. */
    lazyFunctions?: boolean;

    logger: Logger;

    /**
     * When true, after a successful `wrangler deploy`, discover and run all
     * pending data migrations via the worker's `/_lunora/migrate` admin RPC.
     * The worker must be live (exit 0) before migrations are attempted.
     *
     * Implementation note: the status RPC returns the full shard-level
     * migration state, but there is no single authoritative "list of pending
     * migration ids" that can be read client-side before running the worker.
     * Instead, `--migrate` runs `migrate status` followed by `migrate up` for
     * each migration id discovered locally via `discoverMigrations`.  The
     * worker's `MigrationRunner` is idempotent — running `up` on an already-
     * applied migration is a no-op — so this approach is safe.
     */
    migrate?: boolean;

    /**
     * Confirm a committed SQL file that drops, renames, truncates or replaces data. Separate from `migrateYes`, so a
     * production confirmation never confirms a DROP by itself.
     */
    migrateAllowDestructive?: boolean;

    /** Admin bearer token for `--migrate` (falls back to `LUNORA_ADMIN_TOKEN`). */
    migrateToken?: string;

    /**
     * Worker URL for `--migrate`. REQUIRED when `--migrate` is set — the deploy
     * handler never captures the URL `wrangler deploy` published to, so there is
     * no safe default; omitting it would silently target `http://localhost:8787`
     * (the dev worker), applying the migration to local state instead of prod.
     */
    migrateUrl?: string;

    /**
     * `migrateUrl` was read from `.lunora/project.json`, not given as `--migrate-url`. A checkout can carry that file, so
     * its host is named, and the admin token goes there only once `--migrate-yes` accepts it.
     */
    migrateUrlLinked?: boolean;

    /**
     * Confirm a production data migration triggered via `--migrate` (the
     * `migrate up --prod` confirmation the standalone command requires). Without
     * it a `--migrate --migrate-url <prod>` deploy refuses to run the migration.
     */
    migrateYes?: boolean;

    /** Set once the open-shard gate has run for this deploy, so the pipeline does not run it again. */
    openShardGatePassed?: boolean;

    /**
     * Emit the bundled worker to this directory via `wrangler deploy --outdir`
     * (paired with `dryRun` by `lunora build`). Also writes esbuild metadata to
     * `<outDir>/bundle-meta.json`. When unset, no artifact is written.
     */
    outDir?: string;

    /** Also write the upload form (`wrangler deploy --outfile`) here; `lunora build` profiles its startup. */
    outFile?: string;
    /** Refused on every target (see `PREVIEW_REFUSAL` in the handler); kept as an option so the refusal can say why. */
    preview?: boolean;
    /** Railpack-availability probe injected in tests. Defaults to a real `railpack --version` + `BUILDKIT_HOST` check. */
    railpackAvailable?: DockerProbe;
    /** Confirm prompt for the missing-secret offer; injected in tests. Defaults to the TTY prompt. */
    secretConfirm?: (message: string) => Promise<boolean>;
    /** Remote-secret lister for the missing-secret offer; injected in tests. Defaults to `wrangler secret list`. */
    secretLister?: (inputs: ListRemoteSecretsInputs) => Promise<ListRemoteSecretsResult>;
    /** A JSON file of secrets uploaded with the deployment (`wrangler deploy --secrets-file`). */
    secretsFile?: string;
    skipCodegen?: boolean;
    /** Deploy only the app, leaving the `lunora.config` services it binds as they are (`--skip-services`). */
    skipServices?: boolean;

    /**
     * Starts the smoke check's `wrangler dev`. Unset, the check launches a real server; a caller that must
     * not start one (a test, or an embedding that stubs subprocesses) passes its own launcher.
     */
    smokeLauncher?: DevProcessSpawner;

    /**
     * Evaluate every module the Worker loads on demand in workerd before shipping (lazy function
     * modules, and in any build the auth module and spec documents the generated app loads with
     * `import()`), so a module that throws on load fails the deploy instead of its first request.
     * Nothing to check when there is none; `false` (`--no-smoke-load`) skips it. Default on.
     */
    smokeLoad?: boolean;
    spawner?: Spawner;

    /**
     * Fail the deploy when codegen reports an ERROR-level advisory. Same
     * option `lunora codegen` exposes as `--no-strict-advisories`; defaults to
     * CI detection (on in CI, off locally) so a legitimately-partial target
     * can still be shipped interactively. Does NOT gate platform diagnostics
     * (`platform_unsupported_feature` / `platform_unknown_target`), which
     * always block — those mean the emitted `ctx.*` surface does not match
     * what the target can serve, not merely a style nit.
     */
    strictAdvisories?: boolean;

    /**
     * Deploy target. Falls back to `"target"` in `lunora.config.*`, then
     * `"cloudflare"`, which selects the wrangler
     * toolchain — i.e. today's behavior for every project. An unregistered name
     * throws rather than falling back, so a typo can never ship the app to the
     * wrong provider.
     */
    target?: string;

    /**
     * Deploy to a temporary Cloudflare account (`wrangler deploy --temporary`).
     * For unauthenticated use only: wrangler provisions a short-lived account +
     * token, deploys, and prints a claim URL; the deployment stays live ~60
     * minutes before the unclaimed account is deleted. Wrangler itself errors
     * if credentials are already present (OAuth / `CLOUDFLARE_API_TOKEN` /
     * global API key), so we pass the flag straight through without guarding.
     */
    temporary?: boolean;
}

/**
 * What this run put where — the identity of the thing that was just deployed.
 *
 * Present on every run that reached (and completed) the wrangler invocation,
 * including `--dry-run`, so a consumer can tell "nothing went
 * live" from "went live" without inferring it from a missing `url`. A dry run
 * publishes nothing and therefore never carries a `url`.
 *
 * No `versionId`: the pinned wrangler (see the `wrangler` catalog entry in
 * `pnpm-workspace.yaml`) has no structured deploy output
 * and no flag that returns the version id — it only prints it in prose, and
 * scraping a second value out of prose is exactly what this shouldn't do. The
 * id is available from `lunora cloudflare deployments list` after the fact.
 */
interface DeployedIdentity {
    /** ISO-8601 stamp taken when the wrangler invocation returned. */
    deployedAt: string;
    /** True when `--dry-run` validated + bundled without publishing. */
    dryRun: boolean;
    /** The Cloudflare environment this run targeted, when `--env` named one. */
    env?: string;

    /**
     * Where the Worker answers: the custom domain or whole-host route the deployed scope configures, else the workers.dev URL wrangler
     * printed. Absent on a dry run, or when there is neither.
     */
    url?: string;
    /** The Worker name from the project's wrangler config. */
    workerName?: string;
}

/**
 * The `--format json` payload: where the thing went, and every verdict the
 * pre-deploy pipeline reached on the way. `code` and `error` are the envelope's.
 */
/** What `lunora deploy --target node` wrote, and the image it built when `--image` was given and Docker answered. */
interface NodeContainerOutput {
    directory: string;
    files: ReadonlyArray<string>;
    image?: string;
}

interface DeployCommandData {
    container?: NodeContainerOutput;
    deployment?: DeployedIdentity;
    healthCheck?: { error?: string; ok: boolean; url: string };
    mintedSecretsFile?: string;
    schemaDrift?: { blocked: boolean; reason: string };
    validation: {
        problems: ReadonlyArray<string>;
        wranglerPath: string | undefined;
    };
}

interface DeployCommandResult {
    code: number;
    container?: NodeContainerOutput;
    /** What was deployed and where — set once the wrangler invocation completed. */
    deployment?: DeployedIdentity;
    descriptor: SpawnDescriptor | undefined;
    /** Set when the run aborted before reaching the wrangler invocation, or when `emitBindings` was asked for and the manifest could not be written. */
    error?: string;

    /**
     * The `--health-check` probe's verdict, when the flag was set and the probe
     * ran. A red probe fails the command (`code` is non-zero) — but the deploy
     * itself still succeeded, which is why the reason is reported separately
     * from `error`.
     */
    healthCheck?: { error?: string; ok: boolean; url: string };

    /** Whether the target a successful deploy shipped to has a log tail for `lunora logs`. */
    logsAvailable?: boolean;

    /**
     * The `.dev.vars`-shaped filename (never a full path, never a value) a
     * secret minted during this run was recorded into, when the missing-
     * secret gate minted one — `.dev.vars` for the default environment, or a
     * `.dev.vars.<env>` sibling for an explicit `--env`. `undefined` when
     * nothing was minted this run.
     */
    mintedSecretsFile?: string;
    /** The schema-drift gate verdict, when it ran (skipped on `--skip-codegen`). */
    schemaDrift?: { blocked: boolean; reason: string };
    validation: {
        problems: ReadonlyArray<string>;
        wranglerPath: string | undefined;
    };
}

export type { DeployCommandData, DeployCommandOptions, DeployCommandResult, DeployedIdentity, NodeContainerOutput };
