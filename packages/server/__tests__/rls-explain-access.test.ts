import { LunoraError } from "@lunora/errors";
import { describe, expect, it } from "vitest";

import { definePermission, definePolicies, definePolicy, defineRole } from "../src/rls/define";
import { explainAccess } from "../src/rls/explain";
import { allowAll, deny } from "../src/rls/predicates";
import { expectPolicy } from "../src/rls/testing";

const ownerRead = definePolicy({
    on: "read",
    table: "docs",
    when: ({ auth }) => {
        return { ownerId: auth.userId };
    },
});
const publishedRead = definePolicy({
    on: "read",
    table: "docs",
    when: () => {
        return { published: true };
    },
});
const ownerUpdate = definePolicy({
    on: "update",
    table: "docs",
    when: ({ auth }) => {
        return { ownerId: auth.userId };
    },
});
const deletePermission = definePermission("docs:delete");
const adminDelete = definePolicy({ on: "delete", table: "docs", when: ({ auth }) => auth.can(deletePermission) });

const readDecision = (where: Record<string, unknown>) =>
    explainAccess({
        operation: "read",
        policies: definePolicies([definePolicy({ on: "read", table: "docs", when: () => where as { ownerId: string } })]),
        table: "docs",
    }).decision;

/** The read verdict for `row` under one policy that admits a related member OR `where`. */
const relationOrDecision = (where: Record<string, unknown>, row: Record<string, unknown>) =>
    explainAccess({
        operation: "read",
        policies: definePolicies([
            definePolicy({
                on: "read",
                table: "docs",
                when: () => {
                    return { OR: [{ members: { some: { userId: "ada" } } }, where] };
                },
            }),
        ]),
        row,
        table: "docs",
    }).decision;

describe("explainAccess", () => {
    it("names the read policy that reveals a row and the one that does not", () => {
        expect.assertions(1);

        const explanation = explainAccess({
            identity: { userId: "ada" },
            operation: "read",
            policies: definePolicies([ownerRead, publishedRead]),
            row: { ownerId: "ada", published: false },
            table: "docs",
        });

        expect(explanation).toStrictEqual({
            allowed: true,
            decision: "allow",
            denied: [1],
            evaluated: [
                { decision: { ownerId: "ada" }, index: 0, reason: "row matches the predicate", verdict: "allow" },
                { decision: { published: true }, index: 1, reason: "row does not match the predicate", verdict: "deny" },
            ],
            matched: [0],
            reason: "the row matches a read policy",
        });
    });

    it("returns the OR-merged read filter when no row is given", () => {
        expect.assertions(3);

        const explanation = explainAccess({
            identity: { userId: "ada" },
            operation: "read",
            policies: definePolicies([ownerRead, publishedRead]),
            table: "docs",
        });

        expect(explanation.decision).toBe("filter");
        expect(explanation.allowed).toBe(false);
        expect(explanation.filter).toStrictEqual({ OR: [{ ownerId: "ada" }, { published: true }] });
    });

    it("explains a fail-closed read when every read policy abstains", () => {
        expect.assertions(3);

        const explanation = explainAccess({
            operation: "read",
            policies: definePolicies([definePolicy({ on: "read", table: "docs", when: () => undefined })]),
            row: { ownerId: "ada" },
            table: "docs",
        });

        expect(explanation.decision).toBe("deny");
        expect(explanation.evaluated.map((evaluation) => evaluation.verdict)).toStrictEqual(["abstain"]);
        expect(explanation.reason).toMatch(/fails closed/);
    });

    it("reports the policy and the WITH CHECK failure that deny an update", () => {
        expect.assertions(3);

        const explanation = explainAccess({
            identity: { userId: "ada" },
            nextRow: { ownerId: "linus" },
            operation: "update",
            policies: definePolicies([ownerRead, ownerUpdate]),
            row: { ownerId: "ada" },
            table: "docs",
        });

        expect(explanation.decision).toBe("deny");
        expect(explanation.denied).toStrictEqual([1]);
        expect(explanation.reason).toBe("policy #1 denied: the post-image does not match the predicate (WITH CHECK)");
    });

    it("reports default-deny for a write op the table declares no policy for", () => {
        expect.assertions(4);

        const explanation = explainAccess({
            identity: { userId: "ada" },
            operation: "insert",
            policies: definePolicies([ownerRead]),
            row: { ownerId: "ada" },
            table: "docs",
        });

        expect(explanation.decision).toBe("deny");
        expect(explanation.allowed).toBe(false);
        expect(explanation.evaluated).toStrictEqual([]);
        expect(explanation.reason).toBe('default-deny: the table has RLS policies but none for "insert"');
    });

    it("resolves permissions from the identity's roles claim", () => {
        expect.assertions(2);

        const input = {
            operation: "delete",
            policies: definePolicies([adminDelete]),
            roles: [defineRole("admin", { permissions: [deletePermission] })],
            row: { ownerId: "linus" },
            table: "docs",
        } as const;

        expect(explainAccess({ ...input, identity: { identity: { roles: ["admin"] }, userId: "ada" } }).allowed).toBe(true);
        expect(explainAccess({ ...input, identity: { userId: "ada" } }).evaluated).toStrictEqual([
            { decision: false, index: 0, reason: "returned false", verdict: "deny" },
        ]);
    });

    it("allows a table no policy names, since rls() never guards it", () => {
        expect.assertions(2);

        const explanation = explainAccess({ operation: "delete", policies: definePolicies([ownerRead]), table: "comments" });

        expect(explanation.allowed).toBe(true);
        expect(explanation.reason).toBe('table "comments" has no policies, so rls() does not guard it');
    });

    it.each(["insert", "update", "delete"] as const)("denies %s when its only policy returns undefined (default-deny)", (operation) => {
        expect.assertions(3);

        const explanation = explainAccess({
            identity: { userId: "ada" },
            operation,
            policies: definePolicies([definePolicy({ on: operation, table: "docs", when: () => undefined })]),
            row: { ownerId: "ada" },
            table: "docs",
        });

        expect(explanation.allowed).toBe(false);
        expect(explanation.evaluated.map((evaluation) => evaluation.verdict)).toStrictEqual(["abstain"]);
        expect(explanation.reason).toBe(`default-deny: every "${operation}" policy returned undefined, so none applies`);
    });

    it("lets an applicable write policy decide when a sibling returns undefined", () => {
        expect.assertions(2);

        const abstain = definePolicy({ on: "insert", table: "docs", when: () => undefined });
        const owner = definePolicy({ on: "insert", table: "docs", when: ({ auth, row }) => row?.ownerId === auth.userId });
        const explain = (ownerId: string) =>
            explainAccess({ identity: { userId: "ada" }, operation: "insert", policies: definePolicies([abstain, owner]), row: { ownerId }, table: "docs" });

        expect(explain("ada")).toMatchObject({ allowed: true, matched: [1] });
        expect(explain("linus").allowed).toBe(false);
    });

    it("stops the trace at the first denying write policy, as the request does", () => {
        expect.assertions(2);

        const explanation = explainAccess({
            operation: "delete",
            policies: definePolicies([
                definePolicy({ on: "delete", table: "docs", when: () => false }),
                // A relation predicate throws once evaluated; the request never reaches it.
                definePolicy({
                    on: "delete",
                    table: "docs",
                    when: () => {
                        return { members: { some: { userId: "u1" } } };
                    },
                }),
            ]),
            row: { ownerId: "ada" },
            table: "docs",
        });

        expect(explanation.allowed).toBe(false);
        expect(explanation.evaluated.map((evaluation) => evaluation.index)).toStrictEqual([0]);
    });

    it("unions the roles an upstream middleware put on ctx.auth", () => {
        expect.assertions(1);

        const explanation = explainAccess({
            ctx: { auth: { roles: ["admin"] } },
            identity: { userId: "ada" },
            operation: "delete",
            policies: definePolicies([adminDelete]),
            roles: [defineRole("admin", { permissions: [deletePermission] })],
            row: { ownerId: "linus" },
            table: "docs",
        });

        expect(explanation.allowed).toBe(true);
    });

    it("keeps the claim roles beside the roles ctx.auth carries for the same caller", () => {
        expect.assertions(3);

        const both = definePolicy({ on: "delete", table: "docs", when: ({ auth }) => ["admin", "editor"].every((role) => auth.roles.includes(role)) });
        const allowed = (upstreamRoles: string[], claimRoles: string[]): boolean =>
            explainAccess({
                ctx: { auth: { roles: upstreamRoles, userId: "ada" } },
                identity: { identity: { roles: claimRoles }, userId: "ada" },
                operation: "delete",
                policies: definePolicies([both]),
                row: {},
                table: "docs",
            }).allowed;

        expect(allowed(["admin"], ["editor"])).toBe(true);
        expect(allowed(["admin"], [])).toBe(false);
        expect(allowed([], ["editor"])).toBe(false);
    });

    it("treats an empty user id as the anonymous caller, claims and all", () => {
        expect.assertions(1);

        const signedIn = definePolicy({ on: "delete", table: "docs", when: ({ auth }) => auth.userId !== null || auth.roles.includes("admin") });

        expect(
            explainAccess({
                identity: { identity: { roles: ["admin"] }, userId: "" },
                operation: "delete",
                policies: definePolicies([signedIn]),
                row: {},
                table: "docs",
            }).allowed,
        ).toBe(false);
    });

    it("copies a proxied predicate a later true policy discards", () => {
        expect.assertions(1);

        const proxied = definePolicy({ on: "read", table: "docs", when: () => new Proxy({ ownerId: "ada" }, {}) });
        const open = definePolicy({ on: "read", table: "docs", when: () => true });

        expect(explainAccess({ operation: "read", policies: definePolicies([proxied, open]), row: { ownerId: "linus" }, table: "docs" }).decision).toBe(
            "allow",
        );
    });

    it("leaves a boolean column range and an object equality to the read", () => {
        expect.assertions(2);

        expect(relationOrDecision({ NOT: { active: { gt: false } } }, { active: true })).toBe("filter");
        expect(relationOrDecision({ NOT: { tags: ["a"] } }, { tags: ["a"] })).toBe("filter");
    });

    it("puts the selected caller's user id on a ctx.auth that carried only roles", () => {
        expect.assertions(1);

        const viaCtx = definePolicy({ on: "delete", table: "docs", when: ({ ctx }) => (ctx as { auth: { userId?: string } }).auth.userId === "ada" });

        expect(
            explainAccess({
                ctx: { auth: { roles: ["admin"] } },
                identity: { userId: "ada" },
                operation: "delete",
                policies: definePolicies([viaCtx]),
                row: {},
                table: "docs",
            }).allowed,
        ).toBe(true);
    });

    it("leaves the other ctx getters unread when it replaces ctx.auth", () => {
        expect.assertions(1);

        let read = false;
        const ctx = {
            auth: { userId: "root" },
            get payments(): never {
                read = true;

                throw new Error("payments not configured");
            },
        };

        explainAccess({
            ctx,
            identity: { userId: "ada" },
            operation: "delete",
            policies: definePolicies([adminDelete]),
            row: { ownerId: "linus" },
            table: "docs",
        });

        expect(read).toBe(false);
    });

    it("keeps the ctx prototype, so a getter can call an inherited helper", () => {
        expect.assertions(1);

        class AppContext {
            public auth = { userId: "root" };

            public get owner(): string {
                return this.resolveOwner();
            }

            private readonly ownerId = "ada";

            public resolveOwner(): string {
                return this.ownerId;
            }
        }

        const viaGetter = definePolicy({ on: "delete", table: "docs", when: ({ ctx }) => (ctx as AppContext).owner === "ada" });

        expect(
            explainAccess({
                ctx: new AppContext(),
                identity: { userId: "ada" },
                operation: "delete",
                policies: definePolicies([viaGetter]),
                row: {},
                table: "docs",
            }).allowed,
        ).toBe(true);
    });

    it("runs ctx helpers against the selected caller's auth, on a frozen context too", () => {
        expect.assertions(1);

        const ctx = Object.freeze({
            auth: { roles: ["admin"], userId: "root" },
            get isAdmin(): boolean {
                return (this as { auth: { roles?: string[] } }).auth.roles?.includes("admin") === true;
            },
        });
        const adminOnly = definePolicy({ on: "delete", table: "docs", when: ({ ctx: context }) => (context as { isAdmin: boolean }).isAdmin });

        expect(
            explainAccess({ ctx, identity: { userId: "ada" }, operation: "delete", policies: definePolicies([adminOnly]), row: {}, table: "docs" }).allowed,
        ).toBe(false);
    });

    it("keeps the other ctx fields visible to a policy that spreads ctx", () => {
        expect.assertions(1);

        const notSuspended = definePolicy({
            on: "delete",
            table: "docs",
            when: ({ ctx: context }) => !({ ...(context as object) } as { suspended?: boolean }).suspended,
        });

        expect(
            explainAccess({
                ctx: { auth: { userId: "root" }, suspended: true },
                identity: { userId: "ada" },
                operation: "delete",
                policies: definePolicies([notSuspended]),
                row: {},
                table: "docs",
            }).allowed,
        ).toBe(false);
    });

    it("reads table and on through a policy's private-field getters", () => {
        expect.assertions(1);

        class OwnerDelete {
            readonly #on = "delete" as const;

            readonly #table = "docs";

            public get on(): "delete" {
                return this.#on;
            }

            public get table(): string {
                return this.#table;
            }

            public when(): boolean {
                return this.#table === "docs";
            }
        }

        const policy = new OwnerDelete() as unknown as typeof adminDelete;

        expect(explainAccess({ operation: "delete", policies: definePolicies([policy]), row: {}, table: "docs" }).allowed).toBe(true);
    });

    it("refuses a malformed operand beside a branch that matches every row", () => {
        expect.assertions(1);
        expect(() => readDecision({ OR: [{ ownerId: { notIn: [] } }, { role: { in: "admin" } }] })).toThrow(/expects an array/u);
    });

    it("does not prove a boolean cell against 0 or 1, which SQL stores as the same value", () => {
        expect.assertions(1);

        const policies = definePolicies([
            definePolicy({
                on: "read",
                table: "docs",
                when: () => {
                    return { OR: [{ members: { some: { userId: "ada" } } }, { NOT: { "metadata.flag": 1 } }] };
                },
            }),
        ]);

        expect(explainAccess({ operation: "read", policies, row: { metadata: { flag: true } }, table: "docs" }).decision).toBe("filter");
    });

    it("does not compare a byte value at a dotted path by content", () => {
        expect.assertions(1);

        const policy = definePolicy({
            on: "delete",
            table: "docs",
            when: () => {
                return { "meta.digest": new Uint8Array([1, 2]) };
            },
        });

        expect(
            explainAccess({ operation: "delete", policies: definePolicies([policy]), row: { meta: { digest: new Uint8Array([1, 2]) } }, table: "docs" })
                .allowed,
        ).toBe(false);
    });

    it("keeps a policy whose table and operation are inherited", () => {
        expect.assertions(1);

        const base = definePolicy({ on: "delete", table: "docs", when: () => false });
        const inherited = Object.create(base, { when: { value: () => false } }) as typeof base;

        expect(explainAccess({ operation: "delete", policies: definePolicies([inherited]), row: {}, table: "docs" }).reason).not.toContain("no policies");
    });

    it("takes the caller's user id from ctx.auth when no identity is given", () => {
        expect.assertions(1);

        const explanation = explainAccess({
            ctx: { auth: { userId: "ada" } },
            operation: "update",
            policies: definePolicies([ownerUpdate]),
            row: { ownerId: "ada" },
            table: "docs",
        });

        expect(explanation.allowed).toBe(true);
    });

    it("keeps an explicit anonymous identity over the signed-in ctx.auth", () => {
        expect.assertions(1);

        const explanation = explainAccess({
            ctx: { auth: { userId: "ada" } },
            identity: null,
            operation: "update",
            policies: definePolicies([ownerUpdate]),
            row: { ownerId: "ada" },
            table: "docs",
        });

        expect(explanation.allowed).toBe(false);
    });

    it("treats expectPolicy's .as() with no identity as anonymous even with a signed-in ctx", () => {
        expect.assertions(1);

        expect(
            expectPolicy(definePolicies([ownerUpdate]), { ctx: { auth: { userId: "ada" } } })
                .as()
                .cannot("update", "docs", { ownerId: "ada" }),
        ).toBe(true);
    });

    it("does not hand ctx.auth's roles to a different or anonymous caller", () => {
        expect.assertions(3);

        const base = {
            ctx: { auth: { roles: ["admin"], userId: "root" } },
            operation: "delete" as const,
            policies: definePolicies([adminDelete]),
            roles: [defineRole("admin", { permissions: [deletePermission] })],
            row: { ownerId: "linus" },
            table: "docs",
        };

        expect(explainAccess({ ...base, identity: null }).allowed).toBe(false);
        expect(explainAccess({ ...base, identity: { userId: "ada" } }).allowed).toBe(false);
        expect(explainAccess({ ...base, identity: { userId: "root" } }).allowed).toBe(true);
    });

    it("does not hand an anonymous ctx.auth's roles to a named caller", () => {
        expect.assertions(1);

        const explanation = explainAccess({
            ctx: { auth: { roles: ["admin"], userId: null } },
            identity: { userId: "ada" },
            operation: "delete",
            policies: definePolicies([adminDelete]),
            roles: [defineRole("admin", { permissions: [deletePermission] })],
            row: { ownerId: "linus" },
            table: "docs",
        });

        expect(explanation.allowed).toBe(false);
    });

    it("denies a row a column condition rules out beside a relation predicate", () => {
        expect.assertions(1);

        const harness = expectPolicy(
            definePolicies([
                definePolicy({
                    on: "read",
                    table: "docs",
                    when: () => {
                        return { AND: [{ tenantId: "acme" }, { team: { is: { open: true } } }] };
                    },
                }),
            ]),
        ).as({ userId: "ada" });

        expect(harness.cannot("read", "docs", { tenantId: "globex" })).toBe(true);
    });

    it("grants a row a column-only read policy matches beside a relation policy", () => {
        expect.assertions(1);

        const explanation = explainAccess({
            identity: { userId: "ada" },
            operation: "read",
            policies: definePolicies([
                ownerRead,
                definePolicy({
                    on: "read",
                    table: "docs",
                    when: () => {
                        return { team: { is: { open: true } } };
                    },
                }),
            ]),
            row: { ownerId: "ada" },
            table: "docs",
        });

        expect(explanation.decision).toBe("allow");
    });

    it("refuses to answer for a read only the store's relation lookup decides", () => {
        expect.assertions(2);

        const harness = expectPolicy(
            definePolicies([
                definePolicy({
                    on: "read",
                    table: "docs",
                    when: () => {
                        return { team: { is: { open: true } } };
                    },
                }),
            ]),
        ).as({ userId: "ada" });

        expect(() => harness.cannot("read", "docs", { ownerId: "linus" })).toThrow(/test it against a store/);
        expect(() => harness.can("read", "docs", { ownerId: "linus" })).toThrow(/test it against a store/);
    });

    it("attributes a read denial to a policy that returned deny()", () => {
        expect.assertions(1);

        const explanation = explainAccess({
            operation: "read",
            policies: definePolicies([definePolicy({ on: "read", table: "docs", when: () => deny() })]),
            table: "docs",
        });

        expect(explanation.evaluated).toStrictEqual([{ decision: { OR: [] }, index: 0, reason: "returned deny(), which matches no row", verdict: "deny" }]);
    });

    it("notes an update explained without a post-image is pre-image only", () => {
        expect.assertions(1);

        const explanation = explainAccess({
            identity: { userId: "ada" },
            operation: "update",
            policies: definePolicies([ownerUpdate]),
            row: { ownerId: "ada" },
            table: "docs",
        });

        expect(explanation.reason).toMatch(/pre-image only/);
    });

    it("grants a row a nested column branch proves beside a relation branch", () => {
        expect.assertions(2);

        const nested = definePolicy({
            on: "read",
            table: "docs",
            when: ({ auth }) => {
                return { OR: [{ ownerId: auth.userId }, { team: { is: { open: true } } }] };
            },
        });
        const policies = definePolicies([nested, publishedRead]);
        const explanation = explainAccess({
            identity: { userId: "ada" },
            operation: "read",
            policies,
            row: { ownerId: "ada", published: false },
            table: "docs",
        });

        expect(explanation).toMatchObject({ decision: "allow", matched: [0] });
        expect(expectPolicy(policies).as({ userId: "ada" }).cannot("read", "docs", { ownerId: "ada", published: false })).toBe(false);
    });

    it("reports an allowAll() read policy as unrestricted, not as a filter", () => {
        expect.assertions(1);

        const explanation = explainAccess({
            operation: "read",
            policies: definePolicies([definePolicy({ on: "read", table: "docs", when: () => allowAll() })]),
            table: "docs",
        });

        expect(explanation).toMatchObject({ allowed: true, decision: "allow" });
    });

    it("reports reads as unrestricted when an allowAll() policy sits beside a narrowing one", () => {
        expect.assertions(1);

        const explanation = explainAccess({
            identity: { userId: "ada" },
            operation: "read",
            policies: definePolicies([ownerRead, definePolicy({ on: "read", table: "docs", when: () => allowAll() })]),
            table: "docs",
        });

        expect(explanation).toMatchObject({ allowed: true, decision: "allow" });
    });

    it("does not match the row against a predicate a later policy's true makes irrelevant", () => {
        expect.assertions(2);

        const explanation = explainAccess({
            operation: "read",
            policies: definePolicies([
                definePolicy({
                    on: "read",
                    table: "docs",
                    when: () => {
                        return { score: { gt: undefined } };
                    },
                }),
                definePolicy({ on: "read", table: "docs", when: () => true }),
            ]),
            row: { score: 1 },
            table: "docs",
        });

        expect(explanation.decision).toBe("allow");
        expect(explanation.evaluated.map((evaluation) => evaluation.verdict)).toStrictEqual(["abstain", "allow"]);
    });

    it("gives a caller other than ctx.auth's an auth of its own on ctx", () => {
        expect.assertions(3);

        const policies = definePolicies([
            definePolicy<{ auth: { userId: null | string } }>({
                on: "delete",
                table: "docs",
                when: ({ ctx }) => ctx.auth.userId === "root" || ctx.auth.userId === "ada",
            }),
        ]);
        const base = { ctx: { auth: { userId: "root" } }, operation: "delete" as const, policies, row: { ownerId: "linus" }, table: "docs" };

        expect(explainAccess({ ...base, identity: { userId: "linus" } }).allowed).toBe(false);
        expect(explainAccess({ ...base, identity: null }).allowed).toBe(false);
        expect(explainAccess({ ...base, identity: { userId: "ada" } }).allowed).toBe(true);
    });

    it("returns copies of the predicates, so editing an explanation changes no later request", () => {
        expect.assertions(2);

        const shared = { ownerId: { in: ["ada"] } };
        const policies = definePolicies([definePolicy({ on: "read", table: "docs", when: () => shared })]);
        const first = explainAccess({ operation: "read", policies, table: "docs" });

        (first.filter as { ownerId: { in: string[] } }).ownerId.in.push("linus");
        (first.evaluated[0]?.decision as { ownerId: { in: string[] } }).ownerId.in.push("linus");

        expect(shared.ownerId.in).toStrictEqual(["ada"]);
        expect(explainAccess({ operation: "read", policies, row: { ownerId: "linus" }, table: "docs" }).allowed).toBe(false);
    });

    it("judges read rules that match every row or none without a row", () => {
        expect.assertions(2);

        const always = definePolicies([
            definePolicy({
                on: "read",
                table: "docs",
                when: () => {
                    return { NOT: deny() };
                },
            }),
        ]);
        const never = definePolicies([
            definePolicy({ on: "read", table: "docs", when: () => deny() }),
            definePolicy({ on: "read", table: "docs", when: () => deny() }),
        ]);

        expect(explainAccess({ operation: "read", policies: always, table: "docs" }).decision).toBe("allow");
        expect(explainAccess({ operation: "read", policies: never, table: "docs" }).decision).toBe("deny");
    });

    it("keeps claim roles off an overridden caller's ctx.auth, where only upstream roles go", () => {
        expect.assertions(3);

        const viaCtx = definePolicies([
            definePolicy<{ auth: { roles?: ReadonlyArray<string> } }>({
                on: "delete",
                table: "docs",
                when: ({ auth, ctx }) => !(ctx.auth.roles ?? auth.roles).includes("suspended"),
            }),
        ]);
        const viaAuth = definePolicies([definePolicy({ on: "delete", table: "docs", when: ({ auth }) => auth.roles.includes("admin") })]);
        const base = { ctx: { auth: { roles: ["admin"], userId: "root" } }, operation: "delete" as const, row: { ownerId: "linus" }, table: "docs" };
        const suspended = { identity: { roles: ["admin", "suspended"] }, userId: "ada" };

        expect(explainAccess({ ...base, identity: { identity: { roles: ["admin"] }, userId: "ada" }, policies: viaCtx }).allowed).toBe(true);
        expect(explainAccess({ ...base, identity: suspended, policies: viaCtx }).allowed).toBe(false);
        expect(explainAccess({ ...base, identity: { identity: { roles: ["admin"] }, userId: "ada" }, policies: viaAuth }).allowed).toBe(true);
    });

    it("refuses an AND that is not a list, which the two read paths read differently", () => {
        expect.assertions(1);

        const policies = definePolicies([
            definePolicy({
                on: "read",
                table: "docs",
                when: () => ({ AND: "junk", ownerId: "ada" }) as never,
            }),
        ]);

        expect(() => explainAccess({ operation: "read", policies, row: { ownerId: "ada" }, table: "docs" })).toThrow(/`AND` expects a list/u);
    });

    it("judges in: [] and notIn: [] without a row", () => {
        expect.assertions(3);

        expect(readDecision({ ownerId: { in: [] } })).toBe("deny");
        expect(readDecision({ ownerId: { notIn: [] } })).toBe("allow");
        expect(readDecision({ NOT: { ownerId: { in: [] } } })).toBe("allow");
    });

    it("refuses a null OR rather than reading it as matching nothing", () => {
        expect.assertions(2);

        expect(() => readDecision({ OR: null })).toThrow(/`OR` expects a list/u);
        expect(() => readDecision({ NOT: { OR: null } })).toThrow(/`NOT\.OR` expects a list/u);
    });

    it("gives no verdict for a field compared with {}, which the two read paths read differently", () => {
        expect.assertions(1);

        const policies = definePolicies([
            definePolicy({
                on: "read",
                table: "docs",
                when: () => {
                    return { metadata: {} };
                },
            }),
        ]);

        expect(explainAccess({ operation: "read", policies, row: { metadata: { kind: "private" } }, table: "docs" }).decision).toBe("filter");
    });

    it("denies a row without the field a policy compares with an empty byte value", () => {
        expect.assertions(1);

        const policies = definePolicies([
            definePolicy({
                on: "read",
                table: "docs",
                when: () => {
                    return { digest: new Uint8Array() };
                },
            }),
        ]);

        expect(explainAccess({ operation: "read", policies, row: { ownerId: "ada" }, table: "docs" }).decision).toBe("deny");
    });

    it("attributes a denial to a relation policy whose column condition rules the row out", () => {
        expect.assertions(2);

        const explanation = explainAccess({
            operation: "read",
            policies: definePolicies([
                definePolicy({
                    on: "read",
                    table: "docs",
                    when: () => {
                        return { members: { some: { userId: "ada" } }, tenantId: "t1" };
                    },
                }),
            ]),
            row: { tenantId: "t2" },
            table: "docs",
        });

        expect(explanation.decision).toBe("deny");
        expect(explanation.denied).toStrictEqual([0]);
    });

    it("does not rule out a row whose text differs from a contains term only in case, since SQL folds case", () => {
        expect.assertions(1);

        const policies = definePolicies([
            definePolicy({
                on: "read",
                table: "docs",
                when: () => {
                    return { members: { some: { userId: "ada" } }, title: { contains: "hello" } };
                },
            }),
        ]);

        expect(explainAccess({ operation: "read", policies, row: { title: "HELLO" }, table: "docs" }).decision).toBe("filter");
    });

    it("folds only ASCII letters for contains where SQL reads the predicate, as SQLite's lower() does", () => {
        expect.assertions(2);

        const withTerm = (term: string) =>
            definePolicies([
                definePolicy({
                    on: "read",
                    table: "docs",
                    when: () => {
                        return { members: { some: { userId: "ada" } }, title: { contains: term } };
                    },
                }),
            ]);

        expect(explainAccess({ operation: "read", policies: withTerm("Σ hello"), row: { title: "ΟΣ HELLO" }, table: "docs" }).decision).toBe("filter");
        expect(explainAccess({ operation: "read", policies: withTerm("x"), row: { title: "OS" }, table: "docs" }).decision).toBe("deny");
    });

    it("reads a number cell as text for contains where SQL reads the predicate", () => {
        expect.assertions(1);

        const policies = definePolicies([
            definePolicy({
                on: "read",
                table: "docs",
                when: () => {
                    return { members: { some: { userId: "ada" } }, score: { contains: "42" } };
                },
            }),
        ]);

        expect(explainAccess({ operation: "read", policies, row: { score: 42 }, table: "docs" }).decision).toBe("filter");
    });

    it("does not prove a contains match on a bigint cell, whose stored text SQL searches", () => {
        expect.assertions(1);

        const policies = definePolicies([
            definePolicy({
                on: "read",
                table: "docs",
                when: () => {
                    return { OR: [{ members: { some: { userId: "ada" } } }, { score: { contains: "-42" } }] };
                },
            }),
        ]);

        expect(explainAccess({ operation: "read", policies, row: { score: -42n }, table: "docs" }).decision).toBe("filter");
    });

    it("refuses a missing entry or a hole in an AND/OR list, as the query() wrapper does", () => {
        expect.assertions(3);
        expect(() => readDecision({ OR: [null, { ownerId: "ada" }] })).toThrow(LunoraError);
        // eslint-disable-next-line no-sparse-arrays -- the hole is the case under test
        expect(() => readDecision({ OR: [, { ownerId: "ada" }] })).toThrow(LunoraError);
        expect(() => readDecision({ AND: [null, { ownerId: "ada" }] })).toThrow(LunoraError);
    });

    it("still refuses a write whose policy holds a missing OR entry", () => {
        expect.assertions(1);

        const policy = definePolicy({ on: "delete", table: "docs", when: () => ({ OR: [null, { ownerId: "ada" }] }) as unknown as { ownerId: string } });

        // The write matcher refuses the malformed entry rather than read it as "match every row".
        expect(() => explainAccess({ operation: "delete", policies: definePolicies([policy]), row: { ownerId: "linus" }, table: "docs" })).toThrow(LunoraError);
    });

    it("compares an ArrayBuffer byte value by content", () => {
        expect.assertions(1);

        const policy = definePolicy({
            on: "delete",
            table: "docs",
            when: () => {
                return { digest: new Uint8Array([1, 2]).buffer };
            },
        });

        expect(
            explainAccess({ operation: "delete", policies: definePolicies([policy]), row: { digest: new Uint8Array([1, 2]).buffer }, table: "docs" }).allowed,
        ).toBe(true);
    });

    it("keeps NaN a member of a list, as the list check always read it", () => {
        expect.assertions(1);

        const policy = definePolicy({
            on: "delete",
            table: "docs",
            when: () => {
                return { score: { notIn: [Number.NaN] } };
            },
        });

        expect(explainAccess({ operation: "delete", policies: definePolicies([policy]), row: { score: Number.NaN }, table: "docs" }).allowed).toBe(false);
    });

    it("leaves a case-only contains match open where SQL reads the predicate, since engines fold case differently", () => {
        expect.assertions(1);

        const policies = definePolicies([
            definePolicy({
                on: "read",
                table: "docs",
                when: () => {
                    return { OR: [{ members: { some: { userId: "ada" } } }, { title: { contains: "hello" } }] };
                },
            }),
        ]);

        expect(explainAccess({ operation: "read", policies, row: { title: "HELLO" }, table: "docs" }).decision).toBe("filter");
    });

    it("does not rule out a boolean cell for contains where SQL reads the predicate", () => {
        expect.assertions(1);

        const policies = definePolicies([
            definePolicy({
                on: "read",
                table: "docs",
                when: () => {
                    return { flag: { contains: "1" }, members: { some: { userId: "ada" } } };
                },
            }),
        ]);

        expect(explainAccess({ operation: "read", policies, row: { flag: true }, table: "docs" }).decision).toBe("filter");
    });

    it("compares byte values by content, so equal bytes in another buffer do not rule the row out", () => {
        expect.assertions(2);

        const policies = definePolicies([
            definePolicy({
                on: "read",
                table: "docs",
                when: () => {
                    return { digest: new Uint8Array([1, 2]), members: { some: { userId: "ada" } } };
                },
            }),
        ]);

        expect(explainAccess({ operation: "read", policies, row: { digest: new Uint8Array([1, 2]) }, table: "docs" }).decision).toBe("filter");
        expect(explainAccess({ operation: "read", policies, row: { digest: new Uint8Array([1, 3]) }, table: "docs" }).decision).toBe("deny");
    });

    it("leaves text ranges UTF-8 and UTF-16 order differently, and bigints against text, to the read", () => {
        expect.assertions(2);

        // "\u{1F600}" sorts after "\uFFFD" in SQLite's UTF-8 order and before it in JS.
        expect(relationOrDecision({ NOT: { title: { gt: "\uFFFD" } } }, { title: "\u{1F600}" })).toBe("filter");
        expect(relationOrDecision({ NOT: { score: "42" } }, { score: 42n })).toBe("filter");
    });

    it("asks each policy once per row, so a changing context getter cannot split the trace from the verdict", () => {
        expect.assertions(2);

        let calls = 0;
        const policy = definePolicy({
            on: "update",
            table: "docs",
            when: () => {
                calls += 1;

                return calls % 2 === 1 ? true : undefined;
            },
        });
        const explanation = explainAccess({
            nextRow: { ownerId: "ada" },
            operation: "update",
            policies: definePolicies([policy]),
            row: { ownerId: "ada" },
            table: "docs",
        });

        expect(calls).toBe(2);
        expect([explanation.decision, explanation.evaluated[0]?.verdict]).toStrictEqual(["allow", "allow"]);
    });

    it("refuses a null NOT", () => {
        expect.assertions(1);
        expect(() => readDecision({ NOT: null })).toThrow(/`NOT` expects a predicate/u);
    });

    it("lists a read policy returning false beside a later true as granting nothing, not as a refusal", () => {
        expect.assertions(3);

        const explanation = explainAccess({
            operation: "read",
            policies: definePolicies([
                definePolicy({ on: "read", table: "docs", when: () => false }),
                definePolicy({ on: "read", table: "docs", when: () => true }),
            ]),
            table: "docs",
        });

        expect(explanation.decision).toBe("allow");
        expect(explanation.denied).toStrictEqual([]);
        expect(explanation.evaluated[0]).toMatchObject({ reason: "returned false: grants nothing", verdict: "abstain" });
    });

    it("denies an update whose only policy abstains on the row, even when it allows the post-image", () => {
        expect.assertions(1);

        const explanation = explainAccess({
            identity: { userId: "ada" },
            nextRow: { ownerId: "ada", published: true },
            operation: "update",
            policies: definePolicies([
                definePolicy({
                    on: "update",
                    table: "docs",
                    when: ({ row }) => ((row as { published?: boolean } | undefined)?.published === true ? true : undefined),
                }),
            ]),
            row: { ownerId: "ada", published: false },
            table: "docs",
        });

        expect(explanation.allowed).toBe(false);
    });

    it("reads an object with a non-operator key beside in: [] as an equality literal", () => {
        expect.assertions(1);

        const policies = definePolicies([
            definePolicy({
                on: "read",
                table: "docs",
                when: () => {
                    return { NOT: { metadata: { in: [], kind: "private" } } };
                },
            }),
        ]);

        expect(explainAccess({ operation: "read", policies, table: "docs" }).decision).toBe("filter");
    });
});
