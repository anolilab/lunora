/*
 * createPolicyDsl's third type parameter binds the identity claim contract (from defineIdentity) into the policy
 * context, so `ctx.auth.identity` has the declared claim types.
 */
import { describe, expect, expectTypeOf, it } from "vitest";

import { createPolicyDsl } from "../src/index";

interface DataModel {
    posts: { _id: string; authorId: string; tenantId: string };
}

interface Relations {
    posts: object;
}

/** A declared identity claim contract's inferred type. */
interface Identity {
    tenantId?: string;
    userId: string;
}

const definePolicy = createPolicyDsl<DataModel, Relations, Identity>();

describe("createPolicyDsl — identity-bound policy context", () => {
    it("types ctx.auth.identity to the bound Identity contract", () => {
        expect.assertions(1);

        const policy = definePolicy({
            on: "read",
            table: "posts",
            when: ({ auth }) => {
                expectTypeOf(auth.identity).toEqualTypeOf<Identity | null | undefined>();

                // An undeclared claim must not compile. `expectTypeOf` is a call, so the statement has an effect; the
                // errored access resolves to `any`.
                // @ts-expect-error — `role` is not a claim on the bound Identity.
                expectTypeOf(auth.identity?.role).toBeAny();

                return auth.identity?.tenantId === undefined ? false : { tenantId: auth.identity.tenantId };
            },
        });

        expect(policy.table).toBe("posts");
    });

    it("still defaults to the untyped claim bag when no Identity is bound", () => {
        expect.assertions(1);

        const untyped = createPolicyDsl<DataModel, Relations>();
        const policy = untyped({
            on: "read",
            table: "posts",
            when: ({ auth }) => {
                // Default identity is the open Record — any claim key is readable.
                expectTypeOf(auth.identity).toEqualTypeOf<Record<string, unknown> | null | undefined>();

                return auth.identity?.["anything"] !== undefined;
            },
        });

        expect(policy.on).toBe("read");
    });
});
