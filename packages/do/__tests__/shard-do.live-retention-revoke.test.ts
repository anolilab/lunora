import { OwnerRelay } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ShardDO, ShardDOState } from "../src/shard-do";
import type { Block } from "./_helpers/live-retention";
import {
    connect,
    eventsOf,
    makeShard,
    publish,
    publishAll,
    readUntil,
    RetainingShard,
    setUpRetention,
    sqlDatabase,
    statusOf,
    subscribe,
    tearDownRetention,
    textOf,
    textsOf,
} from "./_helpers/live-retention";
import { LIVE_ENV } from "./_helpers/live-signing";

/**
 * What ends or replaces a subscription on a retained topic: an unsubscribe ordered against a subscribe, a revoke that outruns
 * the subscribe it stops, and the follow a subscribe names so the client can tell a replay from one queued for an earlier handle.
 */

/** An open WebSocket of `userId`, with the attachment a live grant is written to. */
const liveSocket = (connectionId: string, userId: string) => {
    return {
        attachment: { connectionId, subs: {}, userId } as { liveGrants?: Record<string, string> },
        close() {},
        deserializeAttachment() {
            return this.attachment;
        },
        send() {},
        serializeAttachment(value: { liveGrants?: Record<string, string> }) {
            this.attachment = value;
        },
    };
};

const socketShard = (sockets: ReturnType<typeof liveSocket>[]): RetainingShard =>
    new RetainingShard({ acceptWebSocket() {}, getWebSockets: () => sockets, storage: { sql: sqlDatabase().sql } } as unknown as ShardDOState, LIVE_ENV);

describe("retained live topics: unsubscribe, revoke and follow", () => {
    beforeEach(setUpRetention);

    afterEach(tearDownRetention);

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

            const shard = socketShard([liveSocket("ws-a", "alice")]);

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

        it("refuses the late subscribe of a WebSocket too, and only on the socket and topic the revoke found open", async () => {
            expect.assertions(6);

            const alice = liveSocket("ws-a", "alice");
            const sockets = [alice, liveSocket("ws-b", "bob")];
            const shard = socketShard(sockets);
            const plain = (connectionId: string, userId: string, topic = "plain"): Promise<number> =>
                statusOf(subscribe(shard, connectionId, { subscriptionId: `${connectionId}-${topic}`, topic }, userId));

            await revokeTopic(shard, "plain");

            await expect(plain("ws-a", "alice")).resolves.toBe(404);
            expect(alice.attachment.liveGrants ?? {}).toStrictEqual({});

            await expect(plain("ws-b", "bob")).resolves.toBe(200);
            await expect(plain("ws-a", "alice", "other")).resolves.toBe(200);

            // A socket opened after the revoke asked `onSubscribe` afresh. Indexed here as the upgrade indexes it.
            const later = liveSocket("ws-later", "alice");

            sockets.push(later);
            (shard as unknown as { liveSocketsByConnection: Map<string, unknown> }).liveSocketsByConnection.set("ws-later", later);

            await expect(plain("ws-later", "alice")).resolves.toBe(200);

            // Past the time a subscribe admitted before the revoke can still be in flight, the first socket may subscribe again.
            vi.setSystemTime(Date.now() + 61_000);

            await expect(plain("ws-a", "alice")).resolves.toBe(200);
        });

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

    describe("a handle added to a follow the connection already holds, under the same subscription id", () => {
        it("replays the window to it under its own follow, and still delivers each later message once", async () => {
            expect.assertions(4);

            const shard = makeShard(RetainingShard);

            await publishAll(shard, ["a", "b"]);

            const { connectionId, reader } = await connect(shard);

            await subscribe(shard, connectionId, { follow: 1 });
            await reader.take(3);

            // The client's second handle shares the registration, so it asks again under the same id with a new name and no position.
            await subscribe(shard, connectionId, { follow: 2 });

            const blocks = await reader.take(3);

            expect(eventsOf(blocks)).toStrictEqual(["live", "live", "synced"]);
            expect([textOf(blocks[0] as Block), textOf(blocks[1] as Block)]).toStrictEqual(["a", "b"]);
            expect(blocks[2]?.data).toMatchObject({ follow: 2, topic: "feed" });

            await publish(shard, "c");

            expect(textOf(await reader.next())).toBe("c");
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
});
