/**
 * Real-workerd companion to the unit test of a whisper join a leave overtook. The unit test drives
 * overlapping `webSocketMessage` calls itself; here the runtime delivers the leave on the same
 * socket while the join's authorizer is still out.
 */
import { env, runInDurableObject } from "cloudflare:test";
import { describe, expect, it, onTestFinished } from "vitest";

const TOPIC = "cursors";

interface OpenSocket {
    /** Resolves once the shard acknowledges a join of {@link TOPIC}. */
    joined: Promise<void>;
    ws: WebSocket;
}

const newStub = () => env.SHARD.get(env.SHARD.idFromName(`whisper-overtaken-${crypto.randomUUID()}`));

const open = async (stub: ReturnType<typeof newStub>): Promise<OpenSocket> => {
    const upgrade = await stub.fetch("https://shard.internal/_ws", { headers: { Upgrade: "websocket" } });

    if (!upgrade.webSocket) {
        throw new Error(`expected ws upgrade, got ${String(upgrade.status)}`);
    }

    const ws = upgrade.webSocket;
    const joined = new Promise<void>((resolve) => {
        ws.addEventListener("message", (event) => {
            if (typeof event.data === "string" && event.data.includes('"type":"whisper_subscribed"') && event.data.includes(`"topic":"${TOPIC}"`)) {
                resolve();
            }
        });
    });

    ws.accept();

    return { joined, ws };
};

// The runtime offers no event for "the shard has run this frame", so the milestone is polled from the shard's own state.
const until = async (check: () => Promise<boolean>): Promise<void> => {
    for (let attempt = 0; attempt < 200; attempt += 1) {
        // eslint-disable-next-line no-await-in-loop -- each probe must see the frames delivered since the last
        if (await check()) {
            return;
        }

        // eslint-disable-next-line no-await-in-loop -- yields to the runtime between probes
        await new Promise((resolve) => {
            setTimeout(resolve, 10);
        });
    }

    throw new Error("milestone never reached");
};

describe("whisper join overtaken by its leave (workerd)", () => {
    it("acknowledges the join but records no membership once its leave ran during the verdict", async () => {
        expect.assertions(1);

        const stub = newStub();
        const socket = await open(stub);

        // Releases a verdict a failed milestone left held, so the join handler does not outlive the test.
        onTestFinished(async () => {
            try {
                await runInDurableObject(stub, (instance) => {
                    instance.releaseWhisperVerdict(false);
                });
            } finally {
                socket.ws.close();
            }
        });

        await runInDurableObject(stub, (instance) => {
            instance.holdWhisperVerdict();
        });

        socket.ws.send(JSON.stringify({ topic: TOPIC, type: "whisper_subscribe" }));
        await until(async () => runInDurableObject(stub, (instance) => instance.whisperJoinPending(TOPIC)));

        // Not authorized, so it runs to its end while the join's verdict is still held.
        socket.ws.send(JSON.stringify({ topic: TOPIC, type: "whisper_unsubscribe" }));
        await until(async () => runInDurableObject(stub, (instance) => !instance.whisperJoinPending(TOPIC)));

        await runInDurableObject(stub, (instance) => {
            instance.releaseWhisperVerdict(true);
        });
        await socket.joined;

        await expect(runInDurableObject(stub, (instance) => instance.whisperMembers(TOPIC))).resolves.toBe(0);
    });
});
