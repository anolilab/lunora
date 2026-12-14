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
type ExplainProcedureAccessInput = Omit<ExplainAccessInput, "policies" | "roles">;

/** One `.use(rls(...))` step: the policies and roles that step was given. */
interface RlsStep {
    readonly policies: ReadonlyArray<Policy>;
    readonly roles: ReadonlyArray<Role>;
}

/** A registered procedure, as the builder returns it; `rls` is absent when its chain has no `rls()` step. */
interface RlsProcedure {
    readonly rls?: { readonly tags: ReadonlyArray<RlsStep> };
}

interface ProcedureAccessExplanation {
    /** `true` only for an `allow` decision. */
    readonly allowed: boolean;
    readonly decision: "allow" | "deny" | "filter";
    /** The read filter every step together narrows to, set when `decision` is `filter`. */
    readonly filter?: WhereInput;
    readonly reason: string;
    /** One explanation per `rls()` step, in chain order; it ends at the first step that denies, as a request does. */
    readonly steps: ReadonlyArray<AccessExplanation>;
}

/**
 * Explain each step and AND them: one denial denies, the filters of the steps that
 * filter all apply, and only a chain whose every step allows allows.
 */
const explainRlsSteps = (steps: ReadonlyArray<RlsStep>, input: ExplainProcedureAccessInput): ProcedureAccessExplanation => {
    if (steps.length === 0) {
        throw new LunoraError("BAD_REQUEST", "the procedure has no .use(rls(...)) step, so no RLS policy decides its access");
    }

    const explained: AccessExplanation[] = [];

    for (const step of steps) {
        const explanation = explainAccess({ ...input, policies: step.policies, roles: step.roles });

        explained.push(explanation);

        if (explanation.decision === "deny") {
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
 *
 * Policies see `ctx` only as `input.ctx`; a value an upstream middleware would have put there is
 * absent unless passed.
 */
const explainProcedureAccess = (procedure: RlsProcedure, input: ExplainProcedureAccessInput): ProcedureAccessExplanation =>
    explainRlsSteps(procedure.rls?.tags ?? [], input);

export type { ExplainProcedureAccessInput, ProcedureAccessExplanation, RlsProcedure, RlsStep };
export { explainProcedureAccess, explainRlsSteps };
