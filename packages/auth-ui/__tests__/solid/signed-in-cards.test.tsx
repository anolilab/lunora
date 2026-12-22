/**
 * Solid port: the signed-in cards that must offer a way back out, and say why a
 * form is closed. The decisions are covered in `__tests__/core`; these assert
 * that this port renders them.
 */
import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import type { Component } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AuthClient, AuthUIConfig } from "../../src/core";
import { resetFlowWarnings } from "../../src/core";
import { TwoFactorSetupCard } from "../../src/solid";
import { AuthUIProvider } from "../../src/solid/provider";
import { accountClient, fakeNav } from "../fake-client";

const renderCard = (Card: Component, authClient: AuthClient, organization?: AuthUIConfig["organization"]): void => {
    render(() => (
        <AuthUIProvider authClient={authClient} discover={false} nav={fakeNav()} organization={organization}>
            <Card />
        </AuthUIProvider>
    ));
};

afterEach(() => {
    resetFlowWarnings();
    vi.restoreAllMocks();
});

describe("solid TwoFactorSetupCard", () => {
    it("offers disable, not enrolment, to a user whose session says 2FA is on", async () => {
        expect.assertions(3);

        const client = accountClient({ email: "a@b.co", twoFactorEnabled: true });

        renderCard(TwoFactorSetupCard, client);

        expect(screen.queryByLabelText("Password")).toBeNull();

        const disable = await screen.findByRole("button", { name: "Disable 2FA" });

        fireEvent.input(screen.getByLabelText("Password"), { target: { value: "hunter2hunter2" } });
        fireEvent.submit(disable);

        await waitFor(() => {
            expect(client.twoFactor.disable as ReturnType<typeof vi.fn>).toHaveBeenCalledWith({ password: "hunter2hunter2" });
        });

        await expect(screen.findByRole("button", { name: "Enable 2FA" })).resolves.toBeDefined();
    });

    it("tells an account without a password to set one first", async () => {
        expect.assertions(2);

        renderCard(TwoFactorSetupCard, accountClient({ email: "a@b.co", twoFactorEnabled: false }, ["github"]));

        await expect(screen.findByText("Set a password before turning on two-factor authentication.")).resolves.toBeDefined();
        expect(screen.queryByRole("button", { name: "Enable 2FA" })).toBeNull();
    });
});
