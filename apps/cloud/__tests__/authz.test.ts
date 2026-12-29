import { describe, expect, it } from "vitest";

import type { QueryCtx } from "../lunora/_generated/server";
import { assertMember, assertRoleForUser, authorizeDeployKey } from "../lunora/authz";
import { hashDeployKey } from "../src/deploy/keys";
import type { Row } from "./_helpers/fake-ctx";
import { makeCtx } from "./_helpers/fake-ctx";

const authzCtx = (userId: null | string, tables: Record<string, Row[]>): QueryCtx => makeCtx(tables, { userId }).ctx;

const org = "org_1" as Parameters<typeof assertMember>[1];

describe(assertMember, () => {
    it("throws UNAUTHORIZED when not signed in", async () => {
        await expect(assertMember(authzCtx(null, { members: [] }), org)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    });

    it("throws FORBIDDEN when the caller is not a member", async () => {
        await expect(assertMember(authzCtx("u1", { members: [] }), org)).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("resolves the member and enforces allowedRoles", async () => {
        const context = authzCtx("u1", { members: [{ _id: "m1", organizationId: "org_1", role: "admin", userId: "u1" }] });

        await expect(assertMember(context, org, ["admin"])).resolves.toStrictEqual({ organizationId: org, role: "admin", userId: "u1" });
        await expect(assertMember(context, org, ["owner"])).rejects.toMatchObject({ code: "FORBIDDEN" });
    });
});

describe(assertRoleForUser, () => {
    const members = [
        { _id: "m1", organizationId: "org_1", role: "admin", userId: "u1" },
        { _id: "m2", organizationId: "org_1", role: "viewer", userId: "u2" },
    ];

    it("gives a verified user the same result assertMember gives a signed-in one with the same role", async () => {
        const signedIn = authzCtx("u1", { members });
        const verified = authzCtx(null, { members });

        await expect(assertRoleForUser(verified, org, "u1", ["owner", "admin"])).resolves.toStrictEqual(await assertMember(signedIn, org, ["owner", "admin"]));
        await expect(assertRoleForUser(verified, org, "u1")).resolves.toStrictEqual(await assertMember(signedIn, org));
    });

    it("allows an admin where the rule names admin", async () => {
        await expect(assertRoleForUser(authzCtx(null, { members }), org, "u1", ["owner", "admin"])).resolves.toMatchObject({ role: "admin" });
    });

    it("refuses a viewer where the rule names owner or admin", async () => {
        await expect(assertRoleForUser(authzCtx(null, { members }), org, "u2", ["owner", "admin"])).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("refuses a user who is not a member at all", async () => {
        await expect(assertRoleForUser(authzCtx(null, { members }), org, "u3")).rejects.toMatchObject({ code: "FORBIDDEN" });
    });
});

describe(authorizeDeployKey, () => {
    it("returns the key id for a valid, org-matching key", async () => {
        const key = "production:org_1|secret";
        const hashedKey = await hashDeployKey(key);
        const context = authzCtx(null, { deployKeys: [{ _id: "dk1", hashedKey, organizationId: "org_1" }] });

        await expect(authorizeDeployKey(context, org, key, "org-wide")).resolves.toBe("dk1");
    });

    it("rejects a revoked key", async () => {
        const key = "production:org_1|secret";
        const hashedKey = await hashDeployKey(key);
        const context = authzCtx(null, { deployKeys: [{ _id: "dk1", hashedKey, organizationId: "org_1", revokedAt: 1 }] });

        await expect(authorizeDeployKey(context, org, key, "org-wide")).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("rejects a key scoped to a different org", async () => {
        const key = "production:org_2|secret";
        const hashedKey = await hashDeployKey(key);
        const context = authzCtx(null, { deployKeys: [{ _id: "dk1", hashedKey, organizationId: "org_2" }] });

        await expect(authorizeDeployKey(context, org, key, "org-wide")).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("rejects a project-scoped key used against another project (rollback/activate IDOR guard)", async () => {
        const key = "production:org_1|secret";
        const hashedKey = await hashDeployKey(key);
        const context = authzCtx(null, { deployKeys: [{ _id: "dk1", hashedKey, organizationId: "org_1", projectId: "proj_A" }] });

        // A key scoped to proj_A must not authorize an operation on proj_B — this is
        // the contract `deployments.rollback` relies on by passing `target.projectId`.
        await expect(authorizeDeployKey(context, org, key, "proj_B" as Parameters<typeof authorizeDeployKey>[3])).rejects.toMatchObject({
            code: "FORBIDDEN",
        });
        await expect(authorizeDeployKey(context, org, key, "proj_A" as Parameters<typeof authorizeDeployKey>[3])).resolves.toBe("dk1");
    });

    // `"org-wide"` is the explicit scope for callers with no project (ingest keys, usage ingest,
    // alert delivery), so it cannot be reached by forgetting a scope. It accepts a project-scoped key.
    it("accepts a project-scoped key for an explicitly org-wide operation", async () => {
        const key = "production:org_1|secret";
        const hashedKey = await hashDeployKey(key);
        const context = authzCtx(null, { deployKeys: [{ _id: "dk1", hashedKey, organizationId: "org_1", projectId: "proj_A" }] });

        await expect(authorizeDeployKey(context, org, key, "org-wide")).resolves.toBe("dk1");
    });
});
