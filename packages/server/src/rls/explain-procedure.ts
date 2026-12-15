/**
 * Explain an RLS decision for a registered procedure rather than one policy list:
 * every `.use(rls(...))` step the procedure's chain carries, combined the way a
 * request combines them. The Studio, the CLI and the MCP server reach this through
 * the `__lunora_admin__:explainAccess` op, which reads the procedure's hoisted
 * `fn.rls`, so each of them shows the same verdict for the same question.
 */
import { LunoraError } from "@lunora/errors";

import type { AccessExplanation, ExplainAccessInput } from "./explain";
import { callerPolicyContext, explainAccess } from "./explain";
import type { ExplainLayer } from "./explain-layers";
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
     * One explanation per `rls()` step a request runs, in chain order. A read runs every step; a write
     * runs the steps after the chain's last mask() first and stops at the first that denies, as a
     * request does. When the `.rls("required")` guard refuses the operation, only the steps that ran
     * before it: none, except an insert's steps after a mask(), which judge the row first.
     */
    readonly steps: ReadonlyArray<AccessExplanation>;
}

/**
 * The step indices of each `ctx.db` wrapper the chain builds for this caller, innermost first, and
 * the columns of `input.table` each wrapper reads masked: those of every mask() inside it. A
 * `mask()` that wraps `ctx.db` starts a new wrapper; one the caller bypasses wraps nothing.
 */
const wrappersOf = (layers: ReadonlyArray<ExplainLayer>, input: ExplainProcedureAccessInput): { masked: string[][]; wrappers: number[][] } => {
    const wrappers: number[][] = [[]];
    const masked: string[][] = [[]];
    let step = 0;

    for (const layer of layers) {
        if (layer.kind === "rls") {
            wrappers.at(-1)?.push(step);
            step += 1;
        } else if (layer.bypass?.(callerPolicyContext(input, layer.roles)) !== true) {
            wrappers.push([]);
            masked.push([...(masked.at(-1) ?? []), ...(layer.columns.get(input.table) ?? [])]);
        }
    }

    return { masked, wrappers };
};

/** The columns, by their root, that a read filter tests, as the mask's `where` guard walks it. */
const filterColumns = (where: unknown, columns: Set<string> = new Set()): Set<string> => {
    if (Array.isArray(where)) {
        for (const clause of where) {
            filterColumns(clause, columns);
        }
    } else if (where !== null && typeof where === "object") {
        for (const [key, value] of Object.entries(where)) {
            if (key === "AND" || key === "OR" || key === "NOT") {
                filterColumns(value, columns);
            } else if (!key.startsWith("__")) {
                columns.add(key.split(".")[0] as string);
            }
        }
    }

    return columns;
};

/**
 * Why the `.rls("required")` guard refuses the operation before any policy runs, or `undefined` when
 * it lets the operation through to the policies.
 */
const guardRefusal = (
    steps: ReadonlyArray<RlsStep>,
    input: ExplainProcedureAccessInput,
    wrappers: ReadonlyArray<ReadonlyArray<number>>,
): string | undefined => {
    const [innermost = []] = wrappers;
    const namesTable = (index: number, on?: Policy["on"]): boolean =>
        (steps[index]?.policies ?? []).some((policy) => policy.table === input.table && (on === undefined || policy.on === on));
    const ahead = wrappers.length > 1 ? " ahead of the chain's first mask() step" : "";

    // The rls() middleware hands a read to the unguarded writer only for a table it has a read policy
    // for, and a write only for a table it has any policy for; everything else reaches the guard.
    if (!innermost.some((index) => namesTable(index, input.operation === "read" ? "read" : undefined))) {
        return `no rls() step${ahead} has ${input.operation === "read" ? "a read policy" : "a policy"} for it`;
    }

    // An outer wrapper that gates the table reads the current row of an update or delete through the
    // wrappers inside it, so that read reaches the guard unless the innermost one has a read policy.
    const readsThroughInner =
        (input.operation === "update" || input.operation === "delete") && wrappers.slice(1).some((wrapper) => wrapper.some((index) => namesTable(index)));

    return readsThroughInner && !innermost.some((index) => namesTable(index, "read"))
        ? "an rls() step after a mask() step reads the current row through the steps ahead of it, none of which has a read policy for it"
        : undefined;
};

/**
 * Throw when a wrapper reads an update's or delete's current row through the mask() inside it and
 * judges it with its own policies: they see the masked row, which the explainer has no mask context
 * to rebuild, so any verdict from the stored row could be wrong.
 */
const assertPreImageExplainable = (
    steps: ReadonlyArray<RlsStep>,
    input: ExplainProcedureAccessInput,
    wrapper: ReadonlyArray<number>,
    hidden: ReadonlyArray<string>,
): void => {
    if (input.operation !== "update" && input.operation !== "delete") {
        return;
    }

    const judges = wrapper.some((member) => steps[member]?.policies.some((policy) => policy.table === input.table && policy.on === input.operation));

    if (hidden.length > 0 && judges) {
        throw new LunoraError(
            "BAD_REQUEST",
            `cannot explain the ${input.operation}: an rls() step after a mask() that masks ${hidden.map((column) => `"${column}"`).join(", ")} of "${input.table}" judges the current row as the mask returns it, which the explainer cannot rebuild`,
        );
    }
};

/** The first explained step whose read filter tests a column `hiddenFor` its step says is masked. */
const maskedFilter = (
    explained: ReadonlyArray<{ explanation: AccessExplanation; index: number }>,
    hiddenFor: (index: number) => ReadonlyArray<string>,
): undefined | { column: string; entry: { explanation: AccessExplanation; index: number } } => {
    for (const entry of explained) {
        const hidden = new Set(hiddenFor(entry.index));
        const column = [...filterColumns(entry.explanation.filter)].find((name) => hidden.has(name));

        if (column !== undefined) {
            return { column, entry };
        }
    }

    return undefined;
};

/** The `.rls("required")` guard's refusal, after the `steps` that ran before the operation reached it. */
const guardDenial = (input: ExplainProcedureAccessInput, refusal: string, steps: ReadonlyArray<AccessExplanation>): ProcedureAccessExplanation => {
    return {
        allowed: false,
        decision: "deny",
        reason: `table "${input.table}" requires RLS (the schema is .rls("required") and the table is not .public()), and ${refusal}, so ctx.db refuses the ${input.operation} with RLS_REQUIRED`,
        steps,
    };
};

/**
 * AND the explained steps: one denial denies, then the guard's `refusal` when an insert reached it, the
 * filters of the steps that filter all apply, and only a chain whose every step allows allows.
 */
const combineSteps = (
    explained: ReadonlyArray<{ explanation: AccessExplanation; index: number }>,
    reasonOf: (entry: { explanation: AccessExplanation; index: number }) => string,
    input: ExplainProcedureAccessInput,
    refusal: string | undefined,
): ProcedureAccessExplanation => {
    const stepExplanations = explained.map(({ explanation }) => explanation);
    const denied = explained.find(({ explanation }) => explanation.decision === "deny");

    if (denied !== undefined) {
        return { allowed: false, decision: "deny", reason: reasonOf(denied), steps: stepExplanations };
    }

    if (refusal !== undefined) {
        return guardDenial(input, refusal, stepExplanations);
    }

    const filtering = explained.filter(({ explanation }) => explanation.decision === "filter");

    if (filtering.length > 0) {
        const filters = filtering.map(({ explanation }) => explanation.filter ?? {});

        return {
            allowed: false,
            decision: "filter",
            filter: filters.length === 1 ? filters[0] : { AND: filters },
            reason: filtering.map((entry) => reasonOf(entry)).join("; "),
            steps: stepExplanations,
        };
    }

    return { allowed: true, decision: "allow", reason: explained.map((entry) => reasonOf(entry)).join("; "), steps: stepExplanations };
};

/**
 * Explain each step and AND them as {@link combineSteps} does.
 *
 * `layers` says where the chain's `mask()` steps sit. A step after a mask wraps the mask's writer,
 * which does not carry the guard's unwrap key, so its policy table still reaches the
 * `.rls("required")` guard: only the innermost wrapper's policies let an operation past it.
 */
const explainRlsSteps = (
    steps: ReadonlyArray<RlsStep>,
    input: ExplainProcedureAccessInput,
    layers: ReadonlyArray<ExplainLayer> = steps.map((tag): ExplainLayer => {
        return { kind: "rls", tag };
    }),
): ProcedureAccessExplanation => {
    if (steps.length === 0) {
        throw new LunoraError("BAD_REQUEST", "the procedure has no .use(rls(...)) step, so no RLS policy decides its access");
    }

    const { rlsRequired, ...explainInput } = input;
    const { masked, wrappers } = wrappersOf(layers, input);
    const refusal = rlsRequired === true ? guardRefusal(steps, input, wrappers) : undefined;

    // An insert reaches the guard only once the wrappers outside the innermost one have judged the row
    // against their own policies, so their denial comes first. Every other operation reads through the
    // innermost wrapper before any outer policy runs.
    if (refusal !== undefined && input.operation !== "insert") {
        return guardDenial(input, refusal, []);
    }

    // A request's read computes every step's read filter, so a later policy that throws fails the read
    // even after an earlier step admitted no row. A write is checked by the outermost wrapper first, each
    // wrapper's steps in chain order, and stops at the first denial.
    const writeWrappers = refusal === undefined ? wrappers : wrappers.slice(1);
    const order = input.operation === "read" ? steps.map((_, index) => index) : writeWrappers.toReversed().flat();
    const wrapperOf = (index: number): number => wrappers.findIndex((wrapper) => wrapper.includes(index));
    const explained: { explanation: AccessExplanation; index: number }[] = [];

    for (const index of order) {
        const step = steps[index] as RlsStep;
        const wrapper = wrapperOf(index);

        assertPreImageExplainable(steps, input, wrappers[wrapper] ?? [], masked[wrapper] ?? []);

        const explanation = explainAccess({ ...explainInput, policies: step.policies, roles: step.roles });

        explained.push({ explanation, index });

        if (explanation.decision === "deny" && input.operation !== "read") {
            break;
        }
    }

    explained.sort((left, right) => left.index - right.index);

    // A single step keeps its own reason word for word; with several, each reason says which step it came from.
    const reasonOf = ({ explanation, index }: { explanation: AccessExplanation; index: number }): string =>
        steps.length === 1 ? explanation.reason : `rls() step ${String(index + 1)} of ${String(steps.length)}: ${explanation.reason}`;
    const stepExplanations = explained.map(({ explanation }) => explanation);

    // A read hands every filter of a wrapper after a mask() down through that mask, which refuses one
    // that tests a masked column before any row is read, even when another step denies.
    const refused = input.operation === "read" ? maskedFilter(explained, (index) => masked[wrapperOf(index)] ?? []) : undefined;

    if (refused !== undefined) {
        return {
            allowed: false,
            decision: "deny",
            reason: `${reasonOf(refused.entry)}, but its filter tests column "${refused.column}", which a mask() ahead of it masks, so ctx.db refuses the read with MASK_UNSUPPORTED`,
            steps: stepExplanations,
        };
    }

    return combineSteps(explained, reasonOf, input, refusal);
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
