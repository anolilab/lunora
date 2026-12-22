// @vitest-environment jsdom
import type { FunctionReference, LunoraClient, Unsubscribe } from "@lunora/client";
import { notifyManager } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, test } from "vitest";

import { LunoraProvider } from "../src/lunora-provider";
import Feed from "./paginated-identity-feed";

/**
 * A component re-rendering for a reason unrelated to its feed (local state, a parent, a context) while it holds a
 * loaded `usePaginatedQuery` feed of 4 pages x 125 rows, and hands `results` to a memoised list. While no page
 * changed, `results` keeps its identity, so the memoised list skips. A fresh `results` array on every render
 * defeats the memo and re-renders all 500 rows each time, about a hundred times the cost of the render itself.
 */

const PAGE_COUNT = 4;
const NUM_ITEMS = 125;
const ITEMS = Array.from({ length: PAGE_COUNT * NUM_ITEMS }, (_v, index) => `item_${index.toString().padStart(6, "0")}`);

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
notifyManager.setScheduler((callback) => {
    callback();
});

interface PaginationOpts {
    cursor: null | string;
    endCursor?: null | string;
    numItems: number;
}

const evaluate = ({ cursor, endCursor, numItems }: PaginationOpts): unknown => {
    const after = cursor === null ? ITEMS : ITEMS.filter((value) => value > cursor);

    if (endCursor != null) {
        return { continueCursor: endCursor, isDone: true, page: after.filter((value) => value <= endCursor), splitCursor: null };
    }

    const page = after.slice(0, numItems);
    const isDone = after.length <= numItems;

    return { continueCursor: isDone ? null : (page.at(-1) ?? null), isDone, page };
};

const client = {
    expectsPush: () => true,
    getAuthToken: () => null,
    // No socket implementation selects the HTTP `query` fallback for the page fetches; pushes still arrive through `subscribe`.
    getWebSocketImpl: () => undefined,
    isCrossTabFollower: () => false,
    onAuthTokenChange: (): Unsubscribe => () => undefined,
    onConnectionStatus: (): Unsubscribe => () => undefined,
    onIdentityChange: (): Unsubscribe => () => undefined,
    query: async (_reference: FunctionReference, args: unknown) => evaluate((args as { paginationOpts: PaginationOpts }).paginationOpts),
    subscribe: (_reference: FunctionReference, args: unknown, callback: (value: unknown) => void): Unsubscribe => {
        callback(evaluate((args as { paginationOpts: PaginationOpts }).paginationOpts));

        return () => undefined;
    },
} as unknown as LunoraClient;

const handle = { loaded: 0, loadMore: (_numberItems: number): void => undefined, rerender: (): void => undefined };

const root = createRoot(document.createElement("div"));

await act(async () => {
    root.render(
        <LunoraProvider client={client}>
            <Feed handle={handle} numItems={NUM_ITEMS} />
        </LunoraProvider>,
    );
});

// Bounded by the page count: a feed that stops advancing fails the setup loudly instead of hanging the bench run.
let passes = 0;

while (handle.loaded < ITEMS.length) {
    if (passes >= PAGE_COUNT) {
        throw new Error(`Feed stalled at ${String(handle.loaded)} of ${String(ITEMS.length)} rows.`);
    }

    passes += 1;

    // eslint-disable-next-line no-await-in-loop -- each page must land before the next loadMore reads its cursor
    await act(async () => {
        handle.loadMore(NUM_ITEMS);
    });
}

describe("usePaginatedQuery: unrelated re-render of a 500-row feed", () => {
    test("re-render with no page change", async ({ bench }) => {
        await bench("re-render with no page change", () => {
            act(() => {
                handle.rerender();
            });
        }).run();
    });
});
