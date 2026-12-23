// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import useShardQueue from "../../src/hooks/use-shard-queue";

interface Page {
    entries: ReadonlyArray<string>;
    nextCursor?: string;
}

const adminQuery = vi.hoisted(() => vi.fn<(path: string, args: Record<string, unknown>, options?: unknown) => any>());

vi.mock(import("../../src/hooks/use-admin-query"), () => {
    return { useAdminQuery: adminQuery };
});
vi.mock(import("../../src/hooks/use-auto-refresh"), () => {
    return { useAutoRefresh: vi.fn<(...args: unknown[]) => void>() };
});

const answer = (data: Page | undefined, error?: string) => {
    return { data, error, poll: vi.fn<() => void>(), refetch: vi.fn<() => void>() };
};

describe("useShardQueue", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        adminQuery.mockReset();
        adminQuery.mockReturnValue(answer({ entries: ["a"], nextCursor: "c1" }));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("reads page one with empty args, then the stored cursor once one is set", () => {
        expect.assertions(3);

        const { result } = renderHook(() => useShardQueue<Page>("fn:queue", "s1"));

        expect(adminQuery).toHaveBeenLastCalledWith("fn:queue", {}, { shardKey: "s1" });

        act(() => {
            result.current.setCursor("c1");
        });

        expect(adminQuery).toHaveBeenLastCalledWith("fn:queue", { cursor: "c1" }, { shardKey: "s1" });
        expect(result.current.cursor).toBe("c1");
    });

    it("drops the cursor when the shard changes", () => {
        expect.assertions(2);

        const { rerender, result } = renderHook(({ shard }) => useShardQueue<Page>("fn:queue", shard), { initialProps: { shard: "s1" } });

        act(() => {
            result.current.setCursor("c1");
        });

        rerender({ shard: "s2" });

        expect(result.current.cursor).toBeUndefined();

        rerender({ shard: "s1" });

        expect(result.current.cursor).toBeUndefined();
    });

    it("hides the entries while the typed shard has not settled, then shows them", () => {
        expect.assertions(4);

        const { result } = renderHook(() => useShardQueue<Page>("fn:queue", "s1"));

        expect(result.current.entries).toStrictEqual(["a"]);

        act(() => {
            result.current.setShardKey("s2");
        });

        expect(result.current.entries).toBeUndefined();
        expect(result.current.nextCursor).toBeUndefined();

        act(() => {
            vi.advanceTimersByTime(400);
        });

        expect(result.current.entries).toStrictEqual(["a"]);
    });

    it("tags an action error with its shard and hides it on another", () => {
        expect.assertions(4);

        const { rerender, result } = renderHook(({ shard }) => useShardQueue<Page>("fn:queue", shard), { initialProps: { shard: "s1" } });

        act(() => {
            result.current.setActionError("boom");
        });

        expect(result.current.error).toBe("boom");

        rerender({ shard: "s2" });

        expect(result.current.error).toBeUndefined();

        rerender({ shard: "s1" });

        expect(result.current.error).toBe("boom");

        act(() => {
            result.current.setActionError(undefined);
        });

        expect(result.current.error).toBeUndefined();
    });

    it("prefers the read's error over an action error", () => {
        expect.assertions(1);

        adminQuery.mockReturnValue(answer(undefined, "read failed"));

        const { result } = renderHook(() => useShardQueue<Page>("fn:queue", "s1"));

        act(() => {
            result.current.setActionError("boom");
        });

        expect(result.current.error).toBe("read failed");
    });
});
