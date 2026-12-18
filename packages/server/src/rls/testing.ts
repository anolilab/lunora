/**
 * In-process RLS test harness.
 *
 * Policies are pure functions, so the cheapest way to test them is to evaluate
 * the *same* logic the `rls()` middleware runs — without a Worker, a Durable
 * Object, or a live socket. `expectPolicy(policies)` does exactly that: it
 * answers through {@link explainAccess}, whose verdict comes from the
 * middleware's own evaluation primitives, so a green
 * test means the policy behaves identically in production, not merely in a
 * lookalike re-implementation.
 * @example
 * ```ts
 * import { definePolicy, definePolicies } from "@lunora/server";
 * import { expectPolicy } from "@lunora/server/rls/testing";
 *
 * const policies = definePolicies([
 *     definePolicy({ table: "docs", on: "read", when: ({ auth }) => ({ ownerId: auth.userId }) }),
 *     definePolicy({ table: "docs", on: "insert", when: ({ auth, row }) => row?.ownerId === auth.userId }),
 * ]);
 *
 * const ada = expectPolicy(policies).as({ userId: "ada" });
 *
 * ada.can("read", "docs", { ownerId: "ada" });   // true  — her row is visible
 * ada.can("read", "docs", { ownerId: "linus" }); // false — filtered out
 * ada.can("insert", "docs", { ownerId: "ada" }); // true
 * ada.cannot("insert", "docs", { ownerId: "x" }); // true  — denied
 * ```
 */
import type { AccessIdentity, ExplainSchema } from "./explain";
import { explainAccess } from "./explain";
import type { Policy, PolicyOperation, Role } from "./types";

/** Options for {@link expectPolicy}. */
export interface ExpectPolicyOptions<Context = unknown> {
    /**
     * The procedure context a policy reads via `ctx` (e.g. `ctx.orgId`). Held
     * for the whole harness; pass a fresh `expectPolicy(..., { ctx })` for a
     * different context. Defaults to an empty object.
     */
    ctx?: Context;

    /**
     * Role→permission grants backing `auth.can(...)` — the same registry passed
     * to `rls(policies, { roles })`. A role not listed here grants nothing, so
     * `can(...)` fails closed exactly as it does in production.
     */
    roles?: ReadonlyArray<Role>;

    /**
     * The app's schema. Pass it when the schema is `.rls("required")`, so a
     * protected table the policies do not authorize answers `false` as the
     * schema guard does at request time, instead of `true`.
     */
    schema?: ExplainSchema;
}

/** A harness bound to one identity; answers can/cannot for an `(op, table, row)`. */
export interface BoundPolicyAssertion {
    /**
     * Would this identity be **allowed** the operation on `row`?
     *
     * - `read` — is `row` visible? `true` when the table has no read policy (unrestricted), or when the effective read `baseWhere` matches `row`.
     * - `insert` — is the candidate `row` allowed by the insert policies?
     * - `update` / `delete` — is the pre-write `row` allowed? For `update` pass `nextRow` to also assert the post-image (WITH CHECK) — a policy can't be satisfied by the old row while the patch reassigns it to another tenant.
     *
     * A table with **no** policy in the list is unguarded → always `true`
     * (mirrors the middleware passing such tables through unwrapped), unless
     * {@link ExpectPolicyOptions.schema} is `.rls("required")` and the table is
     * not `.public()`: then the schema guard refuses it → `false`. A table
     * that participates but declares no policy for the write `op` denies
     * (default-DENY), exactly as the middleware does.
     */
    can: (op: PolicyOperation, table: string, row?: Record<string, unknown>, nextRow?: Record<string, unknown>) => boolean;
    /** Negation of {@link BoundPolicyAssertion.can} — reads more naturally in a denial test. */
    cannot: (op: PolicyOperation, table: string, row?: Record<string, unknown>, nextRow?: Record<string, unknown>) => boolean;
}

/** A harness over a policy set; `.as(identity)` binds an identity to assert against. */
export interface PolicyAssertion {
    /** Bind an identity (or `null`/omitted for the anonymous caller) and assert against it. */
    as: (identity?: AccessIdentity | null) => BoundPolicyAssertion;
}

/**
 * Build an in-process assertion harness over a policy set. Reuses the `rls()`
 * middleware's own evaluation primitives, so an assertion is faithful to
 * request-time behaviour by construction.
 * @param policies the policy list, typically from `definePolicies([...])`.
 * @param options role registry + procedure `ctx` (see {@link ExpectPolicyOptions}).
 */
export const expectPolicy = <Context = unknown>(policies: ReadonlyArray<Policy<Context>>, options: ExpectPolicyOptions<Context> = {}): PolicyAssertion => {
    return {
        as: (identity) => {
            const can = (op: PolicyOperation, table: string, row?: Record<string, unknown>, nextRow?: Record<string, unknown>): boolean => {
                const explanation = explainAccess({
                    ctx: options.ctx,
                    // `.as()` with no identity is the anonymous caller, not ctx.auth's user.
                    // eslint-disable-next-line unicorn/no-null -- explainAccess reads null as "anonymous" and undefined as "take ctx.auth"
                    identity: identity ?? null,
                    nextRow,
                    operation: op,
                    policies,
                    roles: options.roles,
                    schema: options.schema,
                    // A read with no row asks "is an empty row visible?", which only
                    // an unrestricted table answers yes to; without the default the
                    // explain would report a filter instead of a yes/no.
                    row: op === "read" ? (row ?? {}) : row,
                    table,
                });

                // A relation predicate is resolved by the store, so neither answer is
                // known here; a yes/no would let a denial test pass on a visible row.
                if (explanation.decision === "filter") {
                    throw new Error(`expectPolicy cannot decide ${op} on "${table}": ${explanation.reason}; test it against a store`);
                }

                return explanation.allowed;
            };

            return {
                can,
                cannot: (op, table, row, nextRow) => !can(op, table, row, nextRow),
            };
        },
    };
};
