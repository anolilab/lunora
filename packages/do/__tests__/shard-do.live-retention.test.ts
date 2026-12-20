import { LunoraError } from "@lunora/errors";
import { OwnerRelay } from "@lunora/shard-engine";
import { encodeWire } from "@lunora/wire";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ResolvedLiveRetention } from "../../../shared/live-stream";
import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * Retained live topics over the shard DO: a subscriber that joins late, or reconnects with the position of the last message
 * it saw, is caught up in order from the shard's own SQLite and then continues live with no gap and no repeat.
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

/** A shard that holds no stream until a subscribe or publish asks for it, as the generated lazy shard does. */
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
 * A shard whose stream load is held until the test opens its gate, so the test fixes the order in which a subscribe and a
 * publish reach their synchronous blocks. Once `openAll` is set a load resolves at once.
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

    return new Type(state, {});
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

const subscribe = (
    shard: ShardDO,
    connectionId: string,
    body: { follow?: unknown; since?: number; stream?: string; subscriptionId?: string; topic?: string } = {},
    userId?: string,
): Promise<Response> =>
    shard.fetch(
        new Request("https://x/_lunora/live/control", {
            body: JSON.stringify({ action: "subscribe", connectionId, stream: "s", subscriptionId: "sub-1", topic: "feed", ...body }),
            headers: userId === undefined ? {} : { "x-lunora-userid": userId },
            method: "POST",
        }),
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
        // The subscribe and the publish each wait on the stream's module, and the test opens both gates back to back, so their
        // continuations run in consecutive microtasks: the tightest interleaving two requests can have. Whichever block runs
        // first, the subscriber sees every message exactly once and in order: a publish before the subscribe is replayed (not
        // delivered live), one after is delivered live (not replayed). An `await` between the replay's read and the
        // registration would let the publish fall through the seam, and the second order would then lose `m2`.
        it.each([
            ["the subscribe's block runs first", [0, 1]],
            ["the publish's block runs first", [1, 0]],
        ])("delivers a message that lands beside the subscribe exactly once (%s)", async (_label, openOrder) => {
            expect.assertions(2);

            const shard = makeShard(GatedRetainingShard);

            // Setup runs ungated; the gates close for the two requests under test.
            shard.openAll = true;
            await publishAll(shard, ["m1"]);
            shard.openAll = false;

            const { connectionId, reader } = await connect(shard);

            vi.setSystemTime(Date.now() + 1);

            const subscribing = subscribe(shard, connectionId);

            await shard.reached(1);

            const publishing = publish(shard, "m2");

            await shard.reached(2);

            for (const gate of openOrder) {
                shard.gates[gate]?.();
            }

            await Promise.all([subscribing, publishing]);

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

    describe("an unsubscribe that arrives while the subscribe waits for the stream's module", () => {
        const unsubscribe = (shard: ShardDO, connectionId: string, subscriptionId = "sub-1", headers: Record<string, string> = {}): Promise<Response> =>
            shard.fetch(
                new Request("https://x/_lunora/live/control", {
                    body: JSON.stringify({ action: "unsubscribe", connectionId, stream: "s", subscriptionId, topic: "feed" }),
                    headers,
                    method: "POST",
                }),
            );

        it("leaves no subscription behind on an SSE connection, and replays nothing to it", async () => {
            expect.assertions(2);

            const shard = makeShard(GatedRetainingShard);

            shard.openAll = true;
            await publishAll(shard, ["m1"]);
            shard.openAll = false;

            const { connectionId, reader } = await connect(shard);
            const subscribing = subscribe(shard, connectionId);

            await shard.reached(1);

            await expect(statusOf(unsubscribe(shard, connectionId))).resolves.toBe(200);

            shard.openAll = true;
            shard.gates[0]?.();
            await subscribing;

            // The subscription was removed before it finished: a later publish must not reach it, and no replay was queued.
            await subscribe(shard, connectionId, { subscriptionId: "sub-2", topic: "plain" });
            await publishAll(shard, ["m2"]);
            await publish(shard, "marker", "plain");

            expect(textsOf(await readUntil(reader, "marker"))).toStrictEqual([]);
        });

        it("does not forward a withdrawn subscribe when the relay's answer to the unsubscribe is still in flight as the load finishes", async () => {
            expect.assertions(2);

            const shard = makeShard(GatedRetainingShard);
            const relay = Object.create(OwnerRelay.prototype) as OwnerRelay;
            const forwarded: string[] = [];
            let answerUnsubscribe: (() => void) | undefined;
            let unsubscribeForwarded: () => void = () => undefined;
            const seen = new Promise<void>((resolve) => {
                unsubscribeForwarded = resolve;
            });

            relay.forwardLiveControl = (call): Promise<Response | undefined> => {
                forwarded.push(String(call.action));

                if (call.action === "unsubscribe") {
                    unsubscribeForwarded();

                    return new Promise((resolve) => {
                        answerUnsubscribe = () => {
                            resolve(Response.json({ ok: true }));
                        };
                    });
                }

                return Promise.resolve(Response.json({ ok: true }));
            };
            (shard as unknown as { relay: unknown }).relay = relay;

            const subscribing = subscribe(shard, "ws-relayed");

            await shard.reached(1);

            const unsubscribing = unsubscribe(shard, "ws-relayed");

            await seen;

            // The relay has the unsubscribe and has not answered; the stream finishes loading first.
            shard.openAll = true;
            shard.gates[0]?.();
            await subscribing;

            // A subscribe forwarded now would be stamped after the unsubscribe and re-grant what the client removed.
            expect(forwarded).toStrictEqual(["unsubscribe"]);

            answerUnsubscribe?.();

            await expect(statusOf(unsubscribing)).resolves.toBe(200);
        });

        it("does not let another caller's unsubscribe withdraw a subscribe that is still waiting", async () => {
            expect.assertions(1);

            const shard = makeShard(GatedRetainingShard);
            const relay = Object.create(OwnerRelay.prototype) as OwnerRelay;
            const forwarded: string[] = [];

            relay.forwardLiveControl = (call): Promise<Response | undefined> => {
                forwarded.push(`${String(call.action)}:${call.callerId}`);

                return Promise.resolve(Response.json({ ok: true }));
            };
            (shard as unknown as { relay: unknown }).relay = relay;

            const subscribing = shard.fetch(
                new Request("https://x/_lunora/live/control", {
                    body: JSON.stringify({ action: "subscribe", connectionId: "ws-relayed", stream: "s", subscriptionId: "sub-1", topic: "feed" }),
                    headers: { "x-lunora-userid": "alice" },
                    method: "POST",
                }),
            );

            await shard.reached(1);
            await unsubscribe(shard, "ws-relayed", "sub-1", { "x-lunora-userid": "mallory" });

            shard.openAll = true;
            shard.gates[0]?.();
            await subscribing;

            expect(forwarded).toStrictEqual(["unsubscribe:mallory", "subscribe:alice"]);
        });

        it("answers an unsubscribe the relay took after a later subscribe started waiting without withdrawing that subscribe", async () => {
            expect.assertions(3);

            const shard = makeShard(GatedRetainingShard);
            const relay = Object.create(OwnerRelay.prototype) as OwnerRelay;
            const forwarded: string[] = [];
            let answerUnsubscribe: (() => void) | undefined;

            // The relay answers the unsubscribe late, after a newer subscribe for the same grant has started to wait.
            relay.forwardLiveControl = (call): Promise<Response | undefined> => {
                forwarded.push(String(call.action));

                if (call.action === "unsubscribe") {
                    return new Promise((resolve) => {
                        answerUnsubscribe = () => {
                            resolve(Response.json({ ok: true }));
                        };
                    });
                }

                return Promise.resolve(Response.json({ ok: true }));
            };
            (shard as unknown as { relay: unknown }).relay = relay;

            const unsubscribing = unsubscribe(shard, "ws-relayed");
            const subscribing = subscribe(shard, "ws-relayed");

            await shard.reached(1);

            answerUnsubscribe?.();

            await expect(statusOf(unsubscribing)).resolves.toBe(200);

            shard.openAll = true;
            shard.gates[0]?.();
            await subscribing;

            // The subscribe came after the unsubscribe, so it is the call that stands: it must reach the relay.
            expect(forwarded).toStrictEqual(["unsubscribe", "subscribe"]);
            expect(shard.gates).toHaveLength(1);
        });

        it("grants nothing on a WebSocket when the unsubscribe came in first", async () => {
            expect.assertions(2);

            const socket = {
                attachment: { connectionId: "ws-a", subs: {}, userId: "user-a" } as { liveGrants?: Record<string, string> },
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
            const shard = new GatedRetainingShard(state, {});
            const control = (action: string): Promise<Response> =>
                shard.fetch(
                    new Request("https://x/_lunora/live/control", {
                        body: JSON.stringify({ action, connectionId: "ws-a", stream: "s", subscriptionId: "g1", topic: "plain" }),
                        headers: { "x-lunora-userid": "user-a" },
                        method: "POST",
                    }),
                );
            const granting = control("subscribe");

            await shard.reached(1);

            await expect(statusOf(control("unsubscribe"))).resolves.toBe(200);

            shard.openAll = true;
            shard.gates[0]?.();
            await granting;

            expect(socket.attachment.liveGrants?.g1).toBeUndefined();
        });

        it("does not forward the subscribe to the relays once a forwarded unsubscribe withdrew it", async () => {
            expect.assertions(2);

            const shard = makeShard(GatedRetainingShard);
            const relay = Object.create(OwnerRelay.prototype) as OwnerRelay;
            const forwarded: string[] = [];

            // A relay holds the socket and stores nothing for a call it has no grant for: it answers every call ok.
            relay.forwardLiveControl = (call): Promise<Response | undefined> => {
                forwarded.push(String(call.action));

                return Promise.resolve(Response.json({ ok: true }));
            };
            (shard as unknown as { relay: unknown }).relay = relay;

            const subscribing = subscribe(shard, "ws-relayed");

            await shard.reached(1);

            await expect(statusOf(unsubscribe(shard, "ws-relayed"))).resolves.toBe(200);

            shard.openAll = true;
            shard.gates[0]?.();
            await subscribing;

            // The relay was told to drop the grant and never told to store it: a subscribe stamped after the unsubscribe would
            // be taken as the later call.
            expect(forwarded).toStrictEqual(["unsubscribe"]);
        });

        it("grants nothing on a socket the owner relays to when the unsubscribe came in first", async () => {
            expect.assertions(1);

            const socket = {
                attachment: { connectionId: "ws-a", subs: {}, userId: "user-a" } as { liveGrants?: Record<string, string> },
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
            const shard = new GatedRetainingShard(state, {});
            const call = (action: "subscribe" | "unsubscribe") => {
                return { action, callerId: "user-a", connectionId: "ws-a", key: JSON.stringify(["s", "plain"]), subscriptionId: "g1" };
            };
            // The relay hook reaches the socket path directly, without the SSE path's own load first.
            const direct = (
                shard as unknown as { handleLiveSocketControl: (control: ReturnType<typeof call>) => Promise<Response> }
            ).handleLiveSocketControl.bind(shard);
            const granting = direct(call("subscribe"));

            await shard.reached(1);
            await direct(call("unsubscribe"));

            shard.openAll = true;
            shard.gates[0]?.();
            await granting;

            expect(socket.attachment.liveGrants?.g1).toBeUndefined();
        });
    });

    describe("a revoke that runs while a subscribe waits for the stream's module", () => {
        const revokeUser = (shard: ShardDO, userId: string, topic = "feed"): Promise<Response> =>
            shard.fetch(new Request("https://x/_lunora/live/revoke", { body: JSON.stringify({ stream: "s", topic, userId }), method: "POST" }));

        it("refuses the subscribe and replays none of the retained history to the removed member", async () => {
            expect.assertions(3);

            const shard = makeShard(GatedRetainingShard);

            shard.openAll = true;
            await publishAll(shard, ["secret"]);
            shard.openAll = false;

            const { connectionId, reader } = await connect(shard, "alice");
            const subscribing = subscribe(shard, connectionId, {}, "alice");

            await shard.reached(1);

            // The membership was removed and committed, and the application revoked, while the subscribe was still loading.
            await expect(revokeUser(shard, "alice").then((response) => response.json())).resolves.toStrictEqual({ revoked: 0 });

            shard.openAll = true;
            shard.gates[0]?.();

            // A 403 is what the client reads as a final refusal: it reports the subscription instead of trusting a grant it never got.
            await expect(statusOf(subscribing)).resolves.toBe(403);

            // Nothing was queued for her: not the history, and not a later publish. Her other topic still works.
            await subscribe(shard, connectionId, { subscriptionId: "sub-2", topic: "plain" }, "alice");
            await publishAll(shard, ["later"]);
            await publish(shard, "marker", "plain");

            expect(textsOf(await readUntil(reader, "marker"))).toStrictEqual([]);
        });

        // The load finishing is not the moment the grant is written: the subscribe resumes a few microtask hops later, and a revoke can
        // run in between. Whichever hop it lands on, the member must not end up holding a grant, or see a frame after the revoke.
        it.each([0, 1, 2, 3, 4, 5, 6, 7, 8])("leaves no grant behind when the revoke runs %i microtask hops after the load finished", async (hops) => {
            expect.assertions(2);

            const shard = makeShard(GatedRetainingShard);

            shard.openAll = true;
            await publishAll(shard, ["secret"]);
            shard.openAll = false;

            const { connectionId, reader } = await connect(shard, "alice");
            const subscribing = subscribe(shard, connectionId, {}, "alice");

            await shard.reached(1);

            shard.openAll = true;
            shard.gates[0]?.();

            for (let hop = 0; hop < hops; hop += 1) {
                // eslint-disable-next-line no-await-in-loop -- each await is one microtask hop: the point is where the revoke lands
                await Promise.resolve();
            }

            // The in-shard entry runs its local revoke before any await, as `ctx.live.revoke` from an action does.
            const revoking = (shard as unknown as { revokeLive: (...args: unknown[]) => Promise<number> }).revokeLive("s", "feed", "alice", undefined);

            await Promise.all([subscribing, revoking]);

            // A grant that survived the revoke receives this; a member who holds none receives nothing for it.
            await subscribe(shard, connectionId, { subscriptionId: "sub-2", topic: "plain" }, "alice");
            await publishAll(shard, ["later"]);
            await publish(shard, "marker", "plain");

            const seen = await readUntil(reader, "marker");

            expect(textsOf(seen)).not.toContain("later");
            // History reached her only when the subscribe completed before the revoke, and then the revoke ended it.
            expect(textsOf(seen).includes("secret") ? eventsOf(seen).includes("revoked") : true).toBe(true);
        });

        it("grants nothing on a WebSocket to a member revoked while the grant waited", async () => {
            expect.assertions(2);

            const socket = {
                attachment: { connectionId: "ws-a", subs: {}, userId: "user-a" } as { liveGrants?: Record<string, string> },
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
            const shard = new GatedRetainingShard(state, {});
            const granting = shard.fetch(
                new Request("https://x/_lunora/live/control", {
                    body: JSON.stringify({ action: "subscribe", connectionId: "ws-a", stream: "s", subscriptionId: "g1", topic: "plain" }),
                    headers: { "x-lunora-userid": "user-a" },
                    method: "POST",
                }),
            );

            await shard.reached(1);
            await revokeUser(shard, "user-a", "plain");

            shard.openAll = true;
            shard.gates[0]?.();

            await expect(statusOf(granting)).resolves.toBe(403);
            expect(socket.attachment.liveGrants?.g1).toBeUndefined();
        });

        it("leaves a subscribe by another user, or to another topic, alone", async () => {
            expect.assertions(2);

            const shard = makeShard(GatedRetainingShard);

            shard.openAll = true;
            await publishAll(shard, ["history"]);
            shard.openAll = false;

            const { connectionId, reader } = await connect(shard, "bob");
            const subscribing = subscribe(shard, connectionId, {}, "bob");

            await shard.reached(1);
            await revokeUser(shard, "alice");
            await revokeUser(shard, "bob", "plain");

            shard.openAll = true;
            shard.gates[0]?.();

            await expect(statusOf(subscribing)).resolves.toBe(200);
            expect(textsOf(await reader.take(2))).toStrictEqual(["history", undefined]);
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

        it("ends the connection once it holds more revoked topics than a connection may follow", async () => {
            expect.assertions(1);

            const shard = makeShard(RetainingShard);
            const { reader } = await connect(shard, "alice");

            for (let topic = 0; topic <= 64; topic += 1) {
                // eslint-disable-next-line no-await-in-loop -- each revoke lands before the next
                await shard.fetch(
                    new Request("https://x/_lunora/live/revoke", {
                        body: JSON.stringify({ stream: "s", topic: `t${String(topic)}`, userId: "alice" }),
                        method: "POST",
                    }),
                );
            }

            await expect(reader.next()).rejects.toThrow("live stream ended");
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

    it("loads a woken shard's stream before deciding whether the topic keeps messages", async () => {
        expect.assertions(2);

        const shard = makeShard(LazyRetainingShard);

        // Nothing is loaded yet: without the load on the subscribe path this topic would look like it keeps nothing.
        await publishAll(shard, ["a", "b"]);

        const woken = makeShard(LazyRetainingShard);
        const { connectionId, reader } = await connect(woken);

        await subscribe(woken, connectionId);

        const blocks = await reader.take(3);

        expect(eventsOf(blocks)).toStrictEqual(["live", "live", "synced"]);
        expect(woken.loads).toBe(1);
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
            const shard = new RetainingShard(state, {});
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

        const withSocket = (): RetainingShard => {
            const socket = new Socket();
            const state = { acceptWebSocket() {}, getWebSockets: () => [socket], storage: { sql: database.sql } } as unknown as ShardDOState;

            return new RetainingShard(state, {});
        };

        const grant = (shard: ShardDO, connectionId: string, topic: string): Promise<Response> =>
            shard.fetch(
                new Request("https://x/_lunora/live/control", {
                    body: JSON.stringify({ action: "subscribe", connectionId, stream: "s", subscriptionId: "g1", topic }),
                    headers: { "x-lunora-userid": "user-a" },
                    method: "POST",
                }),
            );

        it("is refused for a topic that keeps messages, with a code that says why", async () => {
            expect.assertions(2);

            const response = await grant(withSocket(), "ws-a", "feed");

            expect(response.status).toBe(400);
            await expect(response.json()).resolves.toMatchObject({ error: { code: "LIVE_RETENTION_SSE_ONLY" } });
        });

        it("is granted for a topic that keeps nothing", async () => {
            expect.assertions(1);

            await expect(statusOf(grant(withSocket(), "ws-a", "plain"))).resolves.toBe(200);
        });

        it("still answers a call for a connection this shard does not hold with 404, so the client reconnects rather than giving up", async () => {
            expect.assertions(1);

            await expect(statusOf(grant(withSocket(), "ws-elsewhere", "feed"))).resolves.toBe(404);
        });
    });
});
