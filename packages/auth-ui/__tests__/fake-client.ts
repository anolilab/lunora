/**
 * A stub better-auth client shared by every port's component tests.
 *
 * Both register their plugin set the way `lunora/auth-ui/client.ts` does, which
 * is the only thing the flow gate reads — a real client is a dynamic-path proxy
 * with nothing to inspect, so the fixtures must not pretend otherwise.
 */
import { vi } from "vitest";

import type { AuthClient, AuthResponse, AuthUser } from "../src/core";
import { registerAuthClientPlugins } from "../src/core";

const ok = <T>(data: T = null as T): Promise<AuthResponse<T>> => Promise.resolve({ data, error: null });

interface FakeClient {
    client: AuthClient;
    signInEmail: ReturnType<typeof vi.fn>;
}

/** A client built with no optional plugins — every gated card stays hidden. */
const bareClient = (): FakeClient => {
    const signInEmail = vi.fn(() => ok({ user: { email: "a@b.co" } }));
    const client = {
        getSession: vi.fn(() => ok({ user: { email: "a@b.co" } })),
        signIn: { email: signInEmail, social: vi.fn(() => ok({})) },
    } as unknown as AuthClient;

    registerAuthClientPlugins(client, {});

    return { client, signInEmail };
};

/** A client built with the optional plugins — gated cards render. */
const pluginClient = (): FakeClient => {
    const bare = bareClient();
    const client = {
        ...bare.client,
        emailOtp: { sendVerificationOtp: vi.fn(() => ok({ success: true })) },
        organization: { list: vi.fn(() => ok([])) },
        passkey: { addPasskey: vi.fn(() => ok({})), listUserPasskeys: vi.fn(() => ok([])) },
        signIn: { ...bare.client.signIn, magicLink: vi.fn(() => ok({ status: true })) },
        // eslint-disable-next-line no-secrets/no-secrets -- a fake TOTP secret for the setup-card fixture, not a real credential
        twoFactor: { enable: vi.fn(() => ok({ backupCodes: [], totpURI: "otpauth://totp/Acme:ada?secret=JBSWY3DPEHPK3PXP&issuer=Acme" })) },
    } as unknown as AuthClient;

    registerAuthClientPlugins(client, { emailOtp: true, magicLink: true, organization: true, passkey: true, twoFactor: true });

    return { client, signInEmail: bare.signInEmail };
};

/** A signed-in account with the `twoFactor` plugin, and the sign-in methods it is linked to. */
const accountClient = (user: AuthUser, providerIds: ReadonlyArray<string> = ["credential"]): AuthClient => {
    const client = {
        getSession: vi.fn(() => ok({ user })),
        listAccounts: vi.fn(() =>
            ok(
                providerIds.map((providerId) => {
                    return { providerId };
                }),
            ),
        ),
        twoFactor: { disable: vi.fn(() => ok({ status: true })) },
    } as unknown as AuthClient;

    registerAuthClientPlugins(client, { twoFactor: true });

    return client;
};

/** The session of a user an admin may be impersonating, with the `admin` plugin. */
const impersonationClient = (impersonatedBy: string | null): AuthClient => {
    const client = {
        admin: { stopImpersonating: vi.fn(() => ok({})) },
        getSession: vi.fn(() => ok({ session: { impersonatedBy }, user: { email: "ada@x.dev", name: "Ada" } })),
    } as unknown as AuthClient;

    registerAuthClientPlugins(client, { admin: true });

    return client;
};

/** A member of one organization, with the `organization` plugin. */
const organizationClient = (overrides: Partial<Record<string, unknown>> = {}): AuthClient => {
    const acme = { id: "org-1", name: "Acme", slug: "acme" };
    const client = {
        getSession: vi.fn(() => ok({ user: { email: "a@b.co" } })),
        organization: {
            create: vi.fn(() => ok({ id: "org-2", name: "New Co" })),
            delete: vi.fn(() => ok({ status: true })),
            getFullOrganization: vi.fn(() => ok(acme)),
            leave: vi.fn(() => ok({ status: true })),
            list: vi.fn(() => ok([acme])),
            setActive: vi.fn(() => ok(acme)),
            update: vi.fn(() => ok(acme)),
            ...overrides,
        },
    } as unknown as AuthClient;

    registerAuthClientPlugins(client, { organization: true });

    return client;
};

/** Stub `GET {basePath}/ui-config` with a deployment that allows `limit` organizations per user. */
const stubOrganizationLimit = (limit: number): void => {
    vi.stubGlobal(
        "fetch",
        vi.fn(async () => {
            return {
                json: async () => {
                    return {
                        emailAndPassword: true,
                        organization: { allowUserToCreate: true, enabled: true, limit, teams: false },
                        plugins: ["organization"],
                        signUp: true,
                        socialProviders: [],
                    };
                },
                ok: true,
            };
        }),
    );
};

/** The client the `SignInCard` and `AuthView` tests drive. */
const signInStubClient = (): AuthClient =>
    ({
        emailOtp: { sendVerificationOtp: vi.fn(() => ok()) },
        requestPasswordReset: vi.fn(() => ok()),
        resetPassword: vi.fn(() => ok()),
        signIn: {
            email: vi.fn(() => ok({ user: { email: "a@b.co" } })),
            emailOtp: vi.fn(() => ok()),
            magicLink: vi.fn(() => ok()),
            social: vi.fn(() => ok()),
        },
        signUp: { email: vi.fn(() => ok()) },
        twoFactor: { disable: vi.fn(), enable: vi.fn(), verifyOtp: vi.fn(), verifyTotp: vi.fn() },
    }) as unknown as AuthClient;

/** The router bridge every provider requires. */
const fakeNav = (): { navigate: (to: string) => void; replace: (to: string) => void } => {
    return {
        navigate: vi.fn<(to: string) => void>(),
        replace: vi.fn<(to: string) => void>(),
    };
};

export type { FakeClient };
export { accountClient, bareClient, fakeNav, impersonationClient, ok, organizationClient, pluginClient, signInStubClient, stubOrganizationLimit };
