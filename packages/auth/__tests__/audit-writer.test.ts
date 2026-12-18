import { DatabaseSync } from "node:sqlite";

import { memoryAdapter } from "better-auth/adapters/memory";
import { createAuthMiddleware } from "better-auth/api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAuthAuditReader, createAuthAuditWriter } from "../src/audit";
import { authAuditBeforeHook, authAuditHook, registerAuthAuditHook, withAuthAudit } from "../src/audit-hooks";
import { createAuth } from "../src/create-auth";
import type { SqlExecutor } from "../src/sql-store";

const executorFor = (database: DatabaseSync): SqlExecutor => {
    return {
        all: (sql, parameters) => Promise.resolve(database.prepare(sql).all(...(parameters as never[])) as Record<string, unknown>[]),
        run: (sql, parameters) => {
            database.prepare(sql).run(...(parameters as never[]));

            return Promise.resolve();
        },
    };
};

let database: DatabaseSync;
let executor: SqlExecutor;

describe(createAuthAuditWriter, () => {
    beforeEach(() => {
        database = new DatabaseSync(":memory:");
        executor = executorFor(database);
    });

    afterEach(() => {
        database.close();
    });

    it("lands an admin-plane row in the trail the reader serves, with the ids the admin routes copy kept readable", async () => {
        expect.assertions(1);

        // Numeric ids read as phone numbers or codes to value-based redaction, so each key the admin routes write
        // has to be on the identifier allow-list or the row loses its target.
        const ids = {
            accountId: "10001",
            invitationId: "10002",
            keyId: "10003",
            memberId: "10004",
            organizationId: "10005",
            passkeyId: "10006",
            role: "admin",
            roleId: "10007",
            targetUserId: "10008",
            teamId: "10009",
            teamMemberId: "10010",
        };

        await createAuthAuditWriter(executor).write({
            actorId: "admin:oncall",
            detail: { path: "/_lunora/admin/auth/users/ban", ...ids },
            event: "admin-user-ban",
            outcome: "success",
            targetEmail: "guest@example.com",
            ts: 1,
        });

        await expect(createAuthAuditReader(executor).read({})).resolves.toStrictEqual([
            {
                actorId: "admin:oncall",
                detail: { path: "/_lunora/admin/auth/users/ban", ...ids },
                event: "admin-user-ban",
                outcome: "success",
                seq: 1,
                targetEmail: "guest@example.com",
                ts: 1,
            },
        ]);
    });

    it("forwards an admin-plane row to the audit hook's onRecord and trims it to the hook's retention", async () => {
        expect.assertions(2);

        const recorded: string[] = [];
        const after = authAuditHook({
            executor,
            onRecord: (entry) => {
                recorded.push(entry.event);
            },
            retention: 1,
        });
        const writer = createAuthAuditWriter(executor, { options: { hooks: { after } } });

        await writer.write({ actorId: "admin:root", detail: {}, event: "admin-user-ban", outcome: "success", ts: 1 });
        await writer.write({ actorId: "admin:root", detail: {}, event: "admin-user-unban", outcome: "success", ts: 2 });

        expect(recorded).toStrictEqual(["admin-user-ban", "admin-user-unban"]);
        await expect(createAuthAuditReader(executor).read({})).resolves.toStrictEqual([expect.objectContaining({ event: "admin-user-unban" })]);
    });

    it("finds the hook config withAuthAudit installed on a createAuth instance", async () => {
        expect.assertions(1);

        const recorded: string[] = [];
        const options = {
            baseURL: "http://localhost",
            database: memoryAdapter({ account: [], session: [], user: [], verification: [] }),
            hooks: {},
            secret: "x".repeat(32),
        };
        const auth = createAuth(
            withAuthAudit(options, {
                executor,
                onRecord: (entry) => {
                    recorded.push(entry.event);
                },
            }),
        );

        await createAuthAuditWriter(executor, auth).write({ actorId: "admin:root", detail: {}, event: "admin-user-ban", outcome: "success", ts: 1 });

        expect(recorded).toStrictEqual(["admin-user-ban"]);
    });

    it("composes an app's own hooks.after with the audit hook: both run, no warning, and admin rows reach onRecord", async () => {
        expect.assertions(4);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const appHook = vi.fn<(context: unknown) => Promise<undefined>>(async () => undefined);
        const recorded: string[] = [];
        const options = withAuthAudit(
            {
                baseURL: "http://localhost",
                database: memoryAdapter({ account: [], session: [], user: [], verification: [] }),
                hooks: { after: appHook },
                secret: "x".repeat(32),
            },
            {
                executor,
                onRecord: (entry) => {
                    recorded.push(entry.event);
                },
            },
        );

        await (options.hooks.after as (context: unknown) => Promise<unknown>)({ context: {}, path: "/sign-in/email" });

        const auth = createAuth(options);
        const writer = createAuthAuditWriter(executor, auth);

        await writer.write({ actorId: "admin:root", detail: {}, event: "admin-user-ban", outcome: "success", ts: 1 });

        expect(appHook).toHaveBeenCalledTimes(1);
        expect(recorded).toContain("admin-user-ban");
        expect(warn).not.toHaveBeenCalled();
        // The stub context above carries no better-auth instance; the hook must still run without failing.
        expect(error).not.toHaveBeenCalledWith("@lunora/auth: audit hook failed to record event", expect.anything());

        warn.mockRestore();
        error.mockRestore();
    });

    it("gives a hand-wrapped audit hook's settings to admin rows once an auth request has run it", async () => {
        expect.assertions(2);

        const recorded: string[] = [];
        const audit = authAuditHook({
            executor,
            onRecord: (entry) => {
                recorded.push(entry.event);
            },
        });
        // Wrapped by hand, so the instance's hooks.after is not the registered audit hook.
        const after = createAuthMiddleware(async (context) => audit(context));
        const auth = createAuth({
            baseURL: "http://localhost",
            database: memoryAdapter({ account: [], session: [], user: [], verification: [] }),
            emailAndPassword: { enabled: true },
            hooks: { after },
            secret: "y".repeat(32),
        });
        const writer = createAuthAuditWriter(executor, auth);

        await auth.api.signUpEmail({ body: { email: "wrapped@example.com", name: "Wrapped", password: "correct horse battery" } });
        await writer.write({ actorId: "admin:root", detail: {}, event: "admin-user-ban", outcome: "success", ts: 1 });

        expect(recorded).toContain("sign-up");
        expect(recorded).toContain("admin-user-ban");
    });

    it("never gives one instance's admin rows another instance's audit settings, even under the same secret", async () => {
        expect.assertions(1);

        const sinkB: string[] = [];
        const shared = { baseURL: "http://localhost", emailAndPassword: { enabled: true }, secret: "z".repeat(32) };
        const authB = createAuth({
            ...shared,
            database: memoryAdapter({ account: [], session: [], user: [], verification: [] }),
            hooks: {
                after: authAuditHook({
                    executor,
                    onRecord: (entry) => {
                        sinkB.push(entry.event);
                    },
                }),
            },
        });
        // A has its own after hook and no audit trail at all.
        const authA = createAuth({
            ...shared,
            database: memoryAdapter({ account: [], session: [], user: [], verification: [] }),
            hooks: { after: createAuthMiddleware(async () => undefined) },
        });

        await authB.api.signUpEmail({ body: { email: "b@example.com", name: "B", password: "correct horse battery" } });
        await createAuthAuditWriter(executor, authA).write({ actorId: "admin:root", detail: {}, event: "admin-user-ban", outcome: "success", ts: 1 });

        expect(sinkB).not.toContain("admin-user-ban");
    });

    it("gives a wrapper passed to registerAuthAuditHook its settings from the first admin write", async () => {
        expect.assertions(1);

        const recorded: string[] = [];
        const config = {
            executor,
            onRecord: (entry: { event: string }) => {
                recorded.push(entry.event);
            },
        };
        const audit = authAuditHook(config);
        const after = createAuthMiddleware(async (context) => audit(context));

        registerAuthAuditHook(after, config);

        await createAuthAuditWriter(executor, { options: { hooks: { after } } }).write({
            actorId: "admin:root",
            detail: {},
            event: "admin-user-ban",
            outcome: "success",
            ts: 1,
        });

        expect(recorded).toStrictEqual(["admin-user-ban"]);
    });

    it("still stores an admin row when the auth instance failed to set up", async () => {
        expect.assertions(1);

        const failed = Promise.reject(new Error("auth setup failed"));

        // Handled here so the test runner does not report the rejection the writer is meant to absorb.
        failed.catch(() => undefined);

        await createAuthAuditWriter(executor, { $context: failed, options: {} }).write({
            actorId: "admin:root",
            detail: {},
            event: "admin-user-ban",
            outcome: "success",
            ts: 1,
        });

        await expect(createAuthAuditReader(executor).read({})).resolves.toHaveLength(1);
    });

    it("keeps a row whose onRecord throws, as the hook does", async () => {
        expect.assertions(1);

        const after = authAuditHook({
            executor,
            onRecord: () => {
                throw new Error("sink down");
            },
        });

        await createAuthAuditWriter(executor, { options: { hooks: { after } } }).write({
            actorId: "admin:root",
            detail: {},
            event: "admin-user-ban",
            outcome: "success",
            ts: 1,
        });

        await expect(createAuthAuditReader(executor).read({})).resolves.toHaveLength(1);
    });

    it("warns when the instance installed the audit before hook but its after hook is not the audit hook", () => {
        expect.assertions(1);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

        // The app set its own `hooks.after` over the audit hook: its retention and onRecord are out of reach.
        createAuthAuditWriter(executor, { options: { hooks: { after: async () => undefined, before: authAuditBeforeHook() } } });

        expect(warn).toHaveBeenCalledWith(expect.stringContaining("withAuthAudit(options"));

        warn.mockRestore();
    });

    it("stays quiet about an app's own after hook when the instance never installed the audit trail", () => {
        expect.assertions(1);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

        // An audit hook built elsewhere in the isolate says nothing about this instance.
        authAuditHook({ executor });
        createAuthAuditWriter(executor, { options: { hooks: { after: async () => undefined } } });

        expect(warn).not.toHaveBeenCalled();

        warn.mockRestore();
    });

    it("stores a failure row's ids as keyed digests under the auth instance's secret, and keeps a success row's ids", async () => {
        expect.assertions(2);

        const writer = createAuthAuditWriter(executor, { options: { secret: "x".repeat(32) } });

        await writer.write({
            actorId: "admin:root",
            detail: { code: "API_KEY_NOT_FOUND", keyId: "k-pasted" },
            event: "api-key-delete",
            outcome: "failure",
            ts: 1,
        });
        await writer.write({ actorId: "admin:root", detail: { keyId: "k1" }, event: "api-key-delete", outcome: "success", ts: 2 });

        const [success, failure] = await createAuthAuditReader(executor).read({});

        expect(failure?.detail).toStrictEqual({ code: "API_KEY_NOT_FOUND", keyId: expect.stringMatching(/^hmac-sha256:[\da-f]{64}$/u) });
        expect(success?.detail).toStrictEqual({ keyId: "k1" });
    });

    it("drops a failure row's ids when there is no auth secret to digest them under", async () => {
        expect.assertions(1);

        await createAuthAuditWriter(executor).write({
            actorId: "admin:root",
            detail: { code: "API_KEY_NOT_FOUND", keyId: "k-pasted", path: "/_lunora/admin/auth/api-keys/delete" },
            event: "api-key-delete",
            outcome: "failure",
            ts: 1,
        });

        await expect(createAuthAuditReader(executor).read({})).resolves.toStrictEqual([
            expect.objectContaining({ detail: { code: "API_KEY_NOT_FOUND", path: "/_lunora/admin/auth/api-keys/delete" }, outcome: "failure" }),
        ]);
    });

    it("accepts the generated worker's absent auth instance (null) and records with no hook config", async () => {
        expect.assertions(1);

        // `getAuth()` answers null in a worker built without auth options; the generated wiring passes it straight in.
        await createAuthAuditWriter(executor, null).write({ actorId: "admin:root", detail: {}, event: "admin-user-ban", outcome: "success", ts: 1 });

        await expect(createAuthAuditReader(executor).read({})).resolves.toHaveLength(1);
    });
});
