import { describe, expect, it } from "vitest";

import type { MutationCtx } from "../lunora/_generated/server";
import { accept } from "../lunora/invitations";
import { identityForUser } from "../src/control-plane-worker";
import { sha256Hex } from "../src/deploy/keys";
import withRateLimitStore from "./support/rate-limit-db";

type Row = Record<string, unknown>;

const makeCtx = (
    userId: null | string,
    tables: Record<string, Row[]>,
    email: null | string = "invitee@example.com",
    emailVerified = true,
): { ctx: MutationCtx; inserted: { doc: Row; table: string }[]; patched: { id: string; patch: Row }[] } => {
    const inserted: { doc: Row; table: string }[] = [];
    const patched: { id: string; patch: Row }[] = [];
    const database: Record<string, unknown> = {
        insert: (table: string, doc: Row) => {
            inserted.push({ doc, table });

            return Promise.resolve(`${table}_new`);
        },
        patch: (_table: string, id: string, patch: Row) => {
            patched.push({ id, patch });

            return Promise.resolve();
        },
    };

    for (const [name, rows] of Object.entries(tables)) {
        database[name] = {
            findMany: (args?: { where?: Row }) => {
                const where = args?.where ?? {};

                return Promise.resolve({ page: rows.filter((row) => Object.entries(where).every(([key, value]) => row[key] === value)) });
            },
        };
    }

    return {
        ctx: {
            // The identity the worker forwards for this session user, not a hand-built claim set.
            auth: { getIdentity: () => Promise.resolve(userId === null ? null : identityForUser({ email, emailVerified, id: userId })), userId },
            db: withRateLimitStore(database),
            log: {},
            // Handlers read the clock through `ctx.now`; without it the expiry
            // comparison comes out `expiresAt < undefined` → false, and an
            // expired invitation would be silently accepted.
            now: Date.now(),
            runMutation: () => Promise.resolve(undefined),
            runQuery: () => Promise.resolve(undefined),
            scheduler: {},
            storage: {},
            vectors: {},
        } as unknown as MutationCtx,
        inserted,
        patched,
    };
};

describe("invitations.accept", () => {
    it("adds the caller as a member and marks the invitation accepted", async () => {
        const token = "invite-token";
        const tokenHash = await sha256Hex(token);
        const { ctx, inserted, patched } = makeCtx("u_new", {
            invitations: [
                {
                    _id: "inv1",
                    email: "Invitee@Example.com",
                    expiresAt: Date.now() + 100_000,
                    organizationId: "org_1",
                    role: "member",
                    status: "pending",
                    tokenHash,
                },
            ],
            members: [],
        });

        const result = await accept.handler(ctx, { token });

        expect(result).toStrictEqual({ organizationId: "org_1" });
        expect(inserted).toStrictEqual([{ doc: expect.objectContaining({ organizationId: "org_1", role: "member", userId: "u_new" }), table: "members" }]);
        expect(patched).toStrictEqual([{ id: "inv1", patch: { status: "accepted" } }]);
    });

    it("refuses a caller whose email is not the invited address, so a forwarded link grants nothing", async () => {
        const token = "invite-token";
        const tokenHash = await sha256Hex(token);
        const invitation = {
            _id: "inv1",
            email: "invitee@example.com",
            expiresAt: Date.now() + 100_000,
            organizationId: "org_1",
            role: "owner",
            status: "pending",
            tokenHash,
        };
        const other = makeCtx("u_other", { invitations: [invitation], members: [] }, "someone-else@example.com");
        const anonymousIdentity = makeCtx("u_other", { invitations: [invitation], members: [] }, null);
        const unverified = makeCtx("u_other", { invitations: [invitation], members: [] }, "invitee@example.com", false);

        await expect(accept.handler(other.ctx, { token })).rejects.toMatchObject({ code: "FORBIDDEN" });
        await expect(accept.handler(anonymousIdentity.ctx, { token })).rejects.toMatchObject({ code: "FORBIDDEN" });
        await expect(accept.handler(unverified.ctx, { token })).rejects.toMatchObject({ code: "FORBIDDEN" });

        expect(other.inserted).toStrictEqual([]);
        expect(other.patched).toStrictEqual([]);
    });

    it("rejects an expired or revoked invitation", async () => {
        const token = "t";
        const tokenHash = await sha256Hex(token);
        const { ctx } = makeCtx("u_new", {
            invitations: [{ _id: "inv1", expiresAt: Date.now() - 1, organizationId: "org_1", role: "member", status: "pending", tokenHash }],
            members: [],
        });

        await expect(accept.handler(ctx, { token })).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("requires a signed-in caller", async () => {
        const { ctx } = makeCtx(null, { invitations: [], members: [] });

        await expect(accept.handler(ctx, { token: "x" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    });
});
