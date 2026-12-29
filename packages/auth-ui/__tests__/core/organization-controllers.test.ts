import { describe, expect, it, vi } from "vitest";

import type { AuthClient, AuthResponse, AuthUser, ControllerContext, SessionData, TwoFactorSetupController, TwoFactorSetupState } from "../../src/core";
import {
    createMembersController,
    createOrganizationsController,
    createTwoFactorSetupController,
    organizationCreateBlock,
    resolveContext,
} from "../../src/core";

const ok = <T>(data: T = null as T): Promise<AuthResponse<T>> => Promise.resolve({ data, error: null });

const fullOrg = {
    id: "org-1",
    invitations: [{ email: "invitee@b.co", id: "inv-1", role: "member", status: "pending" }],
    members: [{ id: "m-1", role: "owner", user: { email: "owner@b.co" } }],
    name: "Acme",
};

const stubClient = (overrides: Partial<Record<string, unknown>> = {}): AuthClient =>
    ({
        organization: {
            cancelInvitation: vi.fn(() => ok({ status: true })),
            create: vi.fn(() => ok({ id: "org-2", name: "New" })),
            delete: vi.fn(() => ok({ status: true })),
            getFullOrganization: vi.fn(() => ok(fullOrg)),
            inviteMember: vi.fn(() => ok({ id: "inv-2" })),
            list: vi.fn(() => ok([{ id: "org-1", name: "Acme", slug: "acme" }])),
            removeMember: vi.fn(() => ok({ status: true })),
            setActive: vi.fn(() => ok({ id: "org-1" })),
            updateMemberRole: vi.fn(() => ok({ id: "m-1" })),
        },
        twoFactor: {
            disable: vi.fn(() => ok({ status: true })),
            enable: vi.fn(() => ok({ backupCodes: ["aaa", "bbb"], totpURI: "otpauth://totp/x" })),
            verifyTotp: vi.fn(() => ok({ user: { email: "a@b.co" } })),
        },
        ...overrides,
    }) as unknown as AuthClient;

const makeContext = (authClient: AuthClient): ControllerContext => resolveContext({ authClient, nav: { navigate: vi.fn(), replace: vi.fn() } });

const flush = async (): Promise<void> => {
    await Promise.resolve();
    await Promise.resolve();
};

describe("createOrganizationsController", () => {
    it("loads organizations, then creates / switches / removes and refetches", async () => {
        expect.assertions(4);

        const client = stubClient();
        const controller = createOrganizationsController(makeContext(client));

        await flush();

        expect(controller.getState().items).toHaveLength(1);

        await controller.actions.create("New", "new");

        expect(client.organization.create as ReturnType<typeof vi.fn>).toHaveBeenCalledWith({ name: "New", slug: "new" });

        await controller.actions.setActive("org-1");

        expect(client.organization.setActive as ReturnType<typeof vi.fn>).toHaveBeenCalledWith({ organizationId: "org-1" });

        await controller.actions.remove("org-1");

        expect(client.organization.delete as ReturnType<typeof vi.fn>).toHaveBeenCalledWith({ organizationId: "org-1" });
    });

    it("announces the session change once left, since the active organization may be gone", async () => {
        expect.assertions(3);

        const leave = vi.fn(() => ok({ status: true }));
        const onSessionChange = vi.fn();
        const client = stubClient();
        const context = makeContext({ ...client, organization: { ...client.organization, leave } });
        const controller = createOrganizationsController({ ...context, onSessionChange }, { autoLoad: false });

        await controller.actions.leave("org-1");

        expect(leave).toHaveBeenCalledWith({ organizationId: "org-1" });
        expect(onSessionChange).toHaveBeenCalledTimes(1);
        expect(client.organization.list as ReturnType<typeof vi.fn>).toHaveBeenCalledTimes(1);
    });

    it("keeps the session as it is when the server refuses to let the user leave", async () => {
        expect.assertions(2);

        const leave = vi.fn(() => Promise.resolve({ data: null, error: { message: "You are the last owner" } }));
        const onSessionChange = vi.fn();
        const client = stubClient();
        const context = makeContext({ ...client, organization: { ...client.organization, leave } });
        const controller = createOrganizationsController({ ...context, onSessionChange }, { autoLoad: false });

        await controller.actions.leave("org-1");

        expect(controller.getState().error).toBe("You are the last owner");
        expect(onSessionChange).not.toHaveBeenCalled();
    });

    it("reports whether the organization was created", async () => {
        expect.assertions(2);

        const client = stubClient();
        const controller = createOrganizationsController(makeContext(client), { autoLoad: false });

        (client.organization.create as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ data: null, error: { message: "slug is taken" } });

        await expect(controller.actions.create("New", "acme")).resolves.toBe(false);
        await expect(controller.actions.create("New", "new")).resolves.toBe(true);
    });
});

describe("organizationCreateBlock", () => {
    const contextWith = (organization: Partial<ControllerContext["organization"]>): ControllerContext => {
        const context = makeContext(stubClient());

        return { ...context, organization: { ...context.organization, ...organization } };
    };

    it("allows creating below the limit, and without one", () => {
        expect.assertions(2);

        expect(organizationCreateBlock(contextWith({ limit: 2 }), 1)).toBeUndefined();
        expect(organizationCreateBlock(contextWith({}), 100)).toBeUndefined();
    });

    it("names the limit once it is reached", () => {
        expect.assertions(1);

        expect(organizationCreateBlock(contextWith({ limit: 2 }), 2)).toBe("You've reached the maximum number of organizations.");
    });

    it("names the permission when the server forbids creating", () => {
        expect.assertions(1);

        expect(organizationCreateBlock(contextWith({ allowUserToCreate: false }), 0)).toBe("Your account can't create organizations.");
    });
});

describe("createMembersController", () => {
    it("loads members + invitations from the active organization", async () => {
        expect.assertions(2);

        const controller = createMembersController(makeContext(stubClient()));

        await flush();

        expect(controller.getState().members).toHaveLength(1);
        expect(controller.getState().invitations).toHaveLength(1);
    });

    it("invites, updates a role, removes a member, and cancels an invitation", async () => {
        expect.assertions(4);

        const client = stubClient();
        const controller = createMembersController(makeContext(client), { autoLoad: false });

        await controller.actions.invite("new@b.co", "admin");

        expect(client.organization.inviteMember as ReturnType<typeof vi.fn>).toHaveBeenCalledWith({ email: "new@b.co", role: "admin" });

        await controller.actions.updateRole("m-1", "admin");

        expect(client.organization.updateMemberRole as ReturnType<typeof vi.fn>).toHaveBeenCalledWith({ memberId: "m-1", role: "admin" });

        await controller.actions.removeMember("m-1");

        expect(client.organization.removeMember as ReturnType<typeof vi.fn>).toHaveBeenCalledWith({ memberIdOrEmail: "m-1" });

        await controller.actions.cancelInvitation("inv-1");

        expect(client.organization.cancelInvitation as ReturnType<typeof vi.fn>).toHaveBeenCalledWith({ invitationId: "inv-1" });
    });
});

describe("members invite outcome", () => {
    it("reports whether the invite went through so a card keeps the typed address on failure", async () => {
        expect.assertions(3);

        const inviteMember = vi.fn(() => Promise.resolve({ data: null, error: { message: "Already a member" } }));
        const failing = createMembersController(makeContext(stubClient({ organization: { ...stubClient().organization, inviteMember } })), { autoLoad: false });

        await expect(failing.actions.invite("dup@b.co", "member")).resolves.toBe(false);
        expect(failing.getState().error).toBeDefined();

        const succeeding = createMembersController(makeContext(stubClient()), { autoLoad: false });

        await expect(succeeding.actions.invite("new@b.co", "member")).resolves.toBe(true);
    });
});

describe("createTwoFactorSetupController", () => {
    it("walks start -> verify (URI + backup codes) -> enabled", async () => {
        expect.assertions(5);

        const client = stubClient();
        const controller = createTwoFactorSetupController(makeContext(client));

        // start: password required.
        await controller.actions.enable();

        expect(controller.getState().password.error).toBeDefined();

        controller.actions.setPassword("secret1234");
        await controller.actions.enable();

        expect(controller.getState().step).toBe("verify");
        expect(controller.getState().totpUri).toBe("otpauth://totp/x");
        expect(controller.getState().backupCodes).toStrictEqual(["aaa", "bbb"]);

        controller.actions.setCode("123456");
        await controller.actions.verify();

        expect(controller.getState().step).toBe("enabled");
    });

    it("clears the enable password once enrollment starts, so it cannot pre-satisfy disable", async () => {
        expect.assertions(1);

        const client = stubClient();
        const controller = createTwoFactorSetupController(makeContext(client));

        controller.actions.setPassword("secret1234");
        await controller.actions.enable();

        expect(controller.getState().password.value).toBe("");
    });

    it("drops the spent code and TOTP secret after verify, keeping the backup codes", async () => {
        expect.assertions(3);

        const client = stubClient();
        const controller = createTwoFactorSetupController(makeContext(client));

        controller.actions.setPassword("secret1234");
        await controller.actions.enable();
        controller.actions.setCode("123456");
        await controller.actions.verify();

        expect(controller.getState().code.value).toBe("");
        expect(controller.getState().totpUri).toBeUndefined();
        // The one-time backup codes stay visible — the user still has to save them.
        expect(controller.getState().backupCodes).toStrictEqual(["aaa", "bbb"]);
    });

    it("requires the password to be retyped before disable right after enable + verify", async () => {
        expect.assertions(2);

        const client = stubClient();
        const controller = createTwoFactorSetupController(makeContext(client));

        controller.actions.setPassword("secret1234");
        await controller.actions.enable();
        controller.actions.setCode("123456");
        await controller.actions.verify();

        // The security regression: without re-authentication, disable must fail
        // validation rather than reach the client.
        await controller.actions.disable();

        expect(client.twoFactor.disable as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
        expect(controller.getState().password.error).toBeDefined();
    });

    describe("the step it opens on", () => {
        const accountClient = (user: AuthUser, providerIds: ReadonlyArray<string> = ["credential"]): AuthClient =>
            stubClient({
                getSession: vi.fn(() => ok({ user })),
                listAccounts: vi.fn(() =>
                    ok(
                        providerIds.map((providerId) => {
                            return { providerId };
                        }),
                    ),
                ),
            });

        /** Resolves once the controller has left `loading`. */
        const settled = async (controller: TwoFactorSetupController): Promise<TwoFactorSetupState> =>
            new Promise((resolve) => {
                const stop = controller.subscribe(() => {
                    if (controller.getState().step !== "loading") {
                        stop();
                        resolve(controller.getState());
                    }
                });
            });

        it("opens on enabled for a user whose session says 2FA is on, and lets them disable it", async () => {
            expect.assertions(4);

            const client = accountClient({ email: "a@b.co", twoFactorEnabled: true });
            const controller = createTwoFactorSetupController(makeContext(client));

            expect(controller.getState().step).toBe("loading");

            await expect(settled(controller)).resolves.toMatchObject({ step: "enabled" });

            controller.actions.setPassword("secret1234");
            await controller.actions.disable();

            expect(client.twoFactor.disable as ReturnType<typeof vi.fn>).toHaveBeenCalledWith({ password: "secret1234" });
            expect(controller.getState().step).toBe("start");
        });

        it("resets an enrolled user to enabled, never to the enrolment form", async () => {
            expect.assertions(2);

            const controller = createTwoFactorSetupController(makeContext(accountClient({ twoFactorEnabled: true })));

            await settled(controller);
            controller.actions.setPassword("secret1234");
            controller.actions.reset();

            expect(controller.getState().step).toBe("enabled");
            expect(controller.getState().password.value).toBe("");
        });

        it("resets to enabled after enrolling in the same mount", async () => {
            expect.assertions(1);

            const controller = createTwoFactorSetupController(makeContext(accountClient({ twoFactorEnabled: false })));

            await settled(controller);
            controller.actions.setPassword("secret1234");
            await controller.actions.enable();
            controller.actions.setCode("123456");
            await controller.actions.verify();
            controller.actions.reset();

            expect(controller.getState().step).toBe("enabled");
        });

        it("says an account without a password needs one, instead of offering a form it cannot submit", async () => {
            expect.assertions(1);

            const controller = createTwoFactorSetupController(makeContext(accountClient({ twoFactorEnabled: false }, ["github"])));

            await expect(settled(controller)).resolves.toMatchObject({ step: "ineligible" });
        });

        it("reports a failed session read and falls back to the start step", async () => {
            expect.assertions(3);

            const onError = vi.fn();
            const client = stubClient({
                getSession: vi.fn(() => Promise.resolve({ data: null, error: { message: "offline" } })),
                listAccounts: vi.fn(() => ok([{ providerId: "credential" }])),
            });
            const controller = createTwoFactorSetupController({ ...makeContext(client), onError });

            await expect(settled(controller)).resolves.toMatchObject({ step: "start" });
            expect(controller.getState().error).toBeUndefined();
            expect(onError).toHaveBeenCalledTimes(1);
        });

        it("does not let a slow session read overrule a disable that already succeeded", async () => {
            expect.assertions(1);

            const session = Promise.withResolvers<AuthResponse<SessionData>>();
            const client = stubClient({ getSession: vi.fn(() => session.promise), listAccounts: vi.fn(() => ok([{ providerId: "credential" }])) });
            const controller = createTwoFactorSetupController(makeContext(client));

            controller.actions.setPassword("secret1234");
            await controller.actions.disable();

            session.resolve({ data: { user: { twoFactorEnabled: true } }, error: null });
            await session.promise;
            await flush();
            await flush();
            controller.actions.reset();

            expect(controller.getState().step).toBe("start");
        });

        it("reads the session once, not per keystroke", async () => {
            expect.assertions(1);

            const client = accountClient({ twoFactorEnabled: true });
            const controller = createTwoFactorSetupController(makeContext(client));

            await settled(controller);
            controller.actions.setPassword("s");
            controller.actions.setPassword("se");
            await flush();

            expect(client.getSession as ReturnType<typeof vi.fn>).toHaveBeenCalledTimes(1);
        });
    });

    it("disables and resets to the start step", async () => {
        expect.assertions(2);

        const client = stubClient();
        const controller = createTwoFactorSetupController(makeContext(client));

        controller.actions.setPassword("secret1234");
        await controller.actions.disable();

        expect(client.twoFactor.disable as ReturnType<typeof vi.fn>).toHaveBeenCalledWith({ password: "secret1234" });
        expect(controller.getState().step).toBe("start");
    });
});
