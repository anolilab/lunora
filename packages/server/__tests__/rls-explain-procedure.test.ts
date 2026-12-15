import { LunoraError } from "@lunora/errors";
import { describe, expect, it } from "vitest";

import composeMiddleware from "../src/builder/compose-middleware";
import { definePolicies, definePolicy, explainProcedureAccess, initLunora, mask, rls, storageRules } from "../src/index";
import { tagMaskMiddleware } from "../src/mask/policy-tag";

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
            .use(mask({ docs: { email: "redact" } } as never))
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

    it("keeps the order of mask() and rls() inside a composed bundle, as the guard sees it", () => {
        expect.assertions(2);

        const read = { identity: { userId: "ada" }, operation: "read" as const, rlsRequired: true, table: "docs" };
        const maskStep = mask({ docs: { ownerId: "redact" } } as never) as never;
        const rlsStep = rls(definePolicies([ownerRead])) as never;
        const procedure = (bundle: unknown): never => (builders.query as unknown as Chain).use(bundle).query(() => null) as never;

        expect(explainProcedureAccess(procedure(composeMiddleware([maskStep, rlsStep])), read).decision).toBe("deny");
        expect(explainProcedureAccess(procedure(composeMiddleware([rlsStep, maskStep])), read).decision).toBe("filter");
    });

    it("lets an rls() step after a mask() count for a caller the mask bypasses, as the request does", () => {
        expect.assertions(2);

        const notesRead = definePolicy({ on: "read", table: "notes", when: () => true });
        const procedure = (builders.query as unknown as Chain)
            .use(rls(definePolicies([notesRead])))
            .use(mask({ docs: { ownerId: "redact" } } as never, { bypass: ({ auth }) => auth.userId === "root" }))
            .use(rls(definePolicies([ownerRead])))
            .query(() => null) as never;
        const read = { operation: "read" as const, rlsRequired: true, table: "docs" };

        expect(explainProcedureAccess(procedure, { ...read, identity: { userId: "root" } }).decision).toBe("filter");
        expect(explainProcedureAccess(procedure, { ...read, identity: { userId: "ada" } }).decision).toBe("deny");
    });

    it("checks a write against the steps after a mask() first, as their wrapper runs first", () => {
        expect.assertions(2);

        const throwingInsert = definePolicy({
            on: "insert",
            table: "docs",
            when: () => {
                throw new Error("tenant missing");
            },
        });
        const procedure = (builders.query as unknown as Chain)
            .use(rls(definePolicies([throwingInsert])))
            .use(mask({ docs: { ownerId: "redact" } } as never))
            .use(rls(definePolicies([neverInsert])))
            .query(() => null) as never;
        const explanation = explainProcedureAccess(procedure, { identity: { userId: "ada" }, operation: "insert", row: {}, table: "docs" });

        expect(explanation.decision).toBe("deny");
        expect(explanation.reason).toMatch(/^rls\(\) step 2 of 2: /u);
    });

    it('denies under .rls("required") an update a step after a mask() gates when no earlier step can read the row', () => {
        expect.assertions(2);

        const anyUpdate = definePolicy({ on: "update", table: "docs", when: () => true });
        const anyRead = definePolicy({ on: "read", table: "docs", when: () => true });
        const procedure = (first: Parameters<typeof rls>[0]): never =>
            (builders.query as unknown as Chain)
                .use(rls(first))
                .use(mask({ notes: { body: "redact" } } as never))
                .use(rls(definePolicies([anyUpdate])))
                .query(() => null) as never;
        const update = { identity: { userId: "ada" }, nextRow: {}, operation: "update" as const, rlsRequired: true, row: {}, table: "docs" };

        expect(explainProcedureAccess(procedure(definePolicies([anyUpdate])), update).reason).toMatch(/reads the current row through the steps ahead of it/u);
        expect(explainProcedureAccess(procedure(definePolicies([anyUpdate, anyRead])), update).decision).toBe("allow");
    });

    it('reports the denial of an insert policy after a mask() before the .rls("required") guard it never reaches', () => {
        expect.assertions(3);

        const notesRead = definePolicy({ on: "read", table: "notes", when: () => true });
        const procedure = (outer: Parameters<typeof rls>[0]): never =>
            (builders.query as unknown as Chain)
                .use(rls(definePolicies([notesRead])))
                .use(mask({ docs: { ownerId: "redact" } } as never))
                .use(rls(outer))
                .query(() => null) as never;
        const insert = { identity: { userId: "ada" }, operation: "insert" as const, rlsRequired: true, row: {}, table: "docs" };
        const denied = explainProcedureAccess(procedure(definePolicies([neverInsert])), insert);

        expect(denied.reason).toMatch(/^rls\(\) step 2 of 2: /u);
        expect(denied.steps).toHaveLength(1);
        expect(explainProcedureAccess(procedure(definePolicies([signedInInsert])), insert).reason).toMatch(/RLS_REQUIRED/u);
    });

    it("refuses to explain an update or delete whose policy after a mask() judges the row the mask returns", () => {
        expect.assertions(3);

        const anyRead = definePolicy({ on: "read", table: "docs", when: () => true });
        const ownDelete = definePolicy({ on: "delete", table: "docs", when: ({ row }) => row?.["ownerId"] === "ada" });
        const procedure = (masked: Record<string, Record<string, string>>): never =>
            (builders.query as unknown as Chain)
                .use(rls(definePolicies([anyRead, ownDelete])))
                .use(mask(masked as never))
                .use(rls(definePolicies([ownDelete])))
                .query(() => null) as never;
        const remove = { identity: { userId: "ada" }, operation: "delete" as const, row: { ownerId: "ada" }, table: "docs" };

        expect(() => explainProcedureAccess(procedure({ docs: { ownerId: "redact" } }), remove)).toThrow(/masks "ownerId" of "docs"/u);
        expect(explainProcedureAccess(procedure({ notes: { body: "redact" } }), remove).decision).toBe("allow");
        expect(() => explainProcedureAccess(procedure({ docs: { ownerId: "redact" } }), { ...remove, operation: "insert" })).not.toThrow();
    });

    it("denies a read whose filter after a mask() tests a masked column, as the mask refuses it", () => {
        expect.assertions(3);

        const anyRead = definePolicy({ on: "read", table: "docs", when: () => true });
        const procedure = (masked: Record<string, Record<string, string>>): never =>
            (builders.query as unknown as Chain)
                .use(rls(definePolicies([anyRead])))
                .use(mask(masked as never))
                .use(rls(definePolicies([ownerRead])))
                .query(() => null) as never;
        const read = { identity: { userId: "ada" }, operation: "read" as const, table: "docs" };
        const refused = explainProcedureAccess(procedure({ docs: { ownerId: "redact" } }), read);

        expect(refused.decision).toBe("deny");
        expect(refused.reason).toMatch(/masked column "ownerId".*MASK_UNSUPPORTED/u);
        expect(explainProcedureAccess(procedure({ docs: { email: "redact" } }), read).decision).toBe("filter");
    });

    describe("a read after a mask()", () => {
        const anyRead = definePolicy({ on: "read", table: "docs", when: () => true });
        const after = (masked: Record<string, Record<string, string>>, ...policies: Parameters<typeof definePolicies>[0]): never =>
            (builders.query as unknown as Chain)
                .use(rls(definePolicies([anyRead])))
                .use(mask(masked as never))
                .use(rls(definePolicies(policies)))
                .query(() => null) as never;
        const read = { identity: { userId: "ada" }, operation: "read" as const, table: "docs" };

        it("refuses a relation filter that tests a column another table masks, as the mask's relation scope does", () => {
            expect.assertions(2);

            const byAuthorEmail = definePolicy({
                on: "read",
                table: "docs",
                when: () => {
                    return { author: { is: { email: "ada@example.com" } } };
                },
            });

            expect(explainProcedureAccess(after({ users: { email: "redact" } }, byAuthorEmail), read).reason).toMatch(
                /"docs\.author" by masked column "email".*MASK_UNSUPPORTED/u,
            );
            expect(explainProcedureAccess(after({ users: { phone: "redact" } }, byAuthorEmail), read).decision).toBe("filter");
        });

        it("keeps the mask's refusal when a row is given, as the read still hands its filter to the mask", () => {
            expect.assertions(2);

            const explanation = explainProcedureAccess(after({ docs: { ownerId: "redact" } }, ownerRead), { ...read, row: { ownerId: "ada" } });

            expect(explanation.decision).toBe("deny");
            expect(explanation.reason).toMatch(/MASK_UNSUPPORTED/u);
        });

        it("says the refusal is the filter-based reads', as query() runs the filter over masked rows instead", () => {
            expect.assertions(1);

            expect(explainProcedureAccess(after({ docs: { ownerId: "redact" } }, ownerRead), read).reason).toMatch(
                /findMany, findFirst or count .* MASK_UNSUPPORTED; a query\(\) read runs the filter over the masked rows/u,
            );
        });

        it("stops at the mask's refusal before a policy inside it runs, as the request does", () => {
            expect.assertions(2);

            const throwingRead = definePolicy({
                on: "read",
                table: "docs",
                when: () => {
                    throw new Error("inner policy ran");
                },
            });
            const procedure = (builders.query as unknown as Chain)
                .use(rls(definePolicies([throwingRead])))
                .use(mask({ docs: { ownerId: "redact" } } as never))
                .use(rls(definePolicies([ownerRead])))
                .query(() => null) as never;
            const explanation = explainProcedureAccess(procedure, read);

            expect(explanation.reason).toMatch(/MASK_UNSUPPORTED/u);
            expect(explanation.steps.map((step) => step.step)).toStrictEqual([2]);
        });
    });

    describe("an update or delete after a mask()", () => {
        const allowDelete = definePolicy({ on: "delete", table: "docs", when: () => true });
        const neverDelete = definePolicy({ on: "delete", table: "docs", when: () => false });
        const bobRead = definePolicy({
            on: "read",
            table: "docs",
            when: () => {
                return { ownerId: "bob" };
            },
        });
        const procedure = (innerRead: Parameters<typeof definePolicies>[0][number]): never =>
            (builders.query as unknown as Chain)
                .use(rls(definePolicies([innerRead, allowDelete])))
                .use(mask({ notes: { body: "redact" } } as never))
                .use(rls(definePolicies([neverDelete])))
                .query(() => null) as never;
        const remove = { identity: { userId: "ada" }, operation: "delete" as const, table: "docs" };

        it("skips a wrapper whose lookup the steps inside it hide the row from, as it hands the write on", () => {
            expect.assertions(4);

            const hidden = explainProcedureAccess(procedure(bobRead), { ...remove, row: { ownerId: "ada" } });
            const seen = explainProcedureAccess(procedure(bobRead), { ...remove, row: { ownerId: "bob" } });

            expect(hidden.decision).toBe("allow");
            expect(hidden.steps.map((step) => step.step)).toStrictEqual([1]);
            expect(seen.decision).toBe("deny");
            expect(seen.steps.map((step) => step.step)).toStrictEqual([2]);
        });

        it("looks no row up for a wrapper with no policy for the table, as its write goes straight on", () => {
            expect.assertions(2);

            const relationRead = definePolicy({
                on: "read",
                table: "docs",
                when: () => {
                    return { author: { is: { name: "ada" } } };
                },
            });
            const trailingMask = (builders.query as unknown as Chain)
                .use(rls(definePolicies([relationRead, allowDelete])))
                .use(mask({ notes: { body: "redact" } } as never))
                .query(() => null) as never;
            const explanation = explainProcedureAccess(trailingMask, { ...remove, row: {} });

            expect(explanation.decision).toBe("allow");
            expect(explanation.steps.map((step) => step.step)).toStrictEqual([1]);
        });

        it("refuses to guess whether a text match the store folds case for shows the row", () => {
            expect.assertions(1);

            const caseRead = definePolicy({
                on: "read",
                table: "docs",
                when: () => {
                    return { title: { contains: "ADA" } };
                },
            });

            expect(() => explainProcedureAccess(procedure(caseRead), { ...remove, row: { title: "ada" } })).toThrow(/only the store resolves/u);
        });

        it("refuses to guess whether a list-less AND shows the row, as SQL drops it where the matcher fails it", () => {
            expect.assertions(1);

            const junkRead = definePolicy({ on: "read", table: "docs", when: () => ({ AND: "junk" }) as never });

            expect(() => explainProcedureAccess(procedure(junkRead), { ...remove, row: { ownerId: "ada" } })).toThrow(/only the store resolves/u);
        });

        it("looks the row up innermost first, so a policy behind a wrapper that hides the row never runs", () => {
            expect.assertions(2);

            const throwingRead = definePolicy({
                on: "read",
                table: "docs",
                when: () => {
                    throw new Error("middle policy ran");
                },
            });
            const twoMasks = (builders.query as unknown as Chain)
                .use(rls(definePolicies([bobRead, allowDelete])))
                .use(mask({ notes: { body: "redact" } } as never))
                .use(rls(definePolicies([throwingRead])))
                .use(mask({ notes: { title: "redact" } } as never))
                .use(rls(definePolicies([neverDelete])))
                .query(() => null) as never;
            const explanation = explainProcedureAccess(twoMasks, { ...remove, row: { ownerId: "ada" } });

            expect(explanation.decision).toBe("allow");
            expect(explanation.steps.map((step) => step.step)).toStrictEqual([1]);
        });

        it("refuses a restore whose lookup goes through a filter, which leaves out soft-deleted rows", () => {
            expect.assertions(1);

            expect(() =>
                explainProcedureAccess(procedure(bobRead), {
                    identity: { userId: "ada" },
                    operation: "update",
                    restore: true,
                    row: { ownerId: "bob" },
                    table: "docs",
                }),
            ).toThrow(/cannot explain the restore/u);
        });

        it("refuses a restore whose lookup goes through an empty filter, which still leaves out soft-deleted rows", () => {
            expect.assertions(1);

            const emptyRead = definePolicy({
                on: "read",
                table: "docs",
                when: () => {
                    return {};
                },
            });

            expect(() =>
                explainProcedureAccess(procedure(emptyRead), { identity: { userId: "ada" }, operation: "update", restore: true, row: {}, table: "docs" }),
            ).toThrow(/cannot explain the restore/u);
        });

        it("refuses to guess whether a column compared with an empty object shows the row, as SQL tests equality", () => {
            expect.assertions(1);

            const emptyObjectRead = definePolicy({
                on: "read",
                table: "docs",
                when: () => {
                    return { meta: {} };
                },
            });

            expect(() => explainProcedureAccess(procedure(emptyObjectRead), { ...remove, row: { meta: { a: 1 } } })).toThrow(/only the store resolves/u);
        });

        it("refuses to guess whether a string equal to an object's JSON shows the row, as SQL compares that text", () => {
            expect.assertions(2);

            const objectRead = definePolicy({
                on: "read",
                table: "docs",
                when: () => {
                    return { meta: {} };
                },
            });
            const stringRead = definePolicy({
                on: "read",
                table: "docs",
                when: () => {
                    return { meta: "{}" };
                },
            });

            expect(() => explainProcedureAccess(procedure(objectRead), { ...remove, row: { meta: "{}" } })).toThrow(/only the store resolves/u);
            expect(() => explainProcedureAccess(procedure(stringRead), { ...remove, row: { meta: {} } })).toThrow(/only the store resolves/u);
        });

        it("still reads a string that is not the object's JSON as a miss", () => {
            expect.assertions(1);

            const objectRead = definePolicy({
                on: "read",
                table: "docs",
                when: () => {
                    return { meta: {} };
                },
            });

            expect(explainProcedureAccess(procedure(objectRead), { ...remove, row: { meta: "abc" } }).decision).toBe("allow");
        });

        it("refuses to guess whether a relation read policy shows the row", () => {
            expect.assertions(1);

            const relationRead = definePolicy({
                on: "read",
                table: "docs",
                when: () => {
                    return { author: { is: { name: "ada" } } };
                },
            });

            expect(() => explainProcedureAccess(procedure(relationRead), { ...remove, row: {} })).toThrow(/only the store resolves/u);
        });
    });

    it("refuses the joined filters a mask() is handed when only their AND is nested too deep, as the mask does", () => {
        expect.assertions(1);

        const nested = (column: string): Record<string, unknown> => {
            let where: Record<string, unknown> = { [column]: "x" };

            for (let level = 0; level < 63; level += 1) {
                where = { NOT: where };
            }

            return where;
        };
        const procedure = (builders.query as unknown as Chain)
            .use(rls(definePolicies([definePolicy({ on: "read", table: "docs", when: () => true })])))
            .use(mask({ docs: { secret: "redact" } } as never))
            .use(rls(definePolicies([definePolicy({ on: "read", table: "docs", when: () => nested("ownerId") as never })])))
            .use(rls(definePolicies([definePolicy({ on: "read", table: "docs", when: () => nested("tenantId") as never })])))
            .query(() => null) as never;

        expect(explainProcedureAccess(procedure, { identity: { userId: "ada" }, operation: "read", table: "docs" }).reason).toMatch(/nested deeper than 64/u);
    });

    it("keeps an empty filter in the AND a mask() is handed, where it nests the other one level deeper", () => {
        expect.assertions(1);

        let nested: Record<string, unknown> = { ownerId: "x" };

        for (let level = 0; level < 63; level += 1) {
            nested = { NOT: nested };
        }

        const procedure = (builders.query as unknown as Chain)
            .use(rls(definePolicies([definePolicy({ on: "read", table: "docs", when: () => true })])))
            .use(mask({ docs: { secret: "redact" } } as never))
            .use(
                rls(
                    definePolicies([
                        definePolicy({
                            on: "read",
                            table: "docs",
                            when: () => {
                                return {};
                            },
                        }),
                    ]),
                ),
            )
            .use(rls(definePolicies([definePolicy({ on: "read", table: "docs", when: () => nested as never })])))
            .query(() => null) as never;

        expect(explainProcedureAccess(procedure, { identity: { userId: "ada" }, operation: "read", table: "docs" }).reason).toMatch(/nested deeper than 64/u);
    });

    it("reports a mask's refusal of a read filter ahead of the guard's, as the read meets the mask first", () => {
        expect.assertions(2);

        const procedure = (builders.query as unknown as Chain)
            .use(mask({ docs: { ownerId: "redact" } } as never))
            .use(rls(definePolicies([ownerRead])))
            .query(() => null) as never;
        const unmasked = (builders.query as unknown as Chain)
            .use(mask({ docs: { secret: "redact" } } as never))
            .use(rls(definePolicies([ownerRead])))
            .query(() => null) as never;
        const read = { identity: { userId: "ada" }, operation: "read" as const, rlsRequired: true, table: "docs" };

        expect(explainProcedureAccess(procedure, read).reason).toMatch(/MASK_UNSUPPORTED/u);
        expect(explainProcedureAccess(unmasked, read).reason).toMatch(/RLS_REQUIRED/u);
    });

    it("throws a policy's own BAD_REQUEST ahead of the guard's refusal, as the outer wrapper runs it first", () => {
        expect.assertions(1);

        const throwing = definePolicy({
            on: "read",
            table: "docs",
            when: () => {
                throw new LunoraError("BAD_REQUEST", "the policy refuses this caller");
            },
        });
        const procedure = (builders.query as unknown as Chain)
            .use(mask({ docs: { secret: "redact" } } as never))
            .use(rls(definePolicies([throwing])))
            .query(() => null) as never;

        expect(() => explainProcedureAccess(procedure, { identity: { userId: "ada" }, operation: "read", rlsRequired: true, table: "docs" })).toThrow(
            /the policy refuses this caller/u,
        );
    });

    it("refuses a relation read filter while a protected table has no read policy, as the store gates the related table", () => {
        expect.assertions(3);

        const byAuthor = definePolicy({
            on: "read",
            table: "docs",
            when: () => {
                return { author: { is: { name: "ada" } } };
            },
        });
        const authorsRead = definePolicy({ on: "read", table: "authors", when: () => true });
        const read = { identity: { userId: "ada" }, operation: "read" as const, table: "docs" };

        expect(() => explainProcedureAccess(guarded(definePolicies([byAuthor])) as never, { ...read, rlsProtectedTables: ["authors"] })).toThrow(
            /crosses a relation, which fails with RLS_REQUIRED .*\("authors"\)/u,
        );
        expect(explainProcedureAccess(guarded(definePolicies([byAuthor, authorsRead])) as never, { ...read, rlsProtectedTables: ["authors"] }).decision).toBe(
            "filter",
        );
        expect(explainProcedureAccess(guarded(definePolicies([byAuthor])) as never, read).decision).toBe("filter");
    });

    it("calls a mask()'s bypass on its options, as the request does", () => {
        expect.assertions(1);

        const options = {
            bypass(this: unknown): boolean {
                return this === options;
            },
        };
        const procedure = (builders.query as unknown as Chain)
            .use(mask({ docs: { ownerId: "redact" } } as never, options))
            .use(rls(definePolicies([ownerRead])))
            .query(() => null) as never;

        expect(explainProcedureAccess(procedure, { identity: { userId: "ada" }, operation: "read", rlsRequired: true, table: "docs" }).decision).toBe("filter");
    });

    it("reports the mask's refusal of a filter before the undefined operand in it, as the mask checks first", () => {
        expect.assertions(1);

        const undefinedRead = definePolicy({
            on: "read",
            table: "docs",
            when: () => {
                return { ownerId: undefined };
            },
        });
        const procedure = (builders.query as unknown as Chain)
            .use(rls(definePolicies([definePolicy({ on: "read", table: "docs", when: () => true })])))
            .use(mask({ docs: { ownerId: "redact" } } as never))
            .use(rls(definePolicies([undefinedRead])))
            .query(() => null) as never;

        expect(explainProcedureAccess(procedure, { identity: { userId: "ada" }, operation: "read", row: { ownerId: "ada" }, table: "docs" }).reason).toMatch(
            /MASK_UNSUPPORTED/u,
        );
    });

    it("lets a deeply nested filter through a mask() that masks no column, as the mask skips its check", () => {
        expect.assertions(2);

        let deep: Record<string, unknown> = { ownerId: "ada" };

        for (let level = 0; level < 70; level += 1) {
            deep = { NOT: deep };
        }

        const deepRead = definePolicy({ on: "read", table: "docs", when: () => deep as never });
        const procedure = (builders.query as unknown as Chain)
            .use(rls(definePolicies([definePolicy({ on: "read", table: "docs", when: () => true })])))
            .use(mask({}))
            .use(rls(definePolicies([deepRead])))
            .query(() => null) as never;
        const explanation = explainProcedureAccess(procedure, { identity: { userId: "ada" }, operation: "read", table: "docs" });

        expect(explanation.decision).toBe("filter");
        expect(explanation.reason).not.toMatch(/MASK_UNSUPPORTED/u);
    });

    it("refuses a chain whose storageRules() sits ahead of an rls() step, as it may split the chain as a mask() does", () => {
        expect.assertions(2);

        const read = definePolicies([definePolicy({ on: "read", table: "docs", when: () => true })]);
        const procedure = (builders.query as unknown as Chain)
            .use(rls(read))
            .use(storageRules([]))
            .use(rls(definePolicies([ownerRead])))
            .query(() => null) as never;
        const trailing = (builders.query as unknown as Chain)
            .use(rls(read))
            .use(storageRules([]))
            .query(() => null) as never;

        expect(() => explainProcedureAccess(procedure, { identity: { userId: "ada" }, operation: "read", table: "docs" })).toThrow(/storageRules\(\)/u);
        expect(explainProcedureAccess(trailing, { identity: { userId: "ada" }, operation: "read", table: "docs" }).decision).toBe("allow");
    });

    it("explains a chain whose storageRules() comes first unless the guard would see the copied ctx.db", () => {
        expect.assertions(2);

        const procedure = (builders.query as unknown as Chain)
            .use(storageRules([]))
            .use(rls(definePolicies([ownerRead])))
            .query(() => null) as never;
        const read = { identity: { userId: "ada" }, operation: "read" as const, table: "docs" };

        expect(explainProcedureAccess(procedure, read).decision).toBe("filter");
        expect(() => explainProcedureAccess(procedure, { ...read, rlsRequired: true })).toThrow(/storageRules\(\)/u);
    });

    it("reads the masked columns off a middleware that carries only a mask tag", () => {
        expect.assertions(1);

        const tagged = tagMaskMiddleware(async ({ next }: { next: () => unknown }) => next(), { columns: new Map([["docs", new Set(["ownerId"])]]) });
        const procedure = (builders.query as unknown as Chain)
            .use(rls(definePolicies([definePolicy({ on: "read", table: "docs", when: () => true })])))
            .use(tagged)
            .use(rls(definePolicies([ownerRead])))
            .query(() => null) as never;

        expect(explainProcedureAccess(procedure, { identity: { userId: "ada" }, operation: "read", table: "docs" }).reason).toMatch(/MASK_UNSUPPORTED/u);
    });

    it("gives no verdict on a row SQL and query() read differently, as a case-only contains match", () => {
        expect.assertions(4);

        const titleRead = definePolicy({
            on: "read",
            table: "docs",
            when: () => {
                return { title: { contains: "ada" } };
            },
        });
        const read = { identity: { userId: "ada" }, operation: "read" as const, table: "docs" };
        const explain = (title: string) => explainProcedureAccess(guarded(definePolicies([titleRead])) as never, { ...read, row: { title } });

        expect(explain("Ada").decision).toBe("filter");
        expect(explain("Ada").steps[0]?.evaluated[0]?.verdict).toBe("filter");
        expect(explain("ada").decision).toBe("allow");
        expect(explain("bob").decision).toBe("deny");
    });

    describe('a read the .rls("required") guard refuses behind a mask()', () => {
        const after = (outer: Parameters<typeof definePolicies>[0][number]): never =>
            (builders.query as unknown as Chain)
                .use(rls(definePolicies([signedInInsert])))
                .use(mask({ docs: { body: "redact" } } as never))
                .use(rls(definePolicies([outer])))
                .query(() => null) as never;
        const read = { identity: { userId: "ada" }, operation: "read" as const, rlsRequired: true, table: "docs" };

        it("keeps the steps after the mask(), which compute their filters before the guard refuses", () => {
            expect.assertions(3);

            const explanation = explainProcedureAccess(after(ownerRead), read);

            expect(explanation.decision).toBe("deny");
            expect(explanation.reason).toMatch(/RLS_REQUIRED/u);
            expect(explanation.steps.map((step) => step.step)).toStrictEqual([2]);
        });
    });

    describe("a read filter that crosses a relation into a protected table", () => {
        const byAuthor = definePolicy({
            on: "read",
            table: "docs",
            when: () => {
                return { author: { is: { name: "ada" } } };
            },
        });
        const authorsRead = definePolicy({ on: "read", table: "authors", when: () => true });
        const read = { identity: { userId: "ada" }, operation: "read" as const, rlsProtectedTables: ["authors"], table: "docs" };

        it("counts a read policy after a mask(), as a list read hands both wrappers' relation filters down", () => {
            expect.assertions(1);

            const procedure = (builders.query as unknown as Chain)
                .use(rls(definePolicies([byAuthor])))
                .use(mask({ notes: { body: "redact" } } as never))
                .use(rls(definePolicies([authorsRead])))
                .query(() => null) as never;

            expect(explainProcedureAccess(procedure, read).decision).toBe("filter");
        });

        it("refuses a chain whose storageRules() comes first, whose copied ctx.db the guard may gate the relation on", () => {
            expect.assertions(2);

            const procedure = (builders.query as unknown as Chain)
                .use(storageRules([]))
                .use(rls(definePolicies([byAuthor, authorsRead])))
                .query(() => null) as never;

            expect(() => explainProcedureAccess(procedure, read)).toThrow(/storageRules\(\)/u);
            expect(explainProcedureAccess(procedure, { ...read, rlsProtectedTables: [] }).decision).toBe("filter");
        });
    });

    it("hoists the same explainer onto fn.rls for transports that cannot import @lunora/server", () => {
        expect.assertions(1);

        const fn = guarded(definePolicies([ownerRead])) as { rls: { explain: (input: unknown) => unknown } };
        const input = { identity: { userId: "ada" }, operation: "read" as const, table: "docs" };

        expect(fn.rls.explain(input)).toStrictEqual(explainProcedureAccess(fn as never, input));
    });
});
