import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { resetAuthConfigDiscovery } from "../../src/core";
import { AuthUIProvider, SignInCard } from "../../src/react";
import { bareClient, fakeNav } from "../fake-client";

/**
 * Pins an accepted trade-off: a late `/ui-config` answer rebuilds every
 * controller, clearing what the user already typed. The reasoning lives beside
 * `discoveryKey` in `react/provider.tsx`.
 */
describe("discovery rebuild vs in-flight form state (documented trade-off, not a regression)", () => {
    afterEach(() => {
        resetAuthConfigDiscovery();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it("clears a field typed before a late-arriving discovery answer settles", async () => {
        let resolveFetch: ((value: unknown) => void) | undefined;

        vi.stubGlobal(
            "fetch",
            vi.fn(
                () =>
                    new Promise((resolve) => {
                        resolveFetch = resolve;
                    }),
            ),
        );

        const { client } = bareClient();

        const tree: ReactElement = (
            <AuthUIProvider authClient={client} nav={fakeNav()} redirects={{ afterSignIn: "/app" }}>
                <SignInCard />
            </AuthUIProvider>
        );

        render(tree);

        // Typed while discovery is still in flight — the realistic case for a
        // fast human or an autofilling password manager.
        fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ada@example.com" } });

        expect(screen.getByLabelText<HTMLInputElement>("Email").value).toBe("ada@example.com");

        // The answer lands late. `resolveFetch` is guaranteed set: `fetch` is
        // called synchronously from the effect-less `useMemo` on mount.
        resolveFetch?.({
            json: async () => {
                return { emailAndPassword: true, plugins: [], signUp: true, socialProviders: [] };
            },
            ok: true,
        });

        await waitFor(() => {
            // The rebuilt controller starts from `initialState()` again — this
            // is the accepted trade-off, not the desired outcome. If this ever
            // starts failing because the field survived, that is fix A/B
            // having landed elsewhere; update this test's framing rather than
            // treating the new (better) behaviour as a regression.
            expect(screen.getByLabelText<HTMLInputElement>("Email").value).toBe("");
        });
    });
});
