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
import { resetAuthConfigDiscovery, resetFlowWarnings } from "../../src/core";
import ImpersonationBanner from "../../src/svelte/ImpersonationBanner.svelte";
import OrganizationsCard from "../../src/svelte/OrganizationsCard.svelte";
import OrganizationSettingsCard from "../../src/svelte/OrganizationSettingsCard.svelte";
import TwoFactorSetupCard from "../../src/svelte/TwoFactorSetupCard.svelte";
import { accountClient, fakeNav, impersonationClient, ok, organizationClient, stubOrganizationLimit } from "../fake-client";
import CardHarness from "./CardHarness.svelte";

const renderCard = (card: Component, authClient: AuthClient, organization?: AuthUIConfig["organization"], discover = false): void => {
    render(CardHarness, { props: { authClient, card, discover, nav: fakeNav(), organization } });
};

afterEach(() => {
    resetAuthConfigDiscovery();
    resetFlowWarnings();
    vi.unstubAllGlobals();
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

describe("svelte organization cards", () => {
    it("closes the create form at the server's limit and says why", async () => {
        expect.assertions(2);

        stubOrganizationLimit(1);
        renderCard(OrganizationsCard, organizationClient(), undefined, true);

        await expect(screen.findByText("You've reached the maximum number of organizations.")).resolves.toBeDefined();
        expect(screen.queryByRole("button", { name: "Create organization" })).toBeNull();
    });

    it("keeps the typed name when the server refuses, and clears it once created", async () => {
        expect.assertions(2);

        const create = vi.fn(() => ok({ id: "org-2" })).mockResolvedValueOnce({ data: null, error: { message: "slug is taken" } });

        renderCard(OrganizationsCard, organizationClient({ create }));

        await screen.findByText("Acme");
        await fireEvent.input(screen.getByLabelText("Organization name"), { target: { value: "New Co" } });
        await fireEvent.submit(screen.getByRole("button", { name: "Create organization" }));
        await screen.findByText("slug is taken");

        expect(screen.getByLabelText<HTMLInputElement>("Organization name").value).toBe("New Co");

        await fireEvent.submit(screen.getByRole("button", { name: "Create organization" }));

        await waitFor(() => {
            if (screen.getByLabelText<HTMLInputElement>("Organization name").value !== "") {
                throw new Error("still filled in");
            }
        });

        expect(screen.getByLabelText<HTMLInputElement>("Organization name").value).toBe("");
    });

    it("leaves the slug out of the create form when showSlug is off", async () => {
        expect.assertions(1);

        renderCard(OrganizationsCard, organizationClient(), { showSlug: false });
        await screen.findByText("Acme");

        expect(screen.queryByLabelText("Slug")).toBeNull();
    });

    it("leaves the slug out of the settings card when showSlug is off", async () => {
        expect.assertions(1);

        renderCard(OrganizationSettingsCard, organizationClient(), { showSlug: false });
        await screen.findByLabelText("Organization name");

        expect(screen.queryByLabelText("Slug")).toBeNull();
    });

    it("offers leaving next to deleting, and shows why the server refused", async () => {
        expect.assertions(3);

        const client = organizationClient({ leave: vi.fn(() => Promise.resolve({ data: null, error: { message: "You are the last owner" } })) });

        renderCard(OrganizationsCard, client);
        await fireEvent.click(await screen.findByRole("button", { name: "Leave organization: Acme" }));

        await expect(screen.findByText("You are the last owner")).resolves.toBeDefined();
        expect(client.organization.leave as ReturnType<typeof vi.fn>).toHaveBeenCalledWith({ organizationId: "org-1" });
        expect(client.organization.delete as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
    });
});
