/**
 * The Kyber draw adapter's pure parts, and its HTTP routes, driven through the handler the server runs. The adapter
 * does not start its listeners or its Lunora subscription when imported, so these tests need no worker.
 */
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { describe, expect, it } from "vitest";

import { attachSockets, diffRows, evictIdle, flushPens, handle, ingest, prune } from "../bench/kyber-draw/adapter.mjs";

type Pt = { t?: number; x: number; y: number };
type Move = { client: string; down: boolean; op: string; points: Pt[]; seq: number };
type Penned = { dirty: boolean; down: boolean; points: (Pt & { down: boolean })[] };

const drag = (type: string, x: number, y: number, t?: number) => {
    return { data: { t, x, y }, type };
};
const started = (x: number, y: number, t?: number) => {
    return { data: { color: "red", t, width: 8, x, y }, type: "drag_started" };
};

/** A row as `cursors.list` returns it. */
const row = (strokeAt: number, down: boolean, stroke: Pt[], seq = 1) => {
    return {
        client: "v",
        color: "red",
        down,
        seq,
        strokeAt,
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

describe("diffRows", () => {
    it("draws a stroke that started and ended between two observations, from its first point to its last", () => {
        expect.hasAssertions();

        const seen = new Map<string, object>();
        const { drawn } = diffRows([row(5, false, [pt(1, 1), pt(2, 2), pt(3, 3)])], seen, 100);

        expect(drawn.map((d) => d.type)).toEqual(["drag_started", "drag_moved", "drag_moved", "drag_ended"]);
        expect(drawn.at(-1)?.data).toEqual({ x: 3, y: 3 });
    });

    it("draws the points of the flush that lifts the pen, and ends the stroke at the last one", () => {
        expect.hasAssertions();

        const seen = new Map<string, object>();

        diffRows([row(5, true, [pt(1, 1)])], seen, 100);

        const { drawn } = diffRows([row(5, false, [pt(1, 1), pt(2, 2), pt(3, 3)])], seen, 150);

        expect(drawn.map((d) => [d.type, d.data.x])).toEqual([
            ["drag_moved", 2],
            ["drag_moved", 3],
            ["drag_ended", 3],
        ]);
    });

    it("does not draw a finished stroke again on the next update", () => {
        expect.hasAssertions();

        const seen = new Map<string, object>();

        diffRows([row(5, false, [pt(1, 1), pt(2, 2)])], seen, 100);

        expect(diffRows([row(5, false, [pt(1, 1), pt(2, 2)], 2)], seen, 200).drawn).toEqual([]);
    });

    it("closes a stroke whose end went unseen before it draws the next one", () => {
        expect.hasAssertions();

        const seen = new Map<string, object>();

        diffRows([row(5, true, [pt(1, 1), pt(2, 2)])], seen, 100);

        const { drawn } = diffRows([row(9, true, [pt(7, 7)], 3)], seen, 150);

        expect(drawn.map((d) => [d.type, d.data.x])).toEqual([
            ["drag_ended", 2],
            ["drag_started", 7],
        ]);
    });

    it("reports the cursors of visitors that moved recently, and forgets a visitor that left", () => {
        expect.hasAssertions();

        const seen = new Map<string, object>();

        diffRows([row(5, false, [], 1), { ...row(0, false, [], 1), client: "b" }], seen, 100);

        expect(seen.size).toBe(2);

        const { cursors } = diffRows([row(5, false, [], 1)], seen, 100 + 20_000);

        expect(cursors).toEqual([]);
        expect(seen.has("b")).toBe(false);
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
