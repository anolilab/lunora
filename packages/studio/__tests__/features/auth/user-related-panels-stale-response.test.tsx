import type { AuthCapabilities, AuthSession } from "@lunora/client";
import { LunoraProvider } from "@lunora/react";
import { act, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";

import { UserAccountsPanel, UserSecurityPanel, UserSessionsPanel } from "../../../src/features/auth/user-related-panels";
import { createMockClient } from "../../mock-client";

const CAPABILITIES: AuthCapabilities = {
    accounts: true,
    apiKey: false,
    admin: true,
    inviteOnly: false,
    oauthProvider: false,
    organization: false,
    passkey: true,
    twoFactor: false,
};

const session = (id: string, userId: string): AuthSession => {
    return { createdAt: 1, expiresAt: 2, id, ipAddress: null, token: `t-${id}`, updatedAt: 1, userAgent: null, userId };
};

const noop = vi.fn<(action: () => Promise<void>) => void>();

const withClient = (mock: ReturnType<typeof createMockClient>, panel: ReactElement): ReactElement => (
    <LunoraProvider client={mock.asClient}>{panel}</LunoraProvider>
);

describe("user related panels, answers for a previous user", () => {
    it("sessions: shows the current user's rows when the previous user's answer resolves last", async () => {
        expect.assertions(3);

        const { promise: slowA, resolve: releaseA } = Promise.withResolvers<{ rows: AuthSession[]; total: number }>();
        const mock = createMockClient();

        mock.listAuthSessions.mockReturnValueOnce(slowA).mockResolvedValueOnce({ rows: [session("sb", "b")], total: 1 });

        const ui = (userId: string) => withClient(mock, <UserSessionsPanel busy={false} runAction={noop} userId={userId} version={0} />);
        const { rerender } = render(ui("a"));

        rerender(ui("b"));
        await screen.findByTestId("ud-session-sb");
        await act(async () => {
            releaseA({ rows: [session("sa", "a")], total: 1 });
            await slowA;
        });

        expect(screen.queryByTestId("ud-session-sa")).toBeNull();
        expect(screen.getByTestId("ud-session-sb")).toBeDefined();
        expect(screen.queryByTestId("ud-sessions-empty")).toBeNull();
    });

    it("sessions: does not keep showing the previous user's rows while the next user's load", async () => {
        expect.assertions(2);

        const { promise: slowB, resolve: releaseB } = Promise.withResolvers<{ rows: AuthSession[]; total: number }>();
        const mock = createMockClient();

        mock.listAuthSessions.mockResolvedValueOnce({ rows: [session("sa", "a")], total: 1 }).mockReturnValueOnce(slowB);

        const ui = (userId: string) => withClient(mock, <UserSessionsPanel busy={false} runAction={noop} userId={userId} version={0} />);
        const { rerender } = render(ui("a"));

        await screen.findByTestId("ud-session-sa");
        rerender(ui("b"));

        expect(screen.queryByTestId("ud-session-sa")).toBeNull();

        await act(async () => {
            releaseB(Promise.resolve({ rows: [session("sb", "b")], total: 1 }));
            await slowB;
        });

        expect(screen.getByTestId("ud-session-sb")).toBeDefined();
    });

    it("accounts: ignores the previous user's slow answer", async () => {
        expect.assertions(2);

        const { promise: slowA, resolve: releaseA } = Promise.withResolvers<Record<string, unknown>[]>();
        const mock = createMockClient();

        mock.listAuthAccounts.mockReturnValueOnce(slowA).mockResolvedValueOnce([{ createdAt: 1, id: "ab", providerId: "github" }]);

        const ui = (userId: string) => withClient(mock, <UserAccountsPanel busy={false} runAction={noop} userId={userId} version={0} />);
        const { rerender } = render(ui("a"));

        rerender(ui("b"));
        await screen.findByTestId("ud-account-ab");
        await act(async () => {
            releaseA([{ createdAt: 1, id: "aa", providerId: "google" }]);
            await slowA;
        });

        expect(screen.queryByTestId("ud-account-aa")).toBeNull();
        expect(screen.getByTestId("ud-account-ab")).toBeDefined();
    });

    it.each([
        ["sessions", UserSessionsPanel, "listAuthSessions", { rows: [], total: 0 }, "No active sessions."],
        ["accounts", UserAccountsPanel, "listAuthAccounts", [], "No linked accounts."],
    ] as const)("%s: shows a failed load, but not one of the previous user", async (_name, Panel, method, empty, emptyText) => {
        expect.assertions(2);

        const { promise: slowA, reject: failA } = Promise.withResolvers<never>();
        const mock = createMockClient();

        mock[method].mockReturnValueOnce(slowA).mockResolvedValueOnce(empty).mockRejectedValueOnce(new Error("load failed for c"));

        const ui = (userId: string) => withClient(mock, <Panel busy={false} runAction={noop} userId={userId} version={0} />);
        const { rerender } = render(ui("a"));

        rerender(ui("b"));
        await screen.findByText(emptyText);
        await act(async () => {
            failA(new Error("load failed for a"));
            await slowA.catch(() => {});
        });

        expect(screen.queryByRole("alert")).toBeNull();

        rerender(ui("c"));

        const alert = await screen.findByRole("alert");

        expect(alert.textContent).toContain("load failed for c");
    });

    it.each([
        ["sessions", UserSessionsPanel, "listAuthSessions"],
        ["accounts", UserAccountsPanel, "listAuthAccounts"],
    ] as const)("%s: drops the last error while the same user's list loads again", async (_name, Panel, method) => {
        expect.assertions(2);

        const mock = createMockClient();

        // eslint-disable-next-line unicorn/error-message -- an error without a message has to be dropped too
        mock[method].mockRejectedValueOnce(new Error("")).mockReturnValueOnce(new Promise<never>(() => {}));

        const ui = (version: number) => withClient(mock, <Panel busy={false} runAction={noop} userId="a" version={version} />);
        const { rerender } = render(ui(0));

        await expect(screen.findByRole("alert")).resolves.toBeDefined();

        rerender(ui(1));

        expect(screen.queryByRole("alert")).toBeNull();
    });

    it("passkeys: ignores the previous user's slow answer", async () => {
        expect.assertions(2);

        const { promise: slowA, resolve: releaseA } = Promise.withResolvers<Record<string, unknown>[]>();
        const mock = createMockClient();

        mock.listAuthPasskeys.mockReturnValueOnce(slowA).mockResolvedValueOnce([{ createdAt: 1, id: "pb", name: "b-key" }]);

        const ui = (userId: string) =>
            withClient(mock, <UserSecurityPanel busy={false} capabilities={CAPABILITIES} runAction={noop} userId={userId} version={0} />);
        const { rerender } = render(ui("a"));

        rerender(ui("b"));
        await screen.findByTestId("ud-passkey-pb");
        await act(async () => {
            releaseA([{ createdAt: 1, id: "pa", name: "a-key" }]);
            await slowA;
        });

        expect(screen.queryByTestId("ud-passkey-pa")).toBeNull();
        expect(screen.getByTestId("ud-passkey-pb")).toBeDefined();
    });
});
