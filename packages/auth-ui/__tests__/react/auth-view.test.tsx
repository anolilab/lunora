import { render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";

import { AuthUIProvider, AuthView } from "../../src/react";
import { signInStubClient } from "../fake-client";

const renderView = (view?: string, base?: string): void => {
    const nav = { navigate: vi.fn(), replace: vi.fn() };
    const tree: ReactElement = (
        <AuthUIProvider authClient={signInStubClient()} discover={false} nav={nav} redirects={{ afterSignIn: "/app" }} viewPaths={{ base }}>
            <AuthView view={view} />
        </AuthUIProvider>
    );

    render(tree);
};

/**
 * `AuthView` dispatches the URL segment through an object literal, so segments
 * naming inherited `Object.prototype` members must still fall back to sign-in.
 */
describe(AuthView, () => {
    it('falls back to sign-in for "valueOf"', () => {
        expect.assertions(1);

        renderView("valueOf");

        expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sign in");
    });

    it('falls back to sign-in for "constructor"', () => {
        expect.assertions(1);

        renderView("constructor");

        expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sign in");
    });

    it('falls back to sign-in for "toString", and never renders "[object Undefined]"', () => {
        expect.assertions(2);

        renderView("toString");

        expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sign in");
        expect(screen.queryByText("[object Undefined]")).toBeNull();
    });

    it("still renders the sign-up card for a configured segment", () => {
        expect.assertions(1);

        renderView("sign-up");

        expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Create account");
    });

    it("falls back to sign-in for an unrecognized segment", () => {
        expect.assertions(1);

        renderView("definitely-not-a-view");

        expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sign in");
    });

    it("falls back to sign-in when no segment is given", () => {
        expect.assertions(1);

        renderView();

        expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sign in");
    });

    // The documented mount: every link the card renders has to stay inside it.
    it("keeps its links inside the configured mount", () => {
        expect.assertions(1);

        renderView("sign-in", "/auth");

        expect([...document.querySelectorAll("a")].map((anchor) => anchor.getAttribute("href"))).toStrictEqual(["/auth/forgot-password", "/auth/sign-up"]);
    });
});
