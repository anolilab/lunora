import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { onSessionChanged } from "../../../../shared/session-change";
import type { AuthClient, AuthResponse, AuthSession, ControllerContext } from "../../src/core";
import {
    createChangeEmailController,
    createChangePasswordController,
    createDeleteAccountController,
    createProfileController,
    createSessionsController,
    getToasts,
    resetToasts,
    resolveContext,
    signOut,
} from "../../src/core";

const ok = <T>(data: T = null as T): Promise<AuthResponse<T>> => Promise.resolve({ data, error: null });
const fail = (message: string): Promise<AuthResponse<never>> => Promise.resolve({ data: null, error: { message, status: 400 } });

const sessions: AuthSession[] = [
    { id: "s1", token: "tok-1", userAgent: "Chrome" },
    { id: "s2", token: "tok-2", userAgent: "Safari" },
];

const stubClient = (overrides: Partial<Record<string, unknown>> = {}): AuthClient =>
    ({
        changeEmail: vi.fn(() => ok({ status: true })),
        changePassword: vi.fn(() => ok({ status: true })),
        deleteUser: vi.fn(() => ok({ status: true })),
        listSessions: vi.fn(() => ok(sessions)),
        revokeOtherSessions: vi.fn(() => ok({ status: true })),
        revokeSession: vi.fn(() => ok({ status: true })),
        signOut: vi.fn(() => ok({ success: true })),
        updateUser: vi.fn(() => ok({ status: true })),
        ...overrides,
    }) as unknown as AuthClient;

const makeContext = (
    authClient: AuthClient,
): {
    context: ControllerContext;
    nav: { navigate: ReturnType<typeof vi.fn>; replace: ReturnType<typeof vi.fn> };
    onSessionChange: ReturnType<typeof vi.fn>;
} => {
    const nav = { navigate: vi.fn(), replace: vi.fn() };
    const onSessionChange = vi.fn();
    const context = resolveContext({ authClient, nav, onSessionChange, redirects: { afterSignOut: "/bye", signIn: "/sign-in" } });

    return { context, nav, onSessionChange };
};

/** Let the resource controller's auto-load microtask settle. */
const flush = async (): Promise<void> => {
    await Promise.resolve();
    await Promise.resolve();
};

describe("createProfileController", () => {
    it("prefills the name and updates it", async () => {
        expect.assertions(2);

        const client = stubClient();
        const { context } = makeContext(client);
        const controller = createProfileController(context, { initialName: "Ada" });

        expect(controller.getState().fields.name.value).toBe("Ada");

        controller.actions.setField("name", "Ada Lovelace");
        await controller.actions.submit();

        expect(client.updateUser as ReturnType<typeof vi.fn>).toHaveBeenCalledWith({ image: undefined, name: "Ada Lovelace" });
    });

    it("prefills from the session when the caller seeds nothing", async () => {
        expect.assertions(3);

        const getSession = vi.fn(() => ok({ user: { image: "https://img.test/a.png", name: "Grace" } }));
        const client = stubClient({ getSession });
        const { context } = makeContext(client);
        const controller = createProfileController(context);

        // The engine owns the loading flag while the session is in flight.
        expect(controller.getState().loading).toBe(true);

        // Plain throw, not an `expect` — `waitFor` retries its callback, and a
        // retried assertion would inflate the `expect.assertions` count.
        await vi.waitFor(() => {
            if (controller.getState().loading) {
                throw new Error("still loading");
            }
        });

        expect(controller.getState().fields.name.value).toBe("Grace");
        expect(controller.getState().fields.image.value).toBe("https://img.test/a.png");
    });

    it("does not read the session when the caller seeds a value", async () => {
        expect.assertions(2);

        const getSession = vi.fn(() => ok({ user: { name: "Grace" } }));
        const client = stubClient({ getSession });
        const { context } = makeContext(client);
        const controller = createProfileController(context, { initialName: "Ada" });

        expect(controller.getState().fields.name.value).toBe("Ada");
        // Seeding is an override, not a default the session then clobbers — a
        // caller passing a live session value would otherwise fight the prefill.
        expect(getSession).not.toHaveBeenCalled();
    });

    it("saves for a user with no avatar, whose image arrives as null", async () => {
        expect.assertions(2);

        // better-auth sends `image: null` for a user who has never set one.
        // Seeded as a value it makes the field uncontrolled and `submit`'s
        // `.trim()` throw, so the form can never be saved.
        const getSession = vi.fn(() => ok({ user: { image: null, name: "Grace" } }));
        const client = stubClient({ getSession });
        const { context } = makeContext(client);
        const controller = createProfileController(context);

        await vi.waitFor(() => {
            if (controller.getState().loading) {
                throw new Error("still loading");
            }
        });

        expect(controller.getState().fields.image.value).toBe("");

        await controller.actions.submit();

        expect(client.updateUser as ReturnType<typeof vi.fn>).toHaveBeenCalledWith({ image: undefined, name: "Grace" });
    });

    it("propagates an errored session read instead of blanking the fields", async () => {
        expect.assertions(2);

        const getSession = vi.fn(() => Promise.resolve({ data: null, error: { message: "boom", status: 500 } }));
        const onError = vi.fn();
        const client = stubClient({ getSession });
        const context = resolveContext({ authClient: client, nav: { navigate: vi.fn(), replace: vi.fn() }, onError });
        const controller = createProfileController(context);

        await vi.waitFor(() => {
            if (controller.getState().loading) {
                throw new Error("still loading");
            }
        });

        // The errored read reaches the form engine's error path — it used to be
        // swallowed into `{ image: "", name: "" }`.
        expect(onError).toHaveBeenCalledTimes(1);
        expect(controller.getState().fields.name.value).toBe("");
    });
});

describe("createChangeEmailController", () => {
    it("requests an email change and reports the confirmation", async () => {
        expect.assertions(2);

        const client = stubClient();
        const { context } = makeContext(client);
        const controller = createChangeEmailController(context);

        controller.actions.setField("newEmail", "new@b.co");
        await controller.actions.submit();

        expect(controller.getState().status).toBe("success");
        expect(client.changeEmail as ReturnType<typeof vi.fn>).toHaveBeenCalledWith(expect.objectContaining({ newEmail: "new@b.co" }));
    });
});

describe("createChangePasswordController", () => {
    it("rejects a mismatched confirmation", async () => {
        expect.assertions(1);

        const { context } = makeContext(stubClient());
        const controller = createChangePasswordController(context);

        controller.actions.setField("currentPassword", "oldpass12");
        controller.actions.setField("newPassword", "newpass123" /* gitleaks:allow */);
        controller.actions.setField("confirmPassword", "different99");
        await controller.actions.submit();

        expect(controller.getState().fields.confirmPassword.error).toBeDefined();
    });

    it("changes the password and revokes other sessions", async () => {
        expect.assertions(1);

        const client = stubClient();
        const { context } = makeContext(client);
        const controller = createChangePasswordController(context);

        controller.actions.setField("currentPassword", "oldpass12");
        controller.actions.setField("newPassword", "newpass123" /* gitleaks:allow */);
        controller.actions.setField("confirmPassword", "newpass123" /* gitleaks:allow */);
        await controller.actions.submit();

        expect(client.changePassword as ReturnType<typeof vi.fn>).toHaveBeenCalledWith({
            currentPassword: "oldpass12",
            newPassword: "newpass123" /* gitleaks:allow */,
            revokeOtherSessions: true,
        });
    });
});

describe("createDeleteAccountController", () => {
    it("deletes the account and redirects to the sign-out target", async () => {
        expect.assertions(2);

        const client = stubClient();
        const { context, nav } = makeContext(client);
        const controller = createDeleteAccountController(context);

        controller.actions.setField("password", "secret1234");
        await controller.actions.submit();

        expect(client.deleteUser as ReturnType<typeof vi.fn>).toHaveBeenCalledWith({ password: "secret1234" });
        expect(nav.replace).toHaveBeenCalledWith("/bye");
    });
});

describe("createSessionsController", () => {
    it("loads sessions, then revokes one and refetches", async () => {
        expect.assertions(3);

        const client = stubClient();
        const { context } = makeContext(client);
        const controller = createSessionsController(context);

        await flush();

        expect(controller.getState().items).toHaveLength(2);

        await controller.actions.revoke("tok-1");

        expect(client.revokeSession as ReturnType<typeof vi.fn>).toHaveBeenCalledWith({ token: "tok-1" });
        // refetch runs after the mutation (listSessions called twice: load + refetch).
        expect((client.listSessions as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThanOrEqual(2);
    });

    it("surfaces a load error", async () => {
        expect.assertions(2);

        const client = stubClient({ listSessions: vi.fn(() => fail("nope")) });
        const { context } = makeContext(client);
        const controller = createSessionsController(context);

        await flush();

        expect(controller.getState().error).toBe("nope");
        expect(controller.getState().loading).toBe(false);
    });

    it("revokes all other sessions", async () => {
        expect.assertions(1);

        const client = stubClient();
        const { context } = makeContext(client);
        const controller = createSessionsController(context, { autoLoad: false });

        await controller.actions.revokeOthers();

        expect(client.revokeOtherSessions as ReturnType<typeof vi.fn>).toHaveBeenCalled();
    });
});

describe("signOut", () => {
    it("signs out, signals the change, and redirects", async () => {
        // Not a fixed count: `vi.waitFor` re-runs its assertion until it passes.
        expect.hasAssertions();

        const client = stubClient();
        const { context, nav, onSessionChange } = makeContext(client);

        await signOut(context);

        expect(client.signOut as ReturnType<typeof vi.fn>).toHaveBeenCalled();

        // Runs once the Lunora clients have re-resolved the session, so not in the same tick.
        await vi.waitFor(() => {
            expect(onSessionChange).toHaveBeenCalledTimes(1);
        });

        expect(nav.replace).toHaveBeenCalledWith("/bye");
    });

    it("runs the app's handler only after the Lunora clients have re-resolved the session", async () => {
        // Not a fixed count: `vi.waitFor` re-runs its assertion until it passes.
        expect.hasAssertions();

        // A Lunora client whose `/get-session` answers later, as a real one
        // does: the identity moves to "user-b" only when the test lets it land.
        let identity = "user-a";
        let answer = (): void => undefined;
        const release = onSessionChanged(
            async () =>
                new Promise<void>((resolve) => {
                    answer = () => {
                        identity = "user-b";
                        resolve();
                    };
                }),
        );
        const seen: string[] = [];
        const context = resolveContext({
            authClient: stubClient(),
            nav: { navigate: vi.fn(), replace: vi.fn() },
            onSessionChange: () => seen.push(identity),
            redirects: { afterSignOut: "/bye", signIn: "/sign-in" },
        });

        await signOut(context);

        // Not yet: the probe is still in flight.
        expect(seen).toStrictEqual([]);

        answer();

        await vi.waitFor(() => {
            expect(seen).toStrictEqual(["user-b"]);
        });
        release();
    });

    it("runs the app's handler anyway when a Lunora probe never answers", async () => {
        expect.assertions(1);

        vi.useFakeTimers();
        onTestFinished(() => {
            vi.useRealTimers();
        });

        const release = onSessionChanged(async () => new Promise<never>(() => {}));
        const onSessionChange = vi.fn();

        await signOut(resolveContext({ authClient: stubClient(), nav: { navigate: vi.fn(), replace: vi.fn() }, onSessionChange }));
        await vi.advanceTimersByTimeAsync(5000);

        expect(onSessionChange).toHaveBeenCalledTimes(1);

        release();
    });

    describe("with a signOutUrl, for an app whose session Better Auth does not own", () => {
        const stubLocation = (): ReturnType<typeof vi.fn> => {
            const assign = vi.fn();

            vi.stubGlobal("location", { assign, origin: "https://app.test" });

            return assign;
        };

        const accessContext = (afterSignOut = "/bye") => {
            const client = stubClient();
            const onError = vi.fn();
            const nav = { navigate: vi.fn(), replace: vi.fn() };
            const context = resolveContext({
                authClient: client,
                nav,
                onError,
                redirects: { afterSignOut },
                signOutUrl: "/cdn-cgi/access/logout",
            });

            return { client, context, nav, onError };
        };

        afterEach(() => {
            vi.unstubAllGlobals();
            resetToasts();
        });

        it("leaves the page for the logout address with a same-origin returnTo, and never calls Better Auth", async () => {
            expect.assertions(3);

            const assign = stubLocation();
            const { client, context, nav } = accessContext();

            await signOut(context);

            expect(assign).toHaveBeenCalledWith("https://app.test/cdn-cgi/access/logout?returnTo=https%3A%2F%2Fapp.test%2Fbye");
            expect(client.signOut as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
            // A router transition never reaches the edge, so the document itself must navigate.
            expect(nav.replace).not.toHaveBeenCalled();
        });

        it.each([
            ["on another origin", "https://evil.test/landing"],
            ["protocol-relative", "//evil.test/landing"],
            ["absolute, even on this origin", "https://app.test/bye"],
            ["carrying a control character the URL parser would strip", "/by\te"],
        ])("refuses a returnTo %s, so a configured redirect cannot make the logout an open redirect", async (_name, afterSignOut) => {
            expect.assertions(3);

            const assign = stubLocation();
            const { context, onError } = accessContext(afterSignOut);

            await signOut(context);

            expect(assign).not.toHaveBeenCalled();
            expect(onError).toHaveBeenCalledTimes(1);
            expect((onError.mock.calls[0]?.[0] as Error).message).toContain("path on this site");
        });

        it("tells the visitor when the returnTo is refused, even though the app registered no onError", async () => {
            expect.assertions(2);

            const assign = stubLocation();
            const nav = { navigate: vi.fn(), replace: vi.fn() };

            await signOut(
                resolveContext({
                    authClient: stubClient(),
                    nav,
                    redirects: { afterSignOut: "https://evil.test/landing" },
                    signOutUrl: "/cdn-cgi/access/logout",
                }),
            );

            expect(assign).not.toHaveBeenCalled();
            expect(getToasts()).toHaveLength(1);
        });

        it("keeps the Better Auth path when no signOutUrl is set", async () => {
            expect.assertions(2);

            const assign = stubLocation();
            const client = stubClient();
            const nav = { navigate: vi.fn(), replace: vi.fn() };

            await signOut(resolveContext({ authClient: client, nav, redirects: { afterSignOut: "/bye" } }));

            expect(client.signOut as ReturnType<typeof vi.fn>).toHaveBeenCalledTimes(1);
            expect(assign).not.toHaveBeenCalled();
        });
    });

    it("tells the Lunora clients even when the app registers no handler", async () => {
        expect.assertions(1);

        let heard = 0;
        const release = onSessionChanged(() => {
            heard += 1;
        });

        await signOut(resolveContext({ authClient: stubClient(), nav: { navigate: vi.fn(), replace: vi.fn() } }));
        release();

        expect(heard).toBe(1);
    });
});
