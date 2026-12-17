/**
 * The Kyber draw adapter's pure parts, and its HTTP routes, driven through the handler the server runs. The adapter
 * does not start its listeners or its Lunora subscription when imported, so these tests need no worker.
 */
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { describe, expect, it } from "vitest";

import { attachSockets, catchUp, diffFeed, evictIdle, flushPens, handle, ingest, prune } from "../bench/kyber-draw/adapter.mjs";

type Pt = { t?: number; x: number; y: number };
type Move = { client: string; down: boolean; op: string; points: Pt[]; seq: number };
type Penned = { dirty: boolean; down: boolean; points: (Pt & { down: boolean })[] };

const drag = (type: string, x: number, y: number, t?: number) => {
    return { data: { t, x, y }, type };
};
const started = (x: number, y: number, t?: number) => {
    return { data: { color: "red", t, width: 8, x, y }, type: "drag_started" };
};

/** A row as `cursors.feed` returns it. */
const row = (strokeAt: number, down: boolean, stroke: Pt[], seq = 1) => {
    return {
        client: "v",
        color: "red",
        down,
        seq,
        strokeAt,
        strokeId: String(strokeAt),
        stroke,
        t: null,
        width: 8,
        x: 0,
        y: 0,
    };
};

const pt = (x: number, y: number, t?: number): Pt => {
    return { t, x, y };
};

describe("ingest", () => {
    it("refuses bodies that are not a batch", () => {
        expect.hasAssertions();

        const pens = new Map<string, Penned>();

        expect(ingest(null, pens)).toBe(false);
        expect(ingest([], pens)).toBe(false);
        expect(ingest("events", pens)).toBe(false);
        expect(ingest({ events: [] }, pens)).toBe(false);
        expect(ingest({ clientId: "", events: [] }, pens)).toBe(false);
        expect(ingest({ clientId: "x".repeat(65), events: [] }, pens)).toBe(false);
        expect(ingest({ clientId: "a" }, pens)).toBe(false);
        expect(ingest({ clientId: "a", events: "drag" }, pens)).toBe(false);
        expect(pens.size).toBe(0);
    });

    it("accepts a batch, and draws its events into the visitor's pen", () => {
        expect.hasAssertions();

        const pens = new Map<string, Penned>();

        expect(ingest({ clientId: "a", events: [started(1, 2), drag("drag_moved", 3, 4)] }, pens)).toBe(true);
        expect(pens.get("a")?.points).toEqual([
            { down: true, t: undefined, x: 1, y: 2 },
            { down: true, t: undefined, x: 3, y: 4 },
        ]);
    });

    it("refuses a new visitor once the room holds 64, and still takes the ones it has", () => {
        expect.hasAssertions();

        const pens = new Map<string, Penned>();

        for (let i = 0; i < 64; i += 1) {
            ingest({ clientId: `v${String(i)}`, events: [started(0, 0)] }, pens);
        }

        expect(ingest({ clientId: "late", events: [started(5, 5)] }, pens)).toBe(true);
        expect(pens.has("late")).toBe(false);
        expect(pens.size).toBe(64);

        ingest({ clientId: "v0", events: [drag("drag_moved", 9, 9)] }, pens);

        expect(pens.get("v0")?.points.at(-1)).toMatchObject({ x: 9, y: 9 });
    });
});

describe("flushPens", () => {
    it("sends a stroke's points in moves that end at a pen-up, and keeps the rest for the next flush", async () => {
        expect.hasAssertions();

        const pens = new Map<string, Penned>();

        ingest({ clientId: "a", events: [started(1, 1), drag("drag_ended", 2, 2), started(3, 3), drag("drag_ended", 4, 4)] }, pens);

        const sent: Move[][] = [];

        await flushPens(pens, async (moves: Move[]) => {
            sent.push(moves);
        });
        await flushPens(pens, async (moves: Move[]) => {
            sent.push(moves);
        });

        expect(sent[0]?.[0]).toMatchObject({ down: false, points: [pt(1, 1), pt(2, 2)] });
        expect(sent[1]?.[0]).toMatchObject({ down: false, points: [pt(3, 3), pt(4, 4)] });
        expect(pens.get("a")?.points).toEqual([]);
    });

    it("keeps the points of a write that failed, and sends the same move again", async () => {
        expect.hasAssertions();

        const pens = new Map<string, Penned>();

        ingest({ clientId: "a", events: [started(1, 1), drag("drag_moved", 2, 2)] }, pens);

        const attempts: Move[][] = [];

        await expect(
            flushPens(pens, async (moves: Move[]) => {
                attempts.push(moves);
                throw new Error("worker down");
            }),
        ).rejects.toThrow("worker down");
        expect(pens.get("a")?.dirty).toBe(true);

        const sent: Move[][] = [];

        await flushPens(pens, async (moves: Move[]) => {
            sent.push(moves);
        });

        // The retry is the same write: same op and seq, so the server applies it once even if the first one committed.
        expect(sent[0]?.[0]).toEqual(attempts[0]?.[0]);
        expect(sent[0]?.[0]?.points).toEqual([pt(1, 1), pt(2, 2)]);
    });

    it("sends points drawn during a failed write in the next write, under a new op", async () => {
        expect.hasAssertions();

        const pens = new Map<string, Penned>();

        ingest({ clientId: "a", events: [started(1, 1), drag("drag_moved", 2, 2)] }, pens);

        const attempts: Move[][] = [];

        await expect(
            flushPens(pens, async (moves: Move[]) => {
                attempts.push(moves);
                throw new Error("worker down");
            }),
        ).rejects.toThrow("worker down");

        ingest({ clientId: "a", events: [drag("drag_moved", 3, 3)] }, pens);

        const sent: Move[][] = [];

        await flushPens(pens, async (moves: Move[]) => {
            sent.push(moves);
        });

        // The retry carries the points of the failed write unchanged, and not the ones drawn since.
        expect(sent[0]?.[0]?.points).toEqual([pt(1, 1), pt(2, 2)]);
        expect(sent[0]?.[0]?.op).toBe(attempts[0]?.[0]?.op);

        const later: Move[][] = [];

        await flushPens(pens, async (moves: Move[]) => {
            later.push(moves);
        });

        expect(later[0]?.[0]?.points).toEqual([pt(3, 3)]);
        expect(later[0]?.[0]?.op).not.toBe(sent[0]?.[0]?.op);
    });

    it("keeps points drawn while a write was in flight, after the ones it carried", async () => {
        expect.hasAssertions();

        const pens = new Map<string, Penned>();

        ingest({ clientId: "a", events: [started(1, 1)] }, pens);

        await flushPens(pens, async () => {
            ingest({ clientId: "a", events: [drag("drag_moved", 2, 2)] }, pens);
        });

        expect(pens.get("a")?.points).toEqual([{ down: true, t: undefined, x: 2, y: 2 }]);
        expect(pens.get("a")?.dirty).toBe(true);
    });
});

type Drawn = { client: string; data: Record<string, number | string>; t?: number; type: string };

const freshState = () => {
    return { progress: new Map<string, object>(), seen: new Map<string, object>() };
};

/** A feed, as `cursors.feed` returns it: the visitors' rows and the strokes finished in the last minute. */
const feedOf = (rows: object[], strokes: object[] = []) => {
    return { rows, strokes };
};

/** A finished stroke as the store holds it, with the start its cursor row carried. */
const stored = (client: string, strokeAt: number, points: Pt[], color = "red", strokeId = String(strokeAt)) => {
    return { at: strokeAt, client, color, points, strokeAt, strokeId, width: 8 };
};

/**
 * The strokes the page draws from these events. The page keeps one open stroke per visitor: `drag_started` opens one,
 * `drag_moved` extends it, and `drag_ended` closes it, and an event with no open stroke is dropped.
 */
const pageStrokes = (events: Drawn[]) => {
    const open = new Map<string, number[][]>();
    const done: number[][][] = [];

    for (const e of events) {
        const at = [Number(e.data.x), Number(e.data.y)];

        if (e.type === "drag_started") {
            open.set(e.client, [at]);
        } else if (e.type === "drag_moved") {
            open.get(e.client)?.push(at);
        } else if (e.type === "drag_ended" && open.has(e.client)) {
            const points = open.get(e.client)!;

            done.push(points);
            open.delete(e.client);
        }
    }

    return done;
};

describe("diffFeed", () => {
    it("draws a stroke that started and ended between two observations, from its first point to its last", () => {
        expect.hasAssertions();

        const state = freshState();
        const { drawn } = diffFeed(feedOf([row(5, false, [pt(1, 1), pt(2, 2), pt(3, 3)])]), state, 100);

        expect(drawn.map((d) => d.type)).toEqual(["drag_started", "drag_moved", "drag_moved", "drag_ended"]);
        expect(drawn.at(-1)?.data).toEqual({ x: 3, y: 3 });
    });

    it("draws the points of the flush that lifts the pen, and ends the stroke at the last one", () => {
        expect.hasAssertions();

        const state = freshState();

        diffFeed(feedOf([row(5, true, [pt(1, 1)])]), state, 100);

        const { drawn } = diffFeed(feedOf([row(5, false, [pt(1, 1), pt(2, 2), pt(3, 3)])]), state, 150);

        expect(drawn.map((d) => [d.type, d.data.x])).toEqual([
            ["drag_moved", 2],
            ["drag_moved", 3],
            ["drag_ended", 3],
        ]);
    });

    it("does not draw a finished stroke again on the next update", () => {
        expect.hasAssertions();

        const state = freshState();

        diffFeed(feedOf([row(5, false, [pt(1, 1), pt(2, 2)])]), state, 100);

        expect(diffFeed(feedOf([row(5, false, [pt(1, 1), pt(2, 2)], 2)]), state, 200).drawn).toEqual([]);
    });

    it("delivers two strokes that start and finish between two updates, both in full", () => {
        expect.hasAssertions();

        const state = freshState();

        diffFeed(feedOf([]), state, 100);

        const strokes = [stored("v", 5, [pt(1, 1), pt(2, 2)]), stored("v", 9, [pt(7, 7), pt(8, 8)])];
        const { drawn } = diffFeed(feedOf([row(9, false, [pt(7, 7), pt(8, 8)], 2)], strokes), state, 150);

        expect(pageStrokes(drawn)).toEqual([
            [
                [1, 1],
                [2, 2],
            ],
            [
                [7, 7],
                [8, 8],
            ],
        ]);
    });

    it("delivers the tail of a stroke that was open at the last update, and its end before the next stroke", () => {
        expect.hasAssertions();

        const state = freshState();

        diffFeed(feedOf([row(5, true, [pt(1, 1), pt(2, 2)])]), state, 100);

        const strokes = [stored("v", 5, [pt(1, 1), pt(2, 2), pt(3, 3), pt(4, 4)])];
        const { drawn } = diffFeed(feedOf([row(9, true, [pt(7, 7)], 2)], strokes), state, 150);

        expect(drawn.map((d) => [d.type, d.data.x])).toEqual([
            ["drag_moved", 3],
            ["drag_moved", 4],
            ["drag_ended", 4],
            ["drag_started", 7],
        ]);
    });

    it("does not draw a row's stroke twice when the store holds the same stroke", () => {
        expect.hasAssertions();

        const state = freshState();
        const points = [pt(1, 1), pt(2, 2)];
        const { drawn } = diffFeed(feedOf([row(5, false, points)], [stored("v", 5, points)]), state, 100);

        expect(drawn.map((d) => d.type)).toEqual(["drag_started", "drag_moved", "drag_ended"]);
    });

    it("draws two strokes of one visitor that share a clock time, each in full", () => {
        expect.hasAssertions();

        const state = freshState();
        const strokes = [stored("v", 5, [pt(1, 1), pt(2, 2)], "red", "op-a"), stored("v", 5, [pt(7, 7), pt(8, 8)], "red", "op-b")];
        const { drawn } = diffFeed(feedOf([], strokes), state, 150);

        expect(pageStrokes(drawn)).toEqual([
            [
                [1, 1],
                [2, 2],
            ],
            [
                [7, 7],
                [8, 8],
            ],
        ]);
    });

    it("reports the cursors of visitors that moved recently, and forgets a visitor that left", () => {
        expect.hasAssertions();

        const state = freshState();

        diffFeed(feedOf([row(5, false, [], 1), { ...row(0, false, [], 1), client: "b" }]), state, 100);

        expect(state.seen.size).toBe(2);

        const { cursors } = diffFeed(feedOf([row(5, false, [], 1)]), state, 100 + 20_000);

        expect(cursors).toEqual([]);
        expect(state.seen.has("b")).toBe(false);
    });
});

describe("pruning and idle pens", () => {
    it("drops the events older than a stroke lives", () => {
        expect.hasAssertions();

        const log = [
            { at: 0, id: 1 },
            { at: 50_000, id: 2 },
            { at: 100_000, id: 3 },
        ];

        prune(log, 100_000);

        expect(log.map((e) => e.id)).toEqual([2, 3]);
    });

    it("frees a pen that has nothing left to send after its idle time", () => {
        expect.hasAssertions();

        const pens = new Map<string, Penned & { at: number }>([
            ["fresh", { at: 90_000, dirty: false, down: false, points: [] }],
            ["idle", { at: 0, dirty: false, down: false, points: [] }],
            ["pending", { at: 0, dirty: false, down: false, points: [{ down: true, x: 1, y: 1 }] }],
        ]);

        evictIdle(pens, 100_000);

        expect([...pens.keys()]).toEqual(["fresh", "pending"]);
    });
});

/** Runs `fn` against a fresh server on the adapter's handler, and closes the server after it. */
const withServer = async (fn: (base: string) => Promise<void>): Promise<void> => {
    const server = createServer((req, res) => {
        void handle(req, res);
    });

    server.listen(0, "127.0.0.1");
    await once(server, "listening");

    try {
        await fn(`http://127.0.0.1:${String((server.address() as AddressInfo).port)}`);
    } finally {
        server.closeAllConnections();
        server.close();
    }
};

const post = (base: string, body: string) => fetch(`${base}/api/demo/events`, { body, headers: { "content-type": "application/json" }, method: "POST" });

describe("events route", () => {
    it("answers 204 to a batch it takes", async () => {
        expect.hasAssertions();

        await withServer(async (base) => {
            const res = await post(base, JSON.stringify({ clientId: "route-ok", events: [started(1, 1)] }));

            expect(res.status).toBe(204);
        });
    });

    it("answers 400 to a body that is not JSON, and to a batch of the wrong shape", async () => {
        expect.hasAssertions();

        await withServer(async (base) => {
            const bad = await post(base, "{not json");
            const nul = await post(base, "null");
            const shape = await post(base, JSON.stringify({ clientId: "route-shape", events: "x" }));

            expect([bad.status, nul.status, shape.status]).toEqual([400, 400, 400]);
        });
    });

    it("answers 413 to a body over 64 KiB, and does not reset the connection", async () => {
        expect.hasAssertions();

        await withServer(async (base) => {
            const padding = "x".repeat(70 * 1024);
            const res = await post(base, JSON.stringify({ clientId: "route-big", events: [], padding }));

            expect(res.status).toBe(413);
        });
    });
});

describe("socket events", () => {
    it("closes the connection that sends an oversized frame and keeps accepting others", async () => {
        expect.hasAssertions();

        const server = createServer();

        attachSockets(server);
        server.listen(0, "127.0.0.1");
        await once(server, "listening");

        try {
            const url = `ws://127.0.0.1:${String((server.address() as AddressInfo).port)}/api/demo/events`;
            const big = new WebSocket(url);
            const closed = once(big, "close");

            await once(big, "open");
            big.send("x".repeat(70 * 1024));

            const [event] = await closed;

            expect(event.code).toBe(1009);

            const next = new WebSocket(url);

            await once(next, "open");
            next.close();
        } finally {
            server.closeAllConnections();
            server.close();
        }
    });
});

describe("catch-up", () => {
    it("draws a backlog larger than one feed, each stroke once, and the feed afterwards draws nothing new", async () => {
        expect.hasAssertions();

        // Newest first, as `cursors.strokePage` pages them, 600 strokes against a 200-stroke page.
        const newestFirst = Array.from({ length: 600 }, (_, i) => stored("v", i + 1, [pt(i, 0), pt(i, 1)], "red", `op-${String(i)}`)).toReversed();
        const fetchPage = (cursor: string | undefined) => {
            const start = cursor === undefined ? 0 : Number(cursor);
            const next = start + 200;

            return Promise.resolve({
                continueCursor: next < newestFirst.length ? String(next) : null,
                isDone: next >= newestFirst.length,
                strokes: newestFirst.slice(start, next),
            });
        };
        const state = freshState();
        const drawn = await catchUp(fetchPage, state, 1000);

        expect(drawn.filter((d) => d.type === "drag_ended")).toHaveLength(600);

        // The feed then carries the newest 512 of the same strokes, all drawn already.
        expect(diffFeed(feedOf([], newestFirst.slice(0, 512)), state, 1100).drawn).toEqual([]);
    });
});
