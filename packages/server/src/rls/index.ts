/**
 * Public surface for Row-Level Security (PLAN2 §3.2).
 *
 * ```ts
 * import { definePolicy, definePolicies, defineRole, rls } from "@lunora/server";
 *
 * const userPolicy = definePolicy<MyCtx>({
 *     table: "documents",
 *     on: "read",
 *     when: ({ auth }) => ({ ownerId: auth.userId }),
 * });
 *
 * const policies = definePolicies([userPolicy]);
 *
 * const builders = initLunora.dataModel<DataModel>().create();
 * const guardedQuery = builders.query.use(rls(policies));
 * ```
 *
 * Opt-in scope is the load-bearing invariant: policies apply only to
 * procedures whose builder chain includes `.use(rls(...))`. A bare `query`
 * sees an unwrapped `ctx.db` and the policy list has no effect.
 *
 * `count()` against a policy-restricted table throws
 * a `COUNT_RLS_UNSUPPORTED` LunoraError (422). Document this in any
 * code that wraps `ctx.db.<table>.count`.
 *
 * Permissions let a policy check a named capability instead of enumerating
 * roles. Declare them with `definePermission`, grant them via a role's
 * `permissions`, register the roles with the middleware, and check with
 * `ctx.auth.can(...)`:
 *
 * ```ts
 * const deletePosts = definePermission("posts:delete");
 * const admin = defineRole("admin", { permissions: [deletePosts] });
 *
 * const policy = definePolicy<MyCtx>({
 *     table: "posts",
 *     on: "delete",
 *     when: ({ auth }) => auth.can(deletePosts),
 * });
 *
 * builders.mutation.use(rls(definePolicies([policy]), { roles: [admin] }));
 * ```
 *
 * `forbid(...)` declares a policy that only refuses, and wins over every grant:
 *
 * ```ts
 * const noArchivedEdits = forbid({ table: "posts", on: "update", when: () => ({ archived: true }) });
 * ```
 */
export { createPolicyDsl, definePermission, definePolicies, definePolicy, defineRole, forbid } from "./define";
export type { AccessExplanation, AccessIdentity, ExplainAccessInput, ExplainSchema, PolicyEvaluation } from "./explain";
export { explainAccess } from "./explain";
export type { ExplainProcedureAccessInput, ProcedureAccessExplanation, RlsProcedure, RlsStep } from "./explain-procedure";
export { explainProcedureAccess } from "./explain-procedure";
export type { RlsContextIn } from "./middleware";
export { rls } from "./middleware";
export { allowAll, deny, isDeny, toWhereInput } from "./predicates";
export type { RlsReadRegistry, ShapeGuardDeclaration, ShapeReadWhereRequest } from "./shape-read-base";
export { assertShapesDeclareReadPolicies, buildRlsReadRegistry, composeShapeReadWhere } from "./shape-read-base";
export type {
    DefinePolicyInput,
    Permission,
    Policy,
    PolicyContext,
    PolicyDecision,
    PolicyDecisionOf,
    PolicyOperation,
    RlsOptions,
    Role,
    TypedDefinePolicyInput,
    TypedForbid,
    TypedForbidInput,
    WhereInput,
} from "./types";
