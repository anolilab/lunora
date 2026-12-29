// @vitest-environment jsdom
import { notifyManager } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, test } from "vitest";

import { batched } from "../../../tools/bench-batch";
import { LunoraProvider } from "../src/lunora-provider";
import createPaginatedClient from "./paginated-client";
import Feed from "./paginated-feed";

/**
 * One live frame on the head page of a 20-page feed (25 rows each), from the
 * subscription callback to a committed render. Every frame re-renders the whole
 * feed, so whatever the hook derives per loaded page is paid here.
 */

const PAGE_COUNT = 20;
const NUM_ITEMS = 25;
const ITEMS = Array.from({ length: PAGE_COUNT * NUM_ITEMS }, (_v, index) => `item_${index.toString().padStart(6, "0")}`);

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
notifyManager.setScheduler((callback) => {
    callback();
});

const { client, evaluate, subs } = createPaginatedClient(ITEMS);

const feed: { current: { loaded: number; loadMore: (numberItems: number) => void } | null } = { current: null };
let commits = 0;

const countCommit = (): void => {
    commits += 1;
};
const root = createRoot(document.createElement("div"));

await act(async () => {
    root.render(
        <LunoraProvider client={client}>
            <Feed handleRef={feed} numItems={NUM_ITEMS} onCommit={countCommit} />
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

const head = subs.find((sub) => sub.opts.cursor === null)!;

// The frame being timed is a head-page push through to a committed render. Prove once that it commits, so a
// regression that stops the push from rendering fails the bench instead of timing a frame that does nothing.
const commitsBefore = commits;

act(() => {
    head.callback(evaluate(head.opts));
});

if (commits === commitsBefore) {
    throw new Error("A head-page push did not commit a Feed render, so the bench would time nothing.");
}

describe("usePaginatedQuery: one frame on a 20-page feed", () => {
    test("head-page frame ×100", async ({ bench }) => {
        await bench(
            "head-page frame ×100",
            batched(100, () => {
                act(() => {
                    head.callback(evaluate(head.opts));
                });
            }),
        ).run();
    });
});
