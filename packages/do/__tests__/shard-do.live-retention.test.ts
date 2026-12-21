import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ShardDOState } from "../src/shard-do";
import type { Block } from "./_helpers/live-retention";
import {
    connect,
    eventsOf,
    GatedRetainingShard,
    makeShard,
    publish,
    publishAll,
    readUntil,
    RetainingShard,
    setUpRetention,
    sqlDatabase,
    statusOf,
    subscribe,
    T0,
    tearDownRetention,
    textOf,
    textsOf,
} from "./_helpers/live-retention";
import { LIVE_ENV } from "./_helpers/live-signing";

/**
 * Retained live topics over the shard DO: a subscriber that joins late, or reconnects with the position of the last message
 * it saw, is caught up in order from the shard's own SQLite and then continues live: a message published during the subscribe is
 * replayed or delivered live, never both.
 *
 * The worker's `onSubscribe` is not in this file's path: the shard has no authorizer, and a subscribe it denied never reaches
 * it. That half is pinned in `@lunora/server`'s `live-stream.test.ts`; here the shard-side half is that a message kept for one
 * stream is never replayed to another. The sibling files cover what ends a subscription (`-revoke`) and what a module-less
 * shard or a WebSocket does with a retention (`-grant`).
 */

describe("retained live topics", () => {
    beforeEach(setUpRetention);

    afterEach(tearDownRetention);

    it("replays the retained window in order to a subscriber that joins late, then closes the replay", async () => {
        expect.assertions(3);

        const shard = makeShard(RetainingShard);

        await publishAll(shard, ["a", "b", "c"]);

        const { connectionId, reader } = await connect(shard);

        await subscribe(shard, connectionId);

        const blocks = await reader.take(4);

        expect(blocks.map((block) => block.event)).toStrictEqual(["live", "live", "live", "synced"]);
        expect(textsOf(blocks.slice(0, 3))).toStrictEqual(["a", "b", "c"]);
        // The replay ends at the topic's newest position, which is the cursor the client resumes from.
        expect(blocks[3]?.data).toStrictEqual({ latest: blocks[2]?.data.seq, topic: "feed" });
    });

    it("gives a reconnecting subscriber only what it missed", async () => {
        expect.assertions(2);

        const shard = makeShard(RetainingShard);
        const [first] = await publishAll(shard, ["a", "b", "c"]);
        const { connectionId, reader } = await connect(shard);

        await subscribe(shard, connectionId, { since: first });

        const blocks = await reader.take(3);

        expect(blocks.map((block) => block.event)).toStrictEqual(["live", "live", "synced"]);
        expect(textsOf(blocks.slice(0, 2))).toStrictEqual(["b", "c"]);
    });

    it("carries each retained message's position on its live frame and none on a topic that keeps nothing", async () => {
        expect.assertions(2);

        const shard = makeShard(RetainingShard);
        const { connectionId, reader } = await connect(shard);

        await subscribe(shard, connectionId);
        await subscribe(shard, connectionId, { subscriptionId: "sub-2", topic: "plain" });
        await reader.next();
        await publish(shard, "kept");
        await publish(shard, "dropped", "plain");

        const [kept, plain] = await reader.take(2);

        expect(kept?.data.seq).toBeTypeOf("number");
        expect(plain?.data).toStrictEqual({ data: { text: "dropped" }, topic: "plain" });
    });

    it("sends a quiet topic's subscriber its position, so a later reconnect can tell it missed messages", async () => {
        expect.assertions(1);

        const shard = makeShard(RetainingShard);
        const { connectionId, reader } = await connect(shard);

        await subscribe(shard, connectionId);

        const block = await reader.next();

        expect(block.data).toStrictEqual({ latest: 0, topic: "feed" });
    });

    it("tells a cursor older than the retained window it missed messages, and replays none of them", async () => {
        expect.assertions(2);

        const shard = makeShard(RetainingShard);
        const positions = await publishAll(shard, ["a", "b", "c", "d", "e"]);
        const { connectionId, reader } = await connect(shard);

        await subscribe(shard, connectionId, { since: positions[0] });

        // Three are kept (c, d, e); the cursor holds `a`, so `b` is gone. One gap, no partial replay.
        const block = await reader.next();

        expect(block).toStrictEqual({ data: { latest: positions[4], topic: "feed" }, event: "gap" });

        await publish(shard, "f");

        // The connection carries on live from the gap.
        expect(textOf(await reader.next())).toBe("f");
    });

    it("tells a cursor newer than anything published it missed messages", async () => {
        expect.assertions(1);

        const shard = makeShard(RetainingShard);

        await publishAll(shard, ["a"]);

        const { connectionId, reader } = await connect(shard);

        await subscribe(shard, connectionId, { since: T0 + 5000 });

        const block = await reader.next();

        expect(block.event).toBe("gap");
    });

    it("stops replaying a message once it is past maxAgeMs, with no publish to prune it", async () => {
        expect.assertions(2);

        const shard = makeShard(RetainingShard);

        shard.retention = { maxAgeMs: 10 * 60_000, maxMessages: 10 };
        await publishAll(shard, ["old"]);
        vi.setSystemTime(Date.now() + 6 * 60_000);
        await publishAll(shard, ["new"]);
        vi.setSystemTime(Date.now() + 6 * 60_000);

        const { connectionId, reader } = await connect(shard);

        await subscribe(shard, connectionId);

        const blocks = await reader.take(2);

        expect(blocks.map((block) => block.event)).toStrictEqual(["live", "synced"]);
        expect(textOf(blocks[0] as Block)).toBe("new");
    });

    it("keeps no more than maxMessages however many are published", async () => {
        expect.assertions(1);

        const shard = makeShard(RetainingShard);

        await publishAll(shard, ["1", "2", "3", "4", "5", "6", "7", "8"]);

        const rows = sqlDatabase().sql.exec(`SELECT count(*) AS n FROM __live_topic_log`).toArray()[0] as { n: number };

        expect(rows.n).toBe(3);
    });

    describe("the replay-to-live seam", () => {
        // A subscribe is one synchronous step from the worker's verdict to the grant, so the only request that can wait on the
        // stream's module is a publish. The test holds the publish's load and releases it at the tightest point: the moment the
        // subscribe has read the replay, before it registers. The publish's continuation can only run once the subscribe yields,
        // so with no `await` between the read and the registration it lands after the grant and is delivered live. An `await`
        // there would let it append and broadcast to a subscriber that is not registered yet, and `m2` would be lost.
        // A publish that lands before the subscribe is replayed, not delivered live.
        it.each([
            [
                "the publish's load finishes inside the subscribe, after its replay was read",
                async (shard: GatedRetainingShard, connectionId: string, publishing: Promise<Response>): Promise<void> => {
                    const log = (shard as unknown as { liveTopicLog: { read: (...args: unknown[]) => unknown } }).liveTopicLog;
                    const read = log.read.bind(log);

                    log.read = (...args) => {
                        const replay = read(...args);

                        shard.gates[0]?.();

                        return replay;
                    };

                    await Promise.all([subscribe(shard, connectionId), publishing]);
                },
            ],
            [
                "the publish lands before the subscribe",
                async (shard: GatedRetainingShard, connectionId: string, publishing: Promise<Response>): Promise<void> => {
                    shard.gates[0]?.();
                    await publishing;
                    await subscribe(shard, connectionId);
                },
            ],
        ])("delivers a message that lands beside the subscribe exactly once (%s)", async (_label, interleave) => {
            expect.assertions(2);

            const shard = makeShard(GatedRetainingShard);

            // Setup runs ungated; the gate closes for the publish under test.
            shard.openAll = true;
            await publishAll(shard, ["m1"]);
            shard.openAll = false;

            const { connectionId, reader } = await connect(shard);

            vi.setSystemTime(Date.now() + 1);

            const publishing = publish(shard, "m2");

            await shard.reached(1);

            await interleave(shard, connectionId, publishing);

            // A marker behind them proves the stream has drained, so nothing late (a duplicate) is still to arrive.
            vi.setSystemTime(Date.now() + 1);
            shard.openAll = true;
            await publish(shard, "marker");

            const seen = await readUntil(reader, "marker");
            const live = seen.filter((block) => block.event === "live");

            expect(textsOf(live)).toStrictEqual(["m1", "m2"]);
            expect(live.map((block) => block.data.seq)).toStrictEqual(
                [...new Set(live.map((block) => block.data.seq))].toSorted((a, b) => (a ?? 0) - (b ?? 0)),
            );
        });
    });

    it("answers a subscribe 404, not 200, when the replay could not be queued and the connection ended", async () => {
        expect.assertions(2);

        const shard = makeShard(RetainingShard);

        await publishAll(shard, ["m1"]);

        const { connectionId } = await connect(shard);
        const connections = (shard as unknown as { liveSubscribers: Map<string, { close: () => void; enqueue: (chunk: Uint8Array) => void }> }).liveSubscribers;
        const held = connections.get(connectionId) as { close: () => void; enqueue: (chunk: Uint8Array) => void };

        // What the connection does when its queue is already too full for even the gap frame: it ends and deregisters itself.
        held.enqueue = () => {
            connections.delete(connectionId);
            held.close();
        };

        const response = await subscribe(shard, connectionId);

        expect(response.status).toBe(404);
        await expect(response.json()).resolves.toMatchObject({ error: { code: "LIVE_CONNECTION_NOT_FOUND" } });
    });

    it("never replays a stream's message to the same topic name on another stream", async () => {
        expect.assertions(2);

        const shard = makeShard(RetainingShard);

        await publishAll(shard, ["private"], "feed", "other");
        await publishAll(shard, ["public"], "feed", "s");

        const { connectionId, reader } = await connect(shard);

        await subscribe(shard, connectionId);

        const blocks = await reader.take(2);

        expect(blocks.map((block) => block.event)).toStrictEqual(["live", "synced"]);
        expect(textOf(blocks[0] as Block)).toBe("public");
    });

    describe("a replay too large for the connection's queue", () => {
        // A message to another topic, as large as a publish may be, that arrives while the replay sits unread in the queue.
        const AFTER = `after-${"z".repeat(3800)}`;

        // ~3.9 KB each: eighty of them are past the 256 KiB a connection may queue.
        const publishBig = (shard: RetainingShard): Promise<number[]> =>
            publishAll(
                shard,
                Array.from({ length: 80 }, (_, index) => `${String(index)}-${"x".repeat(3800)}`),
                "big",
            );

        it("gives a subscriber with a cursor a gap, never a truncated delta", async () => {
            expect.assertions(2);

            const shard = makeShard(RetainingShard);

            shard.retention = { maxAgeMs: 60 * 60_000, maxMessages: 200 };

            const positions = await publishBig(shard);
            const { connectionId, reader } = await connect(shard);

            await subscribe(shard, connectionId, { since: positions[0], topic: "big" });

            const block = await reader.next();

            expect(block.event).toBe("gap");
            expect(block.data.topic).toBe("big");
        });

        it("gives a subscriber with no cursor the newest messages that fit, in order, ending at the topic's newest", async () => {
            expect.assertions(4);

            const shard = makeShard(RetainingShard);

            shard.retention = { maxAgeMs: 60 * 60_000, maxMessages: 200 };

            const positions = await publishBig(shard);
            const { connectionId, reader } = await connect(shard);

            await subscribe(shard, connectionId, { topic: "big" });

            const blocks = [await reader.next()];

            while (blocks[blocks.length - 1]?.event === "live") {
                // eslint-disable-next-line no-await-in-loop -- sequential read off one stream
                blocks.push(await reader.next());
            }

            const live = blocks.filter((block) => block.event === "live");
            const seqs = live.map((block) => block.data.seq as number);

            expect(blocks.at(-1)?.event).toBe("synced");
            // Not all eighty, and not none: what one connection can queue.
            expect(live.length).toBeGreaterThan(0);
            expect(live.length).toBeLessThan(80);
            // The newest ones, so the topic's newest message is the last one and the replay ends where the topic stands.
            expect(seqs.at(-1)).toBe(positions.at(-1));
        });

        it("leaves the connection room for what is published right after the replay, before its reader has drained", async () => {
            expect.assertions(2);

            const shard = makeShard(RetainingShard);

            shard.retention = { maxAgeMs: 60 * 60_000, maxMessages: 200 };

            await publishBig(shard);

            const { connectionId, reader } = await connect(shard);

            await subscribe(shard, connectionId, { subscriptionId: "sub-plain", topic: "plain" });
            await subscribe(shard, connectionId, { topic: "big" });
            // Nothing has been read yet: the replay is all in the queue when this lands. A message of an ordinary size must
            // not end the connection, which a replay that took every free byte would.
            await publish(shard, AFTER, "plain");

            const seen = await readUntil(reader, AFTER);

            expect(seen.length).toBeGreaterThan(0);
            expect(seen.at(-1)?.event).toBe("synced");
        });

        it("still answers a second large retained topic on the same connection, rather than ending the connection", async () => {
            expect.assertions(3);

            const shard = makeShard(RetainingShard);

            shard.retention = { maxAgeMs: 60 * 60_000, maxMessages: 200 };

            await publishBig(shard);
            await publishAll(
                shard,
                Array.from({ length: 80 }, (_, index) => `${String(index)}-${"y".repeat(3800)}`),
                "feed",
            );

            const { connectionId, reader } = await connect(shard);

            await expect(statusOf(subscribe(shard, connectionId, { subscriptionId: "sub-big", topic: "big" }))).resolves.toBe(200);
            await expect(statusOf(subscribe(shard, connectionId, { subscriptionId: "sub-feed", topic: "feed" }))).resolves.toBe(200);

            await subscribe(shard, connectionId, { subscriptionId: "sub-plain", topic: "plain" });
            await publish(shard, AFTER, "plain");

            // The connection is still open, and the second topic was replayed too: its newest messages came before the marker.
            const seen = await readUntil(reader, AFTER);

            expect(seen.filter((block) => block.event === "live" && block.data.topic === "feed").length).toBeGreaterThan(0);
        });
    });

    it("does not replay a topic again when its connection subscribes to it a second time", async () => {
        expect.assertions(2);

        const shard = makeShard(RetainingShard);

        await publishAll(shard, ["a"]);

        const { connectionId, reader } = await connect(shard);

        await subscribe(shard, connectionId);

        const replayed = await reader.take(2);

        expect(eventsOf(replayed)).toStrictEqual(["live", "synced"]);

        await subscribe(shard, connectionId);
        await subscribe(shard, connectionId, { subscriptionId: "sub-2" });
        await publish(shard, "b");

        // The first thing after the first replay is the new message, not a second replay of `a`.
        expect(textOf(await reader.next())).toBe("b");
    });

    it("refuses a cursor that is not a position", async () => {
        expect.assertions(1);

        const shard = makeShard(RetainingShard);
        const { connectionId } = await connect(shard);

        await expect(statusOf(subscribe(shard, connectionId, { since: -1 }))).resolves.toBe(400);
    });

    describe("a topic that keeps nothing", () => {
        it("touches no SQL and writes its frames exactly as before", async () => {
            expect.assertions(3);

            const untouched = new Proxy(
                {},
                {
                    get: () => {
                        throw new Error("a topic that keeps nothing must not touch SQL");
                    },
                },
            );
            const state = { acceptWebSocket() {}, getWebSockets: () => [], storage: { sql: untouched } } as unknown as ShardDOState;
            const shard = new RetainingShard(state, LIVE_ENV);
            const { connectionId, reader } = await connect(shard);

            await expect(statusOf(subscribe(shard, connectionId, { topic: "plain" }))).resolves.toBe(200);
            await expect(statusOf(publish(shard, "hi", "plain"))).resolves.toBe(200);
            await expect(reader.next()).resolves.toStrictEqual({ data: { data: { text: "hi" }, topic: "plain" }, event: "live" });
        });
    });
});
