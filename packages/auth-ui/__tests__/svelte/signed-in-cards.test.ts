/**
 * Svelte port: the signed-in cards that must offer a way back out, and say why a
 * form is closed. The decisions are covered in `__tests__/core`; these assert
 * that this port renders them.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import type { Component } from "svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AuthClient, AuthUIConfig } from "../../src/core";
import { resetFlowWarnings } from "../../src/core";
import ImpersonationBanner from "../../src/svelte/ImpersonationBanner.svelte";
import TwoFactorSetupCard from "../../src/svelte/TwoFactorSetupCard.svelte";
import { accountClient, fakeNav, impersonationClient } from "../fake-client";
import CardHarness from "./CardHarness.svelte";

const renderCard = (card: Component, authClient: AuthClient, organization?: AuthUIConfig["organization"]): void => {
    render(CardHarness, { props: { authClient, card, nav: fakeNav(), organization } });
};

afterEach(() => {
    resetFlowWarnings();
    vi.restoreAllMocks();
});

describe("svelte TwoFactorSetupCard", () => {
    it("offers disable, not enrolment, to a user whose session says 2FA is on", async () => {
        expect.assertions(3);

        const client = accountClient({ email: "a@b.co", twoFactorEnabled: true });

        renderCard(TwoFactorSetupCard, client);

        expect(screen.queryByLabelText("Password")).toBeNull();

        const disable = await screen.findByRole("button", { name: "Disable 2FA" });

        await fireEvent.input(screen.getByLabelText("Password"), { target: { value: "hunter2hunter2" } });
        await fireEvent.submit(disable);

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

describe("svelte ImpersonationBanner", () => {
    it("names the impersonated user and hands the session back", async () => {
        expect.assertions(2);

        const client = impersonationClient("admin-1");

        renderCard(ImpersonationBanner, client);

        await expect(screen.findByText("You are signed in as Ada.")).resolves.toBeDefined();

        const stop = screen.getByRole("button", { name: "Stop impersonating" });

        await fireEvent.click(stop);

        expect(client.admin.stopImpersonating as ReturnType<typeof vi.fn>).toHaveBeenCalledTimes(1);
    });

    it("renders nothing in a session nobody is impersonating", async () => {
        expect.assertions(1);

        const client = impersonationClient(null);

        renderCard(ImpersonationBanner, client);
        await vi.waitFor(() => {
            if ((client.getSession as ReturnType<typeof vi.fn>).mock.settledResults.length === 0) {
                throw new Error("session not read yet");
            }
        });

        await tick();

        expect(screen.queryByRole("button")).toBeNull();
    });
});
