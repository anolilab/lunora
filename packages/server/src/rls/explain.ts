/**
 * Authorization-decision explain for row-level security: for one caller, table,
 * operation and (optionally) row, which policies ran, what each decided, and
 * the final verdict with its reason.
 *
 * The final verdict is always taken from the middleware's own primitives
 * ({@link computeReadBaseWhere} / {@link evaluateWrite}), never re-derived from
 * the per-policy breakdown, so an explanation cannot disagree with what a
 * request would actually do. The breakdown exists to say WHY.
 *
 * Scope is one `rls(policies, { roles })` step. A procedure that stacks several
 * `.use(rls(...))` steps ANDs them, so its caller explains each step and denies
 * when any step denies.
 */
import { computeReadBaseWhere, evaluateWrite, evaluateWritePolicy, indexRolePermissions, matchesWhere, readIdentityRoles, resolveCan } from "./middleware";
import { isDeny } from "./predicates";
import type { Policy, PolicyContext, PolicyDecision, PolicyOperation, Role, WhereInput } from "./types";
import { containsRelationPredicate } from "./where-match";

/**
 * The caller to explain a decision for. Roles are deliberately not a field:
 * `auth.roles` comes off the `roles`/`role` claim of `identity` exactly as the
 * middleware reads it, so an explanation cannot describe a role set the runtime
 * is unable to produce.
 */
interface AccessIdentity {
    /** Identity claims a policy may branch on; its `roles` claim populates `auth.roles`. */
    identity?: Record<string, unknown> | null;
    /** The caller id (`auth.userId`); `null`/omitted is the anonymous caller. */
    userId?: null | string;
}

/** What {@link explainAccess} is asked to decide. */
interface ExplainAccessInput<Context = unknown> {
    /** The procedure context policies read via `ctx`; defaults to `{}`. */
    ctx?: Context;
    /** `null`/omitted explains the anonymous caller. */
    identity?: AccessIdentity | null;
    /** Post-image of an `update`, checked as WITH CHECK. Ignored for other operations. */
    nextRow?: Record<string, unknown>;
    operation: PolicyOperation;
    /** The policy list one `rls()` step carries, typically from `definePolicies([...])`. */
    policies: ReadonlyArray<Policy<Context>>;

    /** The role registry passed as `rls(policies, { roles })`, backing `auth.can(...)`. */
    roles?: ReadonlyArray<Role>;

    /**
     * For `read`, the row whose visibility to judge; omit it to get the filter
     * the caller's reads are narrowed by. For writes, the candidate (`insert`)
     * or pre-write row (`update`/`delete`).
     */
    row?: Record<string, unknown>;
    table: string;
}

/**
 * One policy's part in the decision.
 *
 * - `allow`: it granted (read: returned `true` or its predicate matches the row; write: it passed).
 * - `deny`: it refused (returned `false`, or its predicate does not match).
 * - `abstain`: it returned `undefined`.
 * - `filter`: a read predicate judged without a row, or a relation predicate only the store can resolve.
 */
interface PolicyEvaluation {
    /** The policy's raw `when` result, so a predicate can be shown as written. */
    readonly decision: PolicyDecision;
    /** Position in {@link ExplainAccessInput.policies}; policies carry no name, so this is their id. */
    readonly index: number;
    readonly reason: string;
    readonly verdict: "abstain" | "allow" | "deny" | "filter";
}

interface AccessExplanation {
    /** `true` only for an `allow` decision. */
    readonly allowed: boolean;
    /** `filter`: a read the caller may run, narrowed to rows matching {@link AccessExplanation.filter}. */
    readonly decision: "allow" | "deny" | "filter";
    /** Indices of the policies that refused. */
    readonly denied: ReadonlyArray<number>;
    /** Every policy for this table and operation, in declaration order. */
    readonly evaluated: ReadonlyArray<PolicyEvaluation>;
    /** The effective read `baseWhere`, set when `decision` is `filter`. */
    readonly filter?: WhereInput;
    /** Indices of the policies that granted. */
    readonly matched: ReadonlyArray<number>;
    readonly reason: string;
}

type WriteOperation = Exclude<PolicyOperation, "read">;

const explainReadPolicy = (decision: PolicyDecision, row: Record<string, unknown> | undefined): Pick<PolicyEvaluation, "reason" | "verdict"> => {
    if (decision === undefined) {
        return { reason: "returned undefined (abstained)", verdict: "abstain" };
    }

    if (decision === true) {
        return { reason: "returned true: reads are unrestricted", verdict: "allow" };
    }

    if (decision === false) {
        return { reason: "returned false", verdict: "deny" };
    }

    if (containsRelationPredicate(decision)) {
        return { reason: "relation predicate: resolved by the store, not against a single row", verdict: "filter" };
    }

    if (row === undefined) {
        return { reason: "predicate narrows reads to matching rows", verdict: "filter" };
    }

    return matchesWhere(row, decision)
        ? { reason: "row matches the predicate", verdict: "allow" }
        : { reason: "row does not match the predicate", verdict: "deny" };
};

const explainWritePolicy = <Context>(
    policy: Policy<Context>,
    context: PolicyContext<Context>,
    nextRow: Record<string, unknown> | undefined,
): Pick<PolicyEvaluation, "decision" | "reason" | "verdict"> => {
    const decision = policy.when(context);
    // Throws on a relation predicate, exactly as the write would at request time.
    const passed = evaluateWritePolicy(policy, context, nextRow);
    const withCheck = nextRow === undefined ? "" : " and the post-image (WITH CHECK)";

    if (decision === false) {
        return { decision, reason: "returned false", verdict: "deny" };
    }

    if (decision === undefined || decision === true) {
        if (!passed) {
            return { decision, reason: "the post-image fails WITH CHECK when the policy is re-run on it", verdict: "deny" };
        }

        // An abstaining write policy still counts as the op's policy, so it does
        // not trigger default-DENY; say so rather than calling it neutral.
        return decision === undefined
            ? { decision, reason: "returned undefined: does not restrict, but counts as a declared policy", verdict: "abstain" }
            : { decision, reason: `returned true${withCheck === "" ? "" : ", and the post-image passes WITH CHECK"}`, verdict: "allow" };
    }

    if (passed) {
        return { decision, reason: `the row${withCheck} matches the predicate`, verdict: "allow" };
    }

    if (context.row === undefined) {
        return { decision, reason: "returned a predicate but no row was given to judge it", verdict: "deny" };
    }

    return matchesWhere(context.row, decision)
        ? { decision, reason: "the post-image does not match the predicate (WITH CHECK)", verdict: "deny" }
        : { decision, reason: "the row does not match the predicate", verdict: "deny" };
};

const decideRead = <Context>(
    policies: ReadonlyArray<Policy<Context>>,
    context: PolicyContext<Context>,
    row: Record<string, unknown> | undefined,
): Pick<AccessExplanation, "decision" | "filter" | "reason"> => {
    const baseWhere = computeReadBaseWhere(policies, context);

    if (baseWhere === undefined) {
        return { decision: "allow", reason: "a read policy returned true, so reads are unrestricted" };
    }

    if (isDeny(baseWhere)) {
        return { decision: "deny", reason: "no read policy granted access: each returned false or undefined, and the table fails closed" };
    }

    if (row === undefined || containsRelationPredicate(baseWhere)) {
        return { decision: "filter", filter: baseWhere, reason: "reads are narrowed to rows matching the read policies (any one may match)" };
    }

    return matchesWhere(row, baseWhere)
        ? { decision: "allow", reason: "the row matches a read policy" }
        : { decision: "deny", reason: "the row matches no read policy, so it is filtered out" };
};

const decideWrite = <Context>(
    policies: ReadonlyArray<Policy<Context>>,
    operation: WriteOperation,
    context: PolicyContext<Context>,
    nextRow: Record<string, unknown> | undefined,
    evaluated: ReadonlyArray<PolicyEvaluation>,
): Pick<AccessExplanation, "decision" | "reason"> => {
    if (evaluated.length === 0) {
        return { decision: "deny", reason: `default-deny: the table has RLS policies but none for "${operation}"` };
    }

    if (evaluateWrite(policies, operation, context, nextRow)) {
        return { decision: "allow", reason: `every "${operation}" policy allowed or abstained` };
    }

    const first = evaluated.find((evaluation) => evaluation.verdict === "deny");

    return { decision: "deny", reason: `policy #${String(first?.index)} denied: ${first?.reason ?? "unknown"}` };
};

/**
 * Explain an RLS decision: which policies applied to `(table, operation)`, what
 * each decided, and the final verdict with its reason. Pure and synchronous —
 * it calls each policy's `when` (policies are pure by contract) and touches no
 * store, so any transport can call it.
 */
const explainAccess = <Context = unknown>(input: ExplainAccessInput<Context>): AccessExplanation => {
    const { operation, policies, table } = input;
    // eslint-disable-next-line unicorn/no-null -- PolicyContext.auth.identity is a public `… | null` type, mirroring the middleware
    const claims = input.identity?.identity ?? null;
    const roles = readIdentityRoles(claims);
    const baseContext: PolicyContext<Context> = {
        auth: {
            can: resolveCan(roles, indexRolePermissions(input.roles)),
            identity: claims,
            roles,
            // eslint-disable-next-line unicorn/no-null -- PolicyContext.auth.userId is a public `null | string` type, mirroring the middleware
            userId: input.identity?.userId ?? null,
        },
        ctx: (input.ctx ?? {}) as Context,
    };
    const tablePolicies = policies.filter((policy) => policy.table === table);

    if (tablePolicies.length === 0) {
        return {
            allowed: true,
            decision: "allow",
            denied: [],
            evaluated: [],
            matched: [],
            reason: `table "${table}" has no policies, so rls() does not guard it`,
        };
    }

    const applicable = policies.flatMap((policy, index) => (policy.table === table && policy.on === operation ? [{ index, policy }] : []));
    let evaluated: PolicyEvaluation[];
    let outcome: Pick<AccessExplanation, "decision" | "filter" | "reason">;

    if (operation === "read") {
        evaluated = applicable.map(({ index, policy }) => {
            const decision = policy.when(baseContext);

            return { decision, index, ...explainReadPolicy(decision, input.row) };
        });
        outcome =
            applicable.length === 0
                ? { decision: "allow", reason: `table "${table}" has no read policy, so reads are unrestricted` }
                : decideRead(tablePolicies, baseContext, input.row);
    } else {
        const context = { ...baseContext, row: input.row };
        const nextRow = operation === "update" ? input.nextRow : undefined;

        evaluated = applicable.map(({ index, policy }) => {
            return { index, ...explainWritePolicy(policy, context, nextRow) };
        });
        outcome = decideWrite(tablePolicies, operation, context, nextRow, evaluated);
    }

    return {
        allowed: outcome.decision === "allow",
        denied: evaluated.filter((evaluation) => evaluation.verdict === "deny").map((evaluation) => evaluation.index),
        evaluated,
        matched: evaluated.filter((evaluation) => evaluation.verdict === "allow").map((evaluation) => evaluation.index),
        ...outcome,
    };
};

export type { AccessExplanation, AccessIdentity, ExplainAccessInput, PolicyEvaluation };
export { explainAccess };
