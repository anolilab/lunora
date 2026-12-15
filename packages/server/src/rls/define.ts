/**
 * Policy / role constructors.
 *
 * `definePolicy` / `defineRole` are thin shape constructors; `definePolicies`
 * additionally validates the set (duplicate detection). The runtime work happens
 * in {@link ./middleware}.
 */
import { LunoraError } from "@lunora/errors";

import type { DefinePolicyInput, Permission, Policy, Role, TypedDefinePolicyInput, TypedForbid, TypedForbidInput } from "./types";

export const definePolicy = <Context = unknown>(input: DefinePolicyInput<Context>): Policy<Context> => {
    return { on: input.on, table: input.table, when: input.when };
};

/**
 * Build a project-bound, relation-aware `definePolicy` typed against the
 * generated `DataModel` (`DM`) + `Relations` (`REL`) maps. Codegen emits a
 * `createPolicyDsl<DataModel, Relations>()` binding into `_generated/server.ts`,
 * so importing `definePolicy` from the generated module constrains `table` to a
 * real table name and type-checks the `when` predicate — including Prisma-style
 * relation predicates (`is`/`some`/…) the `@lunora/do` pre-resolver now resolves
 * on reads. The runtime is byte-for-byte the untyped {@link definePolicy}; only
 * the compile-time surface narrows, so a policy authored either way is
 * discovered identically by the `rls()` chain.
 */
export const createPolicyDsl = <DM, REL extends Record<keyof DM, object>, Identity = Record<string, unknown>>(): (<T extends keyof DM, Context = unknown>(
    input: TypedDefinePolicyInput<DM, REL, T, Context, Identity>,
) => Policy<Context>) & {
    forbid: TypedForbid<DM, REL, Identity>;
} => {
    const typedPolicy = <T extends keyof DM, Context = unknown>(input: TypedDefinePolicyInput<DM, REL, T, Context, Identity>): Policy<Context> => {
        // `when`'s identity param is erased at the stored-policy boundary (the
        // middleware builds `PolicyContext` from the request); the narrowed
        // `Identity` is a compile-time-only authoring aid, like `table as string`.
        return { on: input.on, table: input.table as string, when: input.when as Policy<Context>["when"] };
    };

    return Object.assign(typedPolicy, {
        /**
         * The typed {@link forbid}. A misspelt table on a forbid fails open (the forbid guards
         * nothing), so the generated binding checks it at compile time, like `definePolicy`.
         */
        forbid: <T extends keyof DM, Context = unknown>(input: TypedForbidInput<DM, REL, T, Context, Identity>): Policy<Context> => {
            return { effect: "forbid", on: input.on, table: input.table as string, when: input.when as Policy<Context>["when"] };
        },
    });
};

/**
 * Declare a policy that can only refuse. `when` names what is forbidden: `true`
 * refuses the operation outright, a `WhereInput` refuses the rows it matches
 * (reads exclude them from the filter, writes throw `FORBIDDEN` on them), and
 * `false`/`undefined` refuse nothing. It never grants, so the table still needs an
 * allowing `definePolicy` for the operation; whatever those allow, a forbid that
 * refuses wins. Put that grant in the same `rls()` step: steps AND together, and a step
 * whose policies for a table are all forbids grants nothing, so it denies the table.
 *
 * A row is refused unless it provably falls outside the predicate, so a NULL in a
 * compared column refuses it as the SQL read would (`NOT (x = ?)` is unknown).
 * Branch on `auth` to scope a forbid to roles:
 * `when: ({ auth }) => (auth.can(moderate) ? undefined : { archived: true })`.
 * @example
 * ```ts
 * forbid({ table: "docs", on: "update", when: () => ({ archived: true }) });
 * forbid({ table: "docs", on: "read", when: ({ auth }) => auth.identity?.suspended === true });
 * ```
 */
export const forbid = <Context = unknown>(input: DefinePolicyInput<Context>): Policy<Context> => {
    return { effect: "forbid", on: input.on, table: input.table, when: input.when };
};

/**
 * Declare a named permission a policy can check with `ctx.auth.can(...)`. Grant
 * it to a role through `defineRole`'s `permissions`, register those roles with
 * the middleware via `rls(policies, { roles })`, then check it in a policy with
 * `when: ({ auth }) => auth.can(permission)`. See the `./index` JSDoc for a
 * worked example.
 */
export const definePermission = (name: string, options: Omit<Permission, "name"> = {}): Permission => {
    return { name, ...options };
};

/**
 * Collect a list of policies into the structure the `rls()` middleware
 * consumes. Multiple read policies on the same table OR together (any one
 * matching reveals the row); multiple write policies for the same `(table,
 * op)` AND together (every one must allow). A `forbid(...)` policy that
 * refuses overrides both. The decision never depends on list order — see
 * `./middleware`.
 *
 * Validates against an **accidentally duplicated policy** — the same
 * `(table, on)` registered with the *same* decision function (a copy-paste, or
 * the same policy object spread in twice). Because multiple DISTINCT policies
 * per `(table, on)` are intentional, the check keys on the `when` reference too:
 * only a reference-identical `when` for the same `(table, on)` is a real
 * duplicate. Throws at module load so the misconfiguration surfaces immediately
 * rather than as a silently double-evaluated predicate at request time.
 */
export const definePolicies = <Context = unknown>(policies: ReadonlyArray<Policy<Context>>): ReadonlyArray<Policy<Context>> => {
    const seenWhenByKey = new Map<string, Set<Policy<Context>["when"]>>();

    for (const policy of policies) {
        // JSON-encoded composite so a table name can never collide with a
        // separate `(table, on)` pair — a missed duplicate would silently
        // double-evaluate a policy predicate, so the key is collision-proof.
        // The effect is part of the key: a forbid and a grant sharing one `when` mean opposite things.
        const key = JSON.stringify([policy.table, policy.on, policy.effect ?? "allow"]);
        const whens = seenWhenByKey.get(key) ?? new Set<Policy<Context>["when"]>();

        if (whens.has(policy.when)) {
            throw new LunoraError(
                "INTERNAL",
                `definePolicies: duplicate policy for (table "${policy.table}", on "${policy.on}") — the same decision function is registered more than once. ` +
                    "Multiple distinct policies per (table, on) are allowed (reads OR, writes AND); remove the duplicate.",
            );
        }

        whens.add(policy.when);
        seenWhenByKey.set(key, whens);
    }

    return policies;
};

export const defineRole = (name: string, options: Omit<Role, "name"> = {}): Role => {
    return { name, ...options };
};
