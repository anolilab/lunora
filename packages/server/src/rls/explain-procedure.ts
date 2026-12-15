/**
 * Explain an RLS decision for a registered procedure rather than one policy list:
 * every `.use(rls(...))` step the procedure's chain carries, combined the way a
 * request combines them. The Studio, the CLI and the MCP server reach this through
 * the `__lunora_admin__:explainAccess` op, which reads the procedure's hoisted
 * `fn.rls`, so each of them shows the same verdict for the same question.
 */
import { LunoraError } from "@lunora/errors";

import type { AccessExplanation, ExplainAccessInput } from "./explain";
import { explainAccess } from "./explain";
import type { Policy, Role, WhereInput } from "./types";

/** What to explain: {@link ExplainAccessInput} without the policies and roles, which the procedure supplies. */
type ExplainProcedureAccessInput = Omit<ExplainAccessInput, "policies" | "roles"> & {
    /**
     * `true` when the schema is `.rls("required")` and `table` is not `.public()`. The guarded
     * `ctx.db` then refuses (`RLS_REQUIRED`) a read that no step has a read policy for, and a write
     * that no step has any policy for the table for, before any policy runs.
     */
    rlsRequired?: boolean;
};

/** One `.use(rls(...))` step: the policies and roles that step was given. */
interface RlsStep {
    readonly policies: ReadonlyArray<Policy>;
    readonly roles: ReadonlyArray<Role>;
}

/**
 * A registered procedure, as the builder returns it; `rls` is absent when its chain has no `rls()` step.
 * `object &` keeps it from being a weak type: the builder's registration types do not declare `rls`,
 * and a type of optional properties alone would refuse them.
 */
type RlsProcedure = object & {
    readonly rls?: { readonly explain?: (input: ExplainProcedureAccessInput) => ProcedureAccessExplanation; readonly tags: ReadonlyArray<RlsStep> };
};

interface ProcedureAccessExplanation {
    /** `true` only for an `allow` decision. */
    readonly allowed: boolean;
    readonly decision: "allow" | "deny" | "filter";
    /** The read filter every step together narrows to, set when `decision` is `filter`. */
    readonly filter?: WhereInput;
    readonly reason: string;

    /**
     * One explanation per `rls()` step, in chain order. A write's ends at the first step that denies, as
     * a request's does; a read runs every step, as a request's read does. Empty when the `.rls("required")` guard refuses the operation before any policy runs.
     */
    readonly steps: ReadonlyArray<AccessExplanation>;
}

/**
 * Explain each step and AND them: one denial denies, the filters of the steps that
 * filter all apply, and only a chain whose every step allows allows.
 *
 * `guardSteps` counts the leading steps no `mask()` precedes. A step after a mask wraps the mask's
 * writer, which does not carry the guard's unwrap key, so its policy table still reaches the
 * `.rls("required")` guard: only the leading steps' policies let an operation past it.
 */
const explainRlsSteps = (steps: ReadonlyArray<RlsStep>, input: ExplainProcedureAccessInput, guardSteps: number = steps.length): ProcedureAccessExplanation => {
    if (steps.length === 0) {
        throw new LunoraError("BAD_REQUEST", "the procedure has no .use(rls(...)) step, so no RLS policy decides its access");
    }

    const { rlsRequired, ...explainInput } = input;
    // The rls() middleware hands a read to the unguarded writer only for a table it has a read policy
    // for, and a write only for a table it has any policy for; everything else reaches the guard.
    const authorizes = (policy: Policy): boolean => policy.table === input.table && (input.operation !== "read" || policy.on === "read");

    if (rlsRequired === true && !steps.slice(0, guardSteps).some((step) => step.policies.some((policy) => authorizes(policy)))) {
        const missing = input.operation === "read" ? "a read policy" : "a policy";
        const ahead = guardSteps < steps.length ? " ahead of the chain's first mask() step" : "";

        return {
            allowed: false,
            decision: "deny",
            reason: `table "${input.table}" requires RLS (the schema is .rls("required") and the table is not .public()), and no rls() step${ahead} has ${missing} for it, so ctx.db refuses the ${input.operation} with RLS_REQUIRED`,
            steps: [],
        };
    }

    const explained: AccessExplanation[] = [];

    for (const step of steps) {
        const explanation = explainAccess({ ...explainInput, policies: step.policies, roles: step.roles });

        explained.push(explanation);

        // A request's read computes every step's read filter, so a later policy that throws fails the
        // read even after an earlier step admitted no row; a write stops at the first denial.
        if (explanation.decision === "deny" && input.operation !== "read") {
            break;
        }
    }

    // A single step keeps its own reason word for word; with several, each reason says which step it came from.
    const reasonOf = (explanation: AccessExplanation, index: number): string =>
        steps.length === 1 ? explanation.reason : `rls() step ${String(index + 1)} of ${String(steps.length)}: ${explanation.reason}`;
    const denied = explained.findIndex((explanation) => explanation.decision === "deny");

    if (denied !== -1) {
        return { allowed: false, decision: "deny", reason: reasonOf(explained[denied] as AccessExplanation, denied), steps: explained };
    }

    const filtering = explained.flatMap((explanation, index) => (explanation.decision === "filter" ? [{ explanation, index }] : []));

    if (filtering.length > 0) {
        const filters = filtering.map(({ explanation }) => explanation.filter ?? {});

        return {
            allowed: false,
            decision: "filter",
            filter: filters.length === 1 ? filters[0] : { AND: filters },
            reason: filtering.map(({ explanation, index }) => reasonOf(explanation, index)).join("; "),
            steps: explained,
        };
    }

    return { allowed: true, decision: "allow", reason: explained.map((explanation, index) => reasonOf(explanation, index)).join("; "), steps: explained };
};

/**
 * Explain whether RLS lets a caller run `operation` on `table` through `procedure`, across every
 * `.use(rls(...))` step its chain declares. Throws `BAD_REQUEST` for a procedure with no such step:
 * no policy decides its access, and on an `.rls("required")` schema a protected table refuses it.
 * Pass `rlsRequired` for a protected table of such a schema, so the guard's refusal is explained too.
 *
 * Policies see `ctx` only as `input.ctx`; a value an upstream middleware would have put there is
 * absent unless passed.
 */
const explainProcedureAccess = (procedure: RlsProcedure, input: ExplainProcedureAccessInput): ProcedureAccessExplanation =>
    // The hoisted explainer knows where the chain's mask() steps sit, which the tags alone do not.
    procedure.rls?.explain?.(input) ?? explainRlsSteps(procedure.rls?.tags ?? [], input);

export type { ExplainProcedureAccessInput, ProcedureAccessExplanation, RlsProcedure, RlsStep };
export { explainProcedureAccess, explainRlsSteps };
