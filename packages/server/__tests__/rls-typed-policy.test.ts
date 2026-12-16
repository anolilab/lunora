/*
 * createPolicyDsl — the project-bound, relation-aware definePolicy that codegen
 * emits into _generated/server.ts. These tests pin two contracts:
 *
 * 1. The runtime is byte-for-byte the untyped definePolicy — a policy built
 *    through the bound DSL is an ordinary { on, table, when } the rls() chain
 *    discovers identically.
 * 2. The typed surface accepts a Prisma-style relation predicate as a read
 *    decision (the @lunora/do pre-resolver resolves it on reads), constrains
 *    table to a real table name, and type-checks when's return.
 *
 * The type-level expectations are asserted with ts-expect-error so a regression
 * that widens the surface fails the type check, not just at runtime.
 */
import { describe, expect, expectTypeOf, it } from "vitest";

import { createPolicyDsl } from "../src/index";

interface PostsDoc {
    _id: string;
    authorId: string;
    title: string;
}

interface UsersDoc {
    _id: string;
    name: string;
    orgId: string;
}

interface DataModel {
    posts: PostsDoc;
    users: UsersDoc;
}

interface Relations {
    posts: {
        author: { __relationKind: "one"; __target: "users" };
    };
    users: {
        posts: { __relationKind: "many"; __target: "posts" };
    };
}

const definePolicy = createPolicyDsl<DataModel, Relations>();

describe("createPolicyDsl — relation-aware typed definePolicy", () => {
    it("builds the same plain { on, table, when } shape as the untyped constructor", () => {
        expect.assertions(3);

        const when = (): boolean => true;
        const policy = definePolicy({ on: "read", table: "posts", when });

        expect(policy.on).toBe("read");
        expect(policy.table).toBe("posts");
        expect(policy.when).toBe(when);
    });

    it("accepts a relation predicate as a read decision and threads it through verbatim", () => {
        expect.assertions(1);

        // "a user may read posts authored by someone in their org" — a to-one
        // relation predicate the pre-resolver resolves into a flat `authorId IN`.
        const policy = definePolicy<"posts", { orgId: string }>({
            on: "read",
            table: "posts",
            when: ({ ctx }) => {
                return { author: { is: { orgId: ctx.orgId } } };
            },
        });

        expect(policy.when({ auth: { can: () => false, roles: [], userId: null }, ctx: { orgId: "o1" } })).toStrictEqual({
            author: { is: { orgId: "o1" } },
        });
    });

    it("accepts a to-many relation predicate and a flat column predicate", () => {
        expect.assertions(2);

        const someAuthored = definePolicy({
            on: "read",
            table: "users",
            when: () => {
                return { posts: { some: { title: "hello" } } };
            },
        });
        const ownRow = definePolicy<"users", { userId: string }>({
            on: "read",
            table: "users",
            when: ({ ctx }) => {
                return { _id: ctx.userId };
            },
        });

        expect(someAuthored.table).toBe("users");
        expect(ownRow.table).toBe("users");
    });

    it("constrains the decision type to the bound table's relation-aware where", () => {
        expect.assertions(0);

        expectTypeOf(definePolicy<"posts">)
            .parameter(0)
            .toMatchTypeOf<{ on: "delete" | "insert" | "read" | "update"; table: "posts" }>();
    });

    it("builds a forbid through definePolicy.forbid, with the table checked like a grant", () => {
        expect.assertions(1);

        const policy = definePolicy.forbid({
            on: "update",
            table: "posts",
            when: () => {
                return { title: "locked" };
            },
        });

        expect(policy).toMatchObject({ effect: "forbid", on: "update", table: "posts" });

        // @ts-expect-error — "ghosts" is not a table in DataModel, so a forbid on it would guard nothing.
        definePolicy.forbid({ on: "read", table: "ghosts", when: () => true });
    });

    it("takes a relation predicate on a read forbid and refuses one on a write forbid", () => {
        expect.assertions(1);

        const onRead = definePolicy.forbid({
            on: "read",
            table: "posts",
            when: () => {
                return { author: { is: { orgId: "o1" } } };
            },
        });

        expect(onRead).toMatchObject({ effect: "forbid", on: "read" });

        // @ts-expect-error — a write forbid is checked row by row, which cannot resolve a relation predicate.
        definePolicy.forbid({
            on: "update",
            table: "posts",
            when: () => {
                return { author: { is: { orgId: "o1" } } };
            },
        });
    });

    it("refuses a forbid comparing a field with {}, which the runtime rejects with BAD_REQUEST", () => {
        expect.assertions(1);

        const valid = definePolicy.forbid({
            on: "read",
            table: "posts",
            when: () => {
                return { AND: [{ title: { contains: "x" } }], author: { is: { orgId: "o1" } }, NOT: { authorId: "a1" } };
            },
        });

        expect(valid).toMatchObject({ effect: "forbid", on: "read" });

        definePolicy.forbid({
            on: "read",
            table: "posts",
            // @ts-expect-error — an empty operator bag is a value to SQL and no condition to the row check.
            when: () => {
                return { title: {} };
            },
        });
        definePolicy.forbid({
            on: "update",
            table: "posts",
            // @ts-expect-error — the same, on a write forbid.
            when: () => {
                return { title: {} };
            },
        });
        definePolicy.forbid({
            on: "update",
            table: "posts",
            // @ts-expect-error — the same, inside an AND.
            when: () => {
                return { AND: [{ title: {} }] };
            },
        });
        definePolicy.forbid({
            on: "read",
            table: "posts",
            // @ts-expect-error — the same, under a NOT.
            when: () => {
                return { NOT: { title: {} } };
            },
        });
        definePolicy.forbid({
            on: "read",
            table: "posts",
            // @ts-expect-error — an empty relation node is refused the same way.
            when: () => {
                return { author: {} };
            },
        });
    });

    it("rejects an unknown table at compile time", () => {
        expect.assertions(0);

        // @ts-expect-error — "ghosts" is not a table in DataModel.
        definePolicy({ on: "read", table: "ghosts", when: () => true });
    });

    it("rejects a relation predicate naming a relation the table does not declare", () => {
        expect.assertions(0);

        definePolicy({
            on: "read",
            table: "posts",
            // @ts-expect-error — `posts` has no `editor` relation (only `author`).
            when: () => {
                return { editor: { is: { name: "x" } } };
            },
        });
    });
});
