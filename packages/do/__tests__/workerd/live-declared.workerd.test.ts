import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import { LIVE_CONNECT_PATH, LIVE_CONNECTION_HEADER, LIVE_CONTROL_PATH, LIVE_PUBLISH_PATH } from "../../../../shared/live-stream";
import signLiveControl from "./live-signing";

/**
 * A publish against a shard that declares its live streams, in a real workerd. The relay suite covers a shard that declares
 * none (its publishes are not checked); this one covers the checks a generated shard applies: an undeclared stream, an
 * undeclared topic and a payload its validator rejects are all refused with `BAD_REQUEST`, and a stream that loads on first
 * publish (a lazy shard) is checked the same way once it has.
 */

const publish = (shardName: string, body: Record<string, unknown>): Promise<Response> => {
    const stub = env.LIVE_SHARD.get(env.LIVE_SHARD.idFromName(shardName));

    return stub.fetch(`https://${shardName}.internal${LIVE_PUBLISH_PATH}`, {
        body: JSON.stringify(body),
        headers: { "content-type": "application/json", "x-lunora-shard-binding": "LIVE_SHARD" },
        method: "POST",
    });
};

describe("live publish against declared streams (workerd e2e)", () => {
    it("accepts a publish its declaration admits", async () => {
        expect.assertions(2);

        const response = await publish("live-ok", { data: { text: "hi" }, stream: "feed", topic: "feed" });

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toStrictEqual({ delivered: 0 });
    });

    it.each([
        ["a payload the validator rejects", { data: { text: 1 }, stream: "feed", topic: "feed" }],
        ["an undeclared topic", { data: { text: "hi" }, stream: "feed", topic: "other" }],
        ["an undeclared stream", { data: { text: "hi" }, stream: "typo", topic: "feed" }],
    ])("refuses %s with BAD_REQUEST", async (_label, body) => {
        expect.assertions(2);

        const response = await publish("live-refused", body);

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toMatchObject({ error: { code: "BAD_REQUEST" } });
    });

    it("loads a stream on its first publish and checks that publish like any other", async () => {
        expect.assertions(4);

        const first = await publish("live-lazy", { data: { text: "hi" }, stream: "late", topic: "feed" });
        const refused = await publish("live-lazy", { data: { text: 1 }, stream: "late", topic: "feed" });
        const reserved = await publish("live-lazy", { data: { text: "hi" }, stream: "late", topic: "room:abc" });

        expect(first.status).toBe(200);
        expect(refused.status).toBe(400);
        expect(reserved.status).toBe(403);
        await expect(refused.json()).resolves.toMatchObject({ error: { code: "BAD_REQUEST" } });
    });
});

/**
 * A retained topic over a real Durable Object's SQLite: the log's tables are created on first use, a late subscriber replays what
 * was kept in order and ends at the topic's position, and a cursor outside what is kept gets a gap rather than a partial replay.
 */
describe("a retained live topic (workerd e2e)", () => {
    const shardFor = (shardName: string) => env.LIVE_SHARD.get(env.LIVE_SHARD.idFromName(shardName));

    const post = async (shardName: string, path: string, body: Record<string, unknown>): Promise<Response> =>
        shardFor(shardName).fetch(`https://${shardName}.internal${path}`, {
            body: JSON.stringify(body),
            headers: { "content-type": "application/json", "x-lunora-shard-binding": "LIVE_SHARD", ...(await signLiveControl(body)) },
            method: "POST",
        });

    const publishKept = async (shardName: string, texts: string[]): Promise<void> => {
        for (const text of texts) {
            // eslint-disable-next-line no-await-in-loop -- each publish lands before the next, which fixes the order
            const response = await post(shardName, LIVE_PUBLISH_PATH, { data: { text }, stream: "kept", topic: "feed" });

            expect(response.status).toBe(200);
        }
    };

    /** Connect, subscribe (with an optional cursor) and read the SSE events up to and including the first `synced` or `gap`. */
    const catchUp = async (shardName: string, since?: number): Promise<{ data: Record<string, unknown>; event: string }[]> => {
        const connect = await shardFor(shardName).fetch(`https://${shardName}.internal${LIVE_CONNECT_PATH}`, {
            headers: { "x-lunora-shard-binding": "LIVE_SHARD" },
        });
        const connectionId = connect.headers.get(LIVE_CONNECTION_HEADER) ?? "";
        const subscribed = await post(shardName, LIVE_CONTROL_PATH, {
            action: "subscribe",
            connectionId,
            // What the worker sends for `kept`'s `feed`, which the stream's declaration retains (see `keptStream` in the test worker).
            retention: { maxAgeMs: 60 * 60_000, maxMessages: 3 },
            stream: "kept",
            subscriptionId: "sub-1",
            ...(since === undefined ? {} : { since }),
            topic: "feed",
        });

        expect(subscribed.status).toBe(200);

        const reader = (connect.body as ReadableStream<Uint8Array>).getReader();
        const decoder = new TextDecoder();
        const events: { data: Record<string, unknown>; event: string }[] = [];
        let buffer = "";

        while (!events.some((event) => event.event === "synced" || event.event === "gap")) {
            // eslint-disable-next-line no-await-in-loop -- sequential read off one stream
            const { done, value } = await reader.read();

            if (done) {
                break;
            }

            buffer += decoder.decode(value, { stream: true });

            for (let index = buffer.indexOf("\n\n"); index !== -1; index = buffer.indexOf("\n\n")) {
                const block = buffer.slice(0, index);

                buffer = buffer.slice(index + 2);

                const name = /^event: (.+)$/mu.exec(block)?.[1];
                const data = /^data: (.+)$/mu.exec(block)?.[1];

                if (name !== undefined && data !== undefined) {
                    events.push({ data: JSON.parse(data) as Record<string, unknown>, event: name });
                }
            }
        }

        await reader.cancel();

        return events;
    };

    it("replays the kept messages in order to a late subscriber and ends at the topic's position", async () => {
        expect.assertions(6);

        await publishKept("kept-late", ["a", "b"]);

        const events = await catchUp("kept-late");

        expect(events.map((event) => event.event)).toStrictEqual(["live", "live", "synced"]);
        expect(events.slice(0, 2).map((event) => (event.data["data"] as { text: string }).text)).toStrictEqual(["a", "b"]);
        expect(events[2]?.data["latest"]).toBe(events[1]?.data["seq"]);
    });

    it("answers a cursor from before everything that is kept with a gap and no replay", async () => {
        expect.assertions(7);

        await publishKept("kept-gap", ["a", "b", "c", "d", "e"]);

        // Three are kept; a cursor at the very start of the topic is owed messages that are gone.
        const events = await catchUp("kept-gap", 1);

        expect(events.map((event) => event.event)).toStrictEqual(["gap"]);
    });
});
