import type { AppendAuthAuditEntry, AppendAuthAuditOptions } from "./audit";

/** What the audit hook does with a row past persisting it, which admin-plane rows get too. */
interface AuditHookSinkConfig extends AppendAuthAuditOptions {
    onRecord?: (entry: AppendAuthAuditEntry) => Promise<void> | void;
}

/**
 * The config each audit hook was built with, by the hook function better-auth holds. The hook config lives
 * inside the app's auth options, where codegen cannot name it, so the writer finds it through the instance.
 * Kept out of `audit.ts`, which is a public subpath (`@lunora/auth/audit`).
 */
const AUDIT_HOOK_CONFIGS = new WeakMap<object, AuditHookSinkConfig>();

/**
 * The audit `hooks.before` functions, as installed by `authAuditBeforeHook` or composed by `withAuthAudit`. An
 * instance whose `hooks.before` is one of these meant to run the audit trail, so an unreadable `hooks.after` beside
 * it has shadowed the audit hook; one without it never installed the trail, and its own after hook is no concern.
 */
const AUDIT_BEFORE_HOOKS = new WeakSet<object>();

/**
 * The config of the audit hook that last ran, by the auth instance it ran on. A hook the app wrapped by hand is not in
 * {@link AUDIT_HOOK_CONFIGS}, but it still runs, so the writer finds its settings here once an auth request has passed
 * through it. The key is the instance's `internalAdapter`: better-auth builds it once per instance, and every request
 * context (dynamic base URLs included) copies the reference, so the hook and the writer's `auth.$context` reach the same
 * object, and nothing is shared with another instance that happens to use the same secret.
 */
const AUDIT_RUN_CONFIGS = new WeakMap<object, AuditHookSinkConfig>();

const registerAuditRunConfig = (instance: object, config: AuditHookSinkConfig): void => {
    AUDIT_RUN_CONFIGS.set(instance, config);
};

const auditRunConfigOf = (instance: object): AuditHookSinkConfig | undefined => AUDIT_RUN_CONFIGS.get(instance);

const registerAuditHookConfig = (hook: object, config: AuditHookSinkConfig): void => {
    AUDIT_HOOK_CONFIGS.set(hook, config);
};

const registerAuditBeforeHook = (hook: object): void => {
    AUDIT_BEFORE_HOOKS.add(hook);
};

const auditHookConfigOf = (hook: object): AuditHookSinkConfig | undefined => AUDIT_HOOK_CONFIGS.get(hook);

const isAuditBeforeHook = (hook: object): boolean => AUDIT_BEFORE_HOOKS.has(hook);

export { auditHookConfigOf, auditRunConfigOf, isAuditBeforeHook, registerAuditBeforeHook, registerAuditHookConfig, registerAuditRunConfig };
export type { AuditHookSinkConfig };
