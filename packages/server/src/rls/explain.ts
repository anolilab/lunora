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

import decide from "./decision";
import type { AuthLike } from "./middleware";
import { buildPolicyAuth, computeReadBaseWhere, evaluateWrite, evaluateWritePolicy, forbidsFirst, indexRolePermissions, matchesWhere } from "./middleware";
import { isDeny } from "./predicates";
import type { Policy, PolicyContext, PolicyDecision, PolicyOperation, Role, WhereInput } from "./types";
import { containsRelationPredicate, isOperatorBag, keepsWhere, provesWhere, readersAgree, readersDisagree, refutesWhere } from "./where-match";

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

    /**
     * The app's schema (its `defineSchema(...)` export). Under `.rls("required")` a
     * request is refused for a non-`.public()` table this step has no policy for, or
     * a read of one with no read policy; without the schema those explain as allowed.
     */
    schema?: ExplainSchema;
    table: string;
}

/**
 * One policy's part in the decision.
 *
 * - `allow`: it granted (read: returned `true` or its predicate matches the row; write: it passed).
 * - `deny`: it refused (a write returned `false`, or its predicate does not match; a forbid: it refuses the row).
 * - `abstain`: it returned `undefined`, a read returned `false` (it grants nothing), or it is a forbid that does not refuse this row.
 * - `filter`: a read predicate judged without a row, or a relation predicate only the store can resolve.
 */
interface PolicyEvaluation {
    /** The policy's raw `when` result, so a predicate can be shown as written. */
    readonly decision: PolicyDecision;
    /** Set for a `forbid(...)` policy, whose `decision` names what it refuses. */
    readonly effect?: "forbid";
    /** Position in {@link ExplainAccessInput.policies}; policies carry no name, so this is their id. */
    readonly index: number;
    readonly reason: string;
    readonly verdict: "abstain" | "allow" | "deny" | "filter";
}

/** The part of a schema the `.rls("required")` guard reads: the mode and which tables opted out. */
interface ExplainSchema {
    readonly rlsMode?: "required";
    readonly tables: Readonly<Record<string, { readonly isPublic?: boolean }>>;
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
        // Every row is granted, not every row visible: a forbid still filters what the grants reveal.
        return { reason: "returned true: grants every row", verdict: "allow" };
    }

    // A read policy that returns false declines to grant; it refuses nothing another grant reveals.
    if (decision === false) {
        return { reason: "returned false: grants nothing", verdict: "abstain" };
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

    return keepsWhere(row, decision)
        ? { reason: "row matches the predicate", verdict: "allow" }
        : { reason: "row does not match the predicate", verdict: "deny" };
};

/**
 * Why a forbid refuses a row that is not provably outside it: the row matches, or a comparison is
 * undecided for it (a NULL, or a pair SQL may read either way, such as a case-folded `contains`).
 */
const forbidRefusalReason = (row: Record<string, unknown>, decision: WhereInput): Pick<PolicyEvaluation, "reason" | "verdict"> =>
    matchesWhere(row, decision)
        ? { reason: "the row matches the forbid predicate", verdict: "deny" }
        : {
              reason: "the forbid predicate is undecided for the row (a NULL, or a comparison the SQL read may decide either way), which refuses it",
              verdict: "deny",
          };

/** A forbid read policy's part: `deny` when it refuses the row (or the whole read), `filter` when it excludes rows a row-less read cannot name. */
const explainReadForbid = (decision: PolicyDecision, row: Record<string, unknown> | undefined): Pick<PolicyEvaluation, "reason" | "verdict"> => {
    if (decision === undefined || decision === false) {
        return { reason: `returned ${String(decision)}: forbids nothing`, verdict: "abstain" };
    }

    if (decision === true) {
        return { reason: "returned true: every row is forbidden", verdict: "deny" };
    }

    provesWhere({}, decision);

    const constant = constantWhere(decision);

    if (constant !== undefined) {
        return constant
            ? { reason: "its predicate matches every row, so every row is forbidden", verdict: "deny" }
            : { reason: "its predicate matches no row, so it forbids nothing", verdict: "abstain" };
    }

    if (row === undefined) {
        return { reason: "reads exclude the rows matching the predicate", verdict: "filter" };
    }

    if (containsRelationPredicate(decision)) {
        if (refutesWhere(row, decision)) {
            return { reason: "the row is outside the forbidden rows whatever its relations resolve to", verdict: "abstain" };
        }

        return provesWhere(row, decision)
            ? { reason: "the row matches the forbid predicate", verdict: "deny" }
            : { reason: "relation predicate: resolved by the store, not against a single row", verdict: "filter" };
    }

    if (provesWhere(row, { NOT: decision })) {
        return { reason: "the row is outside the forbidden rows", verdict: "abstain" };
    }

    return forbidRefusalReason(row, decision);
};

/** Why a forbid write policy refuses `row`, or `undefined` when it does not. */
const forbidWriteReason = (decision: PolicyDecision, row: Record<string, unknown> | undefined): string | undefined => {
    if (decision === undefined || decision === false) {
        return undefined;
    }

    if (decision === true) {
        return "returned true";
    }

    if (row === undefined) {
        return "returned a predicate but no row was given to judge it";
    }

    return provesWhere(row, { NOT: decision }) ? undefined : forbidRefusalReason(row, decision).reason;
};

const explainWriteForbid = <Context>(
    policy: Policy<Context>,
    context: PolicyContext<Context>,
    nextRow: Record<string, unknown> | undefined,
): Pick<PolicyEvaluation, "decision" | "reason" | "verdict"> => {
    const decision = decide(policy, context);

    // Throws on a relation predicate, exactly as the write would at request time.
    if (evaluateWritePolicy(policy, context, nextRow) === undefined) {
        return {
            decision,
            reason: decision === undefined || decision === false ? `returned ${String(decision)}: forbids nothing` : "the row is outside the forbidden rows",
            verdict: "abstain",
        };
    }

    const onRow = forbidWriteReason(decision, context.row);

    if (onRow !== undefined) {
        return { decision, reason: onRow, verdict: "deny" };
    }

    const onPostImage = nextRow === undefined ? undefined : forbidWriteReason(decide(policy, { ...context, row: nextRow }), nextRow);

    return { decision, reason: `the post-image is forbidden (WITH CHECK): ${onPostImage ?? "refused"}`, verdict: "deny" };
};

const explainWritePolicy = <Context>(
    policy: Policy<Context>,
    context: PolicyContext<Context>,
    nextRow: Record<string, unknown> | undefined,
): Pick<PolicyEvaluation, "decision" | "reason" | "verdict"> => {
    const decision = decide(policy, context);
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

    // As the query() reader keeps it: grants compare exactly, a forbid's negation must be proven.
    return keepsWhere(row, baseWhere)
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

    if (first?.effect === "forbid") {
        return { decision: "deny", reason: `forbidden by policy #${String(first.index)}: ${first.reason}` };
    }

    if (first !== undefined) {
        return { decision: "deny", reason: `policy #${String(first.index)} denied: ${first.reason}` };
    }

    if (evaluated.every((evaluation) => evaluation.effect === "forbid")) {
        return { decision: "deny", reason: `default-deny: no "${operation}" policy allows it, and a forbid never does` };
    }

    return { decision: "deny", reason: `default-deny: every "${operation}" policy returned undefined, so none applies` };
};

type Applicable<Context> = ReadonlyArray<{ index: number; policy: Policy<Context> }>;

const traceRead = <Context>(applicable: Applicable<Context>, context: PolicyContext<Context>, row: Record<string, unknown> | undefined): PolicyEvaluation[] => {
    // The request runs every forbid before any grant and stops at the first that refuses outright,
    // calling no forbid after it and checking no predicate before it; so does the trace.
    const forbidDecisions: { decision: PolicyDecision; index: number }[] = [];

    for (const { index, policy } of applicable) {
        if (policy.effect !== "forbid") {
            continue;
        }

        const decision = decide(policy, context);

        forbidDecisions.push({ decision, index });

        if (decision === true) {
            return forbidDecisions.map(({ decision: earlier, index: position }): PolicyEvaluation =>
                position === index || typeof earlier !== "object"
                    ? { decision: earlier, effect: "forbid", index: position, ...explainReadForbid(earlier, row) }
                    : {
                          decision: earlier,
                          effect: "forbid",
                          index: position,
                          reason: `not applied: policy #${String(index)} forbids every row`,
                          verdict: "abstain",
                      },
            );
        }
    }

    const forbids = forbidDecisions.map(({ decision, index }): PolicyEvaluation => {
        return { decision, effect: "forbid", index, ...explainReadForbid(decision, row) };
    });

    const decisions: { decision: PolicyDecision; index: number }[] = [];

    // The request stops at the first unrestricted grant; so does the trace.
    for (const { index, policy } of applicable.filter((entry) => entry.policy.effect !== "forbid")) {
        const decision = decide(policy, context);

        decisions.push({ decision, index });

        if (decision === true) {
            break;
        }
    }

    const grant = decisions.at(-1);

    // A request with an unrestricted grant never evaluates the predicates before it, so
    // neither does the trace: matching one could throw where the request would not.
    if (grant?.decision === true) {
        return [
            ...forbids,
            ...decisions.map(({ decision, index }): PolicyEvaluation =>
                index === grant.index || typeof decision !== "object"
                    ? { decision, index, ...explainReadPolicy(decision, row) }
                    : { decision, index, reason: `not applied: policy #${String(grant.index)} returned true and grants every row`, verdict: "abstain" },
            ),
        ];
    }

    return [
        ...forbids,
        ...decisions.map(({ decision, index }) => {
            return { decision, index, ...explainReadPolicy(decision, row) };
        }),
    ];
};

const traceWrite = <Context>(
    applicable: Applicable<Context>,
    context: PolicyContext<Context>,
    nextRow: Record<string, unknown> | undefined,
): PolicyEvaluation[] => {
    const evaluated: PolicyEvaluation[] = [];

    // The request stops at the first denial, so a later policy that would throw
    // (a relation predicate) is never reached; neither is it here. It runs forbids first.
    for (const { index, policy } of forbidsFirst(applicable, (entry) => entry.policy)) {
        const evaluation: PolicyEvaluation =
            policy.effect === "forbid"
                ? { effect: "forbid", index, ...explainWriteForbid(policy, context, nextRow) }
                : { index, ...explainWritePolicy(policy, context, nextRow) };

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
                    decisions.set(context.row, decide(policy, context));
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
 * The verdict for a table this step does not authorize: one it names in no policy, or a read of
 * one with no read policy. The request path sends both past this step's policies to the schema
 * guard, which refuses every known, non-public table under `.rls("required")` and lets the rest
 * through. `undefined` when the step's policies decide.
 */
const outsideStep = (schema: ExplainSchema | undefined, table: string, hasPolicies: boolean, readWithoutPolicy: boolean): AccessExplanation | undefined => {
    if (hasPolicies && !readWithoutPolicy) {
        return undefined;
    }

    const definition = schema?.tables[table];
    const verdict = { denied: [], evaluated: [], matched: [] };

    if (schema?.rlsMode === "required" && definition !== undefined && definition.isPublic !== true) {
        return {
            ...verdict,
            allowed: false,
            decision: "deny",
            reason: `table "${table}" is protected by .rls("required") and this rls() step has no ${hasPolicies ? "read " : ""}policy for it, so the schema guard refuses it`,
        };
    }

    // A read with no read policy on an unguarded table is decided by the caller (it still traces the step).
    return hasPolicies ? undefined : { ...verdict, allowed: true, decision: "allow", reason: `table "${table}" has no policies, so rls() does not guard it` };
};

type Outcome = Pick<AccessExplanation, "decision" | "filter" | "reason">;

/** A read denial names the forbid that caused it: the read filter cannot say which policy removed the row; the trace can. */
const withForbidReason = (outcome: Outcome, evaluated: ReadonlyArray<PolicyEvaluation>): Outcome => {
    const forbidden = evaluated.find((evaluation) => evaluation.effect === "forbid" && evaluation.verdict === "deny");

    return outcome.decision === "deny" && forbidden !== undefined
        ? { decision: "deny", reason: `forbidden by policy #${String(forbidden.index)}: ${forbidden.reason}` }
        : outcome;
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
    const applicable = policies.flatMap((policy, index) => (policy.table === table && policy.on === operation ? [{ index, policy }] : []));
    const unauthorized = outsideStep(input.schema, table, tablePolicies.length > 0, operation === "read" && applicable.length === 0);

    if (unauthorized !== undefined) {
        return { explanation: unauthorized };
    }

    let evaluated: PolicyEvaluation[];
    let outcome: Outcome;
    let readWhere: WhereInput | undefined;

    if (operation === "read") {
        evaluated = traceRead(applicable, baseContext, input.row);
        // The policies are memoized per row, so this asks none of them again.
        readWhere = applicable.length === 0 ? undefined : computeReadBaseWhere(tablePolicies, baseContext);
        outcome =
            applicable.length === 0
                ? { decision: "allow", reason: `table "${table}" has no read policy, so reads are unrestricted` }
                : withForbidReason(decideRead(tablePolicies, baseContext, input.row), evaluated);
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

export type { AccessExplanation, AccessIdentity, ExplainAccessInput, ExplainSchema, PolicyEvaluation };
export { callerPolicyContext, explainAccess, explainAccessWithReadWhere };
