import { describe, expect, it } from "vitest";

import { definePolicies, definePolicy, explainProcedureAccess, initLunora, rls } from "../src/index";

const builders = initLunora.dataModel<unknown>().create();

type Chain = { query: (handler: () => unknown) => unknown; use: (middleware: unknown) => Chain };

/** A registered query whose chain carries one `.use(rls(...))` per policy list, in order. */
const guarded = (...steps: ReadonlyArray<Parameters<typeof rls>[0]>): unknown => {
    let chain = builders.query as unknown as Chain;

    for (const policies of steps) {
        chain = chain.use(rls(policies));
    }

    return chain.query(() => null);
};

const ownerRead = definePolicy({
    on: "read",
    table: "docs",
    when: ({ auth }) => {
        return { ownerId: auth.userId };
    },
});
const tenantRead = definePolicy({
    on: "read",
    table: "docs",
    when: ({ auth }) => {
        return { tenantId: auth.identity?.["tenantId"] as string };
    },
});
const signedInInsert = definePolicy({ on: "insert", table: "docs", when: ({ auth }) => auth.userId !== null });
const neverInsert = definePolicy({ on: "insert", table: "docs", when: () => false });

describe("explainProcedureAccess", () => {
    it("combines the read filters of every rls() step with AND", () => {
        expect.assertions(4);

        const explanation = explainProcedureAccess(guarded(definePolicies([ownerRead]), definePolicies([tenantRead])) as never, {
            identity: { identity: { tenantId: "t1" }, userId: "ada" },
            operation: "read",
            table: "docs",
        });

        expect(explanation.decision).toBe("filter");
        expect(explanation.filter).toStrictEqual({ AND: [{ ownerId: "ada" }, { tenantId: "t1" }] });
        expect(explanation.steps).toHaveLength(2);
        expect(explanation.reason).toMatch(/^rls\(\) step 1 of 2: .*; rls\(\) step 2 of 2: /u);
    });

    it("denies when a later step denies, and stops there", () => {
        expect.assertions(3);

        const explanation = explainProcedureAccess(guarded(definePolicies([signedInInsert]), definePolicies([neverInsert])) as never, {
            identity: { userId: "ada" },
            operation: "insert",
            row: { ownerId: "ada" },
            table: "docs",
        });

        expect(explanation.allowed).toBe(false);
        expect(explanation.decision).toBe("deny");
        expect(explanation.reason).toMatch(/^rls\(\) step 2 of 2: /u);
    });

    it("keeps a single step's reason as it is", () => {
        expect.assertions(2);

        const explanation = explainProcedureAccess(guarded(definePolicies([signedInInsert])) as never, {
            identity: { userId: "ada" },
            operation: "insert",
            row: {},
            table: "docs",
        });

        expect(explanation.decision).toBe("allow");
        expect(explanation.reason).toBe(explanation.steps[0]?.reason);
    });

    it("refuses a procedure with no rls() step", () => {
        expect.assertions(1);

        const bare = (builders.query as unknown as Chain).query(() => null);

        expect(() => explainProcedureAccess(bare as never, { operation: "read", table: "docs" })).toThrow(/no \.use\(rls\(\.\.\.\)\) step/u);
    });

    it("hoists the same explainer onto fn.rls for transports that cannot import @lunora/server", () => {
        expect.assertions(1);

        const fn = guarded(definePolicies([ownerRead])) as { rls: { explain: (input: unknown) => unknown } };
        const input = { identity: { userId: "ada" }, operation: "read" as const, table: "docs" };

        expect(fn.rls.explain(input)).toStrictEqual(explainProcedureAccess(fn as never, input));
    });
});
