import { LunoraProvider } from "@lunora/react";
import { render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";

import FlagsPanel from "../../../src/features/flags/flags-panel";
import type { FlagsResult } from "../../../src/lib/admin";
import { ADMIN_FUNCTIONS } from "../../../src/lib/admin";
import type { MockClientHooks } from "../../mock-client";
import { createMockClient } from "../../mock-client";

const renderPanel = (mock: MockClientHooks): ReactElement => (
    <LunoraProvider client={mock.asClient}>
        <FlagsPanel />
    </LunoraProvider>
);

const mockFlags = (result: FlagsResult): MockClientHooks =>
    createMockClient({
        query: (reference): unknown => {
            if (reference === ADMIN_FUNCTIONS.listFlags) {
                return result;
            }

            throw new Error(`unexpected ${reference}`);
        },
    });

const darkMode = { key: "dark-mode", reason: "STATIC", type: "boolean", value: true } as const;
const billing = { key: "internal-billing", reason: "STATIC", type: "object", value: { account: "acct_1" } } as const;

describe("flagsPanel", () => {
    it("marks a declared client key public and every other read flag server only", async () => {
        expect.assertions(2);

        render(renderPanel(mockFlags({ clientKeys: ["dark-mode"], configured: true, flags: [darkMode, billing] })));

        await screen.findByTestId("flags-row-dark-mode");

        expect(screen.getByTestId("flags-public-dark-mode")).toBeDefined();
        expect(screen.getByTestId("flags-server-only-internal-billing")).toBeDefined();
    });

    it("lists a public key that no server code reads, without a value", async () => {
        expect.assertions(2);

        render(renderPanel(mockFlags({ clientKeys: ["client-only"], configured: true, flags: [darkMode] })));

        const row = await screen.findByTestId("flags-row-client-only");

        expect(row.textContent).toContain("Not read by server code");
        expect(screen.getByTestId("flags-public-client-only")).toBeDefined();
    });

    it("shows the table rather than the empty state when the only flags are client keys", async () => {
        expect.assertions(1);

        render(renderPanel(mockFlags({ clientKeys: ["client-only"], configured: true, flags: [] })));

        await screen.findByTestId("flags-row-client-only");

        expect(screen.queryByTestId("flags-empty")).toBeNull();
    });

    it("hides the visibility column for a deployment that does not report client keys", async () => {
        expect.assertions(2);

        render(renderPanel(mockFlags({ configured: true, flags: [darkMode] })));

        await screen.findByTestId("flags-row-dark-mode");

        expect(screen.queryByTestId("flags-public-dark-mode")).toBeNull();
        expect(screen.queryByTestId("flags-server-only-dark-mode")).toBeNull();
    });
});
