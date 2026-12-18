import type { CronJobInfo } from "@lunora/client";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { StudioApp } from "../../src/app/app";
import type { PrivacyRequestsSource } from "../../src/features/privacy/privacy-requests-source";
import { createMockClient } from "../mock-client";

// A token so the app mounts past the login gate. The gate (no token → login
// page, nothing else) is covered by its own block below.
const DEV_TOKEN = "dev-token";

describe("studioApp", () => {
    afterEach(() => {
        sessionStorage.clear();
        localStorage.clear();
    });

    it("renders the header, naming the injected connection after its host", async () => {
        expect.assertions(2);

        render(<StudioApp adminToken={DEV_TOKEN} baseUrl="https://app.example" />);

        // The header + sidebar chrome render inside the router's root route, which
        // resolves its first match a tick after mount — await rather than query sync.
        await expect(screen.findByTestId("dash-app-header")).resolves.toBeDefined();
        expect(screen.getByTestId("dash-connection").textContent).toBe("app.example");
    });

    it("renders the studio shell under the provider", async () => {
        expect.assertions(1);

        render(<StudioApp adminToken={DEV_TOKEN} baseUrl="https://app.example" />);

        await expect(screen.findByTestId("lunora-studio")).resolves.toBeDefined();
    });

    it("shows the rules banner only when rulesInstalled is false", async () => {
        expect.assertions(2);

        const { unmount } = render(<StudioApp adminToken={DEV_TOKEN} baseUrl="https://app.example" />);

        await screen.findByTestId("dash-app-header");

        expect(screen.queryByTestId("dash-app-rules-banner")).toBeNull();

        unmount();
        render(<StudioApp adminToken={DEV_TOKEN} baseUrl="https://app.example" rulesInstalled={false} />);

        await expect(screen.findByTestId("dash-app-rules-banner")).resolves.toBeDefined();
    });

    it("shows where the rows come from while a --remote-data session runs, and nothing for local rows", async () => {
        expect.assertions(4);

        const { unmount } = render(<StudioApp adminToken={DEV_TOKEN} baseUrl="https://app.example" />);

        await screen.findByTestId("dash-app-header");

        expect(screen.queryByTestId("remote-data-banner")).toBeNull();

        unmount();
        render(<StudioApp adminToken={DEV_TOKEN} baseUrl="https://app.example" remoteData={{ environment: "staging", writable: false }} />);

        const banner = await screen.findByTestId("remote-data-banner");

        expect(banner.textContent).toContain("LIVE from staging, read-only");
        expect(banner.textContent).toContain("mutations are refused");
        expect(banner.dataset["writable"]).toBe("false");
    });

    it("shows no --remote-data banner over a fixed connection list, which names none as the session's", async () => {
        expect.assertions(1);

        render(
            <StudioApp
                connections={[
                    { baseUrl: "https://staging.example", name: "staging" },
                    { baseUrl: "https://prod.example", name: "production" },
                ]}
                remoteData={{ environment: "staging", writable: false }}
            />,
        );

        await screen.findByTestId("dash-app-header");

        expect(screen.queryByTestId("remote-data-banner")).toBeNull();
    });

    it("says when a --remote-data session lets mutations write the deployed environment", async () => {
        expect.assertions(2);

        render(<StudioApp adminToken={DEV_TOKEN} baseUrl="https://app.example" remoteData={{ environment: "staging", writable: true }} />);

        const banner = await screen.findByTestId("remote-data-banner");

        expect(banner.textContent).toContain("LIVE from staging, writes enabled");
        expect(banner.textContent).toContain("mutations write to staging");
    });

    it("dismisses the rules banner and remembers it across remounts", async () => {
        expect.assertions(2);

        const { unmount } = render(<StudioApp adminToken={DEV_TOKEN} baseUrl="https://app.example" rulesInstalled={false} />);

        fireEvent.click(await screen.findByTestId("dash-app-rules-banner-dismiss"));

        expect(screen.queryByTestId("dash-app-rules-banner")).toBeNull();

        unmount();
        render(<StudioApp adminToken={DEV_TOKEN} baseUrl="https://app.example" rulesInstalled={false} />);

        await screen.findByTestId("dash-app-header");

        expect(screen.queryByTestId("dash-app-rules-banner")).toBeNull();
    });
});

describe("studioApp — injected client", () => {
    it("starts over when the host injects another client, whose call log is its own", async () => {
        expect.assertions(2);

        const query = (): unknown => {
            return { columns: [], rows: [], total: 0 };
        };
        const first = createMockClient({ query }).asClient;
        const second = createMockClient({ query }).asClient;
        const { rerender } = render(<StudioApp client={first} />);
        const shell = await screen.findByTestId("lunora-studio-app");

        rerender(<StudioApp client={first} rulesInstalled />);

        expect(screen.getByTestId("lunora-studio-app")).toBe(shell);

        rerender(<StudioApp client={second} />);

        expect(screen.getByTestId("lunora-studio-app")).not.toBe(shell);
    });
});

describe("studioApp — studio prop forwarding", () => {
    afterEach(() => {
        sessionStorage.clear();
        localStorage.clear();
    });

    it("forwards scheduledCron to the Cron triggers sub-view", async () => {
        expect.assertions(2);

        const loadCronJobs = vi.fn<() => Promise<CronJobInfo[]>>(async () => []);
        // A permissive admin mock: every optional feature flag reads back as shown
        // (`coerceFeatures` defaults unknown keys to `true`), so the schedule page
        // is reachable.
        const mock = createMockClient({
            query: (): unknown => {
                return { columns: [], rows: [], total: 0 };
            },
        });

        render(<StudioApp adminToken={DEV_TOKEN} client={mock.asClient} studio={{ scheduledCron: loadCronJobs }} />);

        fireEvent.click(await screen.findByTestId("dash-tab-schedule"));
        fireEvent.click(await screen.findByTestId("schedule-view-cron", undefined, { timeout: 5000 }));

        await waitFor(() => {
            expect(loadCronJobs).toHaveBeenCalledWith();
        });

        // …and the client's default endpoint is never consulted once a host
        // supplied its own loader.
        expect(mock.getCronJobs).not.toHaveBeenCalled();
    });

    it("forwards privacyRequests to the Privacy requests page", async () => {
        expect.assertions(2);

        const listOpenPrivacyRequests = vi.fn<PrivacyRequestsSource["listOpenPrivacyRequests"]>(async () => []);
        const retryPrivacyRequest = vi.fn<PrivacyRequestsSource["retryPrivacyRequest"]>(async () => undefined);
        const mock = createMockClient({
            query: (): unknown => {
                return { columns: [], rows: [], total: 0 };
            },
        });

        render(<StudioApp adminToken={DEV_TOKEN} client={mock.asClient} studio={{ privacyRequests: { listOpenPrivacyRequests, retryPrivacyRequest } }} />);

        fireEvent.click(await screen.findByTestId("dash-tab-privacyRequests"));

        await expect(screen.findByTestId("privacy-requests-empty")).resolves.toBeDefined();
        expect(listOpenPrivacyRequests).toHaveBeenCalledWith();
    });
});

describe("studioApp — token login gate", () => {
    afterEach(() => {
        sessionStorage.clear();
        localStorage.clear();
    });

    it("renders the login gate and NOT the app when no token is present", async () => {
        expect.assertions(2);

        render(<StudioApp baseUrl="https://app.example" />);

        await expect(screen.findByTestId("lunora-studio-login")).resolves.toBeDefined();
        // The app shell (header) must not mount behind the gate.
        expect(screen.queryByTestId("dash-app-header")).toBeNull();
    });

    it("submitting a token in the login gate mounts the app", async () => {
        expect.assertions(2);

        render(<StudioApp baseUrl="https://app.example" />);

        fireEvent.change(await screen.findByTestId("lunora-studio-login-token"), { target: { value: "s3cret" } });
        fireEvent.click(screen.getByTestId("lunora-studio-login-submit"));

        await expect(screen.findByTestId("dash-app-header")).resolves.toBeDefined();
        expect(screen.queryByTestId("lunora-studio-login")).toBeNull();
    });

    it("an injected adminToken skips the gate", async () => {
        expect.assertions(2);

        render(<StudioApp adminToken={DEV_TOKEN} baseUrl="https://app.example" />);

        await expect(screen.findByTestId("dash-app-header")).resolves.toBeDefined();
        expect(screen.queryByTestId("lunora-studio-login")).toBeNull();
    });
});
