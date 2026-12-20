import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import { LIVE_CONTROL_PATH, LIVE_PUBLISH_PATH, LIVE_REVOKE_PATH } from "../../../../shared/live-stream";
import signLiveControl from "./live-signing";

/**
 * A live topic on a promoted shard (plan 075). The WebSocket lives on a relay DO, while the live
 * grant control call and the live publish both reach the owner. The owner forwards a grant it does
 * not hold to the relay that holds the socket, and forwards a published frame to the relays so
 * their WebSocket members receive it. Without that, the grant returns 404 and the publish never
 * reaches the relay socket.
 */

const BINDING = "SHARD";
const STREAM = "feed";
const TOPIC = "t";

interface OpenSocket {
    frames: { connectionId?: string; data?: unknown; topic?: string; type: string }[];
    ws: WebSocket;
}

const sleep = async (ms: number): Promise<void> => {
    await new Promise((resolve) => {
        setTimeout(resolve, ms);
    });
};

const open = async (stub: DurableObjectStub, room: string, userId?: string): Promise<OpenSocket> => {
    const upgrade = await stub.fetch(`https://${room}.internal/_ws`, {
        headers: { Upgrade: "websocket", "x-lunora-shard-binding": BINDING, ...(userId === undefined ? {} : { "x-lunora-userid": userId }) },
    });

    if (!upgrade.webSocket) {
        throw new Error(`expected ws upgrade, got ${String(upgrade.status)}`);
    }

    const ws = upgrade.webSocket;
    const frames: OpenSocket["frames"] = [];

    ws.addEventListener("message", (event) => {
        if (typeof event.data === "string") {
            frames.push(JSON.parse(event.data) as OpenSocket["frames"][number]);
        }
    });
    ws.accept();

    return { frames, ws };
};

describe("relay live topics (workerd e2e)", () => {
    it("applies a grant on the relay holding the socket on the first call, and delivers a publish there", async () => {
        expect.assertions(5);

        const owner = env.SHARD.get(env.SHARD.idFromName("room-live"));
        const relay = env.SHARD.get(env.SHARD.idFromName("room-live::relay::0"));
        const r1 = await open(relay, "room-live-relay-0");

        // Only `connect` is sent before the grant. The client learns the connection id from the
        // identity frame and may subscribe at once, so the relay must already be known to the owner.
        r1.ws.send(JSON.stringify({ type: "connect" }));

        let identity: OpenSocket["frames"][number] | undefined;

        for (let attempt = 0; identity === undefined && attempt < 100; attempt += 1) {
            // eslint-disable-next-line no-await-in-loop -- polling loop must wait between checks
            await sleep(15);
            identity = r1.frames.find((frame) => frame.type === "identity");
        }

        const connectionId = identity?.connectionId ?? "";

        const control = async (body: Record<string, unknown>): Promise<Response> => {
            const subscribe = { action: "subscribe", connectionId, retention: null, stream: STREAM, subscriptionId: "sub-1", topic: TOPIC, ...body };

            return owner.fetch(`https://room-live.internal${LIVE_CONTROL_PATH}`, {
                body: JSON.stringify(subscribe),
                headers: { "content-type": "application/json", "x-lunora-shard-binding": BINDING, ...(await signLiveControl(subscribe)) },
                method: "POST",
            });
        };

        // The first grant must land: a 404 here is the reported failure, so no retry.
        const granted = await control({});

        expect(granted.status).toBe(200);
        await expect(granted.json()).resolves.toStrictEqual({ ok: true });

        // A connection id no DO holds is still refused, the relay fan-out does not change that.
        const unknown = await control({ connectionId: "no-such-connection" });

        expect(unknown.status).toBe(404);

        // A live frame reaches a socket only once it is also a member of the topic's whisper channel.
        // That join is asynchronous, so publish until the relay socket receives the frame.
        r1.ws.send(JSON.stringify({ topic: TOPIC, type: "whisper_subscribe" }));

        const liveFrames = (): OpenSocket["frames"] => r1.frames.filter((frame) => frame.type === "live");

        for (let attempt = 0; liveFrames().length === 0 && attempt < 120; attempt += 1) {
            // eslint-disable-next-line no-await-in-loop -- each publish follows the previous wait
            await owner.fetch(`https://room-live.internal${LIVE_PUBLISH_PATH}`, {
                body: JSON.stringify({ data: { n: 1 }, stream: STREAM, topic: TOPIC }),
                headers: { "content-type": "application/json", "x-lunora-shard-binding": BINDING },
                method: "POST",
            });
            // eslint-disable-next-line no-await-in-loop -- polling loop must wait between checks
            await sleep(15);
        }

        // A retried publish can land twice before the first frame is read, so assert delivery, not an exact count.
        expect(liveFrames().length).toBeGreaterThanOrEqual(1);
        expect(liveFrames()[0]?.data).toStrictEqual({ n: 1 });
    });

    it("ends the grant of a socket held by a relay when the owner revokes it, and stops delivering there", async () => {
        expect.assertions(6);

        const owner = env.SHARD.get(env.SHARD.idFromName("room-revoke"));
        const relay = env.SHARD.get(env.SHARD.idFromName("room-revoke::relay::0"));
        const r1 = await open(relay, "room-revoke-relay-0", "u1");

        r1.ws.send(JSON.stringify({ type: "connect" }));

        let identity: OpenSocket["frames"][number] | undefined;

        for (let attempt = 0; identity === undefined && attempt < 100; attempt += 1) {
            // eslint-disable-next-line no-await-in-loop -- polling loop must wait between checks
            await sleep(15);
            identity = r1.frames.find((frame) => frame.type === "identity");
        }

        const post = async (path: string, body: Record<string, unknown>): Promise<Response> =>
            owner.fetch(`https://room-revoke.internal${path}`, {
                body: JSON.stringify(body),
                headers: { "content-type": "application/json", "x-lunora-shard-binding": BINDING, "x-lunora-userid": "u1", ...(await signLiveControl(body)) },
                method: "POST",
            });

        const granted = await post(LIVE_CONTROL_PATH, {
            action: "subscribe",
            connectionId: identity?.connectionId ?? "",

            retention: null,
            stream: STREAM,
            subscriptionId: "sub-1",
            topic: TOPIC,
        });

        expect(granted.status).toBe(200);

        r1.ws.send(JSON.stringify({ topic: TOPIC, type: "whisper_subscribe" }));

        const liveFrames = (): OpenSocket["frames"] => r1.frames.filter((frame) => frame.type === "live");

        for (let attempt = 0; liveFrames().length === 0 && attempt < 120; attempt += 1) {
            // eslint-disable-next-line no-await-in-loop -- each publish follows the previous wait
            await post(LIVE_PUBLISH_PATH, { data: { n: 1 }, stream: STREAM, topic: TOPIC });
            // eslint-disable-next-line no-await-in-loop -- polling loop must wait between checks
            await sleep(15);
        }

        expect(liveFrames().length).toBeGreaterThanOrEqual(1);

        // The revoke reaches the relay through the owner: one grant ended, on a socket the owner does not hold.
        const revoked = await post(LIVE_REVOKE_PATH, { reason: "removed", stream: STREAM, topic: TOPIC, userId: "u1" });

        expect(revoked.status).toBe(200);
        await expect(revoked.json()).resolves.toStrictEqual({ revoked: 1 });

        // The relay's socket is told, and the frame names the subscription id its client granted under. The frame travels
        // owner to relay to socket, so wait for it the way the identity frame is waited for.
        for (let attempt = 0; !r1.frames.some((frame) => frame.type === "live_revoked") && attempt < 100; attempt += 1) {
            // eslint-disable-next-line no-await-in-loop -- polling loop must wait between checks
            await sleep(15);
        }

        expect(r1.frames.find((frame) => frame.type === "live_revoked")).toMatchObject({ stream: STREAM, subscriptionIds: ["sub-1"], topic: TOPIC });

        // A publish after the revoke is not delivered to the relay socket. The frame count must hold across several
        // publishes, since the owner's relay forward is best-effort and has no ack to wait on.
        const before = liveFrames().length;

        for (let attempt = 0; attempt < 10; attempt += 1) {
            // eslint-disable-next-line no-await-in-loop -- each publish follows the previous wait
            await post(LIVE_PUBLISH_PATH, { data: { n: 2 }, stream: STREAM, topic: TOPIC });
            // eslint-disable-next-line no-await-in-loop -- polling loop must wait between checks
            await sleep(15);
        }

        expect(liveFrames()).toHaveLength(before);
    });
});
