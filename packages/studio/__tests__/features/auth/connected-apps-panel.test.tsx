import { LunoraProvider } from "@lunora/react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";

import ConnectedAppsPanel from "../../../src/features/auth/connected-apps-panel";
import { DEFAULT_AUTH_CONFIG } from "../../../src/hooks/use-auth-config";
import type { MockClientHooks } from "../../mock-client";
import { createMockClient } from "../../mock-client";

const CONSENT = {
    clientId: "client_1",
    clientName: "Order Assistant",
    createdAt: 1_700_000_000_000,
    id: "con_1",
    lastTokenAt: null,
    redirectUris: ["https://assistant.example.com/callback", "https://assistant.example.com/other"],
    referenceId: "org_1",
    scopes: ["orders:read", "orders:write"],
    userEmail: "ada@example.com",
    userId: "u1",
};

const renderPanel = (mock: MockClientHooks): ReactElement => (
    <LunoraProvider client={mock.asClient}>
        <ConnectedAppsPanel />
    </LunoraProvider>
);

const mockWith = (oauthProvider: boolean): MockClientHooks => {
    const mock = createMockClient();

    mock.getAuthConfig.mockResolvedValue({ ...DEFAULT_AUTH_CONFIG, capabilities: { ...DEFAULT_AUTH_CONFIG.capabilities, oauthProvider } });
    mock.listAuthOAuthConsents.mockResolvedValue({ rows: [CONSENT], total: 1 });

    return mock;
};

describe("connectedAppsPanel", () => {
    it("says so and reads nothing when the app has no OAuth provider", async () => {
        expect.assertions(1);

        const mock = mockWith(false);

        render(renderPanel(mock));

        await screen.findByTestId("connected-apps-disabled");

        expect(mock.listAuthOAuthConsents).not.toHaveBeenCalled();
    });

    it("shows the app with the host it returns to, the person and the permissions", async () => {
        expect.assertions(2);

        render(renderPanel(mockWith(true)));

        const row = await screen.findByTestId("connected-app-con_1");

        expect(
            within(row)
                .getAllByRole("cell")
                .slice(0, 4)
                .map((cell) => cell.textContent),
        ).toStrictEqual(["Order Assistantassistant.example.com", "ada@example.com", "org_1", "orders:read orders:write"]);
        expect(screen.queryByRole("alert")).toBeNull();
    });

    it("disconnects only after the operator confirms", async () => {
        expect.assertions(2);

        const mock = mockWith(true);

        render(renderPanel(mock));

        fireEvent.click(await screen.findByTestId("connected-app-disconnect-con_1"));

        expect(mock.revokeAuthOAuthConsent).not.toHaveBeenCalled();

        fireEvent.click(await screen.findByTestId("connected-app-confirm-submit"));

        await waitFor(() => {
            expect(mock.revokeAuthOAuthConsent).toHaveBeenCalledWith({ consentId: "con_1" });
        });
    });
});
