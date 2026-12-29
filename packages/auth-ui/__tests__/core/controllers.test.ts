import { afterEach, describe, expect, it, vi } from "vitest";

import type { AuthClient, AuthResponse, ControllerContext } from "../../src/core";
import {
    captchaHeaders,
    createActiveMemberController,
    createAnonymousController,
    createEmailOtpController,
    createForgotPasswordController,
    createResendVerificationController,
    createResetPasswordController,
    createSessionController,
    createSignInController,
    createSignUpController,
    createTwoFactorVerifyController,
    renderCaptcha,
    resolveContext,
} from "../../src/core";

const ok = <T>(data: T = null as T): Promise<AuthResponse<T>> => Promise.resolve({ data, error: null });
const fail = (message: string, code?: string): Promise<AuthResponse<never>> => Promise.resolve({ data: null, error: { code, message, status: 400 } });

/** A stub better-auth client — every method is a spy resolving `{ data, error }`. */
const stubClient = (overrides: Partial<Record<string, unknown>> = {}): AuthClient => {
    const base = {
        emailOtp: { sendVerificationOtp: vi.fn(() => ok({ success: true })) },
        requestPasswordReset: vi.fn(() => ok({ status: true })),
        resetPassword: vi.fn(() => ok({ status: true })),
        signIn: {
            email: vi.fn(() => ok({ user: { email: "a@b.co" } })),
            emailOtp: vi.fn(() => ok({ user: { email: "a@b.co" } })),
            magicLink: vi.fn(() => ok({ status: true })),
            social: vi.fn(() => ok({ url: "https://oauth" })),
        },
        signUp: { email: vi.fn(() => ok({ user: { email: "a@b.co" } })) },
        twoFactor: {
            disable: vi.fn(() => ok({ status: true })),
            enable: vi.fn(() => ok({ backupCodes: [], totpURI: "otpauth://x" })),
            verifyOtp: vi.fn(() => ok({ user: { email: "a@b.co" } })),
            verifyTotp: vi.fn(() => ok({ user: { email: "a@b.co" } })),
        },
    };

    return { ...base, ...overrides } as unknown as AuthClient;
};

const makeContext = (
    authClient: AuthClient,
): {
    context: ControllerContext;
    nav: { navigate: ReturnType<typeof vi.fn>; replace: ReturnType<typeof vi.fn> };
    onSessionChange: ReturnType<typeof vi.fn>;
} => {
    const nav = { navigate: vi.fn(), replace: vi.fn() };
    const onSessionChange = vi.fn();
    const context = resolveContext({ authClient, nav, onSessionChange, redirects: { afterSignIn: "/app", signIn: "/sign-in" } });

    return { context, nav, onSessionChange };
};

describe(createSignInController, () => {
    it("validates empty fields before calling the client", async () => {
        const client = stubClient();
        const { context } = makeContext(client);
        const controller = createSignInController(context);

        await controller.actions.submit();

        const state = controller.getState();

        expect(state.status).toBe("error");
        expect(state.fields.email.error).toBeDefined();
        expect(state.fields.password.error).toBeDefined();
        expect(client.signIn.email as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
    });

    it("rejects an invalid email address", async () => {
        const { context } = makeContext(stubClient());
        const controller = createSignInController(context);

        controller.actions.setField("email", "nope");
        controller.actions.setField("password", "secret1234");
        await controller.actions.submit();

        expect(controller.getState().fields.email.error).toBeDefined();
    });

    it("signs in, navigates, and signals a session change", async () => {
        const client = stubClient();
        const { context, nav, onSessionChange } = makeContext(client);
        const controller = createSignInController(context);

        controller.actions.setField("email", "a@b.co");
        controller.actions.setField("password", "secret1234");
        await controller.actions.submit();

        expect(controller.getState().status).toBe("success");
        expect(nav.replace).toHaveBeenCalledWith("/app");

        // Runs once the Lunora clients have re-resolved the session, so not in the same tick.
        await vi.waitFor(() => {
            expect(onSessionChange).toHaveBeenCalledTimes(1);
        });

        expect(client.signIn.email as ReturnType<typeof vi.fn>).toHaveBeenCalledWith(expect.objectContaining({ email: "a@b.co", password: "secret1234" }));
    });

    it("maps a server error to formError and does not navigate", async () => {
        const client = stubClient({
            signIn: { email: vi.fn(() => fail("Invalid email or password")), emailOtp: vi.fn(), magicLink: vi.fn(), social: vi.fn() },
        });
        const { context, nav } = makeContext(client);
        const controller = createSignInController(context);

        controller.actions.setField("email", "a@b.co");
        controller.actions.setField("password", "secret1234");
        await controller.actions.submit();

        const state = controller.getState();

        expect(state.status).toBe("error");
        expect(state.formError).toBe("Invalid email or password");
        expect(nav.replace).not.toHaveBeenCalled();
    });

    it("notifies subscribers on state changes", () => {
        const { context } = makeContext(stubClient());
        const controller = createSignInController(context);
        const listener = vi.fn();
        const unsubscribe = controller.subscribe(listener);

        controller.actions.setField("email", "x");

        expect(listener).toHaveBeenCalled();

        unsubscribe();
        controller.actions.setField("email", "y");

        expect(listener).toHaveBeenCalledTimes(1);
    });
});

describe(createSignUpController, () => {
    it("enforces a minimum password length", async () => {
        const client = stubClient();
        const { context } = makeContext(client);
        const controller = createSignUpController(context);

        controller.actions.setField("name", "Ada");
        controller.actions.setField("email", "a@b.co");
        controller.actions.setField("password", "short");
        await controller.actions.submit();

        expect(controller.getState().fields.password.error).toBeDefined();
        expect(client.signUp.email as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
    });

    /**
     * `@lunora/auth`'s `inviteOnly` plugin gates `/sign-up/email` on the token in
     * the invitation link. If this stops being forwarded, every invited user is
     * refused with a message about an invalid invitation — and nothing else in
     * either package would notice.
     */
    it("forwards the invitation token from ?invite=, and omits it when absent", async () => {
        const INVITE_TOKEN = "tok_123";
        const client = stubClient();
        const { context } = makeContext(client);

        const submitOnce = async (): Promise<Record<string, unknown>> => {
            const controller = createSignUpController(context);

            controller.actions.setField("name", "Ada");
            controller.actions.setField("email", "a@b.co");
            controller.actions.setField("password", "secret1234");
            await controller.actions.submit();

            const email = client.signUp.email as ReturnType<typeof vi.fn>;

            return email.mock.calls.at(-1)?.[0] as Record<string, unknown>;
        };

        const original = globalThis.location;

        try {
            Object.defineProperty(globalThis, "location", {
                configurable: true,
                value: new URL(`https://app.example/sign-up?email=a%40b.co&invite=${INVITE_TOKEN}`),
            });

            await expect(submitOnce()).resolves.toMatchObject({ inviteToken: INVITE_TOKEN });

            Object.defineProperty(globalThis, "location", { configurable: true, value: new URL("https://app.example/sign-up") });

            // A deployment without the plugin must submit exactly the body it
            // always did, not an explicit `undefined`.
            await expect(submitOnce()).resolves.not.toHaveProperty("inviteToken");
        } finally {
            Object.defineProperty(globalThis, "location", { configurable: true, value: original });
        }
    });

    it("creates an account and redirects", async () => {
        const client = stubClient();
        const { context, nav } = makeContext(client);
        const controller = createSignUpController(context);

        controller.actions.setField("name", "Ada");
        controller.actions.setField("email", "a@b.co");
        controller.actions.setField("password", "secret1234");
        await controller.actions.submit();

        expect(controller.getState().status).toBe("success");
        expect(nav.replace).toHaveBeenCalledWith("/app");
    });
});

describe(createForgotPasswordController, () => {
    it("shows a success message without leaking whether the email exists", async () => {
        const client = stubClient();
        const { context } = makeContext(client);
        const controller = createForgotPasswordController(context, { resetPath: "/reset" });

        controller.actions.setField("email", "a@b.co");
        await controller.actions.submit();

        expect(controller.getState().status).toBe("success");
        expect(controller.getState().successMessage).toContain("reset");
        expect(client.requestPasswordReset as ReturnType<typeof vi.fn>).toHaveBeenCalledWith(
            expect.objectContaining({ email: "a@b.co", redirectTo: "/reset" }),
        );
    });
});

describe(createResetPasswordController, () => {
    it("rejects mismatched passwords", async () => {
        const { context } = makeContext(stubClient());
        const controller = createResetPasswordController(context, { token: "tok" });

        controller.actions.setField("password", "secret1234");
        controller.actions.setField("confirmPassword", "different99");
        await controller.actions.submit();

        expect(controller.getState().fields.confirmPassword.error).toBeDefined();
    });

    it("resets the password with the token and redirects to sign-in", async () => {
        const client = stubClient();
        const { context, nav } = makeContext(client);
        const controller = createResetPasswordController(context, { token: "tok" });

        controller.actions.setField("password", "secret1234");
        controller.actions.setField("confirmPassword", "secret1234");
        await controller.actions.submit();

        expect(client.resetPassword as ReturnType<typeof vi.fn>).toHaveBeenCalledWith({ newPassword: "secret1234", token: "tok" });
        expect(nav.replace).toHaveBeenCalledWith("/sign-in");
    });
});

describe(createTwoFactorVerifyController, () => {
    it("verifies a TOTP code by default", async () => {
        const client = stubClient();
        const { context, nav, onSessionChange } = makeContext(client);
        const controller = createTwoFactorVerifyController(context);

        controller.actions.setField("code", "123456");
        await controller.actions.submit();

        expect(client.twoFactor.verifyTotp as ReturnType<typeof vi.fn>).toHaveBeenCalled();
        expect(nav.replace).toHaveBeenCalledWith("/app");

        // Runs once the Lunora clients have re-resolved the session, so not in the same tick.
        await vi.waitFor(() => {
            expect(onSessionChange).toHaveBeenCalledTimes(1);
        });
    });

    it("uses the OTP endpoint when method is otp", async () => {
        const client = stubClient();
        const { context } = makeContext(client);
        const controller = createTwoFactorVerifyController(context, { method: "otp" });

        controller.actions.setField("code", "123456");
        await controller.actions.submit();

        expect(client.twoFactor.verifyOtp as ReturnType<typeof vi.fn>).toHaveBeenCalled();
        expect(client.twoFactor.verifyTotp as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
    });
});

describe(createEmailOtpController, () => {
    it("walks request -> verify -> sign-in", async () => {
        const client = stubClient();
        const { context, nav, onSessionChange } = makeContext(client);
        const controller = createEmailOtpController(context);

        // Step 1: bad email is rejected before sending.
        controller.actions.setEmail("nope");
        await controller.actions.sendCode();

        expect(controller.getState().step).toBe("request");
        expect(controller.getState().email.error).toBeDefined();

        // Step 1: valid email advances to verify.
        controller.actions.setEmail("a@b.co");
        await controller.actions.sendCode();

        expect(controller.getState().step).toBe("verify");
        expect(client.emailOtp.sendVerificationOtp as ReturnType<typeof vi.fn>).toHaveBeenCalledWith({ email: "a@b.co", type: "sign-in" });

        // Step 2: verify signs in.
        controller.actions.setCode("123456");
        await controller.actions.verify();

        expect(client.signIn.emailOtp as ReturnType<typeof vi.fn>).toHaveBeenCalledWith({ email: "a@b.co", otp: "123456" });
        expect(nav.replace).toHaveBeenCalledWith("/app");

        // Runs once the Lunora clients have re-resolved the session, so not in the same tick.
        await vi.waitFor(() => {
            expect(onSessionChange).toHaveBeenCalledTimes(1);
        });
    });

    it.each(["setCode", "setEmail"] as const)("clears the sent banner on %s", async (action) => {
        const { context } = makeContext(stubClient());
        const controller = createEmailOtpController(context);

        controller.actions.setEmail("a@b.co");
        await controller.actions.sendCode();

        expect(controller.getState().successMessage).toBeDefined();

        controller.actions[action]("1");

        expect(controller.getState().successMessage).toBeUndefined();
    });

    it("can go back to the request step", async () => {
        const { context } = makeContext(stubClient());
        const controller = createEmailOtpController(context);

        controller.actions.setEmail("a@b.co");
        await controller.actions.sendCode();
        controller.actions.back();

        expect(controller.getState().step).toBe("request");
    });

    /**
     * The same two guards `createFormController` has, for the same reason. A
     * second `sendVerificationOtp` invalidates the code the first one mailed, so
     * a user who corrects a typo while the request is in flight is left holding
     * a code the server no longer accepts.
     */
    it("stays submitting while a request is in flight, and refuses a second one", async () => {
        const pending = new Promise<never>(() => {});
        const sendVerificationOtp = vi.fn(() => pending);
        const { context } = makeContext(stubClient({ emailOtp: { sendVerificationOtp } }));
        const controller = createEmailOtpController(context);

        controller.actions.setEmail("a@b.co");
        void controller.actions.sendCode();

        expect(controller.getState().status).toBe("submitting");

        controller.actions.setEmail("a@b.com");

        expect(controller.getState().status).toBe("submitting");

        void controller.actions.sendCode();

        expect(sendVerificationOtp).toHaveBeenCalledTimes(1);
    });

    it("refuses a second verify while the first is in flight", async () => {
        const pending = new Promise<never>(() => {});
        const emailOtp = vi.fn(() => pending);
        const client = stubClient();
        const { context } = makeContext(stubClient({ signIn: { ...client.signIn, emailOtp } }));
        const controller = createEmailOtpController(context);

        controller.actions.setEmail("a@b.co");
        await controller.actions.sendCode();
        controller.actions.setCode("123456");
        void controller.actions.verify();

        expect(controller.getState().status).toBe("submitting");

        controller.actions.setCode("1234567");
        void controller.actions.verify();

        expect(emailOtp).toHaveBeenCalledTimes(1);
    });
});

/**
 * `?redirectTo=` is what carries an invitee from the invitation, through
 * sign-in, and back. `callbackURL` is the destination better-auth bakes into the
 * verification mail it sends when `requireEmailVerification` is on — so passing
 * the raw default there drops the invitation for exactly the users who have to
 * go via email, while the in-app hop still honours it.
 */
describe("callbackURL carries ?redirectTo=", () => {
    const withRedirectToInUrl = (target: string, body: () => Promise<void>): Promise<void> => {
        globalThis.history.replaceState(null, "", `/sign-in?redirectTo=${encodeURIComponent(target)}`);

        return body().finally(() => {
            globalThis.history.replaceState(null, "", "/");
        });
    };

    it("sign-in sends the resolved destination", async () => {
        await withRedirectToInUrl("/accept-invitation?invitationId=inv_1", async () => {
            const client = stubClient();
            const { context } = makeContext(client);
            const controller = createSignInController(context);

            controller.actions.setField("email", "a@b.co");
            controller.actions.setField("password", "hunter222");
            await controller.actions.submit();

            expect(client.signIn.email as ReturnType<typeof vi.fn>).toHaveBeenCalledWith(
                expect.objectContaining({ callbackURL: "/accept-invitation?invitationId=inv_1" }),
            );
        });
    });

    it("sign-up sends the resolved destination", async () => {
        await withRedirectToInUrl("/accept-invitation?invitationId=inv_1", async () => {
            const client = stubClient();
            const { context } = makeContext(client);
            const controller = createSignUpController(context);

            controller.actions.setField("email", "a@b.co");
            controller.actions.setField("name", "Ada");
            controller.actions.setField("password", "hunter222");
            await controller.actions.submit();

            expect(client.signUp.email as ReturnType<typeof vi.fn>).toHaveBeenCalledWith(
                expect.objectContaining({ callbackURL: "/accept-invitation?invitationId=inv_1" }),
            );
        });
    });

    it("resend verification sends the resolved destination", async () => {
        await withRedirectToInUrl("/accept-invitation?invitationId=inv_1", async () => {
            const sendVerificationEmail = vi.fn(() => ok({ status: true }));
            const client = stubClient({ sendVerificationEmail });
            const { context } = makeContext(client);
            const controller = createResendVerificationController(context, { initialEmail: "a@b.co" });

            await controller.actions.submit();

            expect(sendVerificationEmail).toHaveBeenCalledWith(expect.objectContaining({ callbackURL: "/accept-invitation?invitationId=inv_1" }));
        });
    });
});

/**
 * better-auth resolves HTTP failures as `{ data: null, error }` rather than
 * throwing, so a 5xx from `/get-session` used to be indistinguishable from
 * "signed out" everywhere the response wasn't `assertOk`-guarded.
 */
describe("errored getSession is an error, not signed-out", () => {
    const erroredSession = (): ReturnType<typeof vi.fn> => vi.fn(() => fail("boom"));

    it("session controller reports status error instead of an anonymous success", async () => {
        expect.assertions(3);

        const { context } = makeContext(stubClient({ getSession: erroredSession() }));
        const controller = createSessionController(context);

        await vi.waitFor(() => {
            if (controller.getState().loading) {
                throw new Error("still loading");
            }
        });

        expect(controller.getState().status).toBe("error");
        expect(controller.getState().error).toBeDefined();
        expect(controller.getState().user).toBeUndefined();
    });

    it("active-member reports status error instead of success with no role", async () => {
        expect.assertions(2);

        const { context } = makeContext(
            stubClient({
                getSession: erroredSession(),
                organization: { getFullOrganization: vi.fn(() => ok({ id: "org-1", members: [] })) },
            }),
        );
        const controller = createActiveMemberController(context);

        await vi.waitFor(() => {
            if (controller.getState().loading) {
                throw new Error("still loading");
            }
        });

        expect(controller.getState().status).toBe("error");
        expect(controller.getState().error).toBeDefined();
    });

    it("active-member reports no role, not an error, for a signed-out user", async () => {
        expect.assertions(2);

        // Signed out is a successful 200 with no user; the organization read
        // then answers 401 for the same reason. Neither is an error state —
        // nobody has a role in an organization when nobody is signed in.
        const { context } = makeContext(
            stubClient({
                getSession: vi.fn(() => ok(null)),
                organization: { getFullOrganization: vi.fn(() => fail("unauthorized")) },
            }),
        );
        const controller = createActiveMemberController(context);

        await vi.waitFor(() => {
            if (controller.getState().loading) {
                throw new Error("still loading");
            }
        });

        expect(controller.getState().status).toBe("success");
        expect(controller.getState().role).toBeUndefined();
    });

    it("resend-verification prefill propagates the failure instead of seeding an empty string", async () => {
        expect.assertions(2);

        const onError = vi.fn();
        const client = stubClient({ getSession: erroredSession(), sendVerificationEmail: vi.fn(() => ok({ status: true })) });
        const context = resolveContext({ authClient: client, nav: { navigate: vi.fn(), replace: vi.fn() }, onError });
        const controller = createResendVerificationController(context);

        await vi.waitFor(() => {
            if (controller.getState().loading) {
                throw new Error("still loading");
            }
        });

        // The errored read reaches the form engine's error path (it used to be
        // swallowed into `{ email: "" }`), and no field is marked seeded.
        expect(onError).toHaveBeenCalledTimes(1);
        expect(controller.getState().fields.email.value).toBe("");
    });
});

/**
 * An app's `onError` is app code, and app code throws. Every controller reports
 * a failure through it on the way to a terminal status, so a throw that escaped
 * would leave the flow stuck in `submitting`: the submit button never
 * re-enables, and the email-OTP request step has no `back()` to escape with.
 * `resolveContext` therefore contains the callback — the test is here rather
 * than beside `resolveContext` because the wedge is a controller behaviour.
 */
describe("a throwing app onError cannot wedge a flow", () => {
    const throwingContext = (client: AuthClient): ControllerContext =>
        resolveContext({
            authClient: client,
            nav: { navigate: vi.fn(), replace: vi.fn() },
            onError: () => {
                throw new Error("the app's own handler is broken");
            },
        });

    it("leaves the email-OTP request step in error, not submitting", async () => {
        const client = stubClient({ emailOtp: { sendVerificationOtp: vi.fn(() => fail("rate limited")) } });
        const controller = createEmailOtpController(throwingContext(client));

        controller.actions.setEmail("ada@example.com");
        await controller.actions.sendCode();

        expect(controller.getState().status).toBe("error");
        expect(controller.getState().formError).toBe("rate limited");

        // And the step is still submittable — the wedge this guards against was
        // a permanently disabled button on a step with no way back.
        await controller.actions.sendCode();

        expect(client.emailOtp.sendVerificationOtp as ReturnType<typeof vi.fn>).toHaveBeenCalledTimes(2);
    });

    it("leaves a form controller in error, not submitting", async () => {
        const controller = createSignInController(throwingContext(stubClient({ signIn: { email: vi.fn(() => fail("bad credentials")) } })));

        controller.actions.setField("email", "a@b.co");
        controller.actions.setField("password", "hunter222");
        await controller.actions.submit();

        expect(controller.getState().status).toBe("error");
    });
});

describe(createAnonymousController, () => {
    it("refuses a second sign-in while the first is in flight, so a double-click makes one user", async () => {
        const anonymous = vi.fn(() => new Promise<never>(() => {}));
        const controller = createAnonymousController(makeContext(stubClient({ signIn: { anonymous } })).context);

        void controller.actions.signIn();
        void controller.actions.signIn();

        expect(controller.getState().status).toBe("submitting");
        expect(anonymous).toHaveBeenCalledTimes(1);
    });

    it("returns to a terminal status when the call fails, so the button re-enables", async () => {
        const controller = createAnonymousController(makeContext(stubClient({ signIn: { anonymous: vi.fn(() => fail("anonymous is off")) } })).context);

        await controller.actions.signIn();

        expect(controller.getState().status).toBe("error");
    });
});

describe("captcha re-arm", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    /** Mount a solved hCaptcha widget; returns its API stub and the teardown. */
    const mountSolvedWidget = async (): Promise<{ api: { reset: ReturnType<typeof vi.fn> }; view: () => void }> => {
        let solve: ((token: string) => void) | undefined;
        let markRendered: () => void = () => {};
        const rendered = new Promise<void>((resolve) => {
            markRendered = resolve;
        });
        const api = {
            render: vi.fn((_element: Element, parameters: { callback: (token: string) => void }) => {
                solve = parameters.callback;
                markRendered();

                return "widget-1";
            }),
            reset: vi.fn(),
        };

        vi.stubGlobal("hcaptcha", api);
        // jsdom never fetches the provider script; fire its `load` by hand.
        vi.spyOn(document.head, "appendChild").mockImplementation(<T extends Node>(node: T): T => {
            queueMicrotask(() => node.dispatchEvent(new Event("load")));

            return node;
        });

        // A teardown function; named `view` for testing-library's naming rule.
        const view = renderCaptcha(document.createElement("div"), { provider: "hcaptcha", siteKey: "site" });

        await rendered;

        solve?.("solved-token");

        return { api, view };
    };

    it("resets the widget and drops the token the failed request spent", async () => {
        const { api, view } = await mountSolvedWidget();
        const client = stubClient({
            signIn: {
                email: vi.fn(() => {
                    // What the real client does: the request carries the token.
                    captchaHeaders();

                    return fail("Invalid email or password");
                }),
            },
        });
        const controller = createSignInController(makeContext(client).context);

        controller.actions.setField("email", "a@b.co");
        controller.actions.setField("password", "secret1234");
        await controller.actions.submit();

        expect(controller.getState().status).toBe("error");
        expect(captchaHeaders()).toStrictEqual({});
        expect(api.reset).toHaveBeenCalledWith("widget-1");

        view();
    });

    it("resets the widget after a successful resendable request, so the resend asks again", async () => {
        const { api, view } = await mountSolvedWidget();
        const client = stubClient({
            requestPasswordReset: vi.fn(() => {
                captchaHeaders();

                return ok({ status: true });
            }),
        });
        const controller = createForgotPasswordController(makeContext(client).context);

        controller.actions.setField("email", "a@b.co");
        await controller.actions.submit();

        expect(controller.getState().status).toBe("success");
        expect(api.reset).toHaveBeenCalledWith("widget-1");

        view();
    });

    /** Mount two hCaptcha widgets (`widget-1`, `widget-2`) and expose their solve and expiry callbacks. */
    const mountTwoWidgets = async (): Promise<{
        api: { render: ReturnType<typeof vi.fn>; reset: ReturnType<typeof vi.fn> };
        expirations: (() => void)[];
        solves: ((token: string) => void)[];
        teardowns: (() => void)[];
    }> => {
        const solves: ((token: string) => void)[] = [];
        const expirations: (() => void)[] = [];
        let markRendered: () => void = () => {};
        const rendered = new Promise<void>((resolve) => {
            markRendered = resolve;
        });
        const api = {
            render: vi.fn((_element: Element, parameters: { callback: (token: string) => void; "expired-callback"?: () => void }) => {
                solves.push(parameters.callback);
                expirations.push(parameters["expired-callback"] ?? (() => {}));

                if (solves.length === 2) {
                    markRendered();
                }

                return `widget-${String(solves.length)}`;
            }),
            reset: vi.fn(),
        };

        vi.stubGlobal("hcaptcha", api);
        vi.spyOn(document.head, "appendChild").mockImplementation(<T extends Node>(node: T): T => {
            queueMicrotask(() => node.dispatchEvent(new Event("load")));

            return node;
        });

        const teardowns = [
            renderCaptcha(document.createElement("div"), { provider: "hcaptcha", siteKey: "site" }),
            renderCaptcha(document.createElement("div"), { provider: "hcaptcha", siteKey: "site" }),
        ];

        await rendered;

        return { api, expirations, solves, teardowns };
    };

    it("does not reset the provider's default widget when torn down before it rendered", async () => {
        const api = { render: vi.fn(() => "widget-1"), reset: vi.fn() };

        vi.stubGlobal("hcaptcha", api);
        vi.spyOn(document.head, "appendChild").mockImplementation(<T extends Node>(node: T): T => node);

        renderCaptcha(document.createElement("div"), { provider: "hcaptcha", siteKey: "site" })();

        expect(api.reset).not.toHaveBeenCalled();
    });

    it("does not throw from teardown when the provider's reset throws", async () => {
        const { api, view } = await mountSolvedWidget();

        api.reset.mockImplementation(() => {
            throw new Error("element gone");
        });

        expect(view).not.toThrow();
    });

    it("keeps a token solved while another form's request was still pending", async () => {
        const { api, expirations, solves, teardowns } = await mountTwoWidgets();

        solves[0]?.("token-a");

        // Form A's request carries token A and stays pending.
        let finish: () => void = () => {};
        const client = stubClient({
            requestPasswordReset: vi.fn(() => {
                captchaHeaders();

                return new Promise((resolve) => {
                    finish = () => {
                        resolve(ok({ status: true }));
                    };
                });
            }),
        });
        const controller = createForgotPasswordController(makeContext(client).context);

        controller.actions.setField("email", "a@b.co");
        const pending = controller.actions.submit();

        // The user solves widget B while A is in flight, then A's own token expires.
        solves[1]?.("token-b");
        expirations[0]?.();
        finish();
        await pending;

        expect(api.reset).toHaveBeenCalledWith("widget-1");
        expect(api.reset).not.toHaveBeenCalledWith("widget-2");
        expect(Object.values(captchaHeaders())).toStrictEqual(["token-b"]);

        for (const teardown of teardowns) {
            teardown();
        }
    });

    it("resets a widget whose solve a later solve on another widget replaced, and a failed form then sends nothing", async () => {
        const { api, solves, teardowns } = await mountTwoWidgets();

        solves[0]?.("token-a");
        solves[1]?.("token-b");

        // Widget A still shows solved, but the store only holds B's token now, so A is reset.
        expect(api.reset).toHaveBeenCalledWith("widget-1");

        // B's token goes out with A's form, which fails; the failure resets the widget that spent it.
        const client = stubClient({
            requestPasswordReset: vi.fn(() => {
                captchaHeaders();

                return fail("Something went wrong");
            }),
        });
        const controller = createForgotPasswordController(makeContext(client).context);

        controller.actions.setField("email", "a@b.co");
        await controller.actions.submit();

        expect(api.reset).toHaveBeenCalledWith("widget-2");
        expect(captchaHeaders()).toStrictEqual({});

        for (const teardown of teardowns) {
            teardown();
        }
    });

    it("drops a token the spent widget solved again while its request was pending", async () => {
        const { solves, teardowns } = await mountTwoWidgets();

        solves[0]?.("token-a");

        let finish: () => void = () => {};
        const client = stubClient({
            requestPasswordReset: vi.fn(() => {
                captchaHeaders();

                return new Promise((resolve) => {
                    finish = () => {
                        resolve(ok({ status: true }));
                    };
                });
            }),
        });
        const controller = createForgotPasswordController(makeContext(client).context);

        controller.actions.setField("email", "a@b.co");
        const pending = controller.actions.submit();

        // Widget A is solved again while its request is pending; the reset that follows must drop this answer too.
        solves[0]?.("token-a2");
        finish();
        await pending;

        expect(captchaHeaders()).toStrictEqual({});

        for (const teardown of teardowns) {
            teardown();
        }
    });

    it("still settles the form when a provider's reset throws", async () => {
        const { api, view } = await mountSolvedWidget();

        api.reset.mockImplementation(() => {
            throw new Error("widget gone");
        });

        const client = stubClient({
            requestPasswordReset: vi.fn(() => {
                captchaHeaders();

                return ok({ status: true });
            }),
        });
        const controller = createForgotPasswordController(makeContext(client).context);

        controller.actions.setField("email", "a@b.co");
        await controller.actions.submit();

        expect(controller.getState().status).toBe("success");
        expect(captchaHeaders()).toStrictEqual({});

        api.reset.mockReset();
        view();
    });

    it("re-arms the widget after a code request that spent the token", async () => {
        const { api, view } = await mountSolvedWidget();
        const client = stubClient({
            emailOtp: {
                sendVerificationOtp: vi.fn(() => {
                    captchaHeaders();

                    return ok({ success: true });
                }),
            },
        });
        const controller = createEmailOtpController(makeContext(client).context);

        controller.actions.setEmail("a@b.co");
        await controller.actions.sendCode();

        expect(controller.getState().step).toBe("verify");
        expect(api.reset).toHaveBeenCalledWith("widget-1");

        view();
    });

    it("leaves a solved widget alone when the request never carried its token", async () => {
        const { api, view } = await mountSolvedWidget();
        const failing = createSignInController(makeContext(stubClient({ signIn: { email: vi.fn(() => fail("Invalid email or password")) } })).context);
        const resend = createForgotPasswordController(makeContext(stubClient()).context);

        failing.actions.setField("email", "a@b.co");
        failing.actions.setField("password", "secret1234");
        await failing.actions.submit();
        resend.actions.setField("email", "a@b.co");
        await resend.actions.submit();

        expect(api.reset).not.toHaveBeenCalled();
        expect(captchaHeaders()).toStrictEqual({ "x-captcha-response": "solved-token" });

        view();
    });
});

describe("resend cooldown", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("refuses a second reset email within the cooldown and allows it after", async () => {
        vi.useFakeTimers();

        const client = stubClient();
        const controller = createForgotPasswordController(makeContext(client).context);

        controller.actions.setField("email", "a@b.co");
        await controller.actions.submit();
        await controller.actions.submit();

        expect(client.requestPasswordReset as ReturnType<typeof vi.fn>).toHaveBeenCalledTimes(1);
        expect(controller.getState().resendAvailableAt).toBe(Date.now() + 30_000);

        vi.advanceTimersByTime(30_000);
        await controller.actions.submit();

        expect(client.requestPasswordReset as ReturnType<typeof vi.fn>).toHaveBeenCalledTimes(2);
    });

    it("refuses a second one-time code within the cooldown, even from the request step again", async () => {
        vi.useFakeTimers();

        const client = stubClient();
        const controller = createEmailOtpController(makeContext(client).context);

        controller.actions.setEmail("a@b.co");
        await controller.actions.sendCode();
        controller.actions.back();
        await controller.actions.sendCode();

        expect(client.emailOtp.sendVerificationOtp as ReturnType<typeof vi.fn>).toHaveBeenCalledTimes(1);

        vi.advanceTimersByTime(30_000);
        await controller.actions.sendCode();

        expect(client.emailOtp.sendVerificationOtp as ReturnType<typeof vi.fn>).toHaveBeenCalledTimes(2);
    });

    it("lifts the cooldown when the address is corrected, but not for the same one", async () => {
        vi.useFakeTimers();

        const client = stubClient();
        const forgot = createForgotPasswordController(makeContext(client).context);

        forgot.actions.setField("email", "typo@b.co");
        await forgot.actions.submit();
        forgot.actions.setField("email", "typo@b.co");

        expect(forgot.getState().resendAvailableAt).toBeDefined();

        forgot.actions.setField("email", "a@b.co");

        expect(forgot.getState().resendAvailableAt).toBeUndefined();

        await forgot.actions.submit();

        expect(client.requestPasswordReset as ReturnType<typeof vi.fn>).toHaveBeenCalledTimes(2);

        const otp = createEmailOtpController(makeContext(client).context);

        otp.actions.setEmail("typo@b.co");
        await otp.actions.sendCode();
        otp.actions.back();
        otp.actions.setEmail("a@b.co");
        await otp.actions.sendCode();

        expect(client.emailOtp.sendVerificationOtp as ReturnType<typeof vi.fn>).toHaveBeenCalledTimes(2);
    });

    it("keeps the resend cooldown across a reset, so the same address is still refused", async () => {
        const client = stubClient();
        const otp = createEmailOtpController(makeContext(client).context);

        otp.actions.setEmail("a@b.co");
        await otp.actions.sendCode();
        otp.actions.reset();
        otp.actions.setEmail("a@b.co");
        await otp.actions.sendCode();

        expect(client.emailOtp.sendVerificationOtp as ReturnType<typeof vi.fn>).toHaveBeenCalledTimes(1);
    });

    it("gives no cooldown to an address edited while its request was in flight", async () => {
        vi.useFakeTimers();

        let release: () => void = () => {};
        const pending = (value: unknown): Promise<unknown> =>
            new Promise((resolve) => {
                release = () => {
                    resolve(ok(value));
                };
            });

        const forgotClient = stubClient({ requestPasswordReset: vi.fn(() => pending({ status: true })) });
        const forgot = createForgotPasswordController(makeContext(forgotClient).context);

        forgot.actions.setField("email", "typo@b.co");
        const inFlight = forgot.actions.submit();
        forgot.actions.setField("email", "a@b.co");
        release();
        await inFlight;

        expect(forgot.getState().resendAvailableAt).toBeUndefined();

        const otpClient = stubClient({ emailOtp: { sendVerificationOtp: vi.fn(() => pending({ success: true })) } });
        const otp = createEmailOtpController(makeContext(otpClient).context);

        otp.actions.setEmail("typo@b.co");
        const codeInFlight = otp.actions.sendCode();
        otp.actions.setEmail("a@b.co");
        release();
        await codeInFlight;

        expect(otp.getState().resendAvailableAt).toBeUndefined();
    });
});
