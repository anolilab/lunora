/**
 * Explain an RLS decision for a registered procedure rather than one policy list:
 * every `.use(rls(...))` step the procedure's chain carries, combined the way a
 * request combines them. The Studio, the CLI and the MCP server reach this through
 * the `__lunora_admin__:explainAccess` op, which reads the procedure's hoisted
 * `fn.rls`, so each of them shows the same verdict for the same question.
 */
import { LunoraError } from "@lunora/errors";

import { assertWhereScope } from "../mask/middleware";
import type { AccessExplanation, ExplainAccessInput } from "./explain";
import { callerPolicyContext, explainAccess, explainAccessWithReadWhere } from "./explain";
import type { ExplainLayer } from "./explain-layers";
import { computeReadBaseWhere, intersectBaseWheres, mergeBaseWhere } from "./middleware";
import type { Policy, Role, WhereInput } from "./types";
import { containsRelationPredicate, provesWhere, refutesWhere } from "./where-match";

/**
 * What to explain: {@link ExplainAccessInput} without the policies and roles, which the procedure supplies,
 * and without `schema`: one step's view of the `.rls("required")` guard is not the procedure's, as another
 * step may cover the table, so `rlsRequired` and `rlsProtectedTables` carry the guard here.
 */
type ExplainProcedureAccessInput = Omit<ExplainAccessInput, "policies" | "roles" | "schema"> & {
    /** `true` for `ctx.db.restore`, an `operation: "update"` whose current row is soft-deleted. */
    restore?: boolean;

    /**
     * The tables an `.rls("required")` schema protects, every one not `.public()`. The store gates the
     * table a read filter's relation reaches as it resolves it, so a relation needs them judged too.
     */
    rlsProtectedTables?: ReadonlyArray<string>;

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
     * One explanation per `rls()` step a request runs, in chain order. A read runs every step, unless
     * a mask() refuses the filters of the steps after it first; a write runs the steps after the
     * chain's last mask() first and stops at the first that denies, as a request does, and an update
     * or delete skips the steps that cannot see the current row. When the `.rls("required")` guard refuses the operation, only the steps that ran
     * before it: none, except the steps after a mask(), as an insert's judge the row and a read's
     * compute their filters first.
     */
    readonly steps: ReadonlyArray<AccessExplanation & { /** The step's 1-based place among the chain's rls() steps. */ readonly step: number }>;
}

/** The masked columns of the mask() a wrapper reads through: the table's own, and every table's for a relation hop. */
interface MaskScope {
    readonly anywhere: ReadonlySet<string>;
    readonly root: ReadonlySet<string>;
}

/** One explained step, with the read filter it hands down whatever row was given. */
interface ExplainedStep {
    readonly explanation: AccessExplanation;
    readonly index: number;
    readonly readWhere?: WhereInput;
}

/**
 * The step indices of each `ctx.db` wrapper the chain builds for this caller, innermost first, and
 * the scope of the mask() each wrapper after the first reads through. A `mask()` that wraps `ctx.db`
 * starts a new wrapper; one the caller bypasses wraps nothing.
 */
const wrappersOf = (
    layers: ReadonlyArray<ExplainLayer>,
    input: ExplainProcedureAccessInput,
): { masks: ReadonlyArray<MaskScope | undefined>; storage: boolean; wrappers: number[][] } => {
    const wrappers: number[][] = [[]];
    const masks: (MaskScope | undefined)[] = [undefined];
    let step = 0;
    let storageAhead = false;
    let storage = false;

    for (const layer of layers) {
        // Ahead of every rls() step and with no guard to reach, a copied ctx.db changes no verdict,
        // unless a read filter's relation reaches a protected table (see assertRelationsCovered).
        if (layer.kind === "storage") {
            storageAhead ||= step > 0 || input.rlsRequired === true;
            storage ||= step === 0;
        } else if (layer.kind === "rls") {
            if (storageAhead) {
                throw new LunoraError(
                    "BAD_REQUEST",
                    "cannot explain the procedure: a storageRules() step ahead of an rls() step replaces ctx.db on a request that has ctx.storage, which splits the rls() chain as a mask() does, and the explainer cannot tell whether the request has it",
                );
            }

            wrappers.at(-1)?.push(step);
            step += 1;
        } else if (layer.bypass?.(callerPolicyContext(input, layer.roles)) !== true) {
            wrappers.push([]);
            masks.push({
                anywhere: new Set([...layer.columns.values()].flatMap((columns) => [...columns])),
                root: layer.columns.get(input.table) ?? new Set(),
            });
        }
    }

    return { masks, storage, wrappers };
};

type Chain = ReturnType<typeof wrappersOf>;

/** The mask's refusal of a read filter, as the live mask words it, or `undefined` when it lets the filter through. */
const maskRefusal = (where: WhereInput | undefined, scope: MaskScope | undefined, table: string): string | undefined => {
    // A mask that masks no column skips its where check entirely, the depth limit included.
    if (scope === undefined || scope.anywhere.size === 0) {
        return undefined;
    }

    try {
        assertWhereScope(where, scope.root, scope.anywhere, table, "findMany");
    } catch (error) {
        if (error instanceof LunoraError && error.code === "MASK_UNSUPPORTED") {
            return error.message;
        }

        throw error;
    }

    return undefined;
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

/**
 * Throw when a read filter crosses a relation and a table the `.rls("required")` schema protects has no
 * read policy in the wrappers whose relation filter reaches the store: the store refuses a relation into
 * such a table with `RLS_REQUIRED` as it resolves it, and which table a relation reaches only the store
 * knows. A list read hands every wrapper's relation filter down, joined; a row lookup (`reach` of
 * `"lookup"`) reads through the innermost wrapper's alone.
 */
const assertRelationsCovered = (
    steps: ReadonlyArray<RlsStep>,
    input: ExplainProcedureAccessInput,
    { storage, wrappers }: Pick<Chain, "storage" | "wrappers">,
    reach: "list" | "lookup",
    filters: ReadonlyArray<WhereInput | undefined>,
): void => {
    if (
        input.rlsProtectedTables === undefined ||
        input.rlsProtectedTables.length === 0 ||
        !filters.some((filter) => filter !== undefined && containsRelationPredicate(filter))
    ) {
        return;
    }

    if (storage) {
        throw new LunoraError(
            "BAD_REQUEST",
            `cannot explain the ${input.operation}: a read filter crosses a relation, which can reach a protected table, and a storageRules() step replaces ctx.db on a request that has ctx.storage with a copy whose relations the .rls("required") guard gates, and the explainer cannot tell whether the request has it`,
        );
    }

    const covering = reach === "list" ? wrappers.flat() : (wrappers[0] ?? []);
    const uncovered = input.rlsProtectedTables.filter(
        (table) => !covering.some((index) => steps[index]?.policies.some((policy) => policy.table === table && policy.on === "read")),
    );

    if (uncovered.length > 0) {
        throw new LunoraError(
            "BAD_REQUEST",
            `cannot explain the ${input.operation}: a read filter crosses a relation, which fails with RLS_REQUIRED if it reaches a protected table no rls() step${reach === "lookup" && wrappers.length > 1 ? " ahead of the chain's first mask() step" : ""} has a read policy for (${uncovered.map((table) => `"${table}"`).join(", ")}), and which table it reaches only the store resolves`,
        );
    }
};

/** The read filter `read`'s policies hand down, computed without checking its operands, as the request does. */
const readWhereOf = (read: ExplainAccessInput): WhereInput | undefined => {
    const tablePolicies = read.policies.filter((policy) => policy.table === read.table);

    return tablePolicies.some((policy) => policy.on === "read") ? computeReadBaseWhere(tablePolicies, callerPolicyContext(read, read.roles)) : undefined;
};

/** A step whose filter the explainer cannot judge, standing in until a mask() refuses that filter or the store's error is thrown. */
const unvalidatedRead = (problem: string): AccessExplanation => {
    return {
        allowed: false,
        decision: "filter",
        denied: [],
        evaluated: [],
        matched: [],
        reason: `returned a filter the store refuses (${problem})`,
    };
};

/** Explain one step's read; a filter whose operands the store would refuse is pushed onto `operandErrors` instead. */
const explainReadStep = (step: RlsStep, index: number, input: ExplainProcedureAccessInput, operandErrors: LunoraError[]): ExplainedStep => {
    const read = { ...input, operation: "read" as const, policies: step.policies, roles: step.roles };

    try {
        return { index, ...explainAccessWithReadWhere(read) };
    } catch (error) {
        if (!(error instanceof LunoraError && error.code === "BAD_REQUEST")) {
            throw error;
        }

        operandErrors.push(error);

        return { explanation: unvalidatedRead(error.message), index, readWhere: readWhereOf(read) };
    }
};

/**
 * Explain a list read through the wrappers below `upTo`, as a request runs it: the outermost wrapper
 * computes every one of its steps' filters and hands them down through its mask(), which refuses one
 * that tests a masked column before the wrappers inside it run any policy.
 */
const explainReads = (
    steps: ReadonlyArray<RlsStep>,
    input: ExplainProcedureAccessInput,
    wrappers: ReadonlyArray<ReadonlyArray<number>>,
    masks: ReadonlyArray<MaskScope | undefined>,
    upTo: number,
): { explained: ExplainedStep[]; operandError?: LunoraError; refused?: { entry: ExplainedStep; message: string } } => {
    const explained: ExplainedStep[] = [];
    // A row's operand error surfaces only once the filter reaches the store, after every mask() passed it.
    const operandErrors: LunoraError[] = [];
    // The filter each mask() is handed: a wrapper ANDs its own steps' filters ahead of the ones handed to it.
    let handed: WhereInput | undefined;

    for (let wrapper = upTo - 1; wrapper >= 0; wrapper -= 1) {
        const own: ExplainedStep[] = [];

        for (const index of wrappers[wrapper] ?? []) {
            own.push(explainReadStep(steps[index] as RlsStep, index, input, operandErrors));
        }

        explained.push(...own);
        // An empty filter stays in the AND, as the wrapper keeps it there, where it adds a level of nesting.
        handed = mergeBaseWhere(handed, intersectBaseWheres(own.flatMap(({ readWhere }) => (readWhere === undefined ? [] : [readWhere]))));

        const message = maskRefusal(handed, masks[wrapper], input.table);

        if (message !== undefined) {
            // The step whose own filter the mask refuses; a depth refusal of the joined filters names the last one joined.
            const entry =
                explained.find((candidate) => maskRefusal(candidate.readWhere, masks[wrapper], input.table) === message) ?? own.at(-1) ?? explained.at(-1);

            if (entry !== undefined) {
                return { explained, refused: { entry, message } };
            }
        }
    }

    // Returned, not thrown: only the store reports it, so a guard ahead of the store refuses first.
    return operandErrors.length > 0 ? { explained, operandError: operandErrors[0] } : { explained };
};

/** As {@link explainReads}, but throws the operand error the store reports when no mask() refuses the read first. */
const explainReadsToStore = (...args: Parameters<typeof explainReads>): ReturnType<typeof explainReads> => {
    const result = explainReads(...args);

    if (result.refused === undefined && result.operandError !== undefined) {
        throw result.operandError;
    }

    return result;
};

/** The explained steps, in chain order, each with its 1-based place among the chain's rls() steps. */
const numbered = (explained: ReadonlyArray<ExplainedStep>): ProcedureAccessExplanation["steps"] =>
    explained
        .toSorted((left, right) => left.index - right.index)
        .map(({ explanation, index }) => {
            return { ...explanation, step: index + 1 };
        });

/** The `.rls("required")` guard's refusal, after the `steps` that ran before the operation reached it. */
const guardDenial = (input: ExplainProcedureAccessInput, refusal: string, steps: ProcedureAccessExplanation["steps"]): ProcedureAccessExplanation => {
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
    explained: ReadonlyArray<ExplainedStep>,
    reasonOf: (entry: ExplainedStep) => string,
    input: ExplainProcedureAccessInput,
    refusal: string | undefined,
): ProcedureAccessExplanation => {
    const ordered = explained.toSorted((left, right) => left.index - right.index);
    const stepExplanations = numbered(ordered);
    const denied = ordered.find(({ explanation }) => explanation.decision === "deny");

    if (denied !== undefined) {
        return { allowed: false, decision: "deny", reason: reasonOf(denied), steps: stepExplanations };
    }

    if (refusal !== undefined) {
        return guardDenial(input, refusal, stepExplanations);
    }

    const filtering = ordered.filter(({ explanation }) => explanation.decision === "filter");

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

    return { allowed: true, decision: "allow", reason: ordered.map((entry) => reasonOf(entry)).join("; "), steps: stepExplanations };
};

/** Whether a SQL read with every one of `filters` returns `row`; `undefined` when only the store can say. */
const sqlSight = (row: Record<string, unknown> | undefined, filters: ReadonlyArray<WhereInput>): boolean | undefined => {
    if (row !== undefined && filters.some((filter) => refutesWhere(row, filter))) {
        return false;
    }

    return row !== undefined && filters.every((filter) => provesWhere(row, filter)) ? true : undefined;
};

/**
 * Whether the wrapper at `wrapper` sees an update's or delete's current row: it looks the row up through
 * the wrappers inside it, and on a miss hands the write to them without running its own policies.
 * `refused` when a mask() among them refuses that lookup's filter, which fails the write.
 *
 * The lookup is a `get`: each wrapper asks the one inside it first and runs its own read policies, as
 * a SQL filter through its mask(), only on a hit. So the innermost wrapper answers first, and the verdict
 * must hold under SQL, whose text matching folds case where JavaScript does not.
 */
const currentRowSight = (
    steps: ReadonlyArray<RlsStep>,
    input: ExplainProcedureAccessInput,
    chain: Chain,
    wrapper: number,
): { refused: { entry: ExplainedStep; message: string } } | { seen: boolean } => {
    const { masks, wrappers } = chain;
    const indeterminate = (): LunoraError =>
        new LunoraError(
            "BAD_REQUEST",
            `cannot explain the ${input.operation}: whether the rls() steps ahead of step ${String((wrappers[wrapper]?.[0] ?? 0) + 1)} show the current row depends on what only the store resolves (a relation predicate, or a text match whose case folding the store decides)`,
        );

    for (let inner = 0; inner < wrapper; inner += 1) {
        const members = wrappers[inner] ?? [];
        // This wrapper's filter goes through every mask() inside it, joined with the filters of the ones inside.
        const { explained, refused } = explainReadsToStore(steps, input, wrappers, masks, inner + 1);
        const filters = explained.flatMap(({ index, readWhere }) => (members.includes(index) && readWhere !== undefined ? [readWhere] : []));

        // No read filter of its own: it returns the row it got from inside. An empty filter is still a
        // lookup, and one that leaves soft-deleted rows out.
        if (filters.length > 0) {
            if (refused !== undefined) {
                return { refused };
            }

            if (input.restore === true) {
                throw new LunoraError(
                    "BAD_REQUEST",
                    "cannot explain the restore: an rls() step after a mask() looks the soft-deleted row up through a read filter, and whether the store's soft-delete scope leaves it out is the store's to say",
                );
            }

            assertRelationsCovered(steps, input, chain, "lookup", filters);

            const seen = sqlSight(input.row, filters);

            if (seen === undefined) {
                throw indeterminate();
            }

            if (!seen) {
                return { seen };
            }
        }
    }

    return { seen: true };
};

/** A step's reason: a single step keeps its own word for word; with several, each says which step it came from. */
const reasonFor =
    (steps: ReadonlyArray<RlsStep>) =>
    ({ explanation, index }: ExplainedStep): string =>
        steps.length === 1 ? explanation.reason : `rls() step ${String(index + 1)} of ${String(steps.length)}: ${explanation.reason}`;

/** The denial of a request a mask() fails with `MASK_UNSUPPORTED` over the `refused` step's filter; `what` says which request. */
const maskDenial = (
    reasonOf: (entry: ExplainedStep) => string,
    explained: ReadonlyArray<ExplainedStep>,
    refused: { entry: ExplainedStep; message: string },
    what: string,
): ProcedureAccessExplanation => {
    return {
        allowed: false,
        decision: "deny",
        reason: `${reasonOf(refused.entry)}, but a mask() ahead of it refuses that filter (${refused.message}), so ${what}`,
        steps: numbered(explained),
    };
};

/** What a list read the mask() refuses fails with; query() is told apart, as it filters the masked rows instead. */
const READ_MASK_FAILURE =
    "a findMany, findFirst or count through ctx.db fails with MASK_UNSUPPORTED; a query() read runs the filter over the masked rows instead, which the explainer cannot rebuild";

/**
 * A read the `.rls("required")` guard refuses `refusal`: first a mask()'s refusal of the filters of
 * the wrappers outside it, which a request meets on the way to the guard, else the guard's denial after
 * the steps of those outer wrappers, which computed their filters before it.
 */
const readGuardDenial = (
    steps: ReadonlyArray<RlsStep>,
    input: ExplainProcedureAccessInput,
    { masks, wrappers }: Chain,
    refusal: string,
): ProcedureAccessExplanation => {
    // An operand the store refuses would reach it only past the guard, which refuses the read first;
    // an error a policy throws itself is thrown as the outer wrapper computes its filter.
    const { explained, refused } = explainReads(steps, input, wrappers, masks, wrappers.length);

    if (refused !== undefined) {
        return maskDenial(reasonFor(steps), explained, refused, READ_MASK_FAILURE);
    }

    const [innermost = []] = wrappers;

    return guardDenial(input, refusal, numbered(explained.filter(({ index }) => !innermost.includes(index))));
};

/** Explain one wrapper's steps of a write into `explained`, in chain order; `true` once one denies, where the write stops. */
const explainWrapperWrite = (
    steps: ReadonlyArray<RlsStep>,
    input: ExplainProcedureAccessInput,
    members: ReadonlyArray<number>,
    explained: ExplainedStep[],
): boolean => {
    for (const index of members) {
        const step = steps[index] as RlsStep;
        const explanation = explainAccess({ ...input, policies: step.policies, roles: step.roles });

        explained.push({ explanation, index });

        if (explanation.decision === "deny") {
            return true;
        }
    }

    return false;
};

/**
 * Explain a write: the outermost wrapper first, each wrapper's steps in chain order, stopping at the
 * first denial. A guard `refusal` leaves an insert to the wrappers outside the innermost one. An
 * update's or delete's wrapper that cannot see the current row hands the write on unjudged.
 */
const explainWrites = (
    steps: ReadonlyArray<RlsStep>,
    input: ExplainProcedureAccessInput,
    chain: Chain,
    refusal: string | undefined,
): ProcedureAccessExplanation => {
    const { masks, wrappers } = chain;
    const reasonOf = reasonFor(steps);
    const readsCurrentRow = input.operation === "update" || input.operation === "delete";
    const explained: ExplainedStep[] = [];

    for (let wrapper = wrappers.length - 1; wrapper >= (refusal === undefined ? 0 : 1); wrapper -= 1) {
        // A wrapper with no policy for the table hands the write on without looking the row up.
        const gates = (wrappers[wrapper] ?? []).some((index) => steps[index]?.policies.some((policy) => policy.table === input.table));
        const sight = readsCurrentRow && wrapper > 0 && gates ? currentRowSight(steps, input, chain, wrapper) : { seen: true };

        if ("refused" in sight) {
            return maskDenial(reasonOf, explained, sight.refused, `the ${input.operation}'s lookup of the current row fails with MASK_UNSUPPORTED`);
        }

        if (sight.seen) {
            assertPreImageExplainable(
                steps,
                input,
                wrappers[wrapper] ?? [],
                masks.slice(1, wrapper + 1).flatMap((scope) => [...(scope?.root ?? [])]),
            );

            if (explainWrapperWrite(steps, input, wrappers[wrapper] ?? [], explained)) {
                break;
            }
        }
    }

    return combineSteps(explained, reasonOf, input, refusal);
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

    const chain = wrappersOf(layers, input);
    const refusal = input.rlsRequired === true ? guardRefusal(steps, input, chain.wrappers) : undefined;

    // An insert reaches the guard only once the wrappers outside the innermost one have judged the row
    // against their own policies, so their denial comes first. Every other operation reads through the
    // innermost wrapper before any outer policy runs.
    if (refusal !== undefined && input.operation !== "insert") {
        return input.operation === "read" && chain.wrappers.length > 1 ? readGuardDenial(steps, input, chain, refusal) : guardDenial(input, refusal, []);
    }

    if (input.operation !== "read") {
        return explainWrites(steps, input, chain, refusal);
    }

    const { explained, refused } = explainReadsToStore(steps, input, chain.wrappers, chain.masks, chain.wrappers.length);

    if (refused === undefined) {
        assertRelationsCovered(
            steps,
            input,
            chain,
            "list",
            explained.map(({ readWhere }) => readWhere),
        );
    }

    // Only the filter-based reads hand the filter to the mask; query() runs it over the masked rows instead.
    return refused === undefined
        ? combineSteps(explained, reasonFor(steps), input, undefined)
        : maskDenial(reasonFor(steps), explained, refused, READ_MASK_FAILURE);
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
