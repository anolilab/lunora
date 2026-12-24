import { describe, expect, it } from "vitest";

import { identityForUser } from "../src/control-plane-worker";

describe(identityForUser, () => {
    it("forwards the email of a verified address, so invitation acceptance can compare it", () => {
        expect(identityForUser({ email: "a@example.com", emailVerified: true, id: "u1" })).toStrictEqual({ email: "a@example.com", userId: "u1" });
    });

    it.each([{ emailVerified: false }, {}])("withholds an address that is not verified (%o)", (verification) => {
        expect(identityForUser({ email: "a@example.com", id: "u1", ...verification })).toStrictEqual({ userId: "u1" });
    });

    it("resolves no identity without a session user id", () => {
        expect(identityForUser(undefined)).toBeNull();
        expect(identityForUser({ email: "a@example.com", emailVerified: true })).toBeNull();
    });
});
