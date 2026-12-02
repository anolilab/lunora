import { describe, expect, it, vi } from "vitest";

import type { AuthAdmin, AuthAuditWrite, AuthAuditWriter, ExecutionContextLike } from "../src/create-worker";
import { createWorker } from "../src/create-worker";
import type { ShardNamespaceLike } from "../src/resolve-shard";

const fakeContext: ExecutionContextLike = {
    passThroughOnException: () => undefined,
    waitUntil: () => undefined,
};

const noopNamespace: ShardNamespaceLike = {
    get: () => {
        return { fetch: async () => new Response("not used", { status: 200 }) };
    },
    idFromName: (name) => {
        return { __name: name };
    },
};

const ADMIN_TOKEN = "admin-bear";
const ENSURE = "https://app.example/_lunora/admin/auth/users/ensure";
const USER = { email: "ada@example.com", id: "u1", role: "admin" };
// Built at runtime so the fixture is not a password-looking literal.
const FIXTURE_SECRET = "x".repeat(16);

const ensuring = (
    ensureUser: AuthAdmin["ensureUser"] = vi.fn<NonNullable<AuthAdmin["ensureUser"]>>(async () => {
        return { created: true, user: USER };
    }),
): AuthAdmin => {
    return {
        ensureUser,
        listSessions: vi.fn<AuthAdmin["listSessions"]>(async () => {
            return { rows: [], total: 0 };
        }),
        listUsers: vi.fn<AuthAdmin["listUsers"]>(async () => {
            return { rows: [], total: 0 };
        }),
    };
};

const post = (body: unknown, token: false | string = ADMIN_TOKEN, url = ENSURE): Request =>
    new Request(url, {
        body: JSON.stringify(body),
        headers: { ...(token === false ? {} : { authorization: `Bearer ${token}` }), "content-type": "application/json" },
        method: "POST",
    });

describe("createWorker — POST /_lunora/admin/auth/users/ensure", () => {
    it("is admin-gated: no bearer is a 403 and the plane is never called", async () => {
        expect.assertions(2);

        const authAdmin = ensuring();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, authAdmin, shardDO: noopNamespace });
        const response = await worker.fetch(post({ email: "ada@example.com", name: "Ada" }, false), {}, fakeContext);

        expect(response.status).toBe(403);
        expect(authAdmin.ensureUser).not.toHaveBeenCalled();
    });

    it("rejects GET (405)", async () => {
        expect.assertions(1);

        const worker = createWorker({ adminToken: ADMIN_TOKEN, authAdmin: ensuring(), shardDO: noopNamespace });
        const response = await worker.fetch(new Request(ENSURE, { headers: { authorization: `Bearer ${ADMIN_TOKEN}` }, method: "GET" }), {}, fakeContext);

        expect(response.status).toBe(405);
    });

    it("forwards the validated input to ensureUser and returns its answer verbatim", async () => {
        expect.assertions(3);

        const authAdmin = ensuring();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, authAdmin, shardDO: noopNamespace });
        const response = await worker.fetch(
            post({ data: { plan: "pro" }, email: "ada@example.com", emailVerified: true, name: "Ada", password: FIXTURE_SECRET, role: ["admin", "owner"] }),
            {},
            fakeContext,
        );

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toStrictEqual({ created: true, user: USER });
        expect(authAdmin.ensureUser).toHaveBeenCalledWith({
            data: { plan: "pro" },
            email: "ada@example.com",
            emailVerified: true,
            name: "Ada",
            password: FIXTURE_SECRET,
            role: ["admin", "owner"],
        });
    });

    it.each([
        ["a missing email", { name: "Ada" }],
        ["a missing name", { email: "ada@example.com" }],
        ["a blank role", { email: "ada@example.com", name: "Ada", role: "  " }],
        ["an empty role array", { email: "ada@example.com", name: "Ada", role: [] }],
        ["a role array with a blank entry", { email: "ada@example.com", name: "Ada", role: ["admin", " "] }],
        ["a non-boolean emailVerified", { email: "ada@example.com", emailVerified: "yes", name: "Ada" }],
    ])("answers 400 for %s, without calling ensureUser", async (_label, body) => {
        expect.assertions(2);

        const authAdmin = ensuring();
        const worker = createWorker({ adminToken: ADMIN_TOKEN, authAdmin, shardDO: noopNamespace });
        const response = await worker.fetch(post(body), {}, fakeContext);

        expect(response.status).toBe(400);
        expect(authAdmin.ensureUser).not.toHaveBeenCalled();
    });

    it("answers AUTH_OP_NOT_SUPPORTED when the plane has no ensureUser", async () => {
        expect.assertions(2);

        const worker = createWorker({ adminToken: ADMIN_TOKEN, authAdmin: { ...ensuring(), ensureUser: undefined }, shardDO: noopNamespace });
        const response = await worker.fetch(post({ email: "ada@example.com", name: "Ada" }), {}, fakeContext);

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toMatchObject({ error: { code: "AUTH_OP_NOT_SUPPORTED" } });
    });

    it("maps a plane error code onto its status", async () => {
        expect.assertions(2);

        const failing = ensuring(
            vi.fn(async () => {
                throw Object.assign(new Error("exists"), { code: "USER_ALREADY_EXISTS" });
            }),
        );
        const worker = createWorker({ adminToken: ADMIN_TOKEN, authAdmin: failing, shardDO: noopNamespace });
        const response = await worker.fetch(post({ email: "ada@example.com", name: "Ada" }), {}, fakeContext);

        expect(response.status).toBe(409);
        await expect(response.json()).resolves.toMatchObject({ error: { code: "USER_ALREADY_EXISTS" } });
    });

    it("records the role and address the plane saved when the request named neither role nor casing", async () => {
        expect.assertions(1);

        const rows: AuthAuditWrite[] = [];
        const writer: AuthAuditWriter = {
            write: async (entry) => {
                rows.push(entry);
            },
        };
        const plane = ensuring(
            vi.fn(async () => {
                return { created: false, user: { email: "ada@example.com", id: "u1", role: "member" } };
            }),
        );
        const worker = createWorker({ adminToken: ADMIN_TOKEN, authAdmin: plane, authAuditWriter: writer, shardDO: noopNamespace });

        await worker.fetch(post({ email: "ADA@Example.com", name: "Ada" }), {}, fakeContext);

        expect(rows[0]).toMatchObject({ detail: { role: "member", targetUserId: "u1" }, targetEmail: "ada@example.com" });
    });

    it("audits a /users/create row by its own id and role, even when its app fields are named created and user", async () => {
        expect.assertions(2);

        const rows: AuthAuditWrite[] = [];
        const writer: AuthAuditWriter = {
            write: async (entry) => {
                rows.push(entry);
            },
        };
        const plane: AuthAdmin = {
            ...ensuring(),
            createUser: vi.fn<NonNullable<AuthAdmin["createUser"]>>(async () => {
                return { created: "2026", email: "ada@example.com", id: "u-row", role: "member", user: { id: "u-other", role: "admin" } };
            }),
        };
        const worker = createWorker({ adminToken: ADMIN_TOKEN, authAdmin: plane, authAuditWriter: writer, shardDO: noopNamespace });

        await worker.fetch(
            post({ email: "ada@example.com", name: "Ada" }, ADMIN_TOKEN, "https://app.example/_lunora/admin/auth/users/create"),
            {},
            fakeContext,
        );

        expect(rows[0]).toMatchObject({ detail: { role: "member", targetUserId: "u-row" }, event: "admin-user-create" });
        expect(rows[0]?.detail).not.toHaveProperty("created");
    });

    it("records whether the user was created and whether a password was set, so a rotation is told apart from a no-op", async () => {
        expect.assertions(1);

        const rows: AuthAuditWrite[] = [];
        const writer: AuthAuditWriter = {
            write: async (entry) => {
                rows.push(entry);
            },
        };
        const plane = ensuring(
            vi.fn(async () => {
                return { created: false, user: USER };
            }),
        );
        const worker = createWorker({ adminToken: ADMIN_TOKEN, authAdmin: plane, authAuditWriter: writer, shardDO: noopNamespace });

        await worker.fetch(post({ email: "ada@example.com", name: "Ada", password: FIXTURE_SECRET }), {}, fakeContext);
        await worker.fetch(post({ email: "ada@example.com", name: "Ada" }), {}, fakeContext);
        await worker.fetch(post({ email: "ada@example.com", name: "Ada", password: "" }), {}, fakeContext);

        expect(rows.map((row) => [row.detail?.["created"], row.detail?.["passwordSet"]])).toStrictEqual([
            [false, true],
            [false, false],
            [false, false],
        ]);
    });

    it("records one audit row naming the user and the role, and never the password", async () => {
        expect.assertions(3);

        const rows: AuthAuditWrite[] = [];
        const writer: AuthAuditWriter = {
            write: async (entry) => {
                rows.push(entry);
            },
        };
        const worker = createWorker({ adminToken: ADMIN_TOKEN, authAdmin: ensuring(), authAuditWriter: writer, shardDO: noopNamespace });

        await worker.fetch(post({ email: "ada@example.com", name: "Ada", password: FIXTURE_SECRET, role: "admin" }), {}, fakeContext);

        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
            detail: { created: true, passwordSet: true, path: "/_lunora/admin/auth/users/ensure", role: "admin", targetUserId: "u1" },
            event: "admin-user-ensure",
            outcome: "success",
            targetEmail: "ada@example.com",
        });
        expect(JSON.stringify(rows)).not.toContain(FIXTURE_SECRET);
    });
});
