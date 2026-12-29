import type { FunctionReference } from "@lunora/client";
import { QueryClient } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LunoraProvider } from "../src/lunora-provider";
import { usePaginatedQuery } from "../src/use-paginated-query";
import { createMockClient, createPaginator } from "./mock-client";

const makeRef = (reference: string): FunctionReference => {
    return { __lunoraRef: reference };
};

const Harness = (): ReactElement => {
    const { results, status } = usePaginatedQuery(makeRef("items:list"), {}, { initialNumItems: 2 });

    return (
        <div>
            <span data-testid="status">{status}</span>
            <span data-testid="results">{(results as string[]).join(",")}</span>
        </div>
    );
};

const GC_TIME_MS = 30;

/**
 * Move the fake clock by `ms` inside `act`, so the timers query-core runs on — its gc timeout and
 * the `setTimeout(0)` its notifyManager delivers cache updates on — fire and React commits what
 * they caused.
 */
const advance = async (ms: number): Promise<void> => {
    await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
    });
};

/**
 * `usePaginatedQuery` / `useInfiniteQuery` write and read the TanStack cache with **no observer**
 * (`fetchQuery` + `getQueryData`), so query-core would gc a mounted page after `gcTime`. `gcTime` is
 * 30ms (not the provider's 5 minutes) to reach that window; the gc timer is a real `setTimeout`, so
 * the clock is faked and moved past it.
 */
describe("usePaginatedQuery — cache gc", () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("keeps a mounted page's rows past gcTime", async () => {
        expect.hasAssertions();

        const mock = createMockClient(createPaginator(["a", "b", "c", "d"]));
        const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: GC_TIME_MS, retry: 0 } } });
        const tree = (
            <LunoraProvider client={mock.asClient} queryClient={queryClient}>
                <Harness />
            </LunoraProvider>
        );
        const view = render(tree);

        // The first page lands; nothing else is due yet.
        await advance(0);

        expect(screen.getByTestId("results").textContent).toBe("a,b");

        // Well past gcTime, with no server frame to refresh the entry — exactly
        // the "open a feed and stay on the screen" case.
        await advance(GC_TIME_MS * 4);

        expect(queryClient.getQueryCache().getAll().length).toBeGreaterThan(0);

        // The eviction itself is invisible until something re-renders:
        // `pageResults` is derived in the render body, and the hook's cache
        // subscriber drops the `"removed"` event gc emits — so the feed keeps
        // painting the last committed rows until any unrelated render (a parent
        // update, a route change, `loadMore`) turns them into a spinner.
        view.rerender(tree);

        expect(screen.getByTestId("results").textContent).toBe("a,b");
        expect(screen.getByTestId("status").textContent).not.toBe("LoadingFirstPage");
    });

    it("releases the page from the cache once the hook unmounts", async () => {
        expect.hasAssertions();

        const mock = createMockClient(createPaginator(["a", "b", "c", "d"]));
        const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: GC_TIME_MS, retry: 0 } } });

        const view = render(
            <LunoraProvider client={mock.asClient} queryClient={queryClient}>
                <Harness />
            </LunoraProvider>,
        );

        await advance(0);

        expect(screen.getByTestId("results").textContent).toBe("a,b");
        expect(queryClient.getQueryCache().getAll().length).toBeGreaterThan(0);

        // Releasing is the detach itself, not a later gc.
        view.unmount();

        expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    });
});
