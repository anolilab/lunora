import { OwnerRelay } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { signLiveRetention } from "../../../shared/live-retention-signature";
import type { ShardDO, ShardDOState } from "../src/shard-do";
import {
    connect,
    eventsOf,
    KEEP,
    LazyRetainingShard,
    makeShard,
    publish,
    publishAll,
    RetainingShard,
    setUpRetention,
    sqlDatabase,
    statusOf,
    subscribe,
    tearDownRetention,
    textOf,
    textsOf,
} from "./_helpers/live-retention";
import { LIVE_ENV, LIVE_SECRET } from "./_helpers/live-signing";

/**
 * The retention the worker sends on a subscribe is what the shard trusts: a woken shard replays from it without loading the
 * stream's module, a value that is not a retention is refused, and a WebSocket (which cannot replay) is refused a retained topic.
 */

describe("retained live topics: the retention a subscribe carries", () => {
    beforeEach(setUpRetention);

    afterEach(tearDownRetention);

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
            const state = { acceptWebSocket() {}, getWebSockets: () => [socket], storage: { sql: sqlDatabase().sql } } as unknown as ShardDOState;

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
