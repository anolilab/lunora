import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";

import type { AuthClient } from "../../src/core";
import { AuthUIProvider, SignInCard } from "../../src/react";
import { signInStubClient } from "../fake-client";

const renderCard = (client: AuthClient): { nav: { navigate: ReturnType<typeof vi.fn>; replace: ReturnType<typeof vi.fn> } } => {
    const nav = { navigate: vi.fn(), replace: vi.fn() };

    const tree: ReactElement = (
        <AuthUIProvider authClient={client} nav={nav} redirects={{ afterSignIn: "/app" }}>
            <SignInCard />
        </AuthUIProvider>
    );

    render(tree);

    return { nav };
};

describe(SignInCard, () => {
    it("renders the sign-in form", () => {
        renderCard(signInStubClient());

        expect(screen.getByLabelText("Email")).toBeDefined();
        expect(screen.getByLabelText("Password")).toBeDefined();
    });

    it("renders the built-in German strings for locale de, with an app override on top", () => {
        render(
            <AuthUIProvider
                authClient={signInStubClient()}
                locale="de-AT"
                localizations={{ de: { signIn: "Einloggen" } }}
                nav={{ navigate: vi.fn(), replace: vi.fn() }}
            >
                <SignInCard />
            </AuthUIProvider>,
        );

        expect(screen.getByLabelText("Passwort")).toBeDefined();
        expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Einloggen");
    });

    it("still renders its title as an h1 — a standalone auth screen is the page's only heading", () => {
        renderCard(signInStubClient());

        expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sign in");
    });

    it("submits credentials and navigates on success", async () => {
        const client = signInStubClient();
        const { nav } = renderCard(client);

        fireEvent.change(screen.getByLabelText("Email"), { target: { value: "a@b.co" } });
        fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret1234" } });
        fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

        await waitFor(() => {
            expect(client.signIn.email as ReturnType<typeof vi.fn>).toHaveBeenCalled();
            expect(nav.replace).toHaveBeenCalledWith("/app");
        });
    });

    it("shows a validation error for an empty email", async () => {
        renderCard(signInStubClient());

        fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

        await waitFor(() => {
            expect(screen.getByText("Email is required.")).toBeDefined();
        });
    });
});
