import { describe, expect, it } from "vitest";

import { definePermission, definePolicies, definePolicy, defineRole } from "../src/rls/define";
import { explainAccess } from "../src/rls/explain";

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
        expect.assertions(2);

        const explanation = explainAccess({
            identity: { userId: "ada" },
            operation: "insert",
            policies: definePolicies([ownerRead]),
            row: { ownerId: "ada" },
            table: "docs",
        });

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

        expect(explain("ada").matched).toStrictEqual([1]);
        expect(explain("linus").allowed).toBe(false);
    });
});
