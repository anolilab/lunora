import { LunoraProvider } from "@lunora/react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { KvBrowser } from "../../../src/features/kv/kv-browser";
import type { MockClientHooks } from "../../mock-client";
import { createMockClient } from "../../mock-client";

// A fresh seed per test so put/delete mutations don't leak across cases.
const makeSeed = (): Record<string, Record<string, { expiration?: number; metadata?: unknown; value: string }>> => {
    return {
        CACHE: {
            "session:abc": { metadata: { region: "us" }, value: '{"user":1}' },
            "session:def": { expiration: 4_102_444_800, value: "plain" },
        },
    };
};

const renderBrowser = (mock: MockClientHooks): ReactElement => (
    <LunoraProvider client={mock.asClient}>
        <KvBrowser />
    </LunoraProvider>
);

const isDisabled = (testId: string): boolean => screen.getByTestId<HTMLButtonElement>(testId).disabled;

describe("kvBrowser", () => {
    let mock: MockClientHooks;

    beforeEach(() => {
        mock = createMockClient({ kvNamespaces: [{ binding: "CACHE" }], kvSeed: makeSeed() });
    });

    afterEach(() => {
        Reflect.deleteProperty(document, "scrollingElement");
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it("auto-selects the first namespace and lists its keys", async () => {
        expect.assertions(1);

        render(renderBrowser(mock));

        await screen.findByTestId("kv-key-row-session:abc");

        expect(screen.getByTestId("kv-key-row-session:def")).toBeDefined();
    });

    it("creates a key through the new-key form and reloads the list", async () => {
        expect.assertions(1);

        render(renderBrowser(mock));

        fireEvent.click(await screen.findByTestId("kv-new-key-btn"));

        fireEvent.change(screen.getByTestId("kv-create-name"), { target: { value: "flag:beta" } });
        fireEvent.change(screen.getByTestId("kv-create-value"), { target: { value: "on" } });
        fireEvent.change(screen.getByTestId("kv-create-ttl"), { target: { value: "3600" } });
        fireEvent.click(screen.getByTestId("kv-create-submit"));

        // The reloaded list surfaces the freshly-created key.
        await screen.findByTestId("kv-key-row-flag:beta");

        expect(mock.putKvValue).toHaveBeenCalledWith(expect.objectContaining({ expirationTtl: 3600, key: "flag:beta", namespace: "CACHE", value: "on" }));
    });

    it("saves an edited TTL as expirationTtl", async () => {
        expect.assertions(2);

        render(renderBrowser(mock));

        fireEvent.click(await screen.findByTestId("kv-key-row-session:abc"));

        // The value textarea only mounts once the value has loaded.
        const editor = await screen.findByTestId<HTMLTextAreaElement>("kv-value-editor");

        expect(editor.value).toBe('{"user":1}');

        fireEvent.change(screen.getByTestId("kv-ttl-input"), { target: { value: "120" } });
        fireEvent.click(screen.getByTestId("kv-save-btn"));

        expect(mock.putKvValue).toHaveBeenCalledWith(
            expect.objectContaining({ expiration: undefined, expirationTtl: 120, key: "session:abc", namespace: "CACHE" }),
        );
    });

    it("preserves the existing absolute expiration when no fresh TTL is entered", async () => {
        expect.assertions(1);

        render(renderBrowser(mock));

        fireEvent.click(await screen.findByTestId("kv-key-row-session:def"));
        await screen.findByTestId("kv-value-editor");

        fireEvent.click(screen.getByTestId("kv-save-btn"));

        expect(mock.putKvValue).toHaveBeenCalledWith(
            expect.objectContaining({ expiration: 4_102_444_800, expirationTtl: undefined, key: "session:def", namespace: "CACHE" }),
        );
    });

    it("keeps a TTL it just saved when the key is reopened and saved again", async () => {
        expect.assertions(3);

        render(renderBrowser(mock));

        const row = await screen.findByTestId("kv-key-row-session:abc");

        fireEvent.click(row);
        await screen.findByTestId("kv-value-editor");

        const savedAt = Math.floor(Date.now() / 1000);

        fireEvent.change(screen.getByTestId("kv-ttl-input"), { target: { value: "86400" } });
        fireEvent.click(screen.getByTestId("kv-save-btn"));

        // The list shows the new expiration, so the next edit starts from it.
        await waitFor(() => {
            if (row.textContent?.includes("—")) {
                throw new Error("expiration not listed yet");
            }
        });

        fireEvent.keyDown(screen.getByTestId("kv-editor-sheet"), { key: "Escape" });
        await waitFor(() => {
            if (screen.queryByTestId("kv-value-editor") !== null) {
                throw new Error("editor still open");
            }
        });

        fireEvent.click(screen.getByTestId("kv-key-row-session:abc"));
        fireEvent.change(await screen.findByTestId("kv-value-editor"), { target: { value: "edited" } });
        fireEvent.click(screen.getByTestId("kv-save-btn"));

        const second = mock.putKvValue.mock.calls[1]?.[0] as { expiration?: number; value: string };

        expect(second.value).toBe("edited");
        expect(second.expiration).toBeGreaterThanOrEqual(savedAt + 86_400);
        expect(second.expiration).toBeLessThan(savedAt + 86_400 + 60);
    });

    it("pretty-prints a JSON value with the Format button", async () => {
        expect.assertions(1);

        render(renderBrowser(mock));

        fireEvent.click(await screen.findByTestId("kv-key-row-session:abc"));

        const editor = await screen.findByTestId<HTMLTextAreaElement>("kv-value-editor");

        fireEvent.click(await screen.findByTestId("kv-format-btn"));

        expect(editor.value).toBe('{\n  "user": 1\n}');
    });

    it("pretty-prints metadata JSON with its Format button", async () => {
        expect.assertions(1);

        render(renderBrowser(mock));

        fireEvent.click(await screen.findByTestId("kv-key-row-session:abc"));

        const meta = await screen.findByTestId<HTMLTextAreaElement>("kv-metadata-editor");

        fireEvent.change(meta, { target: { value: '{"a":1}' } });
        fireEvent.click(screen.getByTestId("kv-metadata-editor-format"));

        expect(meta.value).toBe('{\n  "a": 1\n}');
    });

    it("blocks saving when metadata is not valid JSON", async () => {
        expect.assertions(1);

        render(renderBrowser(mock));

        fireEvent.click(await screen.findByTestId("kv-key-row-session:abc"));

        fireEvent.change(await screen.findByTestId("kv-metadata-editor"), { target: { value: "{not json" } });

        expect(isDisabled("kv-save-btn")).toBe(true);
    });

    it("bulk-deletes every selected key", async () => {
        expect.assertions(2);

        render(renderBrowser(mock));

        fireEvent.click(await screen.findByTestId("kv-select-all"));
        fireEvent.click(screen.getByTestId("kv-bulk-delete-btn"));

        expect(mock.deleteKvKey).toHaveBeenCalledTimes(2);
        expect(mock.deleteKvKey).toHaveBeenCalledWith(expect.objectContaining({ key: "session:abc", namespace: "CACHE" }));
    });

    it("surfaces an error and keeps failed keys when a bulk delete partially fails", async () => {
        expect.assertions(2);

        // First delete (session:abc, sorted first) rejects; session:def still deletes.
        mock.deleteKvKey.mockRejectedValueOnce(new Error("nope"));

        render(renderBrowser(mock));

        fireEvent.click(await screen.findByTestId("kv-select-all"));
        fireEvent.click(screen.getByTestId("kv-bulk-delete-btn"));

        await screen.findByTestId("kv-bulk-error");

        // The failed key's row survives; the successful one is pruned.
        expect(screen.getByTestId("kv-key-row-session:abc")).toBeDefined();
        expect(screen.queryByTestId("kv-key-row-session:def")).toBeNull();
    });

    it("blocks saving when the TTL is below Cloudflare's 60-second minimum", async () => {
        expect.assertions(1);

        render(renderBrowser(mock));

        fireEvent.click(await screen.findByTestId("kv-key-row-session:abc"));
        fireEvent.change(await screen.findByTestId("kv-ttl-input"), { target: { value: "30" } });

        expect(isDisabled("kv-save-btn")).toBe(true);
    });

    it("opens the value editor in a side sheet when a key row is clicked", async () => {
        expect.assertions(1);

        render(renderBrowser(mock));

        fireEvent.click(await screen.findByTestId("kv-key-row-session:abc"));

        // The editor renders inside the side sheet.
        await expect(screen.findByTestId("kv-editor-sheet")).resolves.toBeDefined();
    });

    it("opens the create form in a side sheet from the New key button", async () => {
        expect.assertions(1);

        render(renderBrowser(mock));

        fireEvent.click(await screen.findByTestId("kv-new-key-btn"));

        await expect(screen.findByTestId("kv-create-sheet")).resolves.toBeDefined();
    });

    it("re-lists rather than blanking the table when Filter is clicked with an unchanged prefix", async () => {
        expect.assertions(2);

        render(renderBrowser(mock));

        await screen.findByTestId("kv-key-row-session:abc");

        // The very first click applies the prefix the list already ran with. The
        // applied prefix is unchanged, so nothing re-keys the load — but the click
        // still clears the rendered page, and the list must come back.
        fireEvent.click(screen.getByTestId("kv-filter-btn"));

        await expect(screen.findByTestId("kv-key-row-session:abc")).resolves.toBeDefined();
        expect(screen.getByTestId("kv-key-table")).toBeDefined();
    });

    it("drops a Load more that resolves after the list was reloaded", async () => {
        expect.hasAssertions();

        let resolveStale: (value: { cursor?: string; keys: { name: string }[]; listComplete: boolean }) => void = () => {};

        const firstPage = { cursor: "c1", keys: [{ name: "fresh:1" }], listComplete: false };

        // Initial page, then a Load more that stays pending, then the reload's first page.
        mock.listKvKeys
            .mockResolvedValueOnce(firstPage)
            .mockReturnValueOnce(
                new Promise((resolve) => {
                    resolveStale = resolve;
                }),
            )
            .mockResolvedValueOnce(firstPage);

        render(renderBrowser(mock));

        fireEvent.click(await screen.findByTestId("kv-load-more"));

        // A create reloads the first page while the Load more is still in flight.
        fireEvent.click(screen.getByTestId("kv-new-key-btn"));
        fireEvent.change(screen.getByTestId("kv-create-name"), { target: { value: "flag:beta" } });
        fireEvent.change(screen.getByTestId("kv-create-value"), { target: { value: "on" } });
        fireEvent.click(screen.getByTestId("kv-create-submit"));
        await waitFor(() => {
            expect(mock.listKvKeys.mock.calls.filter(([options]) => (options as { cursor?: string }).cursor === undefined)).toHaveLength(2);
        });
        await screen.findByTestId("kv-key-row-fresh:1");

        await act(async () => {
            resolveStale({ keys: [{ name: "stale:page-2" }], listComplete: true });
        });

        expect(screen.queryByTestId("kv-key-row-stale:page-2")).toBeNull();
        expect(screen.getAllByTestId(/^kv-key-row-/u)).toHaveLength(1);
    });

    it("shows an empty state when no namespaces are configured", async () => {
        expect.assertions(1);

        render(renderBrowser(createMockClient({ kvNamespaces: [] })));

        await expect(screen.findByTestId("kv-empty")).resolves.toBeDefined();
    });

    it("scrolls a Tab from the last mounted key on to the next key rather than out of the table", async () => {
        // Focusing a row only moves the window on the next scroll event; a Tab pressed first found no next
        // checkbox, and focus left the table.
        expect.assertions(2);

        const seed: Record<string, { value: string }> = {};

        for (let index = 0; index < 200; index += 1) {
            seed[`key:${String(index).padStart(4, "0")}`] = { value: "v" };
        }

        render(renderBrowser(createMockClient({ kvNamespaces: [{ binding: "CACHE" }], kvSeed: { CACHE: seed } })));

        await screen.findByTestId("kv-key-row-key:0000");

        const rows = screen.getAllByTestId(/^kv-key-row-/u);
        const lastName = rows.at(-1)?.dataset["key"] as string;

        // Inside the window the browser's own Tab order already has the next checkbox.
        expect(fireEvent.keyDown(screen.getByTestId("kv-select-key:0000"), { key: "Tab" })).toBe(true);
        expect(fireEvent.keyDown(screen.getByTestId(`kv-select-${lastName}`), { key: "Tab" })).toBe(false);
    });

    it("mounts only a window of a long key list, while select-all still covers every key", async () => {
        expect.assertions(3);

        const seed: Record<string, { value: string }> = {};

        for (let index = 0; index < 2000; index += 1) {
            seed[`key:${String(index).padStart(4, "0")}`] = { value: "v" };
        }

        render(renderBrowser(createMockClient({ kvNamespaces: [{ binding: "CACHE" }], kvSeed: { CACHE: seed } })));

        await screen.findByTestId("kv-key-row-key:0000");

        expect(screen.getAllByTestId(/^kv-key-row-/u).length).toBeLessThan(100);
        expect(screen.queryByTestId("kv-key-row-key:1999")).toBeNull();

        fireEvent.click(screen.getByTestId("kv-select-all"));

        expect(screen.getByTestId("kv-bulk-delete-btn").textContent).toBe("Delete 2000");
    });

    it("re-reads the window when content above the key table resizes without a scroll", async () => {
        // The table's offset is read from layout; a resize above it moves the table with no scroll event.
        expect.assertions(2);

        const callbacks: (() => void)[] = [];

        vi.stubGlobal(
            "ResizeObserver",
            // eslint-disable-next-line prefer-arrow-callback -- the stub is called with `new`, which an arrow function cannot be
            vi.fn(function ResizeObserverStub(callback: () => void) {
                callbacks.push(callback);

                return { disconnect: vi.fn<() => void>(), observe: vi.fn<(target: Element) => void>(), unobserve: vi.fn<(target: Element) => void>() };
            }),
        );

        // jsdom has no scrolling element, so the table would never observe an offset at all.
        Object.defineProperty(document, "scrollingElement", { configurable: true, value: document.documentElement });

        const seed: Record<string, { value: string }> = {};

        for (let index = 0; index < 2000; index += 1) {
            seed[`key:${String(index).padStart(4, "0")}`] = { value: "v" };
        }

        render(renderBrowser(createMockClient({ kvNamespaces: [{ binding: "CACHE" }], kvSeed: { CACHE: seed } })));

        await screen.findByTestId("kv-key-row-key:0000");

        expect(screen.queryByTestId("kv-key-row-key:0500")).toBeNull();

        // The body now sits 500 rows above the viewport top, as if the content above it had shrunk.
        vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
            top: -500 * 33,
        } as DOMRect);
        act(() => {
            for (const callback of callbacks) {
                callback();
            }
        });

        await expect(screen.findByTestId("kv-key-row-key:0500")).resolves.toBeDefined();
    });

    it("re-reads the window when a banner mounts above the key table after it was set up", async () => {
        // A banner mounted later is not among the siblings resize-observed at setup, so only the
        // child-list change can tell the table that its body moved.
        expect.assertions(2);

        vi.stubGlobal(
            "ResizeObserver",
            // eslint-disable-next-line prefer-arrow-callback -- the stub is called with `new`, which an arrow function cannot be
            vi.fn(function ResizeObserverStub() {
                return { disconnect: vi.fn<() => void>(), observe: vi.fn<(target: Element) => void>(), unobserve: vi.fn<(target: Element) => void>() };
            }),
        );

        // jsdom has no scrolling element, so the table would never observe an offset at all.
        Object.defineProperty(document, "scrollingElement", { configurable: true, value: document.documentElement });

        const seed: Record<string, { value: string }> = {};

        for (let index = 0; index < 2000; index += 1) {
            seed[`key:${String(index).padStart(4, "0")}`] = { value: "v" };
        }

        render(renderBrowser(createMockClient({ kvNamespaces: [{ binding: "CACHE" }], kvSeed: { CACHE: seed } })));

        await screen.findByTestId("kv-key-row-key:0000");

        expect(screen.queryByTestId("kv-key-row-key:0500")).toBeNull();

        vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
            top: -500 * 33,
        } as DOMRect);

        const banner = document.createElement("p");

        act(() => {
            document.body.prepend(banner);
        });

        await expect(screen.findByTestId("kv-key-row-key:0500")).resolves.toBeDefined();

        banner.remove();
    });
});
