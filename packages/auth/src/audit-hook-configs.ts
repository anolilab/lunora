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

const registerAuditHookConfig = (hook: object, config: AuditHookSinkConfig): void => {
    AUDIT_HOOK_CONFIGS.set(hook, config);
};

const registerAuditBeforeHook = (hook: object): void => {
    AUDIT_BEFORE_HOOKS.add(hook);
};

const auditHookConfigOf = (hook: object): AuditHookSinkConfig | undefined => AUDIT_HOOK_CONFIGS.get(hook);

const isAuditBeforeHook = (hook: object): boolean => AUDIT_BEFORE_HOOKS.has(hook);

export { auditHookConfigOf, isAuditBeforeHook, registerAuditBeforeHook, registerAuditHookConfig };
export type { AuditHookSinkConfig };
