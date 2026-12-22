import type { Arbitrary } from "fast-check";
import { array, assert as assertProperty, boolean, constant, constantFrom, integer, nat, property, record, shuffledSubarray, tuple } from "fast-check";
import { describe, expect, it } from "vitest";

import type { Policy, PolicyDecision, PolicyOperation, WhereInput } from "../src/index";
import { allowAll, definePolicy, deny, explainAccess, forbid } from "../src/index";
import { computeReadBaseWhere } from "../src/rls/middleware";
import { matchesWhere } from "../src/rls/where-match";

/**
 * The three rules every policy set obeys, whatever it holds:
 *
 * - default deny: an operation no allowing policy admits is refused, and a read no
 * read policy grants returns nothing;
 * - a forbid that refuses wins over every grant;
 * - the decision is the same for any order of the same policies.
 *
 * The verdicts come from explainAccess, which decides through the middleware's
 * own primitives (computeReadBaseWhere / evaluateWrite), and the row-less read
 * filter is checked directly against every sample row.
 */
const OPERATIONS: PolicyOperation[] = ["read", "insert", "update", "delete"];

const ROWS: Record<string, unknown>[] = [{ status: "a" }, { status: "b" }, { status: null }];

const DECISIONS: (() => PolicyDecision)[] = [
    () => true,
    () => false,
    () => undefined,
    () => {
        return { status: "a" };
    },
    () => {
        return { status: "b" };
    },
    () => {
        return { status: { ne: "a" } };
    },
    () => deny(),
    () => allowAll(),
];

interface PolicySpec {
    decision: number;
    forbids: boolean;
    on: PolicyOperation;
}

const specArbitrary: Arbitrary<PolicySpec> = record({
    decision: integer({ max: DECISIONS.length - 1, min: 0 }),
    forbids: boolean(),
    on: constantFrom(...OPERATIONS),
});

/** A fresh closure per policy, as two authored policies are never the same function. */
const build = (spec: PolicySpec): Policy => {
    const decide = DECISIONS[spec.decision] as () => PolicyDecision;
    const input = { on: spec.on, table: "docs", when: () => decide() };

    return spec.forbids ? forbid(input) : definePolicy(input);
};

const verdict = (policies: ReadonlyArray<Policy>, operation: PolicyOperation, row: Record<string, unknown>, nextRow: Record<string, unknown>): string =>
    explainAccess({ nextRow: operation === "update" ? nextRow : undefined, operation, policies, row, table: "docs" }).decision;

/** The sample rows a row-less read reveals: its filter run over every row. */
const visibleRows = (policies: ReadonlyArray<Policy>): number[] => {
    const where: undefined | WhereInput = computeReadBaseWhere(policies, { auth: { can: () => false, roles: [], userId: null }, ctx: {} });

    return ROWS.flatMap((row, index) => (where === undefined || matchesWhere(row, where) ? [index] : []));
};

/** Every (operation, row, post-image) a decision is asked about. */
const QUESTIONS = OPERATIONS.flatMap((operation) => ROWS.flatMap((row) => ROWS.map((nextRow) => [operation, row, nextRow] as const)));

const admits = (decision: PolicyDecision, row: Record<string, unknown>): boolean =>
    decision === true || (typeof decision === "object" && matchesWhere(row, decision));

describe("rls decision rules (properties)", () => {
    it("decides the same for every order of the same policies", async () => {
        expect.assertions(1);

        const run = assertProperty(
            property(
                array(specArbitrary, { maxLength: 6 }).chain((specs) =>
                    tuple(constant(specs), shuffledSubarray([...specs.keys()], { maxLength: specs.length, minLength: specs.length })),
                ),
                ([specs, order]) => {
                    const policies = specs.map((spec) => build(spec));
                    const permuted = order.map((index) => policies[index] as Policy);

                    return (
                        QUESTIONS.every(
                            ([operation, row, nextRow]) => verdict(policies, operation, row, nextRow) === verdict(permuted, operation, row, nextRow),
                        ) && JSON.stringify(visibleRows(policies)) === JSON.stringify(visibleRows(permuted))
                    );
                },
            ),
        );

        await expect(run).resolves.toBeUndefined();
    });

    it("lets a forbid that refuses win over any set of grants, wherever it sits", async () => {
        expect.assertions(1);

        const run = assertProperty(
            property(array(specArbitrary, { maxLength: 6 }), nat(), constantFrom(...OPERATIONS), (specs, at, operation) => {
                const policies = specs.map((spec) => build(spec));
                const refusing = forbid({ on: operation, table: "docs", when: () => true });
                const withForbid = [...policies.slice(0, at % (policies.length + 1)), refusing, ...policies.slice(at % (policies.length + 1))];

                return (
                    ROWS.every((row) => ROWS.every((nextRow) => verdict(withForbid, operation, row, nextRow) === "deny")) &&
                    visibleRows(withForbid).length === (operation === "read" ? 0 : visibleRows(policies).length)
                );
            }),
        );

        await expect(run).resolves.toBeUndefined();
    });

    it("refuses an operation no allowing policy admits", async () => {
        expect.assertions(1);

        const run = assertProperty(
            property(array(specArbitrary, { maxLength: 6 }), (specs) => {
                const policies = specs.map((spec) => build(spec));

                return QUESTIONS.every(([operation, row, nextRow]) => {
                    const grants = specs
                        .filter((spec) => !spec.forbids && spec.on === operation)
                        .map((spec) => (DECISIONS[spec.decision] as () => PolicyDecision)());
                    const granted = grants.some((decision) => admits(decision, row) && (operation !== "update" || admits(decision, nextRow)));
                    const readGuarded = specs.some((spec) => spec.on === "read");

                    // RLS is in force only on a table the step names, and for reads only once it has a read policy.
                    if (granted || specs.length === 0 || (operation === "read" && !readGuarded)) {
                        return true;
                    }

                    return verdict(policies, operation, row, nextRow) === "deny";
                });
            }),
        );

        await expect(run).resolves.toBeUndefined();
    });

    it("returns nothing from a read-guarded table whose read policies grant nothing", async () => {
        expect.assertions(1);

        const run = assertProperty(
            property(array(specArbitrary, { maxLength: 6 }), (specs) => {
                const nonGranting = specs.filter((spec) => spec.forbids || spec.on !== "read" || [1, 2, 6].includes(spec.decision));
                // At least one read policy, so the step guards reads.
                const policies = [...nonGranting.map((spec) => build(spec)), forbid({ on: "read", table: "docs", when: () => undefined })];

                return visibleRows(policies).length === 0;
            }),
        );

        await expect(run).resolves.toBeUndefined();
    });
});
