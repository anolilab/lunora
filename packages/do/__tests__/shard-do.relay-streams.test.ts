import type { SocketAttachment, SubscriptionIdentity } from "@lunora/shard-engine";
import { runShardMigrations } from "@lunora/shard-engine";
import { encodeWire } from "@lunora/wire";
import { describe, expect, it, vi } from "vitest";

import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import messagesSchema from "./_helpers/messages-schema";
import type { Frame } from "./_helpers/relay-rig";
import { makeRelayRig } from "./_helpers/relay-rig";

/**
 * Streams started on a relay-held socket. The owner has the rows and the durable transcripts, so it runs the handler; the relay
 * delivers the chunks. Both DOs run for real against their own SQLite.
 */

/** Larger than any frame the tests stream, and small enough that a few dozen overrun the owner's 64 KiB window. */
const PADDING = "x".repeat(8192);

const turn = (): Promise<void> =>
    new Promise((resolve) => {
        setImmediate(resolve);
    });

const untilAborted = (signal: AbortSignal): Promise<void> =>
    new Promise((resolve) => {
        signal.addEventListener("abort", () => {
            resolve();
        });
    });

type Handler = (args: Record<string, unknown>, signal: AbortSignal) => AsyncIterable<unknown>;

class StreamShard extends ShardDO {
    public readonly rawSql: Parameters<typeof runShardMigrations>[0];

    /** The identity each run was given, in order. */
    public readonly runs: (SubscriptionIdentity | undefined)[] = [];

    public constructor(
        state: ShardDOState,
        env: unknown,
        private readonly handlers: Map<string, Handler>,
    ) {
        super(state, env);
        this.rawSql = state.storage.sql as unknown as Parameters<typeof runShardMigrations>[0];
        runShardMigrations(this.rawSql, messagesSchema, { cdc: true });
    }

    // eslint-disable-next-line class-methods-use-this -- override stub; these tests dispatch no RPC
    public override handleRpc(): Promise<unknown> {
        return Promise.resolve(undefined);
    }

    protected override executeStream(
        functionPath: string,
        args: Record<string, unknown>,
        identity?: SubscriptionIdentity,
    ): { durable?: { ttlMs?: number }; iterator: (signal: AbortSignal) => AsyncIterable<unknown> } | null {
        const handler = this.handlers.get(functionPath);

        if (handler === undefined) {
            return null;
        }

        return {
            ...(functionPath.startsWith("durable:") ? { durable: {} } : {}),
            iterator: (signal) => {
                this.runs.push(identity);

                return handler(args, signal);
            },
        };
    }
}

const setup = (handlers: Record<string, Handler>) => makeRelayRig((_role, state, env) => new StreamShard(state, env, new Map(Object.entries(handlers))));

const start = (id: string, functionPath: string, extra: Record<string, unknown> = {}, args: Record<string, unknown> = {}): Record<string, unknown> => {
    return { id, query: { args, functionPath }, type: "stream", ...extra };
};

const isChunk = (frame: Frame): boolean => frame.type === "chunk";
const isEnd = (frame: Frame): boolean => frame.type === "complete" || frame.type === "error";
const chunksOf = (frames: Frame[], id: string): unknown[] => frames.filter((frame) => frame.id === id && isChunk(frame)).map((frame) => frame.data);
const alice: Partial<SocketAttachment> = { identity: { role: "member" }, ip: "203.0.113.7", userId: "alice" };

/** Ask the owner for a stream as a relay does, and hand back the unread body. */
const openOnOwner = async (owner: StreamShard, functionPath: string): Promise<ReadableStreamDefaultReader<Uint8Array>> => {
    const response = await owner.fetch(
        new Request("https://relay.internal/_lunora/relay", {
            body: JSON.stringify({ args: {}, functionPath, socket: { connectionId: "c", userId: "alice" }, streamId: "s1", type: "relay_stream_open" }),
            method: "POST",
        }),
    );

    if (response.body === null) {
        throw new Error("expected a streamed body");
    }

    return response.body.getReader();
};

const readFrames = async (reader: ReadableStreamDefaultReader<Uint8Array>): Promise<Frame[]> => {
    const decoder = new TextDecoder();
    let text = "";

    for (;;) {
        // eslint-disable-next-line no-await-in-loop -- a body is read in order
        const { done, value } = await reader.read();

        if (done) {
            return text
                .split("\n")
                .filter(Boolean)
                .map((line) => JSON.parse(line) as Frame);
        }

        text += decoder.decode(value, { stream: true });
    }
};

describe("streams on a relay-held socket", () => {
    it("runs the handler on the owner, as the subscriber, and delivers its frames", async () => {
        expect.assertions(4);

        const rig = setup({
            "items:tail": async function* (args) {
                yield { limit: args["limit"] };
                yield "second";
            },
        });
        const { send, socket } = rig.open(alice);

        await send(start("s1", "items:tail", {}, encodeWire({ limit: 7n }) as Record<string, unknown>));
        await socket.until("s1", isEnd);

        expect(rig.peers.relay.runs).toStrictEqual([]);
        expect(rig.peers.owner.runs).toStrictEqual([{ identity: { role: "member" }, ip: "203.0.113.7", userId: "alice" }]);
        expect(socket.frames.map((frame) => frame.type)).toStrictEqual(["ack", "chunk", "chunk", "complete"]);
        expect(chunksOf(socket.frames, "s1")).toStrictEqual([encodeWire({ limit: 7n }), "second"]);
    });

    it("carries the owner's refusals and errors to the client", async () => {
        expect.assertions(3);

        const rig = setup({
            "items:broken": async function* () {
                yield* [];
                throw new Error("secret internals");
            },
        });
        const { send, socket } = rig.open(alice);

        await send(start("s1", "items:missing"));
        await send(start("s2", "items:broken"));

        const [[missing], [broken]] = await Promise.all([socket.until("s1", isEnd), socket.until("s2", isEnd)]);

        expect(missing?.error?.code).toBe("NOT_FOUND");
        expect(broken?.error).toMatchObject({ code: "INTERNAL_SERVER_ERROR", message: "internal error" });
        expect(rig.peers.owner.hasUnfinishedWork()).toBe(false);
    });

    it.each(["unsubscribe", "close"] as const)("ends a quiet stream on the owner on %s, and frees its id", async (how) => {
        expect.assertions(4);

        const stopped = Promise.withResolvers<boolean>();
        const rig = setup({
            "items:quick": async function* () {
                yield "again";
            },
            "items:quiet": async function* (_args, signal) {
                yield "one";
                await untilAborted(signal);
                stopped.resolve(signal.aborted);
            },
        });
        const first = rig.open(alice);

        await first.send(start("s1", "items:quiet"));
        await first.socket.until("s1", isChunk);

        expect(rig.peers.owner.hasUnfinishedWork()).toBe(true);

        await (how === "close" ? first.close() : first.send({ id: "s1", type: "unsubscribe" }));

        await expect(stopped.promise).resolves.toBe(true);

        const next = how === "close" ? rig.open(alice) : first;

        await next.send(start("s1", "items:quick"));
        await next.socket.until("s1", isEnd);

        expect(chunksOf(next.socket.frames, "s1").at(-1)).toBe("again");
        expect(rig.peers.owner.hasUnfinishedWork()).toBe(false);
    });

    it("ends the stream and the socket when the credential lapses between chunks", async () => {
        expect.assertions(3);

        vi.useFakeTimers({ now: 1_000_000, toFake: ["Date"] });

        try {
            const first = Promise.withResolvers<undefined>();
            const stopped = Promise.withResolvers<boolean>();
            const rig = setup({
                "items:ticks": async function* (_args, signal) {
                    yield 0;
                    await first.promise;
                    vi.setSystemTime(1_000_025);
                    yield 1;
                    await untilAborted(signal);
                    stopped.resolve(true);
                },
            });
            const { send, socket } = rig.open({ ...alice, expiresAt: 1_000_025 });

            await send(start("s1", "items:ticks"));
            await socket.until("s1", isChunk);
            first.resolve(undefined);

            await expect(stopped.promise).resolves.toBe(true);

            expect(chunksOf(socket.frames, "s1")).toStrictEqual([0]);
            expect(socket.closedWith).toBe(4001);
        } finally {
            vi.useRealTimers();
        }
    });

    it("does not ask the owner for a stream when the credential lapsed while the relay attached", async () => {
        expect.assertions(2);

        vi.useFakeTimers({ now: 1_000_000, toFake: ["Date"] });

        try {
            const rig = setup({
                "items:ticks": async function* () {
                    yield 0;
                },
            });
            const { owner } = rig.peers;
            const serve = owner.fetch.bind(owner);

            vi.spyOn(owner, "fetch").mockImplementation((request) => {
                vi.setSystemTime(1_000_025);

                return serve(request);
            });

            const { send, socket } = rig.open({ ...alice, expiresAt: 1_000_025 });
            const closed = new Promise<number | undefined>((resolve) => {
                vi.spyOn(socket, "close").mockImplementation(resolve);
            });

            await send(start("s1", "items:ticks"));

            await expect(closed).resolves.toBe(4001);

            await turn();

            expect(rig.posts).not.toContain("relay_stream_open");
        } finally {
            vi.useRealTimers();
        }
    });

    it("keeps streaming past the first deadline when the socket's credential was renewed meanwhile", async () => {
        expect.assertions(2);

        vi.useFakeTimers({ now: 1_000_000, toFake: ["Date"] });

        try {
            const renewed = Promise.withResolvers<undefined>();
            const rig = setup({
                "items:ticks": async function* () {
                    yield 0;
                    await renewed.promise;
                    yield 1;
                },
            });
            const { send, socket } = rig.open({ ...alice, expiresAt: 1_000_025, revalidateAt: 1_000_025 });

            await send(start("s1", "items:ticks"));
            await socket.until("s1", isChunk);

            socket.serializeAttachment({ ...(socket.deserializeAttachment() as SocketAttachment), expiresAt: 2_000_000, revalidateAt: 2_000_000 });
            vi.setSystemTime(1_500_000);
            renewed.resolve(undefined);
            await socket.until("s1", isEnd);

            expect(chunksOf(socket.frames, "s1")).toStrictEqual([0, 1]);
            expect(socket.closedWith).toBeUndefined();
        } finally {
            vi.useRealTimers();
        }
    });

    it("stops an ephemeral handler that is ahead of its reader by more than the window", async () => {
        expect.assertions(2);

        const total = 100;
        let yielded = 0;
        const rig = setup({
            "items:flood": async function* () {
                while (yielded < total) {
                    yielded += 1;
                    yield PADDING;
                }
            },
        });
        const reader = await openOnOwner(rig.peers.owner, "items:flood");
        let ahead = 0;

        for (let read = 0; read < total; read += 1) {
            // Whatever the handler can run without a read, it has run by the next turn.
            // eslint-disable-next-line no-await-in-loop -- the reads are what paces the handler
            await turn();
            ahead = Math.max(ahead, yielded - read);
            // eslint-disable-next-line no-await-in-loop -- see above
            await reader.read();
        }

        // 64 KiB of these chunks, the one that overran it, and the one waiting to be sent.
        expect(ahead).toBeLessThanOrEqual(10);

        await readFrames(reader);

        expect(yielded).toBe(total);
    });

    it("lets a durable run finish ahead of a slow reader, which then reads every chunk once", async () => {
        expect.assertions(3);

        const finished = Promise.withResolvers<undefined>();
        const rig = setup({
            "durable:flood": async function* () {
                for (let index = 0; index < 100; index += 1) {
                    yield `${String(index)}:${PADDING}`;
                }

                finished.resolve(undefined);
            },
        });
        const reader = await openOnOwner(rig.peers.owner, "durable:flood");

        // Nobody has read a byte yet.
        await finished.promise;
        await turn();

        const frames = await readFrames(reader);

        expect(frames.filter((frame) => isChunk(frame)).map((frame) => (frame as { seq?: number }).seq)).toStrictEqual(
            Array.from({ length: 100 }, (_, index) => index + 1),
        );
        expect(frames.at(-1)?.type).toBe("complete");
        expect(rig.peers.owner.runs).toHaveLength(1);
    });

    it("holds no more than the window of a durable run for a slow reader", async () => {
        expect.assertions(2);

        const finished = Promise.withResolvers<undefined>();
        const rig = setup({
            "durable:flood": async function* () {
                for (let index = 0; index < 100; index += 1) {
                    yield PADDING;
                }

                finished.resolve(undefined);
            },
        });
        const reader = await openOnOwner(rig.peers.owner, "durable:flood");

        await finished.promise;
        await turn();
        // Whatever still arrives was already queued: the transcript it would otherwise come from is gone.
        rig.peers.owner.rawSql.exec("DELETE FROM __stream_chunks");
        rig.peers.owner.rawSql.exec("DELETE FROM __stream_runs");

        const frames = await readFrames(reader);

        expect(frames.filter((frame) => isChunk(frame)).length).toBeLessThanOrEqual(9);
        expect(frames.at(-1)?.error?.code).toBe("STREAM_INTERRUPTED");
    });

    it("continues a durable run after its last chunk when the link to the owner breaks", async () => {
        expect.assertions(3);

        const resume = Promise.withResolvers<undefined>();
        const rig = setup({
            "durable:answer": async function* () {
                yield "one";
                yield "two";
                await resume.promise;
                yield "three";
            },
        });
        const { send, socket } = rig.open(alice);

        await send(start("s1", "durable:answer"));
        await socket.until("s1", isChunk, 2);
        await rig.cut();
        resume.resolve(undefined);
        await socket.until("s1", isEnd);

        expect(socket.frames.map((frame) => frame.type)).toStrictEqual(["ack", "chunk", "chunk", "chunk", "complete"]);
        expect(chunksOf(socket.frames, "s1")).toStrictEqual(["one", "two", "three"]);
        expect(rig.peers.owner.runs).toHaveLength(1);
    });

    it("joins the same durable run again when the link breaks before its first chunk", async () => {
        expect.assertions(2);

        const answer = Promise.withResolvers<undefined>();
        const rig = setup({
            "durable:answer": async function* () {
                await answer.promise;
                yield "one";
            },
        });
        const { send, socket } = rig.open(alice);

        await send(start("s1", "durable:answer"));
        await socket.until("s1", (frame) => frame.type === "ack");

        const { owner } = rig.peers;
        const serve = owner.fetch.bind(owner);
        const rejoined = Promise.withResolvers<undefined>();

        vi.spyOn(owner, "fetch").mockImplementation(async (request) => {
            const response = await serve(request);

            rejoined.resolve(undefined);

            return response;
        });
        await rig.cut();
        await rejoined.promise;
        answer.resolve(undefined);
        await socket.until("s1", isEnd);

        expect(socket.frames.map((frame) => frame.type)).toStrictEqual(["ack", "chunk", "complete"]);
        expect(rig.peers.owner.runs).toHaveLength(1);
    });

    it("delivers a durable run that finished while the link was down, instead of running it again", async () => {
        expect.assertions(2);

        const answer = Promise.withResolvers<undefined>();
        const finished = Promise.withResolvers<undefined>();
        const rig = setup({
            "durable:answer": async function* () {
                await answer.promise;
                yield "one";
                finished.resolve(undefined);
            },
        });
        const { send, socket } = rig.open(alice);

        await send(start("s1", "durable:answer"));
        await socket.until("s1", (frame) => frame.type === "ack");

        const { owner } = rig.peers;
        const serve = owner.fetch.bind(owner);

        vi.spyOn(owner, "fetch").mockImplementation(async (request) => {
            answer.resolve(undefined);
            await finished.promise;
            await turn();

            return serve(request);
        });
        await rig.cut();
        await socket.until("s1", isEnd);

        expect(socket.frames.map((frame) => frame.type)).toStrictEqual(["ack", "chunk", "complete"]);
        expect(rig.peers.owner.runs).toHaveLength(1);
    });

    it("reports a durable run the owner lost with its memory, as an owner-held socket's reconnect does", async () => {
        expect.assertions(2);

        const rig = setup({
            "durable:answer": async function* (_args, signal) {
                yield "one";
                await untilAborted(signal);
            },
        });
        const { send, socket } = rig.open(alice);

        await send(start("s1", "durable:answer"));
        await socket.until("s1", isChunk);
        rig.hibernateOwner();
        await rig.cut();

        const [end] = await socket.until("s1", isEnd);

        expect(end?.error?.code).toBe("STREAM_INTERRUPTED");
        expect(chunksOf(socket.frames, "s1")).toStrictEqual(["one"]);
    });

    it("ends an ephemeral stream whose link breaks, and does not run its handler again", async () => {
        expect.assertions(3);

        const stopped = Promise.withResolvers<boolean>();
        const rig = setup({
            "items:quiet": async function* (_args, signal) {
                yield "one";
                await untilAborted(signal);
                stopped.resolve(true);
            },
        });
        const { send, socket } = rig.open(alice);

        await send(start("s1", "items:quiet"));
        await socket.until("s1", isChunk);
        await rig.cut();

        const [end] = await socket.until("s1", isEnd);

        expect(end?.error).toMatchObject({ code: "SHARD_UNAVAILABLE", retryAfterMs: 1000 });

        await expect(stopped.promise).resolves.toBe(true);

        expect(rig.peers.owner.runs).toHaveLength(1);
    });

    it.each(["relay", "owner"] as const)("refuses to resume a stream that is not durable, on a socket the %s holds, without running it", async (holder) => {
        expect.assertions(2);

        const rig = setup({
            "items:tail": async function* () {
                yield "from the start";
            },
        });
        const { send, socket } = rig.open(alice, holder);

        // The function was durable when the client got its position, or the relay the run it names before the first chunk.
        await send(start("s1", "items:tail", { generation: 9, sinceChunk: 2 }));
        await send(start("s2", "items:tail", { generation: 9 }));

        const ends = await Promise.all([socket.until("s1", isEnd), socket.until("s2", isEnd)]);

        expect(ends.map(([end]) => end?.error?.code)).toStrictEqual(["STREAM_INTERRUPTED", "STREAM_INTERRUPTED"]);
        expect(rig.peers.owner.runs).toHaveLength(0);
    });

    it("tells the client when the owner does not answer at all", async () => {
        expect.assertions(1);

        const rig = setup({});
        const { send, socket } = rig.open(alice);

        rig.drop.matches = (type) => type === "relay_stream_open";
        await send(start("s1", "items:tail"));

        const [end] = await socket.until("s1", isEnd);

        expect(end?.error).toMatchObject({ code: "SHARD_UNAVAILABLE", retryAfterMs: 1000 });
    });

    it("resumes a durable run on whichever DO the client reconnects to", async () => {
        expect.assertions(3);

        const resume = Promise.withResolvers<undefined>();
        const rig = setup({
            "durable:answer": async function* () {
                yield "one";
                yield "two";
                await resume.promise;
                yield "three";
            },
        });
        const first = rig.open(alice);

        await first.send(start("s1", "durable:answer"));

        const [, second] = await first.socket.until("s1", isChunk, 2);
        const { generation } = second as { generation?: number };

        await first.close();

        const held = rig.open(alice, "owner");
        const relayed = rig.open(alice);

        await held.send(start("s1", "durable:answer", { generation, sinceChunk: 1 }));
        await relayed.send(start("s1", "durable:answer", { generation, sinceChunk: 2 }));
        await relayed.socket.until("s1", (frame) => frame.type === "ack");
        resume.resolve(undefined);
        await Promise.all([held.socket.until("s1", isEnd), relayed.socket.until("s1", isEnd)]);

        expect(chunksOf(held.socket.frames, "s1")).toStrictEqual(["two", "three"]);
        expect(chunksOf(relayed.socket.frames, "s1")).toStrictEqual(["three"]);
        expect(rig.peers.owner.runs).toHaveLength(1);
    });

    it("finds an anonymous client's durable run again when its stream was sent right behind the connect", async () => {
        expect.assertions(2);

        const rig = setup({
            "durable:answer": async function* (_args, signal) {
                yield "one";
                yield "two";
                await untilAborted(signal);
            },
        });
        const connect = { clientId: "client-1", id: "c", type: "connect" };
        const first = rig.open({});
        const { owner } = rig.peers;
        const answerAttach = Promise.withResolvers<undefined>();
        const serve = owner.fetch.bind(owner);

        vi.spyOn(owner, "fetch").mockImplementation(async (request) => {
            const { type } = await request.clone().json<{ type: string }>();

            if (type === "relay_attach") {
                await answerAttach.promise;
            }

            return serve(request);
        });

        // A client sends both when its socket opens. The relay is still attaching to its owner when the stream arrives.
        const connecting = first.send(connect);

        await first.send(start("s1", "durable:answer"));
        answerAttach.resolve(undefined);
        await connecting;

        const [, second] = await first.socket.until("s1", isChunk, 2);

        await first.close();

        const next = rig.open({});

        await next.send(connect);
        await next.send(start("s1", "durable:answer", { generation: (second as { generation?: number }).generation, sinceChunk: 1 }));

        const [answer] = await next.socket.until("s1", (frame) => isChunk(frame) || isEnd(frame));

        expect(answer?.data).toBe("two");
        expect(rig.peers.owner.runs).toHaveLength(1);
    });

    it("refuses a stream forwarded to a relay, which has no rows to run it on", async () => {
        expect.assertions(1);

        const rig = setup({});
        const response = await rig.peers.relay.fetch(
            new Request("https://relay.internal/_lunora/relay", {
                body: JSON.stringify({ args: {}, functionPath: "items:tail", socket: {}, streamId: "s1", type: "relay_stream_open" }),
                method: "POST",
            }),
        );

        expect(response.status).toBe(421);
    });
});
