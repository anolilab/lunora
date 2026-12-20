import { OwnerRelay } from "@lunora/shard-engine";
import { encodeWire } from "@lunora/wire";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LIVE_RETENTION_SIGNATURE_HEADER, signLiveRetention } from "../../../shared/live-retention-signature";
import type { ResolvedLiveRetention } from "../../../shared/live-stream";
import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import { LIVE_ENV, LIVE_SECRET, signedControl } from "./_helpers/live-signing";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * The shard takes what a topic keeps from the Worker, so a subscribe must prove the Worker resolved it: a browser reaches the
 * Worker's control route, and a Worker that predates the signature forwards the browser's own fields.
 */

const KEEP: ResolvedLiveRetention = { maxAgeMs: 60 * 60_000, maxMessages: 3 };
const WIDE: ResolvedLiveRetention = { maxAgeMs: 7 * 24 * 60 * 60_000, maxMessages: 1000 };

class RetainingShard extends ShardDO {
    // eslint-disable-next-line class-methods-use-this -- abstract stub; the live path never dispatches an RPC
    public override handleRpc(): Promise<unknown> {
        return Promise.resolve({});
    }

    // eslint-disable-next-line class-methods-use-this -- base-class override hook: a generated shard returns its declared streams
    protected override liveStreams() {
        return {
            s: {
                retention: (topic: string): ResolvedLiveRetention | undefined => (topic === "feed" ? KEEP : undefined),
                validatePublish: (_topic: string, payload: unknown): unknown => payload,
            },
        };
    }
}

let database: ReturnType<typeof createSqliteExec>;

const makeShard = (env: unknown = LIVE_ENV, sockets: unknown[] = []): RetainingShard =>
    new RetainingShard({ acceptWebSocket() {}, getWebSockets: () => sockets, storage: { sql: database.sql } } as unknown as ShardDOState, env);

const connect = async (shard: ShardDO): Promise<{ connectionId: string; response: Response }> => {
    const response = await shard.fetch(new Request("https://x/_lunora/live/connect", { method: "GET" }));

    return { connectionId: response.headers.get("x-lunora-live-connection") ?? "", response };
};

const publish = (shard: ShardDO, text: string): Promise<Response> =>
    shard.fetch(
        new Request("https://x/_lunora/live/publish", { body: JSON.stringify({ data: encodeWire({ text }), stream: "s", topic: "feed" }), method: "POST" }),
    );

/** The body the Worker forwards for a subscribe to `feed`, with its retention as the declaration gives it. */
const feedSubscribe = (connectionId: string, overrides: Record<string, unknown> = {}): Record<string, unknown> => {
    return { action: "subscribe", connectionId, retention: KEEP, stream: "s", subscriptionId: "sub-1", topic: "feed", ...overrides };
};

const post = (shard: ShardDO, init: RequestInit): Promise<Response> => shard.fetch(new Request("https://x/_lunora/live/control", init));

/** Reads the stream until `until` has been written, and returns everything read. */
const drain = async (response: Response, until: string): Promise<string> => {
    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();
    let text = "";

    while (!text.includes(until)) {
        // eslint-disable-next-line no-await-in-loop -- sequential read off one stream, stopping at the marker
        const { done, value } = await reader.read();

        if (done) {
            break;
        }

        text += decoder.decode(value);
    }

    reader.releaseLock();

    return text;
};

describe("a live subscribe's retention is signed by the Worker", () => {
    beforeEach(() => {
        database = createSqliteExec();
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(1_700_000_000_000);
    });

    afterEach(() => {
        vi.useRealTimers();
        database.close();
    });

    it("replays to a subscribe the Worker signed", async () => {
        expect.assertions(2);

        const shard = makeShard();

        await publish(shard, "kept");

        const { connectionId, response } = await connect(shard);
        const granted = await post(shard, await signedControl(feedSubscribe(connectionId)));

        expect(granted.status).toBe(200);
        await expect(drain(response, "event: synced")).resolves.toContain("kept");
    });

    it("refuses a retention no one signed, so a client cannot name its own", async () => {
        expect.assertions(2);

        const shard = makeShard();
        const { connectionId } = await connect(shard);
        // What an old Worker forwards: the browser's own `retention`, with no signature.
        const refused = await post(shard, await signedControl(feedSubscribe(connectionId, { retention: WIDE }), {}, false));

        expect(refused.status).toBe(400);
        await expect(refused.json()).resolves.toMatchObject({ error: { code: "BAD_REQUEST", message: expect.stringContaining("not signed") } });
    });

    it("refuses a signature made with another secret", async () => {
        expect.assertions(1);

        const shard = makeShard();
        const { connectionId } = await connect(shard);

        await expect(post(shard, await signedControl(feedSubscribe(connectionId), {}, "another-workers-secret")).then(({ status }) => status)).resolves.toBe(
            400,
        );
    });

    it("refuses a retention other than the one that was signed", async () => {
        expect.assertions(1);

        const shard = makeShard();
        const { connectionId } = await connect(shard);
        const signed = await signedControl(feedSubscribe(connectionId));
        // The browser keeps the Worker's signature and widens the window it names.
        const widened = { ...signed, body: JSON.stringify(feedSubscribe(connectionId, { retention: WIDE })) };

        await expect(post(shard, widened).then(({ status }) => status)).resolves.toBe(400);
    });

    it.each([
        ["topic", { topic: "other" }],
        ["stream", { stream: "other" }],
        ["subscription", { subscriptionId: "sub-2" }],
        ["connection", { connectionId: "someone-elses" }],
    ])("refuses a signature that was made for another %s", async (_name, change) => {
        expect.assertions(1);

        const shard = makeShard();
        const { connectionId } = await connect(shard);
        // A valid signature, for the claim as signed; the body then names something else.
        const signed = await signedControl(feedSubscribe(connectionId));

        await expect(post(shard, { ...signed, body: JSON.stringify(feedSubscribe(connectionId, change)) }).then(({ status }) => status)).resolves.toBe(400);
    });

    it("refuses every subscribe when the shard holds no secret, and says which one", async () => {
        expect.assertions(2);

        const shard = makeShard({});
        const { connectionId } = await connect(shard);
        const refused = await post(shard, await signedControl(feedSubscribe(connectionId)));

        expect(refused.status).toBe(400);
        await expect(refused.json()).resolves.toMatchObject({ error: { message: expect.stringContaining("LUNORA_RELAY_SECRET") } });
    });

    it("does not ask an unsubscribe for one", async () => {
        expect.assertions(1);

        const shard = makeShard();
        const { connectionId } = await connect(shard);

        await expect(
            post(shard, await signedControl({ action: "unsubscribe", connectionId, stream: "s", subscriptionId: "sub-1", topic: "feed" }, {}, false)).then(
                ({ status }) => status,
            ),
        ).resolves.toBe(200);
    });

    describe("on a WebSocket grant a relay holds", () => {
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

        const relayCall = async (shard: ShardDO, retentionSignature: string | undefined, retention: ResolvedLiveRetention | null = null): Promise<Response> =>
            (shard as unknown as { handleLiveSocketControl: (control: unknown) => Promise<Response> }).handleLiveSocketControl({
                action: "subscribe",
                callerId: "user-a",
                connectionId: "ws-a",
                key: JSON.stringify(["s", "plain"]),
                retention,
                ...(retentionSignature === undefined ? {} : { retentionSignature }),
                subscriptionId: "g1",
            });

        const claim = (retention: ResolvedLiveRetention | null, topic = "plain") => {
            return { connectionId: "ws-a", retention, stream: "s", subscriptionId: "g1", topic };
        };

        it("grants a call that carries the Worker's signature", async () => {
            expect.assertions(1);

            const shard = makeShard(LIVE_ENV, [new Socket()]);

            await expect(relayCall(shard, await signLiveRetention(LIVE_SECRET, claim(null))).then(({ status }) => status)).resolves.toBe(200);
        });

        it("refuses a call with no signature, and one signed for another topic", async () => {
            expect.assertions(2);

            const shard = makeShard(LIVE_ENV, [new Socket()]);

            await expect(relayCall(shard, undefined).then(({ status }) => status)).resolves.toBe(400);
            await expect(relayCall(shard, await signLiveRetention(LIVE_SECRET, claim(null, "feed"))).then(({ status }) => status)).resolves.toBe(400);
        });

        it("answers a relay that does not hold the socket with 404, not a signature refusal", async () => {
            expect.assertions(1);

            // Another relay's 400 would win the owner's first-answer-that-is-not-404 race and be taken for the holder's.
            await expect(relayCall(makeShard(LIVE_ENV, []), undefined).then(({ status }) => status)).resolves.toBe(404);
        });

        it("is carried on from the owner to the relay that holds the socket", async () => {
            expect.assertions(2);

            const shard = makeShard(LIVE_ENV, []);
            const forwarded: Record<string, unknown>[] = [];
            const relay = Object.create(OwnerRelay.prototype) as OwnerRelay;

            relay.forwardLiveControl = (call) => {
                forwarded.push(call as unknown as Record<string, unknown>);

                return Promise.resolve(new Response("{}", { status: 200 }));
            };
            Reflect.set(shard, "relay", relay);

            const body = feedSubscribe("ws-a", { retention: null, subscriptionId: "g1", topic: "plain" });
            const init = await signedControl(body, { "x-lunora-userid": "user-a" });
            const response = await post(shard, init);
            const signature = new Headers(init.headers).get(LIVE_RETENTION_SIGNATURE_HEADER);

            expect(response.status).toBe(200);
            expect(forwarded[0]).toMatchObject({ retentionSignature: signature });
        });
    });
});
