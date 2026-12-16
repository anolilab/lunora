/**
 * `@lunora/config/cloudflare` — the wrangler layer.
 *
 * Everything here speaks `wrangler.jsonc`: validating it, reconciling inferred
 * bindings/crons/compatibility-date into it, resolving remote bindings, and the
 * `DeployDriver` that ties them together for `--target cloudflare`.
 *
 * Split out from the package root so `@lunora/config` itself stays
 * provider-neutral. The root keeps what any target needs — the `DeployDriver`
 * contract, the driver registry, project config and target resolution,
 * `.dev.vars` grammar, binding *inference* — while emission and validation,
 * which are wrangler-shaped by definition, live behind this subpath.
 * Plan 114 §5.3 (D6): a package carrying real provider code isolates it behind a
 * subpath rather than relocating wholesale.
 */

export { applyModify } from "../jsonc-edit";
export { reconcileWranglerBindings } from "./apply-bindings";
export type { AssertWranglerOptions } from "./assert-wrangler";
export { assertWranglerSatisfiesSchema } from "./assert-wrangler";
export type { AssetHeadersOptions, AssetHeadersResult } from "./asset-headers";
export { writeAssetHeaders } from "./asset-headers";
export type { BindingManifest, BindingRequirement, ManifestConfigShape } from "./binding-manifest";
export { BINDING_MANIFEST_VERSION, buildBindingManifest } from "./binding-manifest";
export type { CloudflareCliConfigFinding } from "./cloudflare-cli-config";
export { CLOUDFLARE_CLI_CONFIG_WARNING_ENV, detectCloudflareCliConfig, warnCloudflareCliConfigOnce } from "./cloudflare-cli-config";
export { default as CLOUDFLARE_DRIVER } from "./cloudflare-driver";
export { default as GLOBAL_FETCH_STRICTLY_PUBLIC_FLAG } from "./compatibility-flags";
export type { CloudflareCredentialProbe } from "./credentials";
export { hasCloudflareCredentials } from "./credentials";
export type { DevConfigKind } from "./dev-config";
export type { WithheldBinding } from "./dev-config";
export { describeWithheld, withheldBindings } from "./dev-config";
export type { ExternalSqlOptions } from "./external-sql";
export { externalSqlBindings, isLocalConnectionString, wranglerDefaultConfig } from "./external-sql";
export type { LocalHyperdrive } from "./local-hyperdrive";
export { bindingsNeedingDatabase, startLocalHyperdrive } from "./local-hyperdrive";
export type { Manifest } from "./lunora-manifest";
export { readManifest, recordManifestKey } from "./lunora-manifest";
export { HYPERDRIVE_PLACEHOLDER_ID } from "./placeholder-ids";
export type { AssetHeadersLogger, ProjectAssetHeadersInput, ProjectAssetHeadersOutcome } from "./project-asset-headers";
export { emitProjectAssetHeaders } from "./project-asset-headers";
export type { ExportGap, ReconcileBindingsResult } from "./reconcile-bindings";
export { collectExportGaps } from "./reconcile-bindings";
export type { ReconcileCompatibilityDateResult } from "./reconcile-compatibility-date";
export { reconcileWranglerCompatibilityDate } from "./reconcile-compatibility-date";
export type { ReconcileResult as ReconcileCronsResult } from "./reconcile-crons";
export { describePreservedCrons, reconcileWranglerCrons } from "./reconcile-crons";
export type { ReconcileProject } from "./reconcile-project";
export { pendingBindingChanges, reconcileBindingsSafely, reconcileStudioAssets, reconcileWranglerExtras } from "./reconcile-project";
export type { MaterializeDevOptions, MaterializeDevResult, RemoteBindingPlan, RemoteEnableInputs, RemotePlan, RemoteWranglerShape } from "./remote-bindings";
export {
    injectRemoteFlags,
    isRemoteEnvEnabled,
    materializeDevWranglerConfig,
    planRemoteBindings,
    REMOTE_ELIGIBLE_KEYS,
    resolveRemoteEnabled,
    toRemotePlan,
} from "./remote-bindings";
export type { ServiceDevConfigs } from "./service-dev-config";
export { materializeServiceDevConfigs } from "./service-dev-config";
export { isOwnedStudioAssets } from "./studio-assets";
export { default as CLOUDFLARE_TOOLCHAIN_VERSIONS } from "./toolchain-versions";
export { withTailConsumer } from "./validate-settings";
export type { WranglerCacheShape } from "./workers-cache";
export { isCacheEnabled, WORKERS_CACHE_MIN_DATE } from "./workers-cache";
export type { WranglerCodegenInputs } from "./wrangler-codegen-inputs";
export { wranglerCodegenInputs } from "./wrangler-codegen-inputs";
export type {
    ObservabilitySignalSampling,
    TailConsumer,
    WranglerConfig,
    WranglerContainerEntry,
    WranglerObservability,
    WranglerObservabilityLogs,
    WranglerObservabilityTraces,
    WranglerValidationReport,
    WranglerWorkflowEntry,
} from "./wrangler-config";
export { DEFAULT_OBSERVABILITY, resolveObservabilitySampling } from "./wrangler-config";
export type { WranglerEnvironmentMerge } from "./wrangler-environment";
export { mergeWranglerEnvironment } from "./wrangler-environment";
export type { ReadWranglerResult } from "./wrangler-path";
export { findWranglerFile, readWranglerJsonc, WRANGLER_FILES } from "./wrangler-path";
export type { WranglerProjectValidationOptions, WranglerProjectValidationResult } from "./wrangler-project";
export { UNEXPORTED_CLASS_MARKER, validateWranglerProject } from "./wrangler-project";
export { scanWranglerVariablesForSecrets } from "./wrangler-secret-variables";
export type { AlchemyOptions, AlchemyTranslation, WranglerConfigShape } from "./wrangler-to-alchemy";
export { wranglerToAlchemy } from "./wrangler-to-alchemy";
export { REQUIRED_COMPATIBILITY_DATE, REQUIRED_FLAG, validateWrangler, validateWranglerConfig } from "./wrangler-validator";
