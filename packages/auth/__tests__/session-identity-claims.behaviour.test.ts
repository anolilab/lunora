import { describe, expect, it } from "vitest";

import type { SessionIdentity } from "../src/session-identity";
import { identityFromSession, parseClaimNames, validClaimNames } from "../src/session-identity";

/**
 * App-declared user columns forwarded onto the identity. Only the names a caller
 * passes are forwarded, and only when the value is JSON-safe and present: a column
 * an older user never had (`null` or unset) is omitted, not sent as `null`, so the
 * declared validator never sees a value it did not expect. Secret-bearing columns and
 * reserved claim names are never forwarded, whatever the caller asks for.
 */

const session = (user: Record<string, unknown>) => {
    return {
        session: { expiresAt: new Date("2030-01-01T00:00:00Z") },
        user: { id: "user-1", ...user },
    };
};

describe("identityFromSession with app claims", () => {
    it("forwards the declared columns with their JSON values", () => {
        expect.hasAssertions();

        const identity = identityFromSession(
            session({ plan: "pro", seats: 5, verified: true, joinedAt: new Date("2029-02-03T04:05:06.000Z"), extra: "not declared" }),
            ["plan", "seats", "verified", "joinedAt"],
        );

        expect(identity).toStrictEqual({
            expiresAtMs: new Date("2030-01-01T00:00:00Z").getTime(),
            joinedAt: "2029-02-03T04:05:06.000Z",
            plan: "pro",
            seats: 5,
            userId: "user-1",
            verified: true,
        });
    });

    it("omits a declared column that is null, unset or an invalid date, rather than sending null", () => {
        expect.hasAssertions();

        const identity = identityFromSession(session({ department: null, plan: undefined, joinedAt: new Date("not a date") }), [
            "department",
            "plan",
            "joinedAt",
            "missing",
        ]);

        expect(identity).not.toHaveProperty("department");
        expect(identity).not.toHaveProperty("plan");
        expect(identity).not.toHaveProperty("joinedAt");
        expect(identity).not.toHaveProperty("missing");
        expect(identity?.userId).toBe("user-1");
    });

    it("never forwards a secret-bearing column, even when it is declared", () => {
        expect.hasAssertions();

        const identity = identityFromSession(session({ token: "bearer-value", refreshToken: "rt", plan: "pro" }), ["token", "refreshToken", "plan"]);

        expect(identity).not.toHaveProperty("token");
        expect(identity).not.toHaveProperty("refreshToken");
        expect(identity).toHaveProperty("plan", "pro");
    });

    it("never lets an app column fill or overwrite a reserved claim", () => {
        expect.hasAssertions();

        // Asking for `role` as an app claim must not forward a column the session itself drops.
        const identity = identityFromSession(session({ role: "admin", userId: "spoofed", orgId: "spoofed", tenant: "t1" }), [
            "role",
            "userId",
            "orgId",
            "tenant",
        ]);

        expect(identity?.userId).toBe("user-1");
        expect(identity).not.toHaveProperty("role");
        expect(identity).not.toHaveProperty("orgId");
        expect(identity).toHaveProperty("tenant", "t1");
    });

    it("drops object and array values, which are not flat claims", () => {
        expect.hasAssertions();

        const identity = identityFromSession(session({ prefs: { theme: "dark" }, scopes: ["a", "b"] }), ["prefs", "scopes"]);

        expect(identity).not.toHaveProperty("prefs");
        expect(identity).not.toHaveProperty("scopes");
    });

    it("forwards nothing when no claims are declared, so the identity is unchanged", () => {
        expect.hasAssertions();

        const identity = identityFromSession(session({ plan: "pro" }));

        expect(identity).toStrictEqual({ expiresAtMs: new Date("2030-01-01T00:00:00Z").getTime(), userId: "user-1" });
    });

    it("never lets an app column set the credential expiry the runtime reads", () => {
        expect.hasAssertions();

        // `exp` is the JWT-style expiry the runtime reads when `expiresAtMs` is absent; an
        // experience-points column named `exp` must not be read as a 1970 timestamp.
        const identity = identityFromSession({ session: {}, user: { id: "user-1", exp: 1200, sub: "x", iat: 1 } }, ["exp", "sub", "iat"]);

        expect(identity).not.toHaveProperty("exp");
        expect(identity).not.toHaveProperty("sub");
        expect(identity).not.toHaveProperty("iat");
    });

    it("never lets a declared roles column grant roles RLS reads as identity roles", () => {
        expect.hasAssertions();

        // RLS reads the `roles` and `role` identity claims as policy roles, so a user-writable
        // `roles: "admin"` column must not reach the identity.
        const identity = identityFromSession({ session: {}, user: { id: "user-1", roles: "admin" } }, ["roles"]);

        expect(identity).not.toHaveProperty("roles");
    });

    it("keeps only well-formed column names from the claim list", () => {
        expect.hasAssertions();

        expect(parseClaimNames("plan, tier,bad-name,1leading,ok_name,__proto__,role,password")).toStrictEqual(["plan", "tier", "ok_name"]);
        expect(parseClaimNames("")).toStrictEqual([]);
        expect(parseClaimNames(null)).toStrictEqual([]);
    });

    it("reserves every claim the session sets, so a same-named column can never stand in for it", () => {
        expect.hasAssertions();

        // `satisfies Record<keyof SessionIdentity, true>` stops compiling when a claim is
        // added to `SessionIdentity`, so a new claim cannot ship without being checked here.
        const sessionClaims = {
            email: true,
            expiresAtMs: true,
            name: true,
            orgId: true,
            role: true,
            teamId: true,
            userId: true,
        } satisfies Record<keyof SessionIdentity, true>;
        const names = Object.keys(sessionClaims);
        // No active org, team or expiry, so no built-in claim would win over a forwarded column.
        const bare = { session: {}, user: { id: "user-1", ...Object.fromEntries(names.map((name) => [name, "forged"])) } };

        expect(identityFromSession(bare, names)).toStrictEqual(identityFromSession(bare, []));
    });

    it("checks each declared entry as one name, so a separator cannot split it into two", () => {
        expect.hasAssertions();

        expect(validClaimNames(["plan", "tier,privateNote", " padded", "ok_name"])).toStrictEqual(["plan", "ok_name"]);
        expect(validClaimNames(undefined)).toStrictEqual([]);
    });

    it("caps the claim list so a crafted query cannot widen the identity without bound", () => {
        expect.hasAssertions();

        const names = Array.from({ length: 50 }, (_, index) => `col${String(index)}`).join(",");

        expect(parseClaimNames(names)).toHaveLength(32);
    });

    it("rejects a claim name longer than 64 characters", () => {
        expect.hasAssertions();

        const long = "a".repeat(65);

        expect(parseClaimNames(long)).toStrictEqual([]);
        expect(parseClaimNames("a".repeat(64))).toStrictEqual(["a".repeat(64)]);
    });
});
