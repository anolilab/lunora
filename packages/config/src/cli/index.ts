/**
 * `@lunora/config/cli` — the string, manifest, and package-manager helpers that
 * callers reach for on a hot path (the CLI's every invocation, the bundler
 * plugins' load). It does not import `@lunora/codegen` or `ts-morph`, so loading
 * it costs what the helpers cost, not the whole schema toolchain. The root
 * `@lunora/config` barrel re-exports the same names.
 */
export { AGENT_RULES_DIR, AGENT_RULES_HINT, claimAgentRulesHint, detectAgentRules, LUNORA_SKILL_NAMES } from "../agent-rules";
export { resolveLazyFunctions } from "../codegen-env";
export { readLiveDevServerState } from "../dev-server-state";
export {
    DEV_VARS_EXAMPLE_FILE,
    DEV_VARS_FILE,
    DEV_VARS_KEY_PATTERN,
    parseDevVariableEntries,
    removeDevVariableLine,
    upsertDevVariableLine,
} from "../dev-variables-format";
export { DEFAULT_DEPLOY_TARGET, deployTargetIds, isRunnableTarget, resolveDeployDriver, runnableTargetIds } from "../driver-registry";
export { LINKED_PROJECT_FILE, readLinkedProject, writeLinkedProject } from "../linked-project";
export { LUNORA_TAG, lunoraLine } from "../log-line";
export { default as LunoraReporter } from "../lunora-reporter";
export type { PackageManager, PackageManagerProbe } from "../package-manager";
export {
    addArgsFor,
    detectInstalledManagers,
    detectPackageManager,
    execArgsFor,
    installArgsFor,
    runScriptCommand,
    toolchainExecArgs,
} from "../package-manager";
export { mintableSecretKeysFor } from "../package-secrets-registry";
export { readProjectManifest } from "../project-manifest";
export { isInteractive } from "../prompt";
export { generateSecretValue, isPlaceholderValue, requiredSecrets, writeDevVariablesFileAtomically } from "../scaffold-dev-variables";
export type { StepBadgeName } from "../tui-theme";
export { ACCENT, BADGE_COLUMN_WIDTH, badgeLead, badgeWidth, LUNA_ART, LUNA_NAME, LUNA_SIGNOFF, padBadge, STEP_BADGE_NAMES } from "../tui-theme";
