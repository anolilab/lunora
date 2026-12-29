// @vitest-environment jsdom
import { notifyManager } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, test } from "vitest";

import { batched } from "../../../tools/bench-batch";
import { LunoraProvider } from "../src/lunora-provider";
import createPaginatedClient from "./paginated-client";
import Feed from "./paginated-identity-feed";

/**
 * A component re-rendering for a reason unrelated to its feed (local state, a parent, a context) while it holds a
 * loaded `usePaginatedQuery` feed of 4 pages x 125 rows, and hands `results` to a memoised list. While no page
 * changed, `results` keeps its identity, so the memoised list skips. A fresh `results` array on every render
 * defeats the memo and re-renders all 500 rows each time, dozens of times the cost of the render itself.
 */

const PAGE_COUNT = 4;
const NUM_ITEMS = 125;
const ITEMS = Array.from({ length: PAGE_COUNT * NUM_ITEMS }, (_v, index) => `item_${index.toString().padStart(6, "0")}`);

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
notifyManager.setScheduler((callback) => {
    callback();
});

const { client } = createPaginatedClient(ITEMS);

const feed: { current: { loaded: number; loadMore: (numberItems: number) => void; rerender: () => void } | null } = { current: null };

const root = createRoot(document.createElement("div"));

await act(async () => {
    root.render(
        <LunoraProvider client={client}>
            <Feed handleRef={feed} numItems={NUM_ITEMS} />
        </LunoraProvider>,
    );
});

// Bounded by the page count: a feed that stops advancing fails the setup loudly instead of hanging the bench run.
let passes = 0;

while ((feed.current?.loaded ?? 0) < ITEMS.length) {
    if (passes >= PAGE_COUNT) {
        throw new Error(`Feed stalled at ${String(feed.current?.loaded ?? 0)} of ${String(ITEMS.length)} rows.`);
    }

    passes += 1;

    // eslint-disable-next-line no-await-in-loop -- each page must land before the next loadMore reads its cursor
    await act(async () => {
        feed.current?.loadMore(NUM_ITEMS);
    });
}

describe("usePaginatedQuery: unrelated re-render of a 500-row feed", () => {
    test("re-render with no page change ×100", async ({ bench }) => {
        await bench(
            "re-render with no page change ×100",
            batched(100, () => {
                act(() => {
                    feed.current?.rerender();
                });
            }),
        ).run();
    });
});
