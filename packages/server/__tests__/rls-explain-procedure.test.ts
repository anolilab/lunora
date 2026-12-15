import { describe, expect, it } from "vitest";

import { definePolicies, definePolicy, explainProcedureAccess, initLunora, mask, rls } from "../src/index";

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

    it('denies, as the .rls("required") guard does, a read no step has a read policy for', () => {
        expect.assertions(4);

        const procedure = guarded(definePolicies([signedInInsert])) as never;
        const input = { identity: { userId: "ada" }, operation: "read" as const, table: "docs" };
        const required = explainProcedureAccess(procedure, { ...input, rlsRequired: true });

        expect(required.decision).toBe("deny");
        expect(required.reason).toMatch(/table "docs" requires RLS .* no rls\(\) step has a read policy for it/u);
        expect(required.steps).toStrictEqual([]);
        expect(explainProcedureAccess(procedure, input).decision).toBe("allow");
    });

    it('denies a write to a table no step has a policy for under .rls("required"), and lets a later step\'s policy count', () => {
        expect.assertions(3);

        const notesRead = definePolicy({ on: "read", table: "notes", when: () => true });
        const write = { identity: { userId: "ada" }, operation: "insert" as const, rlsRequired: true, row: {}, table: "docs" };
        const read = { identity: { userId: "ada" }, operation: "read" as const, rlsRequired: true, table: "docs" };

        expect(explainProcedureAccess(guarded(definePolicies([notesRead])) as never, write).reason).toMatch(/no rls\(\) step has a policy for it/u);
        expect(explainProcedureAccess(guarded(definePolicies([notesRead]), definePolicies([signedInInsert])) as never, write).decision).toBe("allow");
        expect(explainProcedureAccess(guarded(definePolicies([notesRead]), definePolicies([ownerRead])) as never, read).decision).toBe("filter");
    });

    it("takes a procedure the builder returns without a cast", () => {
        expect.assertions(1);

        // Compile-checked: `lint:types` refuses this call if the parameter type is weak.
        const typed = builders.query.use(rls(definePolicies([ownerRead]))).query(() => null);

        expect(explainProcedureAccess(typed, { identity: { userId: "ada" }, operation: "read", table: "docs" }).decision).toBe("filter");
    });

    it('denies under .rls("required") a table only an rls() step after a mask() covers, as the guard does', () => {
        expect.assertions(3);

        const notesRead = definePolicy({ on: "read", table: "notes", when: () => true });
        let chain = builders.query as unknown as Chain;

        chain = chain
            .use(rls(definePolicies([notesRead])))
            .use(mask({ docs: { ownerId: "redact" } } as never))
            .use(rls(definePolicies([ownerRead])));

        const procedure = chain.query(() => null) as never;
        const read = { identity: { userId: "ada" }, operation: "read" as const, table: "docs" };
        const required = explainProcedureAccess(procedure, { ...read, rlsRequired: true });

        expect(required.decision).toBe("deny");
        expect(required.reason).toMatch(/no rls\(\) step ahead of the chain's first mask\(\) step has a read policy/u);
        expect(explainProcedureAccess(procedure, read).decision).toBe("filter");
    });

    it("runs every step of a read, as a request does, so a later policy's failure is not hidden by a denial", () => {
        expect.assertions(1);

        const noRead = definePolicy({ on: "read", table: "docs", when: () => false });
        const throwingRead = definePolicy({
            on: "read",
            table: "docs",
            when: () => {
                throw new Error("tenant missing");
            },
        });

        expect(() =>
            explainProcedureAccess(guarded(definePolicies([noRead]), definePolicies([throwingRead])) as never, { operation: "read", table: "docs" }),
        ).toThrow(/tenant missing/u);
    });

    it("hoists the same explainer onto fn.rls for transports that cannot import @lunora/server", () => {
        expect.assertions(1);

        const fn = guarded(definePolicies([ownerRead])) as { rls: { explain: (input: unknown) => unknown } };
        const input = { identity: { userId: "ada" }, operation: "read" as const, table: "docs" };

        expect(fn.rls.explain(input)).toStrictEqual(explainProcedureAccess(fn as never, input));
    });
});
