/**
 * Public types for the Row-Level Security DSL (PLAN2 §3.2).
 *
 * Policies are pure functions: they read the request context (and, on writes,
 * the candidate row) and return a `WhereInput` predicate, a boolean, or
 * `undefined` to opt out. They never mutate state.
 *
 * The middleware (`rls(policies)`) installs into a builder via `.use()` —
 * policies only apply to procedures whose chain includes that middleware, so
 * RLS is opt-in per procedure, never global.
 *
 * NOTE on the `WhereInput` shape: re-declared structurally here to avoid a
 * runtime dependency on `@lunora/do`. It must stay assignable to
 * `@lunora/do`'s `WhereInput` — the runtime threads policy predicates
 * through that package's compiler unchanged.
 */

import type { Where, WhereOf } from "../data-model";

/** An all-optional object type with at least one of its keys set. */
type NonEmpty<O> = { [K in keyof O]-?: O & Required<Pick<O, K>> }[keyof O];

/** `M` with an all-optional object member (an operator bag, a relation node) required to set a key. */
type WithoutEmptyBag<M> = M extends object ? (Record<string, never> extends M ? NonEmpty<M> : M) : M;

/**
 * A forbid's `where`: `W` with no field compared with `{}`. The runtime refuses that comparison
 * with `BAD_REQUEST` (SQL reads `{}` as a value, the row check as an empty bag of operators), so a
 * type-checked forbid would otherwise fail every request that reaches it.
 */
type ForbidWhere<W> = {
    [K in keyof W]: K extends "AND" | "OR"
        ? W[K] extends ReadonlyArray<infer Branch> | undefined
            ? ForbidWhere<Branch>[] | undefined
            : W[K]
        : K extends "NOT"
          ? ForbidWhere<NonNullable<W[K]>> | undefined
          : WithoutEmptyBag<W[K]>;
};

/** Structural mirror of `@lunora/do`'s `WhereInput`. */
export interface WhereInput {
    [field: string]: unknown;
    AND?: WhereInput[];
    NOT?: WhereInput;
    OR?: WhereInput[];
}

/** Operations a policy can gate. `read` covers `get`/`findMany`/`query`/`count`. */
export type PolicyOperation = "delete" | "insert" | "read" | "update";

/**
 * A policy's `when` decision:
 *
 * - `WhereInput`: a row-shape predicate. On reads it is AND-merged into every
 * query against the table — the row is invisible unless it (or another read
 * policy's predicate: read policies OR) matches. On writes
 * it is evaluated against the candidate document (`insert`) or the pre-write
 * row (`update`/`delete`); a mismatch denies the write with
 * `LunoraError("FORBIDDEN")`. Same operator set as the SQL compiler
 * (`eq`/`ne`/`in`/`notIn`/`lt`/`lte`/`gt`/`gte`/`isNull`/`contains` +
 * `AND`/`OR`/`NOT`).
 * - `true`: grants every row. On reads no grant predicate is merged (a forbid
 * still filters the rows); on writes the row is allowed.
 * - `false`: grants nothing. On reads that alone is no refusal: rows another
 * read policy admits stay visible, and only when no read policy grants does the
 * table match zero rows. On writes, where every policy must allow, it throws
 * `LunoraError("FORBIDDEN")`.
 *
 * A policy built with `forbid(...)` reads the decision the other way round:
 * `true` refuses everything, a `WhereInput` refuses the rows it matches, and
 * `false`/`undefined` refuse nothing. It never grants, and it wins over every
 * allowing policy on reads and writes alike.
 *
 * Returning `undefined` opts this specific policy out (rare; useful when
 * branching on `ctx.auth.roles`). It never grants: a read or write whose
 * policies all opt out is denied, as if none applied. On an update, a policy
 * that opts out of the old row is still run on the patched row of a patch,
 * replace or `restore()` and denies it if it refuses that row.
 */
export type PolicyDecision = WhereInput | boolean | undefined;

/**
 * Relation-aware twin of {@link PolicyDecision}, parameterized over the
 * generated `DataModel` (`DM`) + `Relations` (`REL`) maps and a table `T`. A
 * read policy may now return a Prisma-style relation predicate (the
 * `@lunora/do` pre-resolver resolves it via a semijoin), so the typed
 * authoring surface accepts `WhereOf<DM, REL, T>` — column predicates **and**
 * `is`/`isNot`/`some`/`none`/`every` over `T`'s declared relations — in
 * addition to the `boolean`/`undefined` decisions. Used by the project-bound
 * `definePolicy` from `createPolicyDsl`.
 */
export type PolicyDecisionOf<DM, REL extends Record<keyof DM, object>, T extends keyof DM> = WhereOf<DM, REL, T> | boolean | undefined;

/**
 * Relation-aware input for a project-bound `definePolicy` (see
 * `createPolicyDsl`). `table` is constrained to a real table name and
 * `when`'s return type is the table-specific {@link PolicyDecisionOf} — so an
 * unknown table, a stray column, or a relation predicate naming a relation the
 * table does not declare is a compile error rather than a silent runtime deny.
 */
export interface TypedDefinePolicyInput<DM, REL extends Record<keyof DM, object>, T extends keyof DM, Context = unknown, Identity = Record<string, unknown>> {
    on: PolicyOperation;
    table: T;
    when: (context: PolicyContext<Context, Identity>) => PolicyDecisionOf<DM, REL, T>;
}

/**
 * The project-bound `definePolicy.forbid`. A relation predicate is only resolved by a SQL read, so a read
 * forbid takes the relation-aware decision and a write forbid the table's column-only one, rather than
 * type-checking a predicate that throws `RELATION_PREDICATE_UNSUPPORTED` when it runs.
 */
export type TypedForbidInput<DM, REL extends Record<keyof DM, object>, T extends keyof DM, Context = unknown, Identity = Record<string, unknown>> =
    | {
          on: "read";
          table: T;
          when: (context: PolicyContext<Context, Identity>) => ForbidWhere<WhereOf<DM, REL, T>> | boolean | undefined;
      }
    | {
          on: Exclude<PolicyOperation, "read">;
          table: T;
          when: (context: PolicyContext<Context, Identity>) => ForbidWhere<Where<DM[T]>> | boolean | undefined;
      };

/** See {@link TypedForbidInput}. */
export type TypedForbid<DM, REL extends Record<keyof DM, object>, Identity = Record<string, unknown>> = <T extends keyof DM, Context = unknown>(
    input: TypedForbidInput<DM, REL, T, Context, Identity>,
) => Policy<Context>;

/**
 * Context handed to a policy. `auth.roles` is the per-request role list, read
 * from the `roles` CLAIM on the resolved identity — a `string[]` or a
 * comma-separated string returned by `WorkerOptions.resolveIdentity` (and
 * validated by `defineIdentity(...)` at the worker's trust boundary). A
 * resolver that forwards no `roles` claim yields no roles, so every
 * role-branched policy is evaluated against `[]`. `auth.can`
 * answers whether any of those roles grants a permission (see
 * {@link Permission} / {@link RlsOptions}). `row` is present only on write
 * policies (`insert`/`update`/`delete`) — for `update` and `delete` it is the
 * pre-write row; for `insert` it is the candidate document. `ctx` is the full
 * procedure context the middleware closed over.
 */
export interface PolicyContext<Context = unknown, Identity = Record<string, unknown>> {
    readonly auth: {
        /**
         * `true` when any of the request's `roles` grants `permission` (passed
         * by {@link Permission} object or its `name`). Always `false` when no
         * roles were handed to the middleware (`rls(policies, { roles })`), or
         * when none of the request's roles lists the permission.
         */
        readonly can: (permission: Permission | string) => boolean;

        /**
         * The resolved identity, typed to the `Identity` type parameter bound on
         * `createPolicyDsl` — e.g. the app's `defineIdentity(...)` claim type via
         * the `InferIdentity` helper; otherwise the untyped claim bag.
         * `undefined`/`null` when the request is anonymous.
         */
        readonly identity?: Identity | null;
        readonly roles: ReadonlyArray<string>;
        readonly userId: null | string;
    };
    readonly ctx: Context;
    readonly row?: Record<string, unknown>;
}

/** A registered policy as stored in the policy table. */
export interface Policy<Context = unknown> {
    /**
     * `"forbid"` for a policy built by `forbid(...)`: its `when` names what it
     * refuses and it can never grant. Absent on an allowing policy.
     */
    readonly effect?: "forbid";
    readonly on: PolicyOperation;
    readonly table: string;
    readonly when: (context: PolicyContext<Context>) => PolicyDecision;
}

/**
 * Input accepted by `definePolicy`. The branded result is the same
 * shape; we keep the input/output split so callers can read JSDoc on the
 * constructor without the type re-exposing `Policy` internals.
 */
export interface DefinePolicyInput<Context = unknown> {
    on: PolicyOperation;
    /** Logical table name the policy applies to. */
    table: string;

    /* eslint-disable no-secrets/no-secrets -- JSDoc names a stable error-kind constant, not a secret */

    /**
     * Decision function. Returning a `WhereInput` (read only) AND-merges the
     * predicate; `true` allows; `false` denies; `undefined` skips this policy.
     *
     * NOTE: `count()` is **unsupported** on a policy-restricted table — the
     * reader throws `LunoraError("COUNT_RLS_UNSUPPORTED")` (422). This mirrors
     * kitcn's documented behavior.
     */
    /* eslint-enable no-secrets/no-secrets */
    when: (context: PolicyContext<Context>) => PolicyDecision;
}

/**
 * A named, abstract capability a policy can check with `ctx.auth.can(...)`,
 * instead of branching on raw role strings. Declare one with
 * `definePermission`; grant it to a role via {@link Role.permissions};
 * register the roles with the middleware via {@link RlsOptions.roles}.
 */
export interface Permission {
    readonly description?: string;
    readonly name: string;
}

/**
 * A role declaration. Roles are string labels the request carries in the
 * `roles` claim of its resolved identity — `WorkerOptions.resolveIdentity`
 * forwards every non-`userId` key verbatim, so a resolver returning
 * `{ userId, roles: ["admin"] }` (or the comma-joined `"user,admin"` that
 * better-auth's `admin()` plugin stores) is what puts them there. `permissions`
 * lists the capabilities the role grants — at request time the middleware
 * unions the permissions of every role in `ctx.auth.roles` so a policy can ask
 * `ctx.auth.can(permission)` rather than enumerate roles.
 */
export interface Role {
    readonly description?: string;
    readonly name: string;
    /** Permissions this role grants — by {@link Permission} object or bare name. */
    readonly permissions?: ReadonlyArray<Permission | string>;
}

/**
 * Options for the `rls(policies, options)` middleware. `roles` registers the
 * role→permission grants that back `ctx.auth.can(...)`; a role not listed here
 * grants no permissions (so `can` is conservative — it fails closed for
 * unknown roles).
 */
export interface RlsOptions {
    readonly roles?: ReadonlyArray<Role>;
}
