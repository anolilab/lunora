import { describe, expect, it } from "vitest";

import { defineIdentity, v } from "../src/index";

/**
 * A spec-complete fake: it declares `~standard.types`, so `v.from()` infers `string` rather than `unknown`. Typed
 * structurally because `@standard-schema/spec` is not a dependency of this package.
 */
type FakeStandardSchema<Output> = {
    readonly "~standard": {
        readonly types?: { readonly input: Output; readonly output: Output };
        readonly validate: (value: unknown) => { issues?: never; value: Output } | { issues: ReadonlyArray<{ message: string }> };
        readonly vendor: string;
        readonly version: 1;
    };
};

const stringSchema: FakeStandardSchema<string> = {
    "~standard": {
        types: { input: "", output: "" },
        validate: (value: unknown) => (typeof value === "string" ? { value } : { issues: [{ message: "expected string" }] }),
        vendor: "fake",
        version: 1,
    },
};

/**
 * `defineIdentity` declares the identity claim contract: it brands the
 * declaration with `__lunoraIdentity` (so codegen discovers it), records the
 * reject policy, and exposes a runtime `validate` that runs the declared
 * validators against a resolver's returned claims at the trust boundary.
 */
describe("defineIdentity", () => {
    const contract = defineIdentity({
        kind: v.optional(v.union(v.literal("user"), v.literal("service"))),
        scopes: v.optional(v.array(v.string())),
        tenantId: v.optional(v.string()),
        userId: v.string(),
    });

    it("brands the declaration and defaults onInvalid to 'anonymous'", () => {
        expect.assertions(3);

        expect(contract.__lunoraIdentity).toBe(true);
        expect(contract.onInvalid).toBe("anonymous");
        expect(typeof contract.validate).toBe("function");
    });

    it("honours an explicit onInvalid: 'reject'", () => {
        expect.assertions(1);

        const strict = defineIdentity({ userId: v.string() }, { onInvalid: "reject" });

        expect(strict.onInvalid).toBe("reject");
    });

    it("accepts a valid claim set", () => {
        expect.assertions(1);

        expect(contract.validate({ scopes: ["read"], tenantId: "t_1", userId: "user_42" })).toEqual({ ok: true });
    });

    it("accepts a claim set with only the required userId (optional claims absent)", () => {
        expect.assertions(1);

        expect(contract.validate({ userId: "user_42" })).toEqual({ ok: true });
    });

    it("rejects a claim set whose declared claim has the wrong type", () => {
        expect.assertions(1);

        const result = contract.validate({ tenantId: 42, userId: "user_42" });

        expect(result).toMatchObject({ ok: false });
    });

    it("rejects a claim set missing the required userId", () => {
        expect.assertions(1);

        expect(contract.validate({ tenantId: "t_1" }).ok).toBe(false);
    });

    it("throws at declaration time when the claim map omits userId entirely", () => {
        expect.assertions(1);

        // Cast around the compile-time guard to prove the runtime guard also fires.
        expect(() => defineIdentity({ tenantId: v.string() } as never)).toThrow(/userId/);
    });

    it("throws at declaration time when userId is a non-string or optional validator", () => {
        expect.assertions(2);

        // Cast around the compile-time guard: a required-but-non-string userId
        // (here a number) still violates the `{ userId: string }` contract, and an
        // optional userId cannot satisfy a required claim — both fail the runtime guard.
        expect(() => defineIdentity({ userId: v.number() } as never)).toThrow(/userId/);
        expect(() => defineIdentity({ userId: v.optional(v.string()) } as never)).toThrow(/userId/);
    });

    it("accepts a string-typed userId declared with a non-plain-string validator kind", () => {
        expect.assertions(3);

        // `v.id(...)` and `v.storage()` infer to string, and `v.literal("owner")` infers
        // to the string literal type "owner" (which extends string) — the compile-time
        // guard admits all three, so the runtime guard must not false-reject them.
        expect(defineIdentity({ userId: v.id("users") }).__lunoraIdentity).toBe(true);
        expect(defineIdentity({ userId: v.storage() }).__lunoraIdentity).toBe(true);
        expect(defineIdentity({ userId: v.literal("owner") }).__lunoraIdentity).toBe(true);
    });

    it("throws at declaration time when userId is a geoPoint", () => {
        expect.assertions(1);

        // `v.geoPoint()` infers to `{ lat, lng }`, never a string — cast around the
        // compile-time guard to prove the runtime backstop also rejects it.
        expect(() => defineIdentity({ userId: v.geoPoint() } as never)).toThrow(/userId/);
    });

    it("accepts userId declared with v.from() wrapping a string-output Standard Schema", () => {
        expect.assertions(1);

        // A string-output `v.from` is a legitimate `userId`: "from" is absent from NON_STRING_USER_ID_KINDS (identity.ts).
        expect(defineIdentity({ userId: v.from(stringSchema) }).__lunoraIdentity).toBe(true);
    });
});
