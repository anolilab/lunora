/**
 * Runs the room's real `cursors` functions on the in-memory harness. The clock is the system clock, moved with
 * `vi.setSystemTime`, so `ctx.now` is the time each flush is written at.
 */
import { lunoraTest } from "@lunora/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { expire, feed, flush, list, strokePage, strokes } from "../lunora/cursors";
import schema from "../lunora/schema";

const ROOM = "room-1";
const T0 = Date.UTC(2026, 0, 1);

let t: ReturnType<typeof lunoraTest>;

type Pt = { x: number; y: number };

let opCount = 0;

/** One visitor's move in a flush, written `at` ms after the start. Each call is a new write, with its own op. */
const move = (client: string, down: boolean, points: Pt[] = [], at = 0) => {
    vi.setSystemTime(T0 + at);
    opCount += 1;

    return { client, op: `op-${String(opCount)}`, seq: at + 1, x: points.at(-1)?.x ?? 0, y: points.at(-1)?.y ?? 0, down, points };
};

const pts = (n: number, from = 0): Pt[] =>
    Array.from({ length: n }, (_, i) => {
        return { x: from + i, y: from + i };
    });

describe("cursors", () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(T0);
        t = lunoraTest(schema);
    });

    afterEach(() => {
        t.close();
        vi.useRealTimers();
    });

    it("keeps an open stroke open while the pen stays down", async () => {
        expect.hasAssertions();

        await t.mutation(flush, { room: ROOM, moves: [move("a", true, pts(2), 0)] });
        await t.mutation(flush, { room: ROOM, moves: [move("a", true, pts(2, 2), 50)] });

        const [row] = await t.query(list, { room: ROOM });

        expect(row).toMatchObject({ client: "a", down: true });
        expect(row?.stroke).toHaveLength(4);
        await expect(t.query(strokes, { room: ROOM })).resolves.toEqual([]);
    });

    it("stores a stroke that starts and ends inside one flush", async () => {
        expect.hasAssertions();

        await t.mutation(flush, { room: ROOM, moves: [move("a", false, pts(3), 0)] });

        const stored = await t.query(strokes, { room: ROOM });

        expect(stored).toHaveLength(1);
        expect(stored[0]?.points).toHaveLength(3);
    });

    it("applies a write once when its reply was lost and the same write is sent again", async () => {
        expect.hasAssertions();

        // The first send committed; the caller never saw the reply and sends the same write again.
        const write = move("a", false, pts(3), 0);

        await t.mutation(flush, { room: ROOM, moves: [write] });
        await t.mutation(flush, { room: ROOM, moves: [write] });

        const stored = await t.query(strokes, { room: ROOM });

        expect(stored).toHaveLength(1);
        expect(stored[0]?.points).toHaveLength(3);
    });

    it("applies a finished stroke once when its reply was lost and the cursor expired before the retry", async () => {
        expect.hasAssertions();

        // The first send committed and its reply was lost. Another viewer expires the visitor's row before the retry arrives.
        const write = move("a", false, pts(3), 0);

        await t.mutation(flush, { room: ROOM, moves: [write] });
        vi.setSystemTime(T0 + 11_000);
        await expect(t.mutation(expire, { room: ROOM })).resolves.toBe(1);

        await t.mutation(flush, { room: ROOM, moves: [write] });

        const stored = await t.query(strokes, { room: ROOM });

        expect(stored).toHaveLength(1);
        expect(stored[0]?.points).toHaveLength(3);
    });

    it("keeps the points of the flush that lifts the pen, so the row and the store both end at the last point", async () => {
        expect.hasAssertions();

        await t.mutation(flush, { room: ROOM, moves: [move("a", true, pts(2), 0)] });
        await t.mutation(flush, { room: ROOM, moves: [move("a", false, pts(2, 2), 50)] });

        const [row] = await t.query(list, { room: ROOM });
        const [stored] = await t.query(strokes, { room: ROOM });

        expect(row).toMatchObject({ down: false });
        expect(row?.stroke.at(-1)).toEqual({ x: 3, y: 3 });
        expect(stored?.points).toEqual(pts(4));
    });

    it("gives each stroke its own strokeAt, so a subscriber can tell one stroke from the next", async () => {
        expect.hasAssertions();

        await t.mutation(flush, { room: ROOM, moves: [move("a", true, pts(2), 0)] });
        await t.mutation(flush, { room: ROOM, moves: [move("a", false, [], 50)] });
        const [first] = await t.query(list, { room: ROOM });

        await t.mutation(flush, { room: ROOM, moves: [move("a", true, pts(2, 9), 100)] });
        const [second] = await t.query(list, { room: ROOM });

        expect(first?.strokeAt).toBeGreaterThan(0);
        expect(second?.strokeAt).not.toBe(first?.strokeAt);
    });

    it("stores a full stroke once and keeps it on the row until the pen's next points start a new one", async () => {
        expect.hasAssertions();

        for (let i = 0; i < 7; i += 1) {
            // Each flush must land before the next is sent, so the row it reads is the one the last flush wrote.
            // eslint-disable-next-line no-await-in-loop -- each flush reads the row the flush before it wrote
            await t.mutation(flush, { room: ROOM, moves: [move("a", true, pts(64, i * 64), i * 10)] });
        }

        const [row] = await t.query(list, { room: ROOM });

        expect(await t.query(strokes, { room: ROOM })).toHaveLength(1);
        expect(row).toMatchObject({ down: true });
        expect(row?.stroke).toHaveLength(448);

        await t.mutation(flush, { room: ROOM, moves: [move("a", true, pts(2, 900), 100)] });

        const [next] = await t.query(list, { room: ROOM });
        const stored = await t.query(strokes, { room: ROOM });

        expect(next?.stroke).toEqual(pts(2, 900));
        expect(next?.strokeAt).not.toBe(row?.strokeAt);
        expect(stored).toHaveLength(1);
    });

    it("feeds every visitor's row and the strokes that finished in the last minute, with their start times", async () => {
        expect.hasAssertions();

        await t.mutation(flush, { room: ROOM, moves: [move("a", false, pts(3), 0)] });
        await t.mutation(flush, { room: ROOM, moves: [move("b", false, pts(3, 10), 30_000)] });

        vi.setSystemTime(T0 + 61_000);

        const result = await t.query(feed, { room: ROOM });

        expect(result.rows.map((row) => row.client)).toEqual(["a", "b"]);
        expect(result.strokes.map((stroke) => stroke.client)).toEqual(["b"]);
        expect(result.strokes[0]?.strokeAt).toBe(T0 + 30_000);
    });

    it("gives two strokes of one visitor that finish in the same mutation distinct ids, though they share a clock time", async () => {
        expect.hasAssertions();

        await t.mutation(flush, { room: ROOM, moves: [move("a", false, pts(3), 0), move("a", false, pts(3, 10), 0)] });

        const stored = await t.query(strokes, { room: ROOM });
        const { strokes: feedStrokes } = await t.query(feed, { room: ROOM });

        expect(feedStrokes).toHaveLength(2);
        expect(feedStrokes[0]?.strokeAt).toBe(feedStrokes[1]?.strokeAt);
        expect(stored).toHaveLength(2);
        expect(new Set(feedStrokes.map((stroke) => stroke.strokeId)).size).toBe(2);
    });

    it("pages through a backlog larger than the feed, so every retained stroke can be read", async () => {
        expect.hasAssertions();

        for (let i = 0; i < 600; i += 1) {
            // Each flush lands before the next is sent, so each one finishes its own stroke.
            // eslint-disable-next-line no-await-in-loop -- each flush reads the row the flush before it wrote
            await t.mutation(flush, { room: ROOM, moves: [move("a", false, pts(2, i), i)] });
        }

        const fed = await t.query(feed, { room: ROOM });
        const ids = new Set<string>();
        let cursor: string | undefined;
        let isDone = false;

        while (!isDone) {
            // eslint-disable-next-line no-await-in-loop -- each page's cursor is the one the page before returned
            const page = await t.query(strokePage, { room: ROOM, cursor });

            for (const stroke of page.strokes) {
                ids.add(stroke.strokeId);
            }

            isDone = page.isDone;
            cursor = page.continueCursor ?? undefined;
        }

        expect(fed.strokes).toHaveLength(512);
        expect(ids.size).toBe(600);
    });

    it("removes finished strokes older than the stroke lifetime and keeps the newer ones", async () => {
        expect.hasAssertions();

        await t.mutation(flush, { room: ROOM, moves: [move("a", false, pts(3), 0)] });
        await t.mutation(flush, { room: ROOM, moves: [move("b", false, pts(3, 10), 30_000)] });

        vi.setSystemTime(T0 + 61_000);
        await t.mutation(expire, { room: ROOM });

        const stored = await t.query(strokes, { room: ROOM });

        expect(stored).toHaveLength(1);
        expect(stored[0]?.client).toBe("b");
    });

    it("expires a visitor that has not flushed for the TTL, and leaves the others", async () => {
        expect.hasAssertions();

        await t.mutation(flush, { room: ROOM, moves: [move("gone", true, pts(1), 0)] });
        await t.mutation(flush, { room: ROOM, moves: [move("here", true, pts(1), 8000)] });

        vi.setSystemTime(T0 + 11_000);

        await expect(t.mutation(expire, { room: ROOM })).resolves.toBe(1);

        const rows = await t.query(list, { room: ROOM });

        expect(rows.map((row) => row.client)).toEqual(["here"]);
    });

    it("lists a visitor who arrives after 64 abandoned ones", async () => {
        expect.hasAssertions();

        const abandoned = Array.from({ length: 64 }, (_, i) => move(`0000-${String(i).padStart(2, "0")}`, false, [], 0));

        await t.mutation(flush, { room: ROOM, moves: abandoned });

        vi.setSystemTime(T0 + 20_000);
        await t.mutation(expire, { room: ROOM });
        await t.mutation(flush, { room: ROOM, moves: [move("zzzz", true, pts(1), 20_000)] });

        const rows = await t.query(list, { room: ROOM });

        expect(rows.map((row) => row.client)).toEqual(["zzzz"]);
    });
});
