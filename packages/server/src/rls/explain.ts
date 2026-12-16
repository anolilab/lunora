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
import { isPlainObject } from "@lunora/wire";

import type { AuthLike } from "./middleware";
import { buildPolicyAuth, computeReadBaseWhere, evaluateWrite, evaluateWritePolicy, indexRolePermissions, matchesWhere } from "./middleware";
import { isDeny } from "./predicates";
import type { Policy, PolicyContext, PolicyDecision, PolicyOperation, Role, WhereInput } from "./types";
import { containsRelationPredicate, isOperatorBag, provesWhere, readersAgree, refutesWhere } from "./where-match";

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
    /** `null` explains the anonymous caller; omitted, the caller `ctx.auth` names (anonymous without one). */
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
    /** The policies for this table and operation a request evaluates, in order; it stops where the request stops. */
    readonly evaluated: ReadonlyArray<PolicyEvaluation>;
    /** The effective read `baseWhere`, set when `decision` is `filter`. */
    readonly filter?: WhereInput;
    /** Indices of the policies that granted. */
    readonly matched: ReadonlyArray<number>;
    readonly reason: string;
}

type WriteOperation = Exclude<PolicyOperation, "read">;

/** Kleene AND over constant verdicts: `false` wins, then `undefined` (depends on the row). */
const allOf = (results: ReadonlyArray<boolean | undefined>): boolean | undefined => {
    if (results.includes(false)) {
        return false;
    }

    return results.includes(undefined) ? undefined : true;
};

/** Kleene OR over constant verdicts: `true` wins, then `undefined` (depends on the row). */
const anyOf = (results: ReadonlyArray<boolean | undefined>): boolean | undefined => {
    if (results.includes(true)) {
        return true;
    }

    return results.includes(undefined) ? undefined : false;
};

/** An operator bag's `in: []` matches no row and its `notIn: []` every row; any other operator depends on the row. */
const constantOperators = (value: unknown): boolean | undefined => {
    // Only a bag of operators, as the SQL compiler reads one: an object with any other key is an equality literal.
    if (!isOperatorBag(value) || !("in" in value || "notIn" in value)) {
        return undefined;
    }

    return allOf(
        Object.entries(value).map(([operator, operand]) => {
            if (Array.isArray(operand) && operand.length === 0 && (operator === "in" || operator === "notIn")) {
                return operator === "notIn";
            }

            return undefined;
        }),
    );
};

/**
 * Where the SQL read and the query() wrapper read `where` differently, so no single row verdict
 * holds: an `AND` that is not a list (SQL drops it, the wrapper matches nothing), and a field
 * compared with `{}` (SQL compares it as a value, the wrapper as an empty bag of operators).
 * A list-less `OR` matches nothing in both.
 */
const readersDisagree = (where: WhereInput): boolean =>
    Object.entries(where).some(([key, value]) => {
        if (key === "AND" || key === "OR") {
            return Array.isArray(value) ? [...(value as unknown[])].some((branch) => readersDisagree((branch ?? {}) as WhereInput)) : key === "AND";
        }

        if (key !== "NOT") {
            return isOperatorBag(value) && Object.keys(value).length === 0;
        }

        return typeof value === "object" && value !== null && readersDisagree(value as WhereInput);
    });

const READERS_SPLIT_ON_ROW =
    "the SQL read and the query() wrapper can read this row differently (a contains match SQL folds case for, or a value SQL compares in its stored form)";

const negate = (value: boolean | undefined): boolean | undefined => (value === undefined ? undefined : !value);

/**
 * `true` when `where` matches every row and `false` when it matches none, whatever the row
 * holds: `{}`, `deny()` and the `AND`/`OR`/`NOT` combinations of them. `undefined` as soon
 * as a column or relation condition is involved, since only a row (or the store) decides those.
 */
const constantWhere = (where: WhereInput): boolean | undefined =>
    allOf(
        Object.keys(where).map((key) => {
            const value = where[key];

            if (key === "AND" || key === "OR") {
                if (!Array.isArray(value)) {
                    return key === "OR" ? false : undefined;
                }

                // `Array.from` visits holes too, so a hole or a missing entry throws here as it
                // does in the query() wrapper's matcher, which runs over every row read.
                const branches = Array.from(value as unknown[], (branch) => constantWhere(branch as WhereInput));

                return key === "AND" ? allOf(branches) : anyOf(branches);
            }

            if (key === "NOT") {
                // Both readers negate a missing operand as `{}`, which matches every row.
                if (value === undefined || value === null) {
                    return false;
                }

                return typeof value === "object" ? negate(constantWhere(value as WhereInput)) : undefined;
            }

            return constantOperators(value);
        }),
    );

/** The verdict of a read predicate that matches every row or none, whatever the row holds. */
const explainConstantRead = (decision: WhereInput): Pick<PolicyEvaluation, "reason" | "verdict"> | undefined => {
    const constant = constantWhere(decision);

    if (constant === false) {
        return { reason: isDeny(decision) ? "returned deny(), which matches no row" : "returned a predicate that matches no row", verdict: "deny" };
    }

    if (constant === true) {
        return {
            reason:
                Object.keys(decision).length === 0
                    ? "returned allowAll(): reads are unrestricted"
                    : "returned a predicate that matches every row: reads are unrestricted",
            verdict: "allow",
        };
    }

    return undefined;
};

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

    // Both readers check every operand before any branch decides, so a malformed one is refused
    // here too, even beside a branch that already settles the verdict.
    provesWhere({}, decision);

    const constant = explainConstantRead(decision);

    if (constant !== undefined) {
        return constant;
    }

    if (readersDisagree(decision)) {
        return {
            reason: "the SQL read and the query() wrapper read this predicate differently (a list-less AND, or a field compared with {})",
            verdict: "filter",
        };
    }

    if (containsRelationPredicate(decision)) {
        if (row !== undefined && provesWhere(row, decision)) {
            return { reason: "row matches the predicate whatever its relation predicates resolve to", verdict: "allow" };
        }

        return row !== undefined && refutesWhere(row, decision)
            ? { reason: "row fails a column condition no relation can make up for", verdict: "deny" }
            : { reason: "relation predicate: resolved by the store, not against a single row", verdict: "filter" };
    }

    if (row === undefined) {
        return { reason: "predicate narrows reads to matching rows", verdict: "filter" };
    }

    if (!readersAgree(row, decision)) {
        return { reason: READERS_SPLIT_ON_ROW, verdict: "filter" };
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

    if (passed === undefined) {
        return { decision, reason: "returned undefined: the policy does not apply to this write", verdict: "abstain" };
    }

    if (decision === undefined) {
        return { decision, reason: "returned undefined on the row, but the post-image fails WITH CHECK", verdict: "deny" };
    }

    if (decision === false) {
        return { decision, reason: "returned false", verdict: "deny" };
    }

    if (decision === true) {
        return passed
            ? { decision, reason: `returned true${withCheck === "" ? "" : ", and the post-image passes WITH CHECK"}`, verdict: "allow" }
            : { decision, reason: "the post-image fails WITH CHECK when the policy is re-run on it", verdict: "deny" };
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

    const constant = constantWhere(baseWhere);

    if (constant === false) {
        return { decision: "deny", reason: "no read policy admits any row, so the table fails closed" };
    }

    // An `allowAll()` policy, alone or ORed beside others, lets every row through.
    if (constant === true) {
        return { decision: "allow", reason: "the read policies impose no restriction" };
    }

    if (readersDisagree(baseWhere)) {
        return {
            decision: "filter",
            filter: baseWhere,
            reason: "the SQL read and the query() wrapper read these predicates differently (a list-less AND, or a field compared with {})",
        };
    }

    // A column branch that matches grants the row whatever the relation
    // branches beside it resolve to; only the store can resolve those.
    if (row !== undefined && containsRelationPredicate(baseWhere) && provesWhere(row, baseWhere)) {
        return { decision: "allow", reason: "the row matches a read policy" };
    }

    if (row !== undefined && containsRelationPredicate(baseWhere) && refutesWhere(row, baseWhere)) {
        return { decision: "deny", reason: "the row fails a column condition no relation can make up for, so it is filtered out" };
    }

    if (row === undefined || containsRelationPredicate(baseWhere)) {
        return { decision: "filter", filter: baseWhere, reason: "reads are narrowed to rows matching the read policies (any one may match)" };
    }

    if (!readersAgree(row, baseWhere)) {
        return { decision: "filter", filter: baseWhere, reason: READERS_SPLIT_ON_ROW };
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
        const preImageOnly = operation === "update" && nextRow === undefined ? " (pre-image only: pass nextRow to check the patched row)" : "";

        return { decision: "allow", reason: `every applicable "${operation}" policy allowed${preImageOnly}` };
    }

    const first = evaluated.find((evaluation) => evaluation.verdict === "deny");

    if (first === undefined) {
        return { decision: "deny", reason: `default-deny: every "${operation}" policy returned undefined, so none applies` };
    }

    return { decision: "deny", reason: `policy #${String(first.index)} denied: ${first.reason}` };
};

type Applicable<Context> = ReadonlyArray<{ index: number; policy: Policy<Context> }>;

const traceRead = <Context>(applicable: Applicable<Context>, context: PolicyContext<Context>, row: Record<string, unknown> | undefined): PolicyEvaluation[] => {
    const decisions: { decision: PolicyDecision; index: number }[] = [];

    // The request stops at the first unrestricted grant; so does the trace.
    for (const { index, policy } of applicable) {
        const decision = policy.when(context);

        decisions.push({ decision, index });

        if (decision === true) {
            break;
        }
    }

    const grant = decisions.at(-1);

    // A request with an unrestricted grant never evaluates the predicates before it, so
    // neither does the trace: matching one could throw where the request would not.
    if (grant?.decision === true) {
        return decisions.map(({ decision, index }) =>
            index === grant.index || typeof decision !== "object"
                ? { decision, index, ...explainReadPolicy(decision, row) }
                : { decision, index, reason: `not applied: policy #${String(grant.index)} returned true, so reads are unrestricted`, verdict: "abstain" },
        );
    }

    return decisions.map(({ decision, index }) => {
        return { decision, index, ...explainReadPolicy(decision, row) };
    });
};

const traceWrite = <Context>(
    applicable: Applicable<Context>,
    context: PolicyContext<Context>,
    nextRow: Record<string, unknown> | undefined,
): PolicyEvaluation[] => {
    const evaluated: PolicyEvaluation[] = [];

    // The request stops at the first denial, so a later policy that would throw
    // (a relation predicate) is never reached; neither is it here.
    for (const { index, policy } of applicable) {
        const evaluation = { index, ...explainWritePolicy(policy, context, nextRow) };

        evaluated.push(evaluation);

        if (evaluation.verdict === "deny") {
            break;
        }
    }

    return evaluated;
};

/**
 * `ctx` with `auth` replaced: a new object with the original's prototype and own property
 * descriptors, so a spread or `Object.keys` sees every field. Descriptors are copied, not
 * values, so no getter runs before a policy reads it; getters and methods run with this object
 * as `this`, so a helper reading `this.auth` sees the selected caller; a frozen context is never
 * written to. A getter that reads a `#private` field of the original instance cannot work on it.
 */
const withAuth = (context: object, auth: AuthLike): object =>
    Object.create(Object.getPrototypeOf(context) as object | null, {
        ...Object.getOwnPropertyDescriptors(context),
        auth: { configurable: true, enumerable: true, value: auth, writable: true },
    }) as object;

/**
 * One `when` call per row: the explanation asks each policy about the same row more than once (the
 * trace, then the verdict), and a context getter that changes between reads must not make the two
 * disagree.
 */
const withMemoizedWhen = <Context>(policy: Policy<Context>): Policy<Context> => {
    const decisions = new Map<unknown, PolicyDecision>();

    // The policy stays the prototype, so anything else it carries reads through; `table` and `on`
    // are read on the policy itself, so a getter backed by a private field still works.
    return Object.create(policy, {
        on: { get: () => policy.on },
        table: { get: () => policy.table },
        when: {
            value: (context: PolicyContext<Context>) => {
                if (!decisions.has(context.row)) {
                    decisions.set(context.row, policy.when(context));
                }

                return decisions.get(context.row);
            },
        },
    }) as Policy<Context>;
};

/**
 * A deep copy of a policy decision that reads arrays and plain objects through their own keys, so a
 * predicate wrapped in a Proxy, which `structuredClone` refuses, still copies.
 */
const copyDecision = (value: unknown): unknown => {
    if (Array.isArray(value)) {
        return value.map((item: unknown) => copyDecision(item));
    }

    if (isPlainObject(value)) {
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, copyDecision(item)]));
    }

    return typeof value === "object" && value !== null ? structuredClone(value) : value;
};

/**
 * The policy context a request would build for the caller `input` names. Shared with the mask()
 * explain layer, whose bypass decision reads the same caller.
 */
const callerPolicyContext = <Context = unknown>(
    input: Pick<ExplainAccessInput<Context>, "ctx" | "identity">,
    roles: ReadonlyArray<Role> | undefined,
): PolicyContext<Context> => {
    // The roles and user id an upstream middleware put on the procedure context
    // reach a request's policies too, so they reach the explanation the same way.
    // An identity passed explicitly, null included, is the caller being asked
    // about, and ctx.auth's roles belong to it only when it is ctx.auth's caller.
    const upstream = (input.ctx as { auth?: AuthLike } | undefined)?.auth;
    // A request drops an identity whose user id is empty to the anonymous caller, claims and all.
    // eslint-disable-next-line unicorn/no-null -- null is the explicit anonymous caller
    const identity = input.identity?.userId === "" ? null : input.identity;
    const isUpstreamCaller = identity === undefined || (identity !== null && (upstream?.userId === undefined || upstream.userId === identity.userId));
    const policyAuth = buildPolicyAuth(
        // eslint-disable-next-line unicorn/no-null -- PolicyContext.auth.identity is a public `… | null` type, mirroring the middleware
        identity?.identity ?? null,
        { roles: isUpstreamCaller ? upstream?.roles : undefined, userId: identity === undefined ? upstream?.userId : identity?.userId },
        indexRolePermissions(roles),
    );
    // Claim-derived roles stay on the policy auth; ctx.auth carries roles only an upstream
    // middleware sets, and none did for this caller, so it has none, as on a request.
    const selectedAuth: AuthLike = {
        // eslint-disable-next-line unicorn/no-null -- AuthLike's identity and userId are `… | null`, as on a request
        getIdentity: () => Promise.resolve(identity?.identity ?? null),
        // eslint-disable-next-line unicorn/no-null -- the anonymous caller's userId is null, as on a request
        userId: identity?.userId ?? null,
    };
    const callerAuth: AuthLike = isUpstreamCaller ? { ...upstream, ...selectedAuth } : selectedAuth;

    return {
        auth: policyAuth,
        // A policy reading ctx.auth sees the selected caller: a different caller gets an auth of
        // its own, and ctx.auth's own caller keeps its roles under the selected user id and claims.
        ctx: (upstream === undefined || identity === undefined ? (input.ctx ?? {}) : withAuth(input.ctx as object, callerAuth)) as Context,
    };
};

/**
 * Explain as {@link explainAccess} does, and return the read `baseWhere` a list read hands down whatever `row` is given:
 * the explanation drops its filter once a row settles the verdict, but a request still sends it.
 * `undefined` when reads are unrestricted, and for a write.
 */
const explainAccessWithReadWhere = <Context = unknown>(input: ExplainAccessInput<Context>): { explanation: AccessExplanation; readWhere?: WhereInput } => {
    const { operation, table } = input;
    const policies = input.policies.map((policy) => withMemoizedWhen(policy));
    const baseContext = callerPolicyContext(input, input.roles);
    const tablePolicies = policies.filter((policy) => policy.table === table);

    if (tablePolicies.length === 0) {
        return {
            explanation: {
                allowed: true,
                decision: "allow",
                denied: [],
                evaluated: [],
                matched: [],
                reason: `table "${table}" has no policies, so rls() does not guard it`,
            },
        };
    }

    const applicable = policies.flatMap((policy, index) => (policy.table === table && policy.on === operation ? [{ index, policy }] : []));
    let evaluated: PolicyEvaluation[];
    let outcome: Pick<AccessExplanation, "decision" | "filter" | "reason">;
    let readWhere: WhereInput | undefined;

    if (operation === "read") {
        evaluated = traceRead(applicable, baseContext, input.row);
        // The policies are memoized per row, so this asks none of them again.
        readWhere = applicable.length === 0 ? undefined : computeReadBaseWhere(tablePolicies, baseContext);
        outcome =
            applicable.length === 0
                ? { decision: "allow", reason: `table "${table}" has no read policy, so reads are unrestricted` }
                : decideRead(tablePolicies, baseContext, input.row);
    } else {
        const context = { ...baseContext, row: input.row };
        const nextRow = operation === "update" ? input.nextRow : undefined;

        evaluated = traceWrite(applicable, context, nextRow);
        outcome = decideWrite(tablePolicies, operation, context, nextRow, evaluated);
    }

    // Copies, not the policies' own objects: a `when` may return one shared predicate, and an
    // edit to the explanation must not change what later requests read.
    const explanation: AccessExplanation = {
        allowed: outcome.decision === "allow",
        denied: evaluated.filter((evaluation) => evaluation.verdict === "deny").map((evaluation) => evaluation.index),
        evaluated: evaluated.map((evaluation) => {
            return { ...evaluation, decision: copyDecision(evaluation.decision) as PolicyDecision };
        }),
        matched: evaluated.filter((evaluation) => evaluation.verdict === "allow").map((evaluation) => evaluation.index),
        ...outcome,
        ...(outcome.filter === undefined ? {} : { filter: copyDecision(outcome.filter) as WhereInput }),
    };

    return readWhere === undefined ? { explanation } : { explanation, readWhere };
};

/**
 * Explain an RLS decision: which policies applied to `(table, operation)`, what
 * each decided, and the final verdict with its reason. Pure and synchronous —
 * it calls each policy's `when` (policies are pure by contract) and touches no
 * store, so any transport can call it.
 */
const explainAccess = <Context = unknown>(input: ExplainAccessInput<Context>): AccessExplanation => explainAccessWithReadWhere(input).explanation;

export type { AccessExplanation, AccessIdentity, ExplainAccessInput, PolicyEvaluation };
export { callerPolicyContext, explainAccess, explainAccessWithReadWhere };
