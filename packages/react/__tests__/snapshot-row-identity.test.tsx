import type { FunctionReference, Preloaded } from "@lunora/client";
import { LunoraClient } from "@lunora/client";
import { act, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { memo, Suspense } from "react";
import type { Mock } from "vitest";
import { afterEach, describe, expect, it, vi } from "vitest";

import { keepClientSharing } from "../src/cache";
import { LunoraProvider } from "../src/lunora-provider";
import { usePaginatedQuery } from "../src/use-paginated-query";
import { usePreloadedQuery } from "../src/use-preloaded-query";
import useQuery from "../src/use-query";
import useSuspenseQuery from "../src/use-suspense-query";
import type { MockSocket } from "./mock-socket";
import { createMockWebSocket } from "./mock-socket";

/**
 * A live query re-sends its whole result on every change, so without sharing each push hands React a new object
 * for every row and every memoised row re-renders. The client keeps an unchanged row's previous object, matched by
 * `_id`, so only the row that changed renders again. TanStack's own sharing matches array items by position, so a
 * row inserted ahead of the others is the case only the client's sharing keeps, every later row having moved, and
 * only while the hooks hand TanStack the client's result as it is.
 */

interface Row {
    _id: string;
    text: string;
}

const FIRST: Row[] = [
    { _id: "a", text: "A" },
    { _id: "b", text: "B" },
    { _id: "c", text: "C" },
];
/** `z` is inserted ahead of the rest and `b` changes; `a` and `c` only move. */
const CHANGED: Row[] = [
    { _id: "z", text: "Z" },
    { _id: "a", text: "A" },
    { _id: "b", text: "B2" },
    { _id: "c", text: "C" },
];

const list: FunctionReference = { __lunoraRef: "rows:list" };
const paged: FunctionReference = { __lunoraRef: "rows:page" };

const renders = new Map<string, number>();

const RowView = memo(({ row }: { row: Row }): ReactElement => {
    renders.set(row._id, (renders.get(row._id) ?? 0) + 1);

    return <li>{row.text}</li>;
});

const RowList = ({ rows }: { rows: Row[] | undefined }): ReactElement => (
    <ul>
        {rows?.map((row) => (
            <RowView key={row._id} row={row} />
        ))}
    </ul>
);

const LiveList = (): ReactElement => <RowList rows={useQuery(list, {}) as Row[] | undefined} />;

/** What SSR rendered: a value the client never decoded, so its first push is not shared with it. */
const PRELOADED: Preloaded<Row[]> = { __lunoraPreloaded: true, args: {}, functionPath: "rows:list", value: FIRST };

const PreloadedList = (): ReactElement => <RowList rows={usePreloadedQuery(PRELOADED)} />;

const SuspenseList = (): ReactElement => <RowList rows={useSuspenseQuery(list, {}) as Row[]} />;

const PaginatedList = (): ReactElement => {
    const { results } = usePaginatedQuery(paged, {}, { initialNumItems: 10 });

    return <RowList rows={results as Row[]} />;
};

/**
 * Mount `view` on a real client over a mock socket, and answer its subscribe frame through the returned `push`. An
 * HTTP read answers with `snapshot`, or fails when there is none: a value that arrives as a socket frame goes through
 * the client's snapshot decode, an HTTP snapshot does not.
 */
const mount = async (view: ReactElement, snapshot?: Row[]): Promise<{ fetch: Mock<typeof globalThis.fetch>; push: (data: unknown) => void }> => {
    const sockets: MockSocket[] = [];
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
        snapshot === undefined
            ? Response.json({ error: { code: "INTERNAL", message: "unexpected HTTP read" } }, { status: 500 })
            : Response.json({ result: snapshot }),
    );
    const client = new LunoraClient({ fetch, url: "https://app.example", WebSocket: createMockWebSocket(sockets) });

    render(<LunoraProvider client={client}>{view}</LunoraProvider>);

    await waitFor(() => {
        expect(sockets).toHaveLength(1);
    });

    const socket = sockets[0] as MockSocket;

    act(() => {
        socket.open();
    });

    await waitFor(() => {
        expect(socket.sent.some((frame) => frame.type === "subscribe")).toBe(true);
    });

    const { id } = socket.sent.find((frame) => frame.type === "subscribe") ?? {};
    let cursor = 0;

    return {
        fetch,
        push: (data) => {
            cursor += 1;
            act(() => {
                socket.receive({ cursor, data, id, type: "data" });
            });
        },
    };
};

describe("live-query snapshots keep unchanged rows' identity through the React hooks", () => {
    afterEach(() => {
        renders.clear();
    });

    it.each([
        ["useQuery", <LiveList key="live" />, (rows: Row[]): unknown => rows],
        [
            "usePaginatedQuery",
            <PaginatedList key="paginated" />,
            (rows: Row[]): unknown => {
                return { continueCursor: null, isDone: true, page: rows };
            },
        ],
    ])("%s re-renders only the rows a snapshot changed", async (_hook, view, payload) => {
        expect.hasAssertions();

        const { fetch, push } = await mount(view);

        push(payload(FIRST));
        await screen.findByText("C");

        expect(Object.fromEntries(renders)).toStrictEqual({ a: 1, b: 1, c: 1 });

        // The same result again (a re-subscribe, or a write that changed nothing visible), then a real change. Every
        // frame is parsed off the wire, so nothing is shared with the previous one by reference.
        push(payload(FIRST));
        push(payload(CHANGED));
        await screen.findByText("B2");

        expect(renders.get("z")).toBe(1);
        expect(renders.get("b")).toBe(2);
        // Moved, not changed: a re-render here means the row arrived as a new object.
        expect(renders.get("a")).toBe(1);
        expect(renders.get("c")).toBe(1);
        expect(fetch).not.toHaveBeenCalled();
    });

    it("keeps the rows a first push after a preloaded value left in place", async () => {
        expect.hasAssertions();

        const { push } = await mount(<PreloadedList />);

        expect(Object.fromEntries(renders)).toStrictEqual({ a: 1, b: 1, c: 1 });

        push([FIRST[0], FIRST[1], { _id: "c", text: "C2" }]);
        await screen.findByText("C2");

        // The client had nothing to share this push with, so the positional sharing is what keeps `a` and `b`.
        expect(Object.fromEntries(renders)).toStrictEqual({ a: 1, b: 1, c: 2 });
    });

    it.each([
        ["usePreloadedQuery", <PreloadedList key="preloaded" />],
        [
            "useSuspenseQuery",
            <Suspense fallback={undefined} key="suspense">
                <SuspenseList />
            </Suspense>,
        ],
    ])("%s holds the client's rows from the first push after a seed the client did not decode", async (_hook, view) => {
        expect.hasAssertions();

        const { push } = await mount(view, FIRST);

        await screen.findByText("C");

        // The rows that moved here re-render once: the seed's objects are not the ones the client holds.
        push(CHANGED);
        await screen.findByText("B2");

        const afterFirstPush = Object.fromEntries(renders);

        push([{ _id: "y", text: "Y" }, ...CHANGED]);
        await screen.findByText("Y");

        // Every row moved again, and none of them re-rendered.
        expect(Object.fromEntries(renders)).toStrictEqual({ ...afterFirstPush, y: 1 });
    });
});

describe(keepClientSharing, () => {
    const held: Row[] = [
        { _id: "a", text: "A" },
        { _id: "b", text: "B" },
    ];

    it("keeps the held value for copies equal at every position, as an optimistic overlay or a relayed value delivers", () => {
        expect.assertions(1);

        expect(keepClientSharing(held, { page: structuredClone(held) })).toStrictEqual({ page: held });
    });

    it("keeps equal rows in place and takes a changed or moved row as it came", () => {
        expect.assertions(4);

        const changed = { _id: "b", text: "B2" };
        const { page } = keepClientSharing({ page: held }, { page: [structuredClone(held[0]), changed] }) as { page: Row[] };
        const [first, second] = page;
        const [inserted, moved] = keepClientSharing(held, [changed, held[0]]) as Row[];

        expect(first).toBe(held[0]);
        expect(second).toBe(changed);
        expect(inserted).toBe(changed);
        expect(moved).toBe(held[0]);
    });

    it("keeps a parsed `__proto__` key a field of a merged record", () => {
        expect.assertions(2);

        const merged = keepClientSharing({ page: held }, JSON.parse('{"page":[],"__proto__":{"polluted":true}}')) as Record<string, unknown>;

        expect(Object.getPrototypeOf(merged)).toBe(Object.prototype);
        expect(Object.hasOwn(merged, "__proto__")).toBe(true);
    });
});
