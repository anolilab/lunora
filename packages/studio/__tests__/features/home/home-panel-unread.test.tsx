import { LunoraProvider } from "@lunora/react";
import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { HomePanel } from "../../../src/features/home/home-panel";
import { createMockClient } from "../../mock-client";
import wrapInRouter from "../../render-with-router";

describe("homePanel", () => {
    it("shows placeholders instead of zeros when its reads fail", async () => {
        expect.assertions(5);

        const mock = createMockClient({
            query: (): unknown => {
                throw new Error("ADMIN_FORBIDDEN");
            },
        });

        render(
            wrapInRouter(
                <LunoraProvider client={mock.asClient}>
                    <HomePanel />
                </LunoraProvider>,
            ),
        );

        const health = await screen.findByTestId("home-health");

        await waitFor(() => {
            if (mock.query.mock.calls.length < 5) {
                throw new Error("reads not issued yet");
            }
        });

        expect(health.textContent).toContain("Requests—");
        expect(health.textContent).toContain("Errors—");
        expect(screen.getByTestId("home-live-connections").textContent).not.toContain("0");
        expect(screen.getByTestId("home-top-functions").textContent).toContain("No data yet");
        expect(screen.getByTestId("home-recent-activity").textContent).toContain("No data yet");
    });
});
