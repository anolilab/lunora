import { LunoraProvider } from "@lunora/react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Studio } from "../../src/app/studio";
import { ADMIN_FUNCTIONS } from "../../src/lib/admin";
import { createMockClient } from "../mock-client";

const mock = createMockClient({
    query: (reference): unknown => {
        if (reference === ADMIN_FUNCTIONS.listTables) {
            return [{ name: "verification", rowCount: 1 }];
        }
        if (reference === ADMIN_FUNCTIONS.studioFeatures) {
            return { mail: true, payments: true, scheduler: true, storage: true, vectors: true, workflows: true };
        }
        return { columns: [], rows: [], total: 0 };
    },
});

const renderStudio = () =>
    render(
        <LunoraProvider client={mock.asClient}>
            <Studio />
        </LunoraProvider>,
    );

/**
 * Regression for the data browser trapping the user on the data tab. When the URL
 * carried a `?table=` (or any view param), the browser's URL-mirroring callbacks —
 * fired from a deferred reconcile microtask and the load effect — would
 * `navigate({ to: "/data" })` just after a tab click, cancelling it. The mirrors
 * are now skipped when redundant or once the route has left `/data`.
 */
describe("nav with a search param in the URL", () => {
    afterEach(() => {
        globalThis.history.pushState({}, "", "/");
    });

    it.each([
        { from: "/data", tab: "dash-tab-schema", title: "baseline: switches tabs with no search param", to: "/schema" },
        { from: "/data?table=verification", tab: "dash-tab-schema", title: "switches to a sibling tab when ?table= is set", to: "/schema" },
        // Every page is directly reachable from the grouped sidebar.
        { from: "/data?table=verification", tab: "dash-tab-logs", title: "jumps to another domain's page when ?table= is set", to: "/logs" },
        {
            from: `/data?table=verification&filters=${encodeURIComponent('[{"column":"id","operator":"eq","value":"1"}]')}`,
            tab: "dash-tab-sql",
            title: "switches tabs when ?filters= is set",
            to: "/sql",
        },
    ])("$title", async ({ from, tab, to }) => {
        expect.hasAssertions();

        globalThis.history.pushState({}, "", from);
        renderStudio();
        await waitFor(() => {
            expect(globalThis.location.pathname).toBe("/data");
        });
        fireEvent.click(await screen.findByTestId(tab));
        await waitFor(() => {
            expect(globalThis.location.pathname).toBe(to);
        });
    });
});
