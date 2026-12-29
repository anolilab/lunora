import { LunoraProvider } from "@lunora/react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ArchitectureManifest } from "../../../../../shared/architecture-manifest";
import { EDGE_KINDS } from "../../../../../shared/architecture-manifest";
import { layoutArchitecture, linkFor, parseArchitecture } from "../../../src/features/architecture/architecture-model";
import ArchitecturePanel from "../../../src/features/architecture/architecture-panel";
import { exportDiagramAsPng, PNG_EXPORT_TIMEOUT_MS } from "../../../src/features/schema/diagram-export";
import type { MockClientHooks } from "../../mock-client";
import { createMockClient } from "../../mock-client";

const MANIFEST: ArchitectureManifest = {
    edges: [
        { from: "function:chat_posts:post", kind: "call", to: "function:accounts_users:me" },
        { from: "function:chat_posts:post", kind: "write", to: "table:messages" },
        { from: "function:legacy:sync", kind: "read", to: "table:users" },
    ],
    nodes: [
        { id: "function:accounts_users:me", kind: "function", name: "accounts_users.me", module: "accounts" },
        { id: "function:chat_posts:post", kind: "function", name: "chat_posts.post", module: "chat" },
        { id: "function:legacy:sync", kind: "function", name: "legacy.sync" },
        { id: "table:messages", kind: "table", name: "messages", module: "chat" },
        { id: "table:users", kind: "table", name: "users", module: "accounts" },
        { id: "table:voting_votes", kind: "table", name: "voting_votes", module: "voting" },
    ],
    modules: [
        { name: "accounts", tables: ["users"] },
        { description: "Channels and messages", name: "chat", tables: ["messages"] },
        { installed: true, name: "voting", tables: ["voting_votes"] },
    ],
    unresolved: [{ file: "chat/posts", kind: "call", line: 9, reason: "the function reference is not a static api.* / internal.* chain" }],
    version: 1,
};

// Node clicks navigate via TanStack Router; stub `useNavigate` with a spy
// (hoisted so it exists when vi.mock's factory runs).
const { navigateSpy } = vi.hoisted(() => {
    return { navigateSpy: vi.fn<(link: unknown) => Promise<void>>(async () => {}) };
});

vi.mock(import("@tanstack/react-router"), () => ({ useNavigate: () => navigateSpy }) as never);

// The real rasteriser never runs: under jsdom it spends seconds copying computed styles before
// failing on a missing DOM API, which outlives the test timeout on a loaded CI runner.
const { toBlobSpy } = vi.hoisted(() => {
    return { toBlobSpy: vi.fn<() => Promise<Blob | null>>(async () => null) };
});

vi.mock(import("html-to-image"), async (importOriginal) => {
    return { ...(await importOriginal()), toBlob: toBlobSpy };
});

const ALL_KINDS = new Set(EDGE_KINDS);

const renderPanel = (mock: MockClientHooks, manifest?: unknown): ReactElement => (
    <LunoraProvider client={mock.asClient}>
        <ArchitecturePanel manifest={manifest} />
    </LunoraProvider>
);

describe("layoutArchitecture", () => {
    it("puts each module in its own lane and nodes outside every module in the app lane", () => {
        expect.assertions(5);

        const { edges, nodes } = layoutArchitecture(MANIFEST, { appLaneLabel: "App", componentLabel: "component", kinds: ALL_KINDS });

        expect(nodes.filter((node) => node.type === "lane").map((node) => node.id)).toStrictEqual(["lane:accounts", "lane:chat", "lane:voting", "lane:"]);
        expect(nodes.find((node) => node.id === "lane:voting")?.data.label).toBe("voting · component");
        expect(nodes.find((node) => node.id === "function:legacy:sync")?.parentId).toBe("lane:");
        expect(nodes.find((node) => node.id === "table:messages")?.parentId).toBe("lane:chat");
        expect(edges).toHaveLength(3);
    });

    it("keeps a filtered module's neighbours one edge away, and drops hidden edge kinds", () => {
        expect.assertions(2);

        const filtered = layoutArchitecture(MANIFEST, { appLaneLabel: "App", componentLabel: "component", kinds: ALL_KINDS, lane: "chat" });
        const noCalls = layoutArchitecture(MANIFEST, {
            appLaneLabel: "App",
            componentLabel: "component",
            kinds: new Set(["read", "write"] as const),
            lane: "chat",
        });

        expect(filtered.nodes.map((node) => node.id).toSorted((a, b) => a.localeCompare(b))).toStrictEqual(
            ["function:accounts_users:me", "function:chat_posts:post", "lane:accounts", "lane:chat", "table:messages"].toSorted((a, b) => a.localeCompare(b)),
        );
        expect(noCalls.nodes.some((node) => node.id === "function:accounts_users:me")).toBe(false);
    });
});

describe("parseArchitecture", () => {
    it("accepts a manifest and rejects anything without its arrays", () => {
        expect.assertions(2);

        expect(parseArchitecture(MANIFEST)).toBe(MANIFEST);
        expect(parseArchitecture({ nodes: [] })).toBeUndefined();
    });
});

describe("architecturePanel", () => {
    it("renders the catalog, a component badge and the unresolved list from the fetched manifest", async () => {
        expect.assertions(4);

        const mock = createMockClient({ fetchArchitecture: () => MANIFEST as unknown as Record<string, unknown> });

        render(renderPanel(mock));

        await expect(screen.findByTestId("architecture-catalog")).resolves.toBeDefined();
        expect(screen.getByTestId("architecture-module-chat").textContent).toContain("Channels and messages");
        expect(screen.getByTestId("architecture-unresolved").textContent).toContain("chat/posts:9");
        expect(screen.getByTestId("architecture-component-voting")).toBeDefined();
    });

    it("shows how to opt in when the app declares no module", async () => {
        expect.assertions(1);

        render(renderPanel(createMockClient({})));

        await expect(screen.findByTestId("architecture-empty")).resolves.toBeDefined();
    });

    it("drops an edge kind from the diagram when it is toggled off", async () => {
        expect.assertions(3);

        render(renderPanel(createMockClient({}), MANIFEST));

        const toggle = await screen.findByTestId("architecture-kind-call");

        expect(screen.getByTestId("architecture-edge-count").textContent).toBe("3 edges shown");

        fireEvent.click(toggle);

        expect(toggle.getAttribute("aria-pressed")).toBe("false");
        expect(screen.getByTestId("architecture-edge-count").textContent).toBe("2 edges shown");
    });
});

describe("linkFor", () => {
    it("opens a table's rows and every other kind's listing tab", () => {
        expect.assertions(5);

        expect(linkFor({ id: "service:parser", kind: "service", name: "neore-parser" })).toStrictEqual({ to: "/functions" });
        expect(linkFor({ id: "table:messages", kind: "table", name: "messages" })).toStrictEqual({ search: { table: "messages" }, to: "/data" });
        expect(linkFor({ id: "function:chat_posts:post", kind: "function", name: "chat_posts.post" })).toStrictEqual({ to: "/functions" });
        expect(linkFor({ id: "topic:posted", kind: "topic", name: "posted" })).toStrictEqual({ to: "/queues" });
        expect(linkFor({ id: "cron:nightly", kind: "cron", name: "nightly" })).toStrictEqual({ to: "/schedule" });
    });
});

describe("architecture diagram interactions", () => {
    // A test that fails before its export runs would leave its queued `toBlob` answer for the next one.
    afterEach(() => {
        toBlobSpy.mockReset();
    });

    it("navigates to a table's rows when its node is clicked", async () => {
        expect.assertions(1);

        render(renderPanel(createMockClient({}), MANIFEST));

        // Each member node is a real button, so Enter / Space work from the keyboard too.
        fireEvent.click(await screen.findByText("table · messages", { selector: "button" }));

        expect(navigateSpy).toHaveBeenCalledWith({ search: { table: "messages" }, to: "/data" });
    });

    it("offers PNG, SVG and JSON export", async () => {
        expect.assertions(1);

        render(renderPanel(createMockClient({}), MANIFEST));

        await expect(screen.findByTestId("architecture-export-trigger")).resolves.toBeDefined();
    });

    it("shows an error when an image export fails", async () => {
        expect.assertions(1);

        // Force the failure rather than relying on jsdom being unable to rasterise.
        toBlobSpy.mockRejectedValueOnce(new Error("rasteriser unavailable"));

        render(renderPanel(createMockClient({}), MANIFEST));

        fireEvent.click(await screen.findByTestId("architecture-export-trigger"));
        fireEvent.click(await screen.findByTestId("architecture-export-png"));

        const error = await screen.findByTestId("architecture-export-error");

        expect(error.textContent).toBe("Export failed: rasteriser unavailable");
    });

    it("shows an error when the JSON export throws, and clears it on the next attempt", async () => {
        expect.assertions(2);

        const original: unknown = Reflect.get(globalThis.URL, "createObjectURL");
        const createObjectURL = vi.fn<() => string>(() => {
            throw new Error("blob store full");
        });

        Reflect.set(globalThis.URL, "createObjectURL", createObjectURL);

        try {
            render(renderPanel(createMockClient({}), MANIFEST));

            fireEvent.click(await screen.findByTestId("architecture-export-trigger"));
            fireEvent.click(await screen.findByTestId("architecture-export-json"));

            const failure = await screen.findByTestId("architecture-export-error");

            expect(failure.textContent).toBe("Export failed: blob store full");

            createObjectURL.mockReturnValue("blob:ok");
            fireEvent.click(await screen.findByTestId("architecture-export-trigger"));
            fireEvent.click(await screen.findByTestId("architecture-export-json"));

            expect(screen.queryByTestId("architecture-export-error")).toBeNull();
        } finally {
            Reflect.set(globalThis.URL, "createObjectURL", original);
        }
    });

    it("shows an error when the rasteriser produces no image", async () => {
        expect.assertions(2);

        toBlobSpy.mockResolvedValueOnce(null);

        render(renderPanel(createMockClient({}), MANIFEST));

        fireEvent.click(await screen.findByTestId("architecture-export-trigger"));
        fireEvent.click(await screen.findByTestId("architecture-export-png"));

        const error = await screen.findByTestId("architecture-export-error");

        expect(error.textContent).toBe("Export failed: html-to-image produced no blob");
        // The settled rasterisation is released: the next export reaches the rasteriser instead of
        // being refused as still running.
        await expect(exportDiagramAsPng(globalThis.document.createElement("div"), [])).rejects.toThrow("html-to-image produced no blob");
    });
});

describe("png export bound", () => {
    // The export module remembers an unsettled rasterisation; settle every one a test left hanging so
    // the next test starts with no export in flight.
    const hanging: { promise: Promise<Blob | null>; resolve: (blob: Blob | null) => void }[] = [];
    const hangingToBlob = (): Promise<Blob | null> => {
        const { promise, resolve } = Promise.withResolvers<Blob | null>();

        hanging.push({ promise, resolve });

        return promise;
    };

    afterEach(async () => {
        const left = hanging.splice(0);

        for (const { resolve } of left) {
            resolve(null);
        }

        await Promise.all(left.map(({ promise }) => promise));
        vi.useRealTimers();
        vi.restoreAllMocks();
        // A reset, not a clear: a clear keeps the answers a test queued but never consumed.
        toBlobSpy.mockReset();
    });

    it("rejects an export whose rasteriser never settles once the limit passes", async () => {
        expect.assertions(1);

        vi.useFakeTimers();
        toBlobSpy.mockReturnValueOnce(hangingToBlob());

        let outcome: unknown = "pending";
        exportDiagramAsPng(globalThis.document.createElement("div"), []).catch((error: unknown) => {
            outcome = error;
        });

        await vi.advanceTimersByTimeAsync(PNG_EXPORT_TIMEOUT_MS);

        // Read the outcome instead of awaiting the export: an export that never settles must fail here, not hang.
        expect(outcome).toStrictEqual(expect.objectContaining({ message: "PNG export timed out" }));
    });

    it("leaves only the revoke timer behind when the rasteriser finishes in time", async () => {
        expect.assertions(2);

        vi.useFakeTimers();
        // jsdom answers a download-link click with a navigation timer of its own; keep it out of the count.
        vi.spyOn(globalThis.HTMLAnchorElement.prototype, "click").mockReturnValue(undefined);
        vi.spyOn(globalThis.URL, "createObjectURL").mockReturnValue("blob:fake");
        const revokeObjectURL = vi.spyOn(globalThis.URL, "revokeObjectURL").mockReturnValue(undefined);

        toBlobSpy.mockResolvedValueOnce(new Blob(["png"]));

        await exportDiagramAsPng(globalThis.document.createElement("div"), []);

        // The one timer left is the 0 ms object-URL revoke the export schedules after the download.
        expect(vi.getTimerCount()).toBe(1);

        vi.runOnlyPendingTimers();

        expect(revokeObjectURL).toHaveBeenCalledWith("blob:fake");
    });

    it("shows the timeout in the panel's export error", async () => {
        expect.assertions(1);

        toBlobSpy.mockReturnValueOnce(hangingToBlob());

        render(renderPanel(createMockClient({}), MANIFEST));

        fireEvent.click(await screen.findByTestId("architecture-export-trigger"));

        const png = await screen.findByTestId("architecture-export-png");

        // Fake only the timeout pair, so React's scheduler and the queries below keep real timers.
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        fireEvent.click(png);

        await act(async () => {
            await vi.advanceTimersByTimeAsync(PNG_EXPORT_TIMEOUT_MS);
        });

        vi.useRealTimers();

        const error = await screen.findByTestId("architecture-export-error");

        expect(error.textContent).toBe("Export failed: PNG export timed out");
    });

    it("refuses a second export while the timed-out rasterisation is still running", async () => {
        expect.assertions(3);

        vi.useFakeTimers();
        toBlobSpy.mockReturnValueOnce(hangingToBlob());

        const first = exportDiagramAsPng(globalThis.document.createElement("div"), []);
        const firstOutcome = first.catch((error: unknown) => error);

        await vi.advanceTimersByTimeAsync(PNG_EXPORT_TIMEOUT_MS);

        await expect(firstOutcome).resolves.toStrictEqual(expect.objectContaining({ message: "PNG export timed out" }));

        await expect(exportDiagramAsPng(globalThis.document.createElement("div"), [])).rejects.toThrow("A PNG export is still running");
        expect(toBlobSpy).toHaveBeenCalledTimes(1);
    });

    it("starts a new export once the late rasterisation settles, without downloading the late blob", async () => {
        expect.assertions(4);

        vi.useFakeTimers();
        vi.spyOn(globalThis.HTMLAnchorElement.prototype, "click").mockReturnValue(undefined);
        const createObjectURL = vi.spyOn(globalThis.URL, "createObjectURL").mockReturnValue("blob:fake");

        let resolveLate: (blob: Blob | null) => void = () => {};
        const late = new Promise<Blob | null>((resolve) => {
            resolveLate = resolve;
        });

        toBlobSpy.mockReturnValueOnce(late);

        const first = exportDiagramAsPng(globalThis.document.createElement("div"), []);
        const firstOutcome = first.catch((error: unknown) => error);

        await vi.advanceTimersByTimeAsync(PNG_EXPORT_TIMEOUT_MS);

        await expect(firstOutcome).resolves.toStrictEqual(expect.objectContaining({ message: "PNG export timed out" }));

        await expect(exportDiagramAsPng(globalThis.document.createElement("div"), [])).rejects.toThrow("A PNG export is still running");

        resolveLate(new Blob(["late"]));
        await late;

        expect(createObjectURL).not.toHaveBeenCalled();

        toBlobSpy.mockResolvedValueOnce(new Blob(["png"]));

        await exportDiagramAsPng(globalThis.document.createElement("div"), []);

        expect(createObjectURL).toHaveBeenCalledTimes(1);
    });

    it("keeps refusing while an upstream html-to-image hang never settles the rasterisation", async () => {
        expect.assertions(3);

        vi.useFakeTimers();
        toBlobSpy.mockReturnValueOnce(hangingToBlob());

        const first = exportDiagramAsPng(globalThis.document.createElement("div"), []);
        const firstOutcome = first.catch((error: unknown) => error);

        await vi.advanceTimersByTimeAsync(PNG_EXPORT_TIMEOUT_MS);

        await expect(firstOutcome).resolves.toStrictEqual(expect.objectContaining({ message: "PNG export timed out" }));

        await expect(exportDiagramAsPng(globalThis.document.createElement("div"), [])).rejects.toThrow("A PNG export is still running");

        await vi.advanceTimersByTimeAsync(PNG_EXPORT_TIMEOUT_MS * 10);

        await expect(exportDiagramAsPng(globalThis.document.createElement("div"), [])).rejects.toThrow("A PNG export is still running");
    });
});
