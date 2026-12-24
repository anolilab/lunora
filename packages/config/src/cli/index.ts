/**
 * `@lunora/config/cli` — the string, manifest, and package-manager helpers that
 * callers reach for on a hot path (the CLI's every invocation, the bundler
 * plugins' load). It does not import `@lunora/codegen` or `ts-morph`, so loading
 * it costs what the helpers cost, not the whole schema toolchain. The root
 * `@lunora/config` barrel re-exports the same names.
 */
export { AGENT_RULES_DIR, AGENT_RULES_HINT, claimAgentRulesHint, detectAgentRules, LUNORA_SKILL_NAMES } from "../agent-rules";
export { DEFAULT_BUNDLE_META_PATH, resolveLazyFunctions } from "../codegen-env";
export {
    clearDevServerState,
    DEV_LOG_FILE,
    DEV_STATE_DIR,
    devServerPhase,
    isDevServerReady,
    isRecordedProcessCurrent,
    processStartedAt,
    readDevServerState,
    readLiveDevServerState,
    updateDevServerState,
} from "../dev-server-state";
export {
    DEV_VARS_EXAMPLE_FILE,
    DEV_VARS_FILE,
    DEV_VARS_KEY_PATTERN,
    parseDevVariableEntries,
    readDevVariablesRecord,
    removeDevVariableLine,
    upsertDevVariableLine,
} from "../dev-variables-format";
export { DEFAULT_DEPLOY_TARGET, deployTargetIds, isRunnableTarget, resolveDeployDriver, runnableTargetIds } from "../driver-registry";
export { default as ensureGitignoreEntries } from "../ensure-gitignore";
export { LINKED_PROJECT_FILE, readLinkedProject, writeLinkedProject } from "../linked-project";
export { formatLunoraEvent } from "../log-format";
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
export { readProjectDependencies, readProjectManifest } from "../project-manifest";
export { isInteractive, promptSelect, promptText, promptYesNo } from "../prompt";
export { generateSecretValue, isPlaceholderValue, requiredSecrets, writeDevVariablesFileAtomically } from "../scaffold-dev-variables";
export type { StepBadgeName } from "../tui-theme";
export {
    ACCENT,
    BADGE_COLUMN_WIDTH,
    badgeLead,
    BADGES,
    badgeWidth,
    LUNA_ART,
    LUNA_NAME,
    LUNA_SIGNOFF,
    padBadge,
    paintAnswer,
    STEP_BADGE_NAMES,
} from "../tui-theme";
