// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import Database from "better-sqlite3";
import { describe, expect, it, vi } from "vitest";

import { createBetterSqlite3Adapter } from "../src/adapters/better-sqlite3";
import { LocalMirror } from "../src/local-mirror";
import { useLocalQuery } from "../src/react";
import { createTableDiff } from "../src/table-diff";

const makeMirror = (): LocalMirror => new LocalMirror({ db: createBetterSqlite3Adapter(new Database(":memory:")) });

type Todo = { id: string; title: string };
type TodoHookResult = ReturnType<typeof renderHook<ReturnType<typeof useLocalQuery<Todo>>, unknown>>;

describe(useLocalQuery, () => {
    it("returns live query results and does not call mirror.query again on an unrelated re-render", () => {
        expect.assertions(5);

        const mirror = makeMirror();

        mirror.applyDiff(createTableDiff("todos", [{ data: { id: "1", title: "write tests" }, type: "insert" }]));

        const querySpy = vi.spyOn(mirror, "query");

        const { rerender, result } = renderHook(() => useLocalQuery<{ id: string; title: string }>(mirror, "SELECT id, title FROM todos ORDER BY id"));

        expect(result.current.data).toStrictEqual([{ id: "1", title: "write tests" }]);
        expect(result.current.error).toBeUndefined();

        const callsAfterMount = querySpy.mock.calls.length;

        expect(callsAfterMount).toBeGreaterThan(0);

        rerender();
        rerender();

        expect(querySpy).toHaveBeenCalledTimes(callsAfterMount);
        expect(result.current.data).toStrictEqual([{ id: "1", title: "write tests" }]);
    });

    it("surfaces a malformed query as an error instead of collapsing it to undefined", () => {
        expect.assertions(2);

        const mirror = makeMirror();

        const { result } = renderHook(() => useLocalQuery(mirror, "NOT VALID SQL"));

        expect(result.current.data).toBeUndefined();
        expect(result.current.error).toBeInstanceOf(Error);
    });

    it("updates data when the mirror advances to a new version", () => {
        expect.assertions(3);

        const mirror = makeMirror();

        mirror.applyDiff(createTableDiff("todos", [{ data: { id: "1", title: "first" }, type: "insert" }]));

        const { result } = renderHook(() => useLocalQuery<{ id: string; title: string }>(mirror, "SELECT id, title FROM todos ORDER BY id"));

        expect(result.current.data).toStrictEqual([{ id: "1", title: "first" }]);

        act(() => {
            mirror.applyDiff(createTableDiff("todos", [{ data: { id: "2", title: "second" }, type: "insert" }]));
        });

        expect(result.current.data).toStrictEqual([
            { id: "1", title: "first" },
            { id: "2", title: "second" },
        ]);
        expect(result.current.error).toBeUndefined();
    });

    it("re-queries after clearData bumps the version even though nothing was appended to the event log", () => {
        expect.assertions(2);

        const mirror = makeMirror();

        mirror.applyDiff(createTableDiff("todos", [{ data: { id: "1", title: "first" }, type: "insert" }]));

        const { result } = renderHook(() => useLocalQuery<{ id: string; title: string }>(mirror, "SELECT id, title FROM todos"));

        expect(result.current.data).toStrictEqual([{ id: "1", title: "first" }]);

        act(() => {
            mirror.clearData();
        });

        expect(result.current.data).toStrictEqual([]);
    });

    it("supports many (70) distinct concurrent queries on one mirror without a render loop", () => {
        expect.hasAssertions();

        const mirror = makeMirror();

        mirror.applyDiff(createTableDiff("todos", [{ data: { id: "1", title: "write tests" }, type: "insert" }]));

        const distinctQueryCount = 70;

        // Each `renderHook` call mounts its own independent React root, but
        // all 70 share the SAME mirror — the shape that triggers the old
        // LRU-capped `queryCached` bug: 64 was the cap, so query #65 evicted
        // query #1's cache entry, making #1's next `getSnapshot` return a
        // fresh (non-`Object.is`-equal) object, forcing React to re-render
        // it, re-insert, evict another, and so on without bound. A mount
        // that throws "Maximum update depth exceeded" surfaces as a thrown
        // error out of `renderHook` (wrapped in `act`), so `not.toThrow()`
        // is a real assertion here, not a formality.
        let hooks: TodoHookResult[] = [];

        expect(() => {
            // Offset well clear of the seeded id "1" so every one of the 70
            // distinct queries returns an empty result set, keeping the
            // assertions below uniform across all of them.
            hooks = Array.from({ length: distinctQueryCount }, (_unused, index) =>
                renderHook(() => useLocalQuery<Todo>(mirror, "SELECT id, title FROM todos WHERE id = ?", [String(index + 1000)])),
            );
        }).not.toThrow();

        expect(hooks).toHaveLength(distinctQueryCount);

        for (const { result } of hooks) {
            expect(result.current.error).toBeUndefined();
            expect(result.current.data).toStrictEqual([]);
        }

        // Re-render every hook with nothing changed (no mutation in
        // between) — must not perturb any other hook's snapshot and must
        // not throw. `getSnapshot` now reads `mirror.version`, a plain
        // number with no cap and no eviction, so it can't happen here.
        expect(() => {
            for (const { rerender } of hooks) {
                rerender();
            }
        }).not.toThrow();

        for (const { result } of hooks) {
            expect(result.current.error).toBeUndefined();
            expect(result.current.data).toStrictEqual([]);
        }
    });

    it("does not crash render on a bigint param (returns data or a typed error, never throws)", () => {
        expect.assertions(3);

        const mirror = makeMirror();

        mirror.applyDiff(createTableDiff("todos", [{ data: { id: "1", title: "write tests" }, type: "insert" }]));

        // Plain `JSON.stringify` throws `TypeError: Do not know how to
        // serialize a BigInt` — a naive params-key builder would throw this
        // synchronously during render (crashing the subtree) for a bigint
        // param, which is a normal bind value for 64-bit SQLite ids.
        let outcome: TodoHookResult | undefined;

        expect(() => {
            outcome = renderHook(() => useLocalQuery<Todo>(mirror, "SELECT id, title FROM todos WHERE id = ?", [123n]));
        }).not.toThrow();

        expect(outcome?.result.current.data).toStrictEqual([]);
        expect(outcome?.result.current.error).toBeUndefined();
    });
});
