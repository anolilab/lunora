import { LunoraError } from "@lunora/errors";
import { OwnerRelay } from "@lunora/shard-engine";
import { encodeWire } from "@lunora/wire";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { signLiveRetention } from "../../../shared/live-retention-signature";
import type { ResolvedLiveRetention } from "../../../shared/live-stream";
import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import { LIVE_ENV, LIVE_SECRET, signedControl } from "./_helpers/live-signing";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * Retained live topics over the shard DO: a subscriber that joins late, or reconnects with the position of the last message
 * it saw, is caught up in order from the shard's own SQLite and then continues live: a message published during the subscribe is
 * replayed or delivered live, never both.
 *
 * The worker's `onSubscribe` is not in this file's path: the shard has no authorizer, and a subscribe it denied never reaches
 * it. That half is pinned in `@lunora/server`'s `live-stream.test.ts`; here the shard-side half is that a message kept for one
 * stream is never replayed to another.
 */

const T0 = 1_700_000_000_000;

interface Block {
    data: { data?: unknown; follow?: number; latest?: number; seq?: number; topic?: string };
    event: string;
}

const parseBlock = (block: string): Block | undefined => {
    if (block.trim() === "" || block.startsWith(":")) {
        return undefined;
    }

    let event = "message";
    const dataLines: string[] = [];

    for (const line of block.split("\n")) {
        if (line.startsWith("event: ")) {
            event = line.slice("event: ".length);
        } else if (line.startsWith("data: ")) {
            dataLines.push(line.slice("data: ".length));
        }
    }

    return { data: JSON.parse(dataLines.join("\n")) as Block["data"], event };
};

/** Reads complete SSE blocks (separated by `\n\n`) off a live response body, skipping comments. */
class SseReader {
    private buffer = "";

    private readonly decoder = new TextDecoder();

    private readonly reader: ReadableStreamDefaultReader<Uint8Array>;

    public constructor(response: Response) {
        if (response.body === null) {
            throw new Error("live response had no body");
        }

        this.reader = response.body.getReader();
    }

    public async next(): Promise<Block> {
        for (;;) {
            const separator = this.buffer.indexOf("\n\n");

            if (separator === -1) {
                // eslint-disable-next-line no-await-in-loop -- sequential read off one stream
                const { done, value } = await this.reader.read();

                if (done) {
                    throw new Error("live stream ended");
                }

                this.buffer += this.decoder.decode(value, { stream: true });

                continue;
            }

            const parsed = parseBlock(this.buffer.slice(0, separator));

            this.buffer = this.buffer.slice(separator + 2);

            if (parsed !== undefined) {
                return parsed;
            }
        }
    }

    /** The next `count` blocks. */
    public async take(count: number): Promise<Block[]> {
        const blocks: Block[] = [];

        for (let index = 0; index < count; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- sequential read off one stream
            blocks.push(await this.next());
        }

        return blocks;
    }
}

const KEEP: ResolvedLiveRetention = { maxAgeMs: 60 * 60_000, maxMessages: 3 };

/** The streams a generated shard would hold: `s` and `other` both retain `feed`; neither retains `plain`. */
const declaration = (retention: ResolvedLiveRetention) => {
    return {
        retention: (topic: string): ResolvedLiveRetention | undefined => (topic === "feed" || topic === "big" ? retention : undefined),
        validatePublish: (topic: string, payload: unknown): unknown => {
            if (topic !== "feed" && topic !== "big" && topic !== "plain") {
                throw new LunoraError("BAD_REQUEST", `refused ${topic}`, { status: 400 });
            }

            return payload;
        },
    };
};

class RetainingShard extends ShardDO {
    public retention: ResolvedLiveRetention = KEEP;

    // eslint-disable-next-line class-methods-use-this -- abstract stub; the live path never dispatches an RPC
    public override handleRpc(): Promise<unknown> {
        return Promise.resolve({});
    }

    protected override liveStreams(): Readonly<Record<string, ReturnType<typeof declaration>>> {
        return { other: declaration(this.retention), s: declaration(this.retention) };
    }
}

/** A shard that holds no stream until a publish asks for it, as the generated lazy shard does. */
class LazyRetainingShard extends RetainingShard {
    public loads = 0;

    private loaded = false;

    protected override loadLiveStream(): Promise<void> | undefined {
        if (this.loaded) {
            return undefined;
        }

        this.loads += 1;

        return (async () => {
            this.loaded = true;
        })();
    }

    protected override liveStreams(): Readonly<Record<string, ReturnType<typeof declaration>>> {
        return this.loaded ? super.liveStreams() : {};
    }
}

/**
 * A shard whose stream load is held until the test opens its gate, so the test fixes the order in which a publish reaches its
 * synchronous block relative to a subscribe. Once `openAll` is set a load resolves at once.
 */
class GatedRetainingShard extends RetainingShard {
    public readonly gates: (() => void)[] = [];

    public openAll = false;

    private readonly waiters: { count: number; resolve: () => void }[] = [];

    /** Resolves once `count` loads are waiting on their gates. */
    public reached(count: number): Promise<void> {
        if (this.gates.length >= count) {
            return Promise.resolve();
        }

        return new Promise<void>((resolve) => {
            this.waiters.push({ count, resolve });
        });
    }

    protected override loadLiveStream(): Promise<void> | undefined {
        if (this.openAll) {
            return undefined;
        }

        return new Promise<void>((resolve) => {
            this.gates.push(resolve);

            for (const waiter of this.waiters.filter(({ count }) => this.gates.length >= count)) {
                waiter.resolve();
            }
        });
    }
}

let database: ReturnType<typeof createSqliteExec>;

const makeShard = <Shard extends RetainingShard>(Type: new (state: ShardDOState, env: unknown) => Shard): Shard => {
    const state = { acceptWebSocket() {}, getWebSockets: () => [], storage: { sql: database.sql } } as unknown as ShardDOState;

    return new Type(state, LIVE_ENV);
};

const connect = async (shard: ShardDO, userId?: string): Promise<{ connectionId: string; reader: SseReader }> => {
    const response = await shard.fetch(
        new Request("https://x/_lunora/live/connect", { headers: userId === undefined ? {} : { "x-lunora-userid": userId }, method: "GET" }),
    );
    const connectionId = response.headers.get("x-lunora-live-connection");

    if (connectionId === null) {
        throw new Error("no connection id header");
    }

    return { connectionId, reader: new SseReader(response) };
};

/** The topics `declaration` retains: what a worker holding the same declaration would send as the subscribe's `retention`. */
const RETAINED_TOPICS: ReadonlySet<string> = new Set(["big", "feed"]);

/**
 * A subscribe as the worker sends it: the topic's retention comes from the declaration (`null` for a topic that keeps nothing).
 * A test that needs another value, or none, names `retention` itself; `undefined` leaves the field off the wire.
 */
const subscribe = async (
    shard: ShardDO,
    connectionId: string,
    body: { follow?: unknown; retention?: unknown; since?: number; stream?: string; subscriptionId?: string; topic?: string } = {},
    userId?: string,
): Promise<Response> =>
    shard.fetch(
        new Request(
            "https://x/_lunora/live/control",
            await signedControl(
                {
                    action: "subscribe",
                    connectionId,

                    retention: RETAINED_TOPICS.has(body.topic ?? "feed") ? ((shard as RetainingShard).retention ?? KEEP) : null,
                    stream: "s",
                    subscriptionId: "sub-1",
                    topic: "feed",
                    ...body,
                },
                userId === undefined ? {} : { "x-lunora-userid": userId },
            ),
        ),
    );

const publish = (shard: ShardDO, text: string, topic = "feed", stream = "s"): Promise<Response> =>
    shard.fetch(new Request("https://x/_lunora/live/publish", { body: JSON.stringify({ data: encodeWire({ text }), stream, topic }), method: "POST" }));

/** Publish `texts` one after another, a millisecond apart, returning each message's position. */
const publishAll = async (shard: ShardDO, texts: string[], topic = "feed", stream = "s"): Promise<number[]> => {
    const positions: number[] = [];

    for (const text of texts) {
        vi.setSystemTime(Date.now() + 1);
        // eslint-disable-next-line no-await-in-loop -- each publish must land before the next to fix the order
        await publish(shard, text, topic, stream);
        positions.push(Date.now());
    }

    return positions;
};

const textOf = (block: Block): unknown => (block.data.data as { text?: string } | undefined)?.text;

const textsOf = (blocks: Block[]): unknown[] => blocks.map((block) => textOf(block));

const eventsOf = (blocks: Block[]): string[] => blocks.map((block) => block.event);

const statusOf = (response: Promise<Response>): Promise<number> => response.then(({ status }) => status);

/** Everything on the stream up to, and not including, the first message that says `marker`. */
const readUntil = async (reader: SseReader, marker: string): Promise<Block[]> => {
    const seen: Block[] = [];
    let block = await reader.next();

    while (textOf(block) !== marker) {
        seen.push(block);
        // eslint-disable-next-line no-await-in-loop -- sequential read off one stream
        block = await reader.next();
    }

    return seen;
};

describe("retained live topics", () => {
    beforeEach(() => {
        database = createSqliteExec();
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(T0);
    });

    afterEach(() => {
        vi.useRealTimers();
        database.close();
    });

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

        const rows = database.sql.exec(`SELECT count(*) AS n FROM __live_topic_log`).toArray()[0] as { n: number };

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

    describe("an unsubscribe and the subscribe it is ordered against", () => {
        const unsubscribe = (shard: ShardDO, connectionId: string, subscriptionId = "sub-1", headers: Record<string, string> = {}): Promise<Response> =>
            shard.fetch(
                new Request("https://x/_lunora/live/control", {
                    body: JSON.stringify({ action: "unsubscribe", connectionId, stream: "s", subscriptionId, topic: "feed" }),
                    headers,
                    method: "POST",
                }),
            );

        it("leaves no subscription behind on an SSE connection when the unsubscribe follows", async () => {
            expect.assertions(2);

            const shard = makeShard(RetainingShard);

            await publishAll(shard, ["m1"]);

            const { connectionId, reader } = await connect(shard);

            await subscribe(shard, connectionId);
            await reader.take(2);

            await expect(statusOf(unsubscribe(shard, connectionId))).resolves.toBe(200);

            // A later publish must not reach the removed subscription.
            await subscribe(shard, connectionId, { subscriptionId: "sub-2", topic: "plain" });
            await publishAll(shard, ["m2"]);
            await publish(shard, "marker", "plain");

            expect(textsOf(await readUntil(reader, "marker"))).toStrictEqual([]);
        });

        it("grants the subscribe that comes after an unsubscribe of the same id", async () => {
            expect.assertions(2);

            const shard = makeShard(RetainingShard);
            const { connectionId, reader } = await connect(shard);

            await expect(statusOf(unsubscribe(shard, connectionId))).resolves.toBe(200);

            await subscribe(shard, connectionId);
            await reader.next();
            await publish(shard, "later");

            expect(textOf(await reader.next())).toBe("later");
        });

        it("forwards a socket's subscribe and its unsubscribe to the relays in the order they arrived", async () => {
            expect.assertions(1);

            const shard = makeShard(RetainingShard);
            const relay = Object.create(OwnerRelay.prototype) as OwnerRelay;
            const forwarded: string[] = [];

            relay.forwardLiveControl = (call): Promise<Response | undefined> => {
                forwarded.push(String(call.action));

                return Promise.resolve(Response.json({ ok: true }));
            };
            (shard as unknown as { relay: unknown }).relay = relay;

            await subscribe(shard, "ws-relayed", { topic: "plain" });
            await unsubscribe(shard, "ws-relayed");

            expect(forwarded).toStrictEqual(["subscribe", "unsubscribe"]);
        });

        it("does not let another caller's unsubscribe remove a socket's grant", async () => {
            expect.assertions(2);

            const socket = {
                attachment: { connectionId: "ws-a", subs: {}, userId: "alice" } as { liveGrants?: Record<string, string> },
                close() {},
                deserializeAttachment() {
                    return this.attachment;
                },
                send() {},
                serializeAttachment(value: { liveGrants?: Record<string, string> }) {
                    this.attachment = value;
                },
            };
            const state = { acceptWebSocket() {}, getWebSockets: () => [socket], storage: { sql: database.sql } } as unknown as ShardDOState;
            const shard = new RetainingShard(state, LIVE_ENV);

            await expect(statusOf(subscribe(shard, "ws-a", { subscriptionId: "g1", topic: "plain" }, "alice"))).resolves.toBe(200);

            // Another caller's call is answered as if the connection did not exist.
            await expect(statusOf(unsubscribe(shard, "ws-a", "g1", { "x-lunora-userid": "mallory" }))).resolves.toBe(404);
        });
    });

    describe("a revoke that runs while the admitted subscribe is still on its way to the shard", () => {
        const revokeFeed = (shard: ShardDO, userId: string): Promise<Response> =>
            shard.fetch(new Request("https://x/_lunora/live/revoke", { body: JSON.stringify({ stream: "s", topic: "feed", userId }), method: "POST" }));

        it("refuses the late subscribe with 404, so the client reconnects and asks again, and replays none of the history", async () => {
            expect.assertions(3);

            const shard = makeShard(RetainingShard);

            await publishAll(shard, ["secret"]);

            const { connectionId, reader } = await connect(shard, "alice");

            // The worker admitted the subscribe, then the member was removed and revoked before the request reached the shard:
            // there is no grant for the revoke to end.
            await expect(revokeFeed(shard, "alice").then((response) => response.json())).resolves.toStrictEqual({ revoked: 0 });
            await expect(statusOf(subscribe(shard, connectionId, {}, "alice"))).resolves.toBe(404);

            // A topic that keeps nothing answers first when no history was queued for `feed`.
            await subscribe(shard, connectionId, { subscriptionId: "sub-2", topic: "plain" }, "alice");
            await publish(shard, "marker", "plain");

            expect(textOf(await reader.next())).toBe("marker");
        });

        it("leaves another member, another topic and a fresh connection of the same member alone", async () => {
            expect.assertions(4);

            const shard = makeShard(RetainingShard);

            await publishAll(shard, ["history"]);

            const alice = await connect(shard, "alice");
            const bob = await connect(shard, "bob");

            await revokeFeed(shard, "alice");

            await expect(statusOf(subscribe(shard, bob.connectionId, {}, "bob"))).resolves.toBe(200);
            expect(textsOf(await bob.reader.take(1))).toStrictEqual(["history"]);

            // Her other topic is not revoked, and a connection opened after the revoke asks `onSubscribe` afresh.
            await expect(statusOf(subscribe(shard, alice.connectionId, { subscriptionId: "sub-2", topic: "big" }, "alice"))).resolves.toBe(200);

            const later = await connect(shard, "alice");

            await expect(statusOf(subscribe(shard, later.connectionId, {}, "alice"))).resolves.toBe(200);
        });

        const revokeTopic = (shard: ShardDO, topic: string): Promise<Response> =>
            shard.fetch(new Request("https://x/_lunora/live/revoke", { body: JSON.stringify({ stream: "s", topic, userId: "alice" }), method: "POST" }));

        it("ends the connection once it holds more revoked topics than a connection may follow", async () => {
            expect.assertions(1);

            const shard = makeShard(RetainingShard);
            const { reader } = await connect(shard, "alice");

            for (let topic = 0; topic <= 64; topic += 1) {
                // eslint-disable-next-line no-await-in-loop -- each revoke lands before the next
                await revokeTopic(shard, `t${String(topic)}`);
            }

            await expect(reader.next()).rejects.toThrow("live stream ended");
        });

        it("delivers the revoked frame of the subscription that trips the cap before it ends the connection", async () => {
            expect.assertions(2);

            const shard = makeShard(RetainingShard);
            const { connectionId, reader } = await connect(shard, "alice");

            await subscribe(shard, connectionId, { subscriptionId: "last", topic: "t64" }, "alice");

            for (let topic = 0; topic < 64; topic += 1) {
                // eslint-disable-next-line no-await-in-loop -- each revoke lands before the next
                await revokeTopic(shard, `t${String(topic)}`);
            }

            // The sixty-fifth revoke is the one that ends the connection, and it also ends a grant the client must be told about.
            await revokeTopic(shard, "t64");

            await expect(reader.next()).resolves.toMatchObject({ data: { subscriptionIds: ["last"], topic: "t64" }, event: "revoked" });
            await expect(reader.next()).rejects.toThrow("live stream ended");
        });

        it("lets the member subscribe again on the same connection once the revoke is old enough that no subscribe it stopped is in flight", async () => {
            expect.assertions(3);

            const shard = makeShard(RetainingShard);

            await publishAll(shard, ["history"]);

            const { connectionId, reader } = await connect(shard, "alice");

            await revokeFeed(shard, "alice");

            await expect(statusOf(subscribe(shard, connectionId, {}, "alice"))).resolves.toBe(404);

            // A minute is far past any control call the worker admitted before the revoke.
            vi.setSystemTime(Date.now() + 61_000);

            await expect(statusOf(subscribe(shard, connectionId, {}, "alice"))).resolves.toBe(200);
            expect(textsOf(await reader.take(1))).toStrictEqual(["history"]);
        });

        it("counts only the revokes that are still recent toward the cap", async () => {
            expect.assertions(1);

            const shard = makeShard(RetainingShard);
            const { connectionId, reader } = await connect(shard, "alice");

            for (let topic = 0; topic < 64; topic += 1) {
                // eslint-disable-next-line no-await-in-loop -- each revoke lands before the next
                await revokeTopic(shard, `t${String(topic)}`);
            }

            vi.setSystemTime(Date.now() + 61_000);
            await revokeTopic(shard, "t64");

            // The sixty-four earlier marks have lapsed, so this is the connection's first live one and it stays open.
            await subscribe(shard, connectionId, { subscriptionId: "sub-plain", topic: "plain" }, "alice");
            await publish(shard, "still-open", "plain");

            expect(textOf(await reader.next())).toBe("still-open");
        });
    });

    describe("the follow a subscribe names", () => {
        it("is echoed on the synced that ends the replay, so the client can tell it from one queued for an earlier follow", async () => {
            expect.assertions(1);

            const shard = makeShard(RetainingShard);

            await publishAll(shard, ["a"]);

            const { connectionId, reader } = await connect(shard);

            await subscribe(shard, connectionId, { follow: 7 });

            const blocks = await reader.take(2);

            expect(blocks[1]).toMatchObject({ data: { follow: 7, topic: "feed" }, event: "synced" });
        });

        it("is echoed on the gap too", async () => {
            expect.assertions(1);

            const shard = makeShard(RetainingShard);

            await publishAll(shard, ["a"]);

            const { connectionId, reader } = await connect(shard);

            await subscribe(shard, connectionId, { follow: 3, since: Number.MAX_SAFE_INTEGER });

            await expect(reader.next()).resolves.toMatchObject({ data: { follow: 3 }, event: "gap" });
        });

        it("is left off the frames of a subscribe that names none", async () => {
            expect.assertions(1);

            const shard = makeShard(RetainingShard);
            const { connectionId, reader } = await connect(shard);

            await subscribe(shard, connectionId);

            const synced = await reader.next();

            expect(Object.keys(synced.data)).toStrictEqual(["latest", "topic"]);
        });

        it("is refused when it is not a position-like whole number", async () => {
            expect.assertions(1);

            const shard = makeShard(RetainingShard);
            const { connectionId } = await connect(shard);

            await expect(statusOf(subscribe(shard, connectionId, { follow: "one" }))).resolves.toBe(400);
        });
    });

    describe("a fresh follow that reaches the shard before the unsubscribe of the follow it replaces", () => {
        it("replays to the new follow, which names itself on the synced", async () => {
            expect.assertions(3);

            const shard = makeShard(RetainingShard);

            await publishAll(shard, ["a"]);

            const { connectionId, reader } = await connect(shard);

            await subscribe(shard, connectionId, { follow: 1 });
            await reader.take(2);

            // The previous handle released and its unsubscribe is still on the wire: the old grant is installed.
            await subscribe(shard, connectionId, { follow: 2, subscriptionId: "sub-2" });

            const blocks = await reader.take(2);

            expect(eventsOf(blocks)).toStrictEqual(["live", "synced"]);
            expect(textOf(blocks[0] as Block)).toBe("a");
            expect(blocks[1]?.data).toMatchObject({ follow: 2, topic: "feed" });
        });

        it("keeps the new follow subscribed when the old unsubscribe lands afterwards, and delivers each later message once", async () => {
            expect.assertions(2);

            const shard = makeShard(RetainingShard);
            const { connectionId, reader } = await connect(shard);

            await subscribe(shard, connectionId, { follow: 1 });
            await reader.next();
            await subscribe(shard, connectionId, { follow: 2, subscriptionId: "sub-2" });
            await reader.next();
            await shard.fetch(
                new Request("https://x/_lunora/live/control", {
                    body: JSON.stringify({ action: "unsubscribe", connectionId, stream: "s", subscriptionId: "sub-1", topic: "feed" }),
                    method: "POST",
                }),
            );
            await subscribe(shard, connectionId, { subscriptionId: "sub-3", topic: "plain" });
            await publish(shard, "later");
            await publish(shard, "marker", "plain");

            const seen = await readUntil(reader, "marker");

            expect(textsOf(seen).filter((text) => text === "later")).toHaveLength(1);
            expect(seen.filter((block) => block.event === "synced")).toHaveLength(0);
        });

        it("does not replay a second handle of the follow the connection already holds", async () => {
            expect.assertions(1);

            const shard = makeShard(RetainingShard);

            await publishAll(shard, ["a"]);

            const { connectionId, reader } = await connect(shard);

            await subscribe(shard, connectionId, { follow: 1 });
            await reader.take(2);
            await subscribe(shard, connectionId, { follow: 1, subscriptionId: "sub-2" });
            await publish(shard, "b");

            expect(textOf(await reader.next())).toBe("b");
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

    describe("a woken shard that has not loaded the stream's module", () => {
        it("replays a retained topic from the retention the worker sent, without loading the module", async () => {
            expect.assertions(2);

            const shard = makeShard(LazyRetainingShard);

            // The shard that took the publishes loaded the module, as a publish must (it validates the payload there).
            await publishAll(shard, ["a", "b"]);

            const woken = makeShard(LazyRetainingShard);
            const { connectionId, reader } = await connect(woken);

            await subscribe(woken, connectionId);

            const blocks = await reader.take(3);

            expect(eventsOf(blocks)).toStrictEqual(["live", "live", "synced"]);
            expect(woken.loads).toBe(0);
        });

        it("bounds the replay by the retention the worker sent", async () => {
            expect.assertions(1);

            const shard = makeShard(RetainingShard);

            shard.retention = { maxAgeMs: 60 * 60_000, maxMessages: 10 };
            await publishAll(shard, ["a", "b", "c"]);

            const woken = makeShard(LazyRetainingShard);
            const { connectionId, reader } = await connect(woken);

            await subscribe(woken, connectionId, { retention: { maxAgeMs: 60 * 60_000, maxMessages: 2 } });

            const blocks = await reader.take(3);

            expect(textsOf(blocks.slice(0, 2))).toStrictEqual(["b", "c"]);
        });

        it("replays nothing for a topic the worker says keeps nothing, even one it has retained messages for", async () => {
            expect.assertions(1);

            const shard = makeShard(LazyRetainingShard);

            await publishAll(shard, ["a"]);

            const woken = makeShard(LazyRetainingShard);
            const { connectionId, reader } = await connect(woken);

            await subscribe(woken, connectionId, { retention: null });
            await publishAll(woken, ["b"]);

            expect(textOf(await reader.next())).toBe("b");
        });

        it("still loads the module for a publish", async () => {
            expect.assertions(2);

            const shard = makeShard(LazyRetainingShard);

            await expect(statusOf(publish(shard, "a"))).resolves.toBe(200);
            expect(shard.loads).toBe(1);
        });
    });

    describe("the retention a subscribe carries", () => {
        it("is required: a subscribe without it is refused, so an out-of-date worker cannot silently drop replay", async () => {
            expect.assertions(2);

            const shard = makeShard(RetainingShard);
            const { connectionId } = await connect(shard);
            const refused = await subscribe(shard, connectionId, { retention: undefined });

            expect(refused.status).toBe(400);
            await expect(refused.json()).resolves.toMatchObject({ error: { code: "BAD_REQUEST", message: expect.stringContaining("retention") } });
        });

        it("is not required of an unsubscribe", async () => {
            expect.assertions(1);

            const shard = makeShard(RetainingShard);
            const { connectionId } = await connect(shard);
            const response = await shard.fetch(
                new Request("https://x/_lunora/live/control", {
                    body: JSON.stringify({ action: "unsubscribe", connectionId, stream: "s", subscriptionId: "sub-1", topic: "feed" }),
                    method: "POST",
                }),
            );

            expect(response.status).toBe(200);
        });

        it.each([
            ["a string", "forever"],
            ["a number", 5],
            ["an array", []],
            ["an empty object", {}],
            ["a zero message count", { maxAgeMs: 1000, maxMessages: 0 }],
            ["a fractional message count", { maxAgeMs: 1000, maxMessages: 1.5 }],
            ["a message count past the ceiling", { maxAgeMs: 1000, maxMessages: 1001 }],
            ["a zero age", { maxAgeMs: 0, maxMessages: 10 }],
            ["an age past the ceiling", { maxAgeMs: 7 * 24 * 60 * 60 * 1000 + 1, maxMessages: 10 }],
            ["a missing age", { maxMessages: 10 }],
            ["a missing message count", { maxAgeMs: 1000 }],
            ["a text message count", { maxAgeMs: 1000, maxMessages: "10" }],
        ])("is refused when it is %s", async (_label, retention) => {
            expect.assertions(2);

            const shard = makeShard(RetainingShard);
            const { connectionId } = await connect(shard);
            const refused = await subscribe(shard, connectionId, { retention });

            expect(refused.status).toBe(400);
            await expect(refused.json()).resolves.toMatchObject({ error: { code: "BAD_REQUEST" } });
        });

        it("is accepted at the ceilings", async () => {
            expect.assertions(1);

            const shard = makeShard(RetainingShard);
            const { connectionId } = await connect(shard);

            await expect(statusOf(subscribe(shard, connectionId, { retention: { maxAgeMs: 7 * 24 * 60 * 60 * 1000, maxMessages: 1000 } }))).resolves.toBe(200);
        });

        it("is checked before the connection is looked up, so a call for a socket gets the same 400", async () => {
            expect.assertions(1);

            const shard = makeShard(RetainingShard);

            await expect(statusOf(subscribe(shard, "ws-a", { retention: undefined, topic: "plain" }))).resolves.toBe(400);
        });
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

    describe("a WebSocket grant", () => {
        class Socket {
            public attachment: unknown = { connectionId: "ws-a", subs: {}, userId: "user-a" };

            // eslint-disable-next-line class-methods-use-this -- stub socket: the grant path never closes it
            public close(): void {}

            public deserializeAttachment(): unknown {
                return this.attachment;
            }

            // eslint-disable-next-line class-methods-use-this -- stub socket: a control call sends it nothing
            public send(): void {}

            public serializeAttachment(value: unknown): void {
                this.attachment = value;
            }
        }

        const withSocket = <Shard extends RetainingShard>(Type: new (state: ShardDOState, env: unknown) => Shard): Shard => {
            const socket = new Socket();
            const state = { acceptWebSocket() {}, getWebSockets: () => [socket], storage: { sql: database.sql } } as unknown as ShardDOState;

            return new Type(state, LIVE_ENV);
        };

        /**
         * A control call as the owner hands it to a relay, which has no HTTP request of its own. A subscribe that names a retention
         * carries the Worker's signature over it, as the owner forwards it; a test that names `retentionSignature` sets it itself.
         */
        const relayed = async (shard: ShardDO, call: Record<string, unknown>): Promise<Response> => {
            const control = {
                action: "subscribe",
                callerId: "user-a",
                connectionId: "ws-a",
                key: JSON.stringify(["s", "feed"]),
                subscriptionId: "g1",
                ...call,
            } as Record<string, unknown> & { connectionId: string; key: string; subscriptionId: string };
            const [stream, topic] = JSON.parse(control.key) as [string, string];
            const signed =
                control.action === "subscribe" && "retention" in control && !("retentionSignature" in control)
                    ? {
                          retentionSignature: await signLiveRetention(LIVE_SECRET, {
                              connectionId: control.connectionId,
                              retention: control.retention as never,
                              stream,
                              subscriptionId: control.subscriptionId,
                              topic,
                          }),
                      }
                    : {};

            return (shard as unknown as { handleLiveSocketControl: (control: unknown) => Promise<Response> }).handleLiveSocketControl({
                ...control,
                ...signed,
            });
        };

        const grant = (shard: ShardDO, connectionId: string, topic: string): Promise<Response> =>
            subscribe(shard, connectionId, { subscriptionId: "g1", topic }, "user-a");

        it("is refused for a topic that keeps messages, with a code that says why", async () => {
            expect.assertions(2);

            const response = await grant(withSocket(RetainingShard), "ws-a", "feed");

            expect(response.status).toBe(400);
            await expect(response.json()).resolves.toMatchObject({ error: { code: "LIVE_RETENTION_SSE_ONLY" } });
        });

        it("is granted for a topic that keeps nothing", async () => {
            expect.assertions(1);

            await expect(statusOf(grant(withSocket(RetainingShard), "ws-a", "plain"))).resolves.toBe(200);
        });

        it("is decided from the call's retention, without loading the stream's module", async () => {
            expect.assertions(4);

            const shard = withSocket(LazyRetainingShard);

            await expect(statusOf(grant(shard, "ws-a", "feed"))).resolves.toBe(400);
            await expect(statusOf(grant(shard, "ws-a", "plain"))).resolves.toBe(200);
            // The worker's declaration decides, whatever the shard would have loaded: a topic it sends as kept is refused.
            await expect(statusOf(subscribe(shard, "ws-a", { retention: KEEP, subscriptionId: "g2", topic: "plain" }, "user-a"))).resolves.toBe(400);
            expect(shard.loads).toBe(0);
        });

        it("still answers a call for a connection this shard does not hold with 404, so the client reconnects rather than giving up", async () => {
            expect.assertions(1);

            await expect(statusOf(grant(withSocket(RetainingShard), "ws-elsewhere", "feed"))).resolves.toBe(404);
        });

        describe("held by a relay", () => {
            it("is passed the retention by the owner that forwards the call", async () => {
                expect.assertions(1);

                const shard = makeShard(LazyRetainingShard);
                const relay = Object.create(OwnerRelay.prototype) as OwnerRelay;
                const forwarded: unknown[] = [];

                relay.forwardLiveControl = (call): Promise<Response | undefined> => {
                    forwarded.push(call.retention);

                    return Promise.resolve(Response.json({ ok: true }));
                };
                (shard as unknown as { relay: unknown }).relay = relay;

                await subscribe(shard, "ws-relayed", { subscriptionId: "g1", topic: "feed" }, "user-a");

                expect(forwarded).toStrictEqual([KEEP]);
            });

            it("refuses a retained topic once it holds the socket, without loading the stream's module", async () => {
                expect.assertions(3);

                const shard = withSocket(LazyRetainingShard);
                const response = await relayed(shard, { retention: KEEP });

                expect(response.status).toBe(400);
                await expect(response.json()).resolves.toMatchObject({ error: { code: "LIVE_RETENTION_SSE_ONLY" } });
                expect(shard.loads).toBe(0);
            });

            it("refuses a subscribe from an owner that sent no retention, rather than read it as a topic that keeps nothing", async () => {
                expect.assertions(2);

                const response = await relayed(withSocket(RetainingShard), {});

                expect(response.status).toBe(400);
                await expect(response.json()).resolves.toMatchObject({ error: { code: "BAD_REQUEST", message: expect.stringContaining("retention") } });
            });

            it("answers a socket it does not hold with 404 whatever the call carries, so the owner keeps looking for the holder", async () => {
                expect.assertions(1);

                await expect(statusOf(relayed(withSocket(RetainingShard), { connectionId: "ws-elsewhere" }))).resolves.toBe(404);
            });

            it("grants a topic that keeps nothing", async () => {
                expect.assertions(2);

                const shard = withSocket(LazyRetainingShard);

                await expect(statusOf(relayed(shard, { key: JSON.stringify(["s", "plain"]), retention: null }))).resolves.toBe(200);
                expect(shard.loads).toBe(0);
            });
        });
    });
});
