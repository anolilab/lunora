import { runWithEndpointContext } from "@better-auth/core/context";
import { memoryAdapter } from "better-auth/adapters/memory";
import { anonymous } from "better-auth/plugins";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAuthAdmin } from "../src/admin";
import { createAuth } from "../src/create-auth";
import { createSignUpInvitation, inviteOnly, listSignUpInvitations, pruneSignUpInvitations, revokeSignUpInvitation } from "../src/invite-only";

/**
 * Round-trip behaviour for `inviteOnly()` against the real better-auth runtime
 * on an in-memory adapter — no mocks, so the specs exercise the actual
 * `user.create.before` wiring the plugin installs through `init()`, and the
 * actual `/sign-up/email` route it has to reject.
 *
 * Two of these are regressions for gates that only fail in a configuration the
 * others do not run: `requireEmailVerification` (better-auth answers a 403 from
 * a create hook with a fabricated success, so the rejection has to be a 400) and
 * `AuthAdmin.createUser` (mints through the same internal adapter, so it is
 * gated too).
 */

const SECRET = "x".repeat(32);
const STRONG_PASSWORD = "correct horse battery staple";

// better-auth's memory adapter needs each model pre-declared.
const seedMemoryDatabase = (): Record<string, unknown[]> => {
    return { account: [], session: [], signUpBootstrap: [], signUpInvitation: [], user: [], verification: [] };
};

describe("inviteOnly", () => {
    let database: Record<string, unknown[]>;
    // The endpoint map is generic over the resolved plugin set; `any` skips re-deriving
    // that chain for the two members these specs touch (`api.signUpEmail`, `$context`).
    let auth: any;

    /** Build an auth instance over the shared `database`, so a spec can vary the config. */
    const buildAuth = (pluginOptions: Parameters<typeof inviteOnly>[0] = {}, requireEmailVerification = false): any =>
        createAuth({
            baseURL: "http://localhost",
            database: memoryAdapter(database),
            emailAndPassword: { enabled: true, requireEmailVerification },
            plugins: [inviteOnly(pluginOptions)],
            secret: SECRET,
        });

    /** Password sign-up now carries the invitation token; `token` is omitted to exercise a missing one. */
    const signUp = async (email: string, token?: string): Promise<unknown> =>
        auth.api.signUpEmail({ body: { email, inviteToken: token, name: "Ada", password: STRONG_PASSWORD } });

    /** Invite an address and hand back the one-time token, the way an operator would. */
    const invite = async (email: string, expiresInSeconds?: number): Promise<string> => {
        const issued = await createSignUpInvitation(auth, { email, expiresInSeconds });

        return issued.token;
    };

    const invitationRow = (email: string): Record<string, unknown> | undefined =>
        database["signUpInvitation"]?.find((row) => (row as { email: string }).email === email) as Record<string, unknown> | undefined;

    /** Run `create` the way a real route does: inside better-auth's endpoint context, whose `path` the gate reads. */
    const insideEndpoint = async <T>(path: string, create: () => Promise<T>): Promise<T> =>
        runWithEndpointContext({ context: await auth.$context, path }, create);

    beforeEach(() => {
        // Every instance below runs password sign-up without verification unless the
        // spec says otherwise, so each trips the plugin's warning; the spec asserting
        // it does so explicitly.
        vi.spyOn(console, "warn").mockImplementation(() => {});

        database = seedMemoryDatabase();
        auth = buildAuth();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it("refuses every sign-up while no invitation exists", async () => {
        expect.assertions(2);

        await expect(signUp("stranger@example.com")).rejects.toThrow(/not valid/);

        expect(database["user"]).toHaveLength(0);
    });

    it("admits the first account uninvited only when allowFirstUser is on, and only once", async () => {
        expect.assertions(3);

        auth = buildAuth({ allowFirstUser: true });

        await expect(signUp("owner@example.com")).resolves.toBeDefined();
        await expect(signUp("stranger@example.com")).rejects.toThrow(/not valid/);

        expect(database["user"]).toHaveLength(1);
    });

    /** An instance carrying both plugins, which is the combination that used to break. */
    const buildAnonymousAuth = (pluginOptions: Parameters<typeof inviteOnly>[0] = {}): any =>
        createAuth({
            baseURL: "http://localhost",
            database: memoryAdapter(database),
            emailAndPassword: { enabled: true },
            plugins: [anonymous(), inviteOnly(pluginOptions)],
            secret: SECRET,
        });

    it("leaves anonymous sign-in working when `anonymous()` is installed alongside it", async () => {
        expect.assertions(2);

        // `anonymous()` mints its user through the same `createUser` path with a
        // generated address, so the gate used to reject it — turning anonymous
        // sign-in off with a `SIGN_UP_INVITE_REQUIRED` that named neither plugin.
        auth = buildAnonymousAuth();

        await expect(auth.api.signInAnonymous()).resolves.toBeDefined();

        // Password sign-up is still gated: the carve-out is the `isAnonymous` flag,
        // not "the anonymous plugin is installed".
        await expect(signUp("stranger@example.com")).rejects.toThrow(/not valid/);
    });

    it("does not let an anonymous row burn the allowFirstUser bootstrap seat", async () => {
        expect.assertions(3);

        // An SPA calls signIn.anonymous() on first page load — that is what the
        // plugin is for. If that row counts as "the user table is no longer empty",
        // the owner can never claim the one bootstrap account and the deployment is
        // un-bootstrappable, which is the opposite of what allowFirstUser promises.
        auth = buildAnonymousAuth({ allowFirstUser: true });

        await expect(auth.api.signInAnonymous()).resolves.toBeDefined();
        await expect(signUp("owner@example.com")).resolves.toBeDefined();

        // …and the seat is spent once a real account exists.
        await expect(signUp("stranger@example.com")).rejects.toThrow(/not valid/);
    });

    it("still gates a sign-up body that claims isAnonymous itself", async () => {
        expect.assertions(2);

        auth = buildAnonymousAuth();

        // `anonymous()` declares `isAnonymous` as `input: false`, so better-auth
        // strips it from the parsed payload and the row reaches the hook without it.
        // This pins that: the carve-out must never be reachable from a request body.
        await expect(
            auth.api.signUpEmail({ body: { email: "stranger@example.com", isAnonymous: true, name: "Ada", password: STRONG_PASSWORD } }),
        ).rejects.toThrow(/not valid/);

        expect(database["user"]).toHaveLength(0);
    });

    it("admits an invited address and marks the invitation spent", async () => {
        expect.assertions(3);

        const { token } = await createSignUpInvitation(auth, { email: "Ada@Example.com", invitedBy: "owner" });

        await expect(signUp("ada@example.com", token)).resolves.toBeDefined();

        // The address is normalized on both sides, so the mixed-case invite matches.
        expect(invitationRow("ada@example.com")?.["acceptedAt"]).toBeInstanceOf(Date);
        expect(database["user"]).toHaveLength(1);
    });

    describe("the invitation token", () => {
        it("refuses the right address with the wrong token, and with no token at all", async () => {
            expect.assertions(3);

            await invite("ada@example.com");

            await expect(signUp("ada@example.com")).rejects.toThrow(/not valid/);
            await expect(signUp("ada@example.com", "not-the-token")).rejects.toThrow(/not valid/);

            expect(database["user"]).toHaveLength(0);
        });

        it("refuses a token issued for a different address", async () => {
            expect.assertions(1);

            const other = await invite("bob@example.com");

            await invite("ada@example.com");

            // Tokens are looked up by the submitted address, so one seat's link
            // cannot be spent on another.
            await expect(signUp("ada@example.com", other)).rejects.toThrow(/not valid/);
        });

        it("invalidates the previous link when an address is re-invited", async () => {
            expect.assertions(2);

            const first = await invite("ada@example.com");
            const second = await invite("ada@example.com");

            expect(second).not.toBe(first);
            await expect(signUp("ada@example.com", first)).rejects.toThrow(/not valid/);
        });

        it("stores only a hash, and never the token itself", async () => {
            expect.assertions(3);

            const token = await invite("ada@example.com");
            const row = invitationRow("ada@example.com");
            const stored = row?.["tokenHash"];

            expect(typeof stored).toBe("string");
            // 32 CSPRNG bytes as base64url, hashed to a 64-character hex digest.
            expect(stored).toMatch(/^[\da-f]{64}$/);
            expect(JSON.stringify(row)).not.toContain(token);
        });

        it("answers a wrong token and an uninvited address identically, so the form is not a directory oracle", async () => {
            expect.assertions(1);

            await invite("ada@example.com");

            const invited = await signUp("ada@example.com", "wrong").catch((error: unknown) => (error as Error).message);
            const uninvited = await signUp("nobody@example.com", "wrong").catch((error: unknown) => (error as Error).message);

            expect(invited).toBe(uninvited);
        });

        it("never lets the token or its hash out through the admin plane", async () => {
            expect.assertions(3);

            const adminApi = createAuthAdmin(auth);
            const issued = await adminApi.createSignUpInvitation({ email: "ada@example.com" });

            // Issuing is the one moment the plaintext is meant to escape.
            expect(typeof issued.token).toBe("string");

            const listed = await adminApi.listSignUpInvitations({});

            expect(listed.rows[0]).not.toHaveProperty("tokenHash");
            expect(listed.rows[0]).not.toHaveProperty("token");
        });
    });

    it("refuses an expired invitation with the same message a wrong token earns", async () => {
        expect.assertions(1);

        const token = await invite("ada@example.com", 60);

        vi.useFakeTimers();
        vi.setSystemTime(Date.now() + 61 * 1000);

        // The token still matches, but the route hook checks usability too, so the
        // holder of a stale link gets the one uniform `SIGN_UP_INVITE_INVALID`
        // rejection — not a different code that tells them the address is on the
        // list and only the link went stale.
        await expect(signUp("ada@example.com", token)).rejects.toThrow(/not valid/);
    });

    it("refuses a revoked invitation", async () => {
        expect.assertions(2);

        const token = await invite("ada@example.com");

        await revokeSignUpInvitation(auth, { email: "ADA@example.com" });

        expect(invitationRow("ada@example.com")).toBeUndefined();
        await expect(signUp("ada@example.com", token)).rejects.toThrow(/not valid/);
    });

    it("refuses a spent invitation, so a deleted account does not free the seat", async () => {
        expect.assertions(1);

        const token = await invite("ada@example.com");

        await signUp("ada@example.com", token);
        database["user"] = [];

        // Spent, like expired, is refused at the route hook with the uniform message.
        await expect(signUp("ada@example.com", token)).rejects.toThrow(/not valid/);
    });

    /**
     * The gate rejects with a 400. A 403 is caught by better-auth's sign-up route
     * and answered with a synthetic user it never persisted, whenever
     * `requireEmailVerification` (or `autoSignIn: false`) is set — which would make
     * this plugin silently report success in its own recommended configuration.
     */
    it("still rejects — not with a fabricated success — under requireEmailVerification", async () => {
        expect.assertions(2);

        auth = buildAuth({}, true);

        await expect(signUp("stranger@example.com")).rejects.toThrow(/not valid/);

        expect(database["user"]).toHaveLength(0);
    });

    it("gates the trusted admin plane too", async () => {
        expect.assertions(2);

        const adminApi = createAuthAdmin(auth);

        await expect(adminApi.createUser({ email: "stranger@example.com", name: "Ada" })).rejects.toThrow(/invite-only/);

        await createSignUpInvitation(auth, { email: "ada@example.com" });

        // The admin plane mints through the internal adapter, so it never meets the
        // route hook — the database gate alone decides, and no token is needed.
        await expect(adminApi.createUser({ email: "ada@example.com", name: "Ada" })).resolves.toBeDefined();
    });

    /**
     * The docs claim every account-minting path is gated, but only `/sign-up/email`
     * and `AuthAdmin.createUser` have routes to exercise here. `createOAuthUser` is
     * the third shape — a provider callback minting an account — and it runs the
     * same `createWithHooks`, so this is the spec that keeps the claim honest
     * across an upstream bump.
     */
    // Runs without an endpoint context, which the gate treats as trusted server code; the real-callback cases live in the describe below.
    it("gates an OAuth callback minting a new account", async () => {
        expect.assertions(2);

        const context = await auth.$context;

        await expect(
            context.internalAdapter.createOAuthUser(
                { email: "stranger@example.com", emailVerified: true, name: "Ada" },
                { accountId: "gh-1", providerId: "github" },
            ),
        ).rejects.toThrow(/invite-only/);

        await createSignUpInvitation(auth, { email: "ada@example.com" });

        await expect(
            context.internalAdapter.createOAuthUser(
                { email: "ada@example.com", emailVerified: true, name: "Ada" },
                { accountId: "gh-2", providerId: "github" },
            ),
        ).resolves.toBeDefined();
    });

    describe("non-password sign-up of an invited address", () => {
        it("refuses an OAuth account whose provider did not verify the address", async () => {
            expect.assertions(3);

            await invite("ada@example.com");

            const context = await auth.$context;

            await expect(
                insideEndpoint("/callback/:id", async () =>
                    context.internalAdapter.createOAuthUser(
                        { email: "ada@example.com", emailVerified: false, name: "Ada" },
                        { accountId: "li-1", providerId: "linear" },
                    ),
                ),
            ).rejects.toThrow(/invite-only/);

            expect(database["user"]).toHaveLength(0);
            expect(invitationRow("ada@example.com")?.["acceptedAt"]).not.toBeInstanceOf(Date);
        });

        it("refuses an SSO account without a trusted verified claim", async () => {
            expect.assertions(1);

            await invite("ada@example.com");

            const context = await auth.$context;

            await expect(
                insideEndpoint("/sso/callback/:providerId", async () =>
                    context.internalAdapter.createOAuthUser(
                        { email: "ada@example.com", emailVerified: false, name: "Ada" },
                        { accountId: "okta-1", providerId: "okta" },
                    ),
                ),
            ).rejects.toThrow(/invite-only/);
        });

        it("admits an OAuth account whose provider verified the address", async () => {
            expect.assertions(2);

            await invite("ada@example.com");

            const context = await auth.$context;

            await expect(
                insideEndpoint("/callback/:id", async () =>
                    context.internalAdapter.createOAuthUser(
                        { email: "ada@example.com", emailVerified: true, name: "Ada" },
                        { accountId: "gh-3", providerId: "github" },
                    ),
                ),
            ).resolves.toBeDefined();

            expect(invitationRow("ada@example.com")?.["acceptedAt"]).toBeInstanceOf(Date);
        });

        it("admits an invited address created by the admin plugin's endpoint", async () => {
            expect.assertions(1);

            await invite("ada@example.com");

            const context = await auth.$context;

            await expect(
                insideEndpoint("/admin/create-user", async () => context.internalAdapter.createUser({ email: "ada@example.com", name: "Ada" })),
            ).resolves.toBeDefined();
        });
    });

    it("stops counting users once the bootstrap window has closed", async () => {
        expect.assertions(3);

        let counts = 0;

        auth = createAuth({
            baseURL: "http://localhost",
            database: (options: never) => {
                const inner = memoryAdapter(database)(options);

                return new Proxy(inner, {
                    get: (target, property, receiver) => {
                        if (property === "count") {
                            return async (...arguments_: unknown[]) => {
                                counts += 1;

                                return (target as unknown as { count: (...a: unknown[]) => Promise<number> }).count(...arguments_);
                            };
                        }

                        return Reflect.get(target, property, receiver) as unknown;
                    },
                });
            },
            emailAndPassword: { enabled: true },
            plugins: [inviteOnly({ allowFirstUser: true })],
            secret: SECRET,
        });

        await signUp("owner@example.com");
        const afterBootstrap = counts;

        await expect(signUp("one@example.com")).rejects.toThrow(/not valid/);
        await expect(signUp("two@example.com")).rejects.toThrow(/not valid/);

        // The first rejection observes a non-empty table and latches; the second
        // must not ask again.
        expect(counts).toBe(afterBootstrap + 1);
    });

    it("prunes the expired and unspent, and leaves the live and the spent alone", async () => {
        expect.assertions(3);

        await signUp("spent@example.com", await invite("spent@example.com", 60));
        await createSignUpInvitation(auth, { email: "dead@example.com", expiresInSeconds: 60 });
        await createSignUpInvitation(auth, { email: "live@example.com", expiresInSeconds: 3600 });

        vi.useFakeTimers();
        vi.setSystemTime(Date.now() + 61 * 1000);

        const pruned = await pruneSignUpInvitations(auth);
        const left = await listSignUpInvitations(auth);

        expect(pruned).toBe(1);
        expect(left.map((row) => row.email).toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["live@example.com", "spent@example.com"]);
        expect(invitationRow("dead@example.com")).toBeUndefined();
    });

    it("keeps pruning past a wall of rows it must not delete", async () => {
        expect.assertions(2);

        vi.useFakeTimers();
        vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));

        // Spent rows are kept for ever and are the *oldest* here, so a page taken
        // oldest-created-first is filled entirely by rows that must not be deleted
        // — it reports "0 pruned" on every run while the dead one behind them
        // never comes into view. Ordering by expiry instead puts the dead row
        // first, whatever its creation order.
        for (let index = 0; index < 3; index += 1) {
            const address = `spent${String(index)}@example.com`;

            // eslint-disable-next-line no-await-in-loop -- distinct rows, and each sign-up spends its own invitation.
            await signUp(address, await invite(address, 3600));
        }

        await createSignUpInvitation(auth, { email: "dead@example.com", expiresInSeconds: 60 });

        vi.setSystemTime(Date.now() + 61 * 1000);

        // A budget smaller than the wall of spent rows: the scan has to reach past
        // them rather than spend the whole page on rows it will keep.
        const pruned = await pruneSignUpInvitations(auth, { limit: 2 });

        expect(pruned).toBe(1);
        expect(invitationRow("dead@example.com")).toBeUndefined();
    });

    it("does not skip an expired invitation when a guarded deletion misses a concurrently refreshed row", async () => {
        expect.assertions(3);

        vi.useFakeTimers();
        vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));

        for (let index = 0; index < 101; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- distinct rows, each must be stored before the prune
            await createSignUpInvitation(auth, { email: `dead-${String(index)}@example.com`, expiresInSeconds: 60 });
        }

        vi.setSystemTime(new Date("2026-01-01T00:02:00Z"));

        const context = (await auth.$context) as {
            adapter: { findMany: (...args: never[]) => Promise<Record<string, unknown>[]>; update: (...args: never[]) => Promise<unknown> };
        };
        const { adapter } = context;
        const originalFindMany = adapter.findMany.bind(adapter);
        let refreshedEmail: string | undefined;

        vi.spyOn(adapter, "findMany").mockImplementation(async (...args: never[]) => {
            const rows = await originalFindMany(...args);
            const options = args[0] as { model?: string; sortBy?: { field?: string } } | undefined;

            if (refreshedEmail === undefined && options?.model === "signUpInvitation" && options.sortBy?.field === "expiresAt") {
                const first = rows[0];

                if (first !== undefined) {
                    // The page was read before the refresh, so hand back its snapshot.
                    const snapshot = rows.map((row) => {
                        return { ...row };
                    });

                    refreshedEmail = String(first["email"]);
                    await adapter.update({
                        model: "signUpInvitation",
                        update: { expiresAt: new Date(Date.now() + 3_600_000) },
                        where: [{ field: "email", value: refreshedEmail }],
                    } as never);
                    return snapshot;
                }
            }

            return rows;
        });

        const pruned = await pruneSignUpInvitations(auth);

        expect(pruned).toBe(100);

        const left = await listSignUpInvitations(auth);

        expect(left).toHaveLength(1);
        expect(left[0]?.email).toBe(refreshedEmail as string);
    });

    it("refuses a limit that is not a positive integer", async () => {
        expect.assertions(2);

        // `LIMIT -1` is "no limit" in SQLite, so an unchecked negative would read
        // the whole table — the opposite of what the cap is for.
        await expect(pruneSignUpInvitations(auth, { limit: -1 })).rejects.toThrow(/positive integer/);
        await expect(pruneSignUpInvitations(auth, { limit: 1.5 })).rejects.toThrow(/positive integer/);
    });

    it("re-inviting refreshes the row in place rather than adding a second one", async () => {
        expect.assertions(3);

        const first = await createSignUpInvitation(auth, { email: "ada@example.com", expiresInSeconds: 60 });
        const second = await createSignUpInvitation(auth, { email: "ada@example.com", expiresInSeconds: 3600 });

        expect(second.id).toBe(first.id);
        expect(second.expiresAt.getTime()).toBeGreaterThan(first.expiresAt.getTime());
        expect(database["signUpInvitation"]).toHaveLength(1);
    });

    it("re-inviting a spent address re-opens the seat", async () => {
        expect.assertions(2);

        await signUp("ada@example.com", await invite("ada@example.com"));

        const reopened = await createSignUpInvitation(auth, { email: "ada@example.com" });

        expect(reopened.acceptedAt).toBeNull();
        expect(invitationRow("ada@example.com")?.["acceptedAt"]).toBeNull();
    });

    it("rejects an input that is not an address, or a TTL outside the accepted range", async () => {
        expect.assertions(4);

        await expect(createSignUpInvitation(auth, { email: "   " })).rejects.toThrow(/not an email address/);
        await expect(createSignUpInvitation(auth, { email: "@" })).rejects.toThrow(/not an email address/);
        await expect(createSignUpInvitation(auth, { email: "ada@example.com", expiresInSeconds: 0 })).rejects.toThrow(/positive integer/);
        await expect(createSignUpInvitation(auth, { email: "ada@example.com", expiresInSeconds: 400 * 24 * 60 * 60 })).rejects.toThrow(/positive integer/);
    });

    it("lists invitations newest-first, and `pendingOnly` drops the spent and the expired", async () => {
        expect.assertions(2);

        vi.useFakeTimers();
        vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
        const acceptedToken = await invite("accepted@example.com");

        vi.setSystemTime(new Date("2026-01-02T00:00:00Z"));
        await createSignUpInvitation(auth, { email: "expired@example.com", expiresInSeconds: 60 });

        vi.setSystemTime(new Date("2026-01-03T00:00:00Z"));
        await createSignUpInvitation(auth, { email: "pending@example.com" });
        await signUp("accepted@example.com", acceptedToken);

        const all = await listSignUpInvitations(auth);
        const pending = await listSignUpInvitations(auth, { pendingOnly: true });

        expect(all.map((row) => row.email)).toStrictEqual(["pending@example.com", "expired@example.com", "accepted@example.com"]);
        expect(pending.map((row) => row.email)).toStrictEqual(["pending@example.com"]);
    });

    describe("the admin plane", () => {
        it("reports the capability only when the plugin is installed", async () => {
            expect.assertions(2);

            await expect(createAuthAdmin(auth).capabilities()).resolves.toMatchObject({ inviteOnly: true });

            const plain = createAuth({ baseURL: "http://localhost", database: memoryAdapter(database), emailAndPassword: { enabled: true }, secret: SECRET });

            await expect(createAuthAdmin(plain).capabilities()).resolves.toMatchObject({ inviteOnly: false });
        });

        it("returns timestamps as epoch-ms, like every other row the plane hands back", async () => {
            expect.assertions(3);

            const issued = await createAuthAdmin(auth).createSignUpInvitation({ email: "Ada@Example.com", invitedBy: "owner" });

            expect(issued.email).toBe("ada@example.com");
            expect(typeof issued.expiresAt).toBe("number");
            expect(issued.acceptedAt ?? null).toBeNull();
        });

        it("pages newest-first and reports the unpaginated total", async () => {
            expect.assertions(2);

            const adminApi = createAuthAdmin(auth);

            vi.useFakeTimers();

            for (const [index, email] of ["a@example.com", "b@example.com", "c@example.com"].entries()) {
                vi.setSystemTime(new Date(`2026-01-0${String(index + 1)}T00:00:00Z`));
                // eslint-disable-next-line no-await-in-loop -- the point is a distinct createdAt per row.
                await adminApi.createSignUpInvitation({ email });
            }

            const first = await adminApi.listSignUpInvitations({ limit: 2 });

            expect(first.total).toBe(3);
            expect(first.rows.map((row) => row.email)).toStrictEqual(["c@example.com", "b@example.com"]);
        });

        it("revokes by address", async () => {
            expect.assertions(1);

            const adminApi = createAuthAdmin(auth);

            await adminApi.createSignUpInvitation({ email: "ada@example.com" });
            await adminApi.revokeSignUpInvitation({ email: "ADA@example.com" });

            await expect(adminApi.listSignUpInvitations({})).resolves.toMatchObject({ total: 0 });
        });

        it("refuses to revoke an address that has no invitation, so the call does not report a removal", async () => {
            expect.assertions(1);

            await expect(createAuthAdmin(auth).revokeSignUpInvitation({ email: "nobody@example.com" })).rejects.toMatchObject({
                code: "SIGN_UP_INVITATION_NOT_FOUND",
            });
        });
    });

    it("warns when password sign-up runs without email verification", async () => {
        expect.assertions(1);

        // `init()` runs when the context resolves, not at construction.
        await auth.$context;

        // eslint-disable-next-line no-console -- the test captures what the plugin writes to the console
        expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("requireEmailVerification"));
    });
});
