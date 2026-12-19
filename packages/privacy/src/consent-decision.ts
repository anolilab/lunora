/**
 * The checks the c15t 3.3.0 backend runs on a decision before it writes it: that the policy the client saw is the one
 * the visitor's location gets, that the preferences stay inside the pack's scope, and that the receipts agree with the
 * preferences. Each returns the refusal to send, or nothing when the decision passes. A refusal keeps the upstream
 * status and `cause.code` so the client reacts the same way: it drops a save refused with 422 `STALE_POLICY` and
 * re-reads `/init`, and retries any other failure.
 */
import { POLICY_OPTIONAL_CATEGORIES } from "@c15t/schema";

import type { ResolvedPolicy } from "./consent-policy";

interface Refusal {
    readonly code: string;
    readonly message: string;
    readonly reason?: string;
    readonly status: number;
}

/** The part of a banner's `choice` the checks read: a receipt per optional category. */
interface ChoiceReceipts {
    readonly categories: Readonly<Record<string, { readonly confirmedAt: number; readonly value: boolean } | undefined>>;
}

type Preferences = Readonly<Record<string, boolean>>;

/** The c15t backend's tolerance for a client clock running ahead of the server (`DECISION_CLOCK_TOLERANCE_SECONDS`). */
const CLOCK_TOLERANCE_MS = 600_000;

const OPTIONAL = new Set<string>(POLICY_OPTIONAL_CATEGORIES);

/**
 * A timestamp the client sent. One more than ten minutes ahead of the server is refused, never adjusted: the consent
 * id hashes `givenAt`, so a clamp would break the idempotency of a retry (plan 695 §3).
 */
const checkTimestamp = (value: number, field: string, now: number): Refusal | undefined => {
    if (value > now + CLOCK_TOLERANCE_MS) {
        return {
            code: "INPUT_VALIDATION_FAILED",
            message: `${field} is more than ${String(CLOCK_TOLERANCE_MS / 60_000)} minutes later than the server clock; receipts are recorded as sent, never adjusted`,
            status: 400,
        };
    }

    return undefined;
};

/**
 * A client that names a policy has to name the version of it too, and both have to be the ones this location gets
 * now. The edge decides the location (D9), so the check compares against the pack the edge resolves and not against
 * a location the client asserts. A request that names no policy is decided by the location alone.
 */
const checkPolicyAssertion = (asserted: { fingerprint?: string | null; policyId?: string | null }, policy: ResolvedPolicy): Refusal | undefined => {
    const { fingerprint, policyId } = asserted;
    const names = policyId !== undefined || fingerprint !== undefined;

    if (!names) {
        return undefined;
    }

    if (policyId === undefined || (policyId !== null && fingerprint === undefined)) {
        return {
            code: "STALE_POLICY",
            message: "Asserted decision inputs are incomplete: policyId and fingerprint are required to recompute the decision",
            reason: "incomplete-inputs",
            status: 422,
        };
    }

    if (policyId !== policy.policyId || fingerprint !== policy.fingerprint) {
        return {
            code: "STALE_POLICY",
            message: "The asserted policy decision does not match what the current manifest resolves for these inputs",
            reason: "decision-mismatch",
            status: 422,
        };
    }

    return undefined;
};

/** Whether the pack offers a category. `necessary` is always allowed. */
const inScope = (category: string, policy: ResolvedPolicy): boolean => category === "necessary" || policy.scope.includes(category);

/**
 * The preferences to store. A `permissive` pack stores them as sent. A `strict` pack refuses a grant outside its scope
 * when the client claims to have shown it (a receipt for it, or no receipts at all) and quietly drops one the client
 * never claimed, as the upstream backend does. A `false` is always kept, so a withdrawal lands whatever the scope.
 */
const scopePreferences = (preferences: Preferences, choice: ChoiceReceipts | undefined, policy: ResolvedPolicy): Preferences | Refusal => {
    if (policy.scopeMode !== "strict") {
        return preferences;
    }

    const refused = Object.entries(preferences)
        .filter(([category, granted]) => granted && !inScope(category, policy) && (choice === undefined || Object.hasOwn(choice.categories, category)))
        .map(([category]) => category);

    if (refused.length > 0) {
        return { code: "PURPOSE_NOT_ALLOWED", message: `Preferences grant categories not allowed by policy: ${refused.join(", ")}`, status: 400 };
    }

    return Object.fromEntries(Object.entries(preferences).filter(([category, granted]) => !granted || inScope(category, policy)));
};

/**
 * A receipt must be a decision the client could have made: not dated ahead of the server's clock, agreeing with the
 * preference for its category, and inside the pack's scope. Only the optional categories carry receipts, and
 * `preferences` is what the check compares against, so it runs before any server-side refusal rewrites them.
 */
const checkChoice = (choice: ChoiceReceipts, preferences: Preferences, policy: ResolvedPolicy, now: number): Refusal | undefined => {
    for (const [category, receipt] of Object.entries(choice.categories)) {
        if (receipt === undefined || !OPTIONAL.has(category)) {
            continue;
        }

        const late = checkTimestamp(receipt.confirmedAt, `choice.categories.${category}.confirmedAt`, now);

        if (late !== undefined) {
            return late;
        }

        if (category in preferences && preferences[category] !== receipt.value) {
            return { code: "CHOICE_PREFERENCE_MISMATCH", message: `choice.categories.${category} disagrees with preferences.${category}`, status: 400 };
        }

        if (receipt.value && !inScope(category, policy)) {
            return { code: "CHOICE_OUT_OF_SCOPE", message: `choice.categories.${category} grants a category outside the resolved policy scope`, status: 400 };
        }
    }

    return undefined;
};

const isRefusal = (value: Preferences | Refusal): value is Refusal => typeof value.code === "string" && typeof value.message === "string";

/** What a decision claims about itself, before the server adds anything of its own. */
interface DecisionClaims {
    readonly choice?: ChoiceReceipts;
    readonly fingerprint?: string | null;
    readonly policyId?: string | null;
    readonly preferences: Preferences;
}

/**
 * Every check on a decision, in the order the upstream backend runs them. The result is the preferences to store, or the
 * refusal. The receipts are compared with the preferences as the client sent them (less what a strict pack drops), so
 * this runs before the server refuses a category under Global Privacy Control: an honest receipt of a grant is not an
 * error because the server then withholds it.
 */
const checkDecision = (claims: DecisionClaims, policy: ResolvedPolicy, now: number): Preferences | Refusal => {
    const stale = checkPolicyAssertion(claims, policy);

    if (stale !== undefined) {
        return stale;
    }

    const scoped = scopePreferences(claims.preferences, claims.choice, policy);

    if (isRefusal(scoped)) {
        return scoped;
    }

    return (claims.choice === undefined ? undefined : checkChoice(claims.choice, scoped, policy, now)) ?? scoped;
};

export type { ChoiceReceipts, Preferences, Refusal };
export { checkDecision, checkTimestamp, isRefusal };
