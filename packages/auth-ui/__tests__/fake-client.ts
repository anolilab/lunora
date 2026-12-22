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

/** The router bridge every provider requires. */
const fakeNav = (): { navigate: (to: string) => void; replace: (to: string) => void } => {
    return {
        navigate: vi.fn<(to: string) => void>(),
        replace: vi.fn<(to: string) => void>(),
    };
};

export type { FakeClient };
export { accountClient, bareClient, fakeNav, impersonationClient, ok, pluginClient };
