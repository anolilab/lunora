import { LunoraError, resolveHint } from "@lunora/errors";
import type { SocketAttachment, SubscriptionEnvelope } from "@lunora/shard-engine";
import { encodeWire } from "@lunora/wire";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { encodeIdentityHeader, encodeUserIdHeader } from "../../../shared/identity-header";
import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import createSqliteExec from "./_helpers/node-sqlite";
import waitForFrames from "./_helpers/wait-for-frames";

interface FakeWebSocket {
    attachment: SocketAttachment | undefined;
    closeCalled: boolean;
    deserializeAttachment: () => unknown;
    send: (data: string) => void;
    sendListeners: Set<() => void>;
    sent: string[];
    serializeAttachment: (value: unknown) => void;
}

const createFakeWebSocket = (): FakeWebSocket => {
    return {
        attachment: undefined,
        closeCalled: false,
        deserializeAttachment() {
            return this.attachment;
        },
        send(data: string) {
            this.sent.push(data);

            for (const listener of this.sendListeners) {
                listener();
            }
        },
        sendListeners: new Set(),
        sent: [],
        serializeAttachment(value: unknown) {
            this.attachment = value as SocketAttachment | undefined;
        },
    };
};

const parseFrames = (ws: FakeWebSocket) => ws.sent.map((raw) => JSON.parse(raw) as Record<string, unknown>);

const createDeferred = (): { promise: Promise<void>; resolve: () => void } => {
    let settle!: () => void;
    const promise = new Promise<void>((resolve) => {
        settle = resolve;
    });

    return { promise, resolve: settle };
};

/**
 * Resolves once a terminating frame (`complete` / `error`) lands on the socket.
 * The DO handler is fire-and-forget (it returns from `webSocketMessage` before
 * the iterator drains), so tests need an explicit join point.
 */
const waitForTerminator = async (ws: FakeWebSocket): Promise<void> => {
    await waitForFrames(ws, (frames) => frames.some((f) => f.type === "complete" || f.type === "error"));
};

/**
 * Park a stream generator until its `AbortSignal` fires, so the stream stays
 * in-flight (and so occupies a canceller slot) for as long as the test needs.
 */
const parkUntilAborted = async (signal: AbortSignal): Promise<void> => {
    if (signal.aborted) {
        return;
    }

    await new Promise<void>((resolve) => {
        signal.addEventListener("abort", () => {
            resolve();
        });
    });
};

/**
 * Test ShardDO that wires `executeStream` to user-supplied async generators
 * keyed by functionPath. Lets the suite swap the iterator per case without
 * recompiling the class.
 */
class StreamShard extends ShardDO {
    /** Exposes the protected per-socket stream cap so the suite pins the real constant, not a copy of it. */
    public static cap(): number {
        return StreamShard.MAX_STREAMS_PER_SOCKET;
    }

    public registered = new Map<string, (args: Record<string, unknown>, signal: AbortSignal) => AsyncIterable<unknown>>();

    /** Function paths this shard reports as `.x402`-paid; stands in for the codegen registry lookup. */
    public readonly paidPaths = new Set<string>();

    /** The identity handed to `executeStream`, in call order — what the stream handler's ctx is built from. */
    public readonly streamIdentities: ({ identity?: Record<string, unknown>; userId?: string } | undefined)[] = [];

    /** When set, `handleRpc` parks on this promise, holding a dispatch open across an interleaved stream frame. */
    public rpcGate: Promise<void> | undefined;

    /** A deferred module load for exercising stream cancellation before the pump exists. */
    public prepare: ((functionPath: string) => void | Promise<void>) | undefined;

    public override async handleRpc(): Promise<unknown> {
        await this.rpcGate;

        return null;
    }

    public driveMessage(ws: FakeWebSocket, envelope: SubscriptionEnvelope): Promise<void> {
        return this.webSocketMessage(ws as unknown as WebSocket, JSON.stringify(envelope));
    }

    public driveClose(ws: FakeWebSocket): Promise<void> {
        return this.webSocketClose(ws as unknown as WebSocket, 1000, "test", true);
    }

    public registerSocket(ws: FakeWebSocket, attachment: SocketAttachment): void {
        this.state.acceptWebSocket(ws as unknown as WebSocket);
        ws.serializeAttachment(attachment);
    }

    protected override isPaidFunction(functionPath: string): boolean {
        return this.paidPaths.has(functionPath);
    }

    protected override prepareFunction(functionPath: string): void | Promise<void> {
        return this.prepare?.(functionPath);
    }

    /**
     * @returns the stream iterator for the registered function, or `null` when the path is unknown
     */
    protected override executeStream(
        functionPath: string,
        args: Record<string, unknown>,
        identity?: { identity?: Record<string, unknown>; userId?: string },
    ): null | { iterator: (signal: AbortSignal) => AsyncIterable<unknown> } {
        // Records what the codegen override forwards into `buildCtx` — the
        // identity the stream handler's `ctx.auth`/`rls()` actually evaluates.
        this.streamIdentities.push(identity);

        const fn = this.registered.get(functionPath);

        if (!fn) {
            return null;
        }

        return { iterator: (signal) => fn(args, signal) };
    }
}

describe("shardDO streaming queries", () => {
    let database: ReturnType<typeof createSqliteExec>;
    let sockets: FakeWebSocket[];
    let state: ShardDOState;

    beforeEach(() => {
        database = createSqliteExec();
        database.raw(`CREATE TABLE "messages" ("__id__" TEXT PRIMARY KEY, "text" TEXT)`);

        sockets = [];
        state = {
            acceptWebSocket(ws: WebSocket) {
                sockets.push(ws as unknown as FakeWebSocket);
            },
            getWebSockets(): WebSocket[] {
                return sockets as unknown as WebSocket[];
            },
            id: { name: "shard-stream" },
            storage: { sql: database.sql as unknown as ShardDOState["storage"]["sql"] },
        };
    });

    afterEach(() => {
        database.close();
    });

    it("drives an async generator into ack -> chunk frames -> complete", async () => {
        expect.assertions(4);

        const shard = new StreamShard(state, {});

        shard.registered.set("metrics:tick", async function* tickGen(_args) {
            yield { tick: 1 };
            yield { tick: 2 };
            yield { tick: 3 };
        });

        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { subs: {} });
        await shard.driveMessage(ws, { id: "stream_1", query: { functionPath: "metrics:tick" }, type: "stream" });
        await waitForTerminator(ws);

        const frames = parseFrames(ws);
        const types = frames.map((f) => f.type);

        expect(types[0]).toBe("ack");
        expect(types.filter((t) => t === "chunk")).toHaveLength(3);
        expect(types.at(-1)).toBe("complete");
        expect(frames.filter((f) => f.type === "chunk").map((f) => f.data)).toEqual([{ tick: 1 }, { tick: 2 }, { tick: 3 }]);
    });

    it("decodes wire-encoded stream args so bigint/bytes reach the handler", async () => {
        expect.assertions(2);

        const shard = new StreamShard(state, {});
        let received: Record<string, unknown> | undefined;

        shard.registered.set("metrics:echo", async function* echoGen(args) {
            received = args;
            yield { ok: true };
        });

        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { subs: {} });
        // The client wire-encodes stream args before the WS send (raw JSON.stringify
        // throws on a bigint); the DO must decodeWire them before invoking the
        // handler — mirroring the /rpc path.
        const args = encodeWire({ cursor: 42n, seed: new Uint8Array([9, 8, 7]) }) as Record<string, unknown>;

        await shard.driveMessage(ws, { id: "stream_echo", query: { args, functionPath: "metrics:echo" }, type: "stream" });
        await waitForTerminator(ws);

        expect(received?.cursor).toBe(42n);
        expect([...(received?.seed as Uint8Array)]).toEqual([9, 8, 7]);
    });

    it("malformed wire args error the stream instead of killing the socket", async () => {
        expect.assertions(4);

        const shard = new StreamShard(state, {});

        shard.registered.set("metrics:echo", async function* echoGen() {
            yield { ok: true };
        });

        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { subs: {} });

        // Past `MAX_BIGINT_DIGITS`, so `decodeWire` throws a `RangeError`. It used
        // to be called during ARGUMENT EVALUATION of `handleStream(...)` — before
        // the promise existed, so the trailing `.catch()` could not see it — and
        // neither `handleWebSocketMessage` nor `webSocketMessage` wraps this, so
        // one malformed frame was fatal to the whole hibernatable socket.
        const overlong = { cursor: ["$lunora.wire$", "bigint", "1".repeat(2000)] };

        await expect(
            shard.driveMessage(ws, {
                id: "stream_bad",
                query: { args: overlong, functionPath: "metrics:echo" },
                type: "stream",
            } as never),
        ).resolves.toBeUndefined();

        const errors = parseFrames(ws).filter((frame) => frame.type === "error");

        expect(errors).toHaveLength(1);
        // The same answer the `subscribe` / `shape_subscribe` branches give.
        expect((errors[0]?.error as { code?: string } | undefined)?.code).toBe("BAD_SUBSCRIPTION_ARGS");

        // And the socket is still live: a well-formed stream on it still runs.
        await shard.driveMessage(ws, { id: "stream_ok", query: { functionPath: "metrics:echo" }, type: "stream" });
        await waitForTerminator(ws);

        expect(parseFrames(ws).some((frame) => frame.type === "complete")).toBe(true);
    });

    it("client unsubscribe mid-stream aborts the iterator and stops further chunks", async () => {
        expect.assertions(3);

        const shard = new StreamShard(state, {});
        const yielded: number[] = [];
        const stopped = createDeferred();

        shard.registered.set("metrics:loop", async function* loopGen(_args, signal) {
            try {
                for (let index = 0; index < 100; index += 1) {
                    if (signal.aborted) {
                        return;
                    }

                    yielded.push(index);
                    yield index;
                    // Yield to the event loop so the cancel message can interleave.
                    // eslint-disable-next-line no-await-in-loop -- intentional per-yield event-loop turn
                    await new Promise<void>((resolve) => {
                        setImmediate(resolve);
                    });
                }
            } finally {
                stopped.resolve();
            }
        });

        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { subs: {} });
        await shard.driveMessage(ws, { id: "stream_2", query: { functionPath: "metrics:loop" }, type: "stream" });

        // A couple of chunks land before cancelling.
        await waitForFrames(ws, (frames) => frames.filter((f) => f.type === "chunk").length >= 2);
        await shard.driveMessage(ws, { id: "stream_2", type: "unsubscribe" });

        // The iterator has honored the abort and returned.
        await stopped.promise;

        const types = parseFrames(ws).map((f) => f.type);

        // Producer should have stopped well short of 100.
        expect(yielded.length).toBeLessThan(50);
        // Cancel acked, no "complete" frame for the aborted stream.
        expect(types).toContain("ack");
        expect(types).not.toContain("complete");
    });

    it("does not send a drained chunk or its cancellation error to a reused stream id", async () => {
        expect.assertions(3);

        vi.useFakeTimers();

        try {
            const shard = new StreamShard(state, {});
            const firstDrainRead = createDeferred();
            const secondDrainRead = createDeferred();
            const completed = createDeferred();
            let bufferedAmount = 1_048_576;
            let drainReads = 0;
            const ws = createFakeWebSocket();
            const send = ws.send.bind(ws);

            Object.defineProperty(ws, "bufferedAmount", {
                get() {
                    drainReads += 1;

                    if (drainReads === 1) {
                        firstDrainRead.resolve();
                    } else if (drainReads === 2) {
                        secondDrainRead.resolve();
                    }

                    return bufferedAmount;
                },
            });
            ws.send = (raw) => {
                send(raw);

                if ((JSON.parse(raw) as { type?: string }).type === "complete") {
                    completed.resolve();
                }
            };

            shard.registered.set("metrics:reuse", async function* reuseGen(args, signal) {
                if (args.phase === "old") {
                    yield "old-chunk";

                    await new Promise<void>((_resolve, reject) => {
                        const fail = (): void => {
                            reject(new Error("old iterator failed after unsubscribe"));
                        };

                        if (signal.aborted) {
                            fail();
                        } else {
                            signal.addEventListener("abort", fail, { once: true });
                        }
                    });
                }

                yield "new-chunk";
            });

            shard.registerSocket(ws, { subs: {} });
            await shard.driveMessage(ws, { id: "reused", query: { args: { phase: "old" }, functionPath: "metrics:reuse" }, type: "stream" });
            await firstDrainRead.promise;

            // Unsubscribe removes the id reservation while the old pump still waits on the socket drain.
            await shard.driveMessage(ws, { id: "reused", type: "unsubscribe" });
            await shard.driveMessage(ws, { id: "reused", query: { args: { phase: "new" }, functionPath: "metrics:reuse" }, type: "stream" });
            await secondDrainRead.promise;

            bufferedAmount = 0;
            await vi.advanceTimersByTimeAsync(20);
            await completed.promise;

            const frames = parseFrames(ws);

            expect(frames.filter((frame) => frame.type === "chunk" && frame.data === "old-chunk")).toHaveLength(0);
            expect(frames.filter((frame) => frame.type === "error" && frame.id === "reused")).toHaveLength(0);
            expect(frames.filter((frame) => frame.type === "chunk" && frame.data === "new-chunk")).toHaveLength(1);
        } finally {
            vi.useRealTimers();
        }
    });

    it("does not report a cancelled iterator throw against a reused stream id", async () => {
        expect.assertions(2);

        const oldNextStarted = createDeferred();
        const oldCancellationObserved = createDeferred();
        const releaseOldFailure = createDeferred();
        const oldFinished = createDeferred();
        const newChunkSent = createDeferred();
        const releaseNewCompletion = createDeferred();
        const newCompleted = createDeferred();
        const shard = new StreamShard(state, {});
        const handleStream = shard["handleStream"].bind(shard);

        // Join the real handler after its catch/finally, while keeping the public WebSocket dispatch path.
        shard["handleStream"] = async (...args) => {
            await handleStream(...args);

            if (args[3].phase === "old") {
                oldFinished.resolve();
            }
        };
        const ws = createFakeWebSocket();
        const send = ws.send.bind(ws);

        ws.send = (raw) => {
            send(raw);
            const frame = JSON.parse(raw) as { data?: unknown; type?: string };

            if (frame.type === "chunk" && frame.data === "new-chunk") {
                newChunkSent.resolve();
            } else if (frame.type === "complete") {
                newCompleted.resolve();
            }
        };

        shard.registered.set("metrics:reuse", async function* reuseGen(args, signal) {
            if (args.phase === "old") {
                oldNextStarted.resolve();
                await new Promise<void>((resolve) => {
                    if (signal.aborted) {
                        resolve();
                    } else {
                        signal.addEventListener(
                            "abort",
                            () => {
                                resolve();
                            },
                            { once: true },
                        );
                    }
                });
                oldCancellationObserved.resolve();
                await releaseOldFailure.promise;
                throw new Error("old iterator failed after unsubscribe");
            }

            yield "new-chunk";
            await releaseNewCompletion.promise;
        });

        shard.registerSocket(ws, { subs: {} });
        await shard.driveMessage(ws, { id: "reused", query: { args: { phase: "old" }, functionPath: "metrics:reuse" }, type: "stream" });
        await oldNextStarted.promise;
        await shard.driveMessage(ws, { id: "reused", type: "unsubscribe" });
        await oldCancellationObserved.promise;

        await shard.driveMessage(ws, { id: "reused", query: { args: { phase: "new" }, functionPath: "metrics:reuse" }, type: "stream" });
        await newChunkSent.promise;

        releaseOldFailure.resolve();
        await oldFinished.promise;
        releaseNewCompletion.resolve();
        await newCompleted.promise;

        expect(parseFrames(ws).filter((frame) => frame.type === "error" && frame.id === "reused")).toHaveLength(0);
        expect(parseFrames(ws).filter((frame) => frame.type === "chunk" && frame.data === "new-chunk")).toHaveLength(1);
    });

    it("does not start a stream unsubscribed while its lazy module is loading", async () => {
        expect.assertions(2);

        const shard = new StreamShard(state, {});
        let releasePreparation: (() => void) | undefined;
        let signalPreparationStarted: (() => void) | undefined;
        const preparationStarted = new Promise<void>((resolve) => {
            signalPreparationStarted = resolve;
        });
        const preparation = new Promise<void>((resolve) => {
            releasePreparation = resolve;
        });
        let iteratorStarted = false;

        shard.prepare = async () => {
            signalPreparationStarted?.();
            await preparation;
        };
        shard.registered.set("metrics:pending", async function* pending() {
            iteratorStarted = true;
            yield "never";
        });

        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { subs: {} });
        await shard.driveMessage(ws, { id: "pending", query: { functionPath: "metrics:pending" }, type: "stream" });
        await preparationStarted;

        // The active reservation makes a duplicate id visible even before a
        // stream iterator or ack exists.
        await shard.driveMessage(ws, { id: "pending", query: { functionPath: "metrics:pending" }, type: "stream" });
        await shard.driveMessage(ws, { id: "pending", type: "unsubscribe" });
        releasePreparation?.();
        await Promise.resolve();
        await Promise.resolve();

        expect(iteratorStarted).toBe(false);
        expect(parseFrames(ws).filter((frame) => frame.type === "error")).toContainEqual(
            expect.objectContaining({ error: expect.objectContaining({ code: "STREAM_ID_IN_USE" }), type: "error" }),
        );
    });

    it("does not resurrect a pending stream after its socket closes", async () => {
        expect.assertions(1);

        const shard = new StreamShard(state, {});
        let releasePreparation: (() => void) | undefined;
        let signalPreparationStarted: (() => void) | undefined;
        const preparationStarted = new Promise<void>((resolve) => {
            signalPreparationStarted = resolve;
        });
        const preparation = new Promise<void>((resolve) => {
            releasePreparation = resolve;
        });
        let iteratorStarted = false;

        shard.prepare = async () => {
            signalPreparationStarted?.();
            await preparation;
        };
        shard.registered.set("metrics:pending", async function* pending() {
            iteratorStarted = true;
            yield "never";
        });

        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { subs: {} });
        await shard.driveMessage(ws, { id: "pending", query: { functionPath: "metrics:pending" }, type: "stream" });
        await preparationStarted;
        await shard.driveClose(ws);
        releasePreparation?.();
        await Promise.resolve();
        await Promise.resolve();

        expect(iteratorStarted).toBe(false);
    });

    it("returns NOT_FOUND error when the function isn't a registered stream", async () => {
        expect.assertions(2);

        const shard = new StreamShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { subs: {} });
        await shard.driveMessage(ws, { id: "stream_3", query: { functionPath: "missing:stream" }, type: "stream" });
        await waitForTerminator(ws);

        const errorFrame = parseFrames(ws).find((f) => f.type === "error");

        expect(errorFrame).toBeDefined();
        expect((errorFrame?.error as { code?: string }).code).toBe("NOT_FOUND");
    });

    it("admin-prefixed function path is rejected before lookup", async () => {
        expect.assertions(2);

        const shard = new StreamShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { admin: true, subs: {} });
        await shard.driveMessage(ws, { id: "stream_4", query: { functionPath: "__lunora_admin__:tick" }, type: "stream" });

        const errorFrame = parseFrames(ws).find((f) => f.type === "error");

        expect(errorFrame).toBeDefined();
        expect(errorFrame?.message).toContain("public");
    });

    it("webSocketClose aborts in-flight streams bound to that socket", async () => {
        expect.assertions(1);

        const shard = new StreamShard(state, {});
        let abortedSignal: AbortSignal | undefined;

        shard.registered.set("metrics:hang", async function* hangGen(_args, signal) {
            abortedSignal = signal;

            // Yield once, then await an unresolved promise — the only way out
            // is the close-driven abort.
            yield 0;
            await new Promise<void>((resolve) => {
                signal.addEventListener("abort", () => {
                    resolve();
                });
            });
        });

        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { subs: {} });
        const driving = shard.driveMessage(ws, { id: "stream_5", query: { functionPath: "metrics:hang" }, type: "stream" });

        // Its first yield has landed, so it is parked on the abort promise.
        await waitForFrames(ws, (frames) => frames.some((f) => f.type === "chunk"));
        await shard.driveClose(ws);
        await driving;

        expect(abortedSignal?.aborted).toBe(true);
    });

    it("a handler that throws surfaces an event-shaped error frame with code + message", async () => {
        expect.assertions(4);

        const shard = new StreamShard(state, {});

        shard.registered.set("metrics:boom", async function* boomGen() {
            yield 1;
            // A full LunoraError shape (code + numeric status) is the developer-facing
            // error the redaction gate echoes; a code-only value would (correctly) be
            // redacted now, since a bare `.code` also rides Node errors like `ENOENT`.
            throw new LunoraError("FORBIDDEN", "kaboom", { status: 403 });
        });

        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { subs: {} });
        await shard.driveMessage(ws, { id: "stream_6", query: { functionPath: "metrics:boom" }, type: "stream" });
        await waitForTerminator(ws);

        const frames = parseFrames(ws);
        const errorFrame = frames.find((f) => f.type === "error");

        expect(errorFrame).toBeDefined();
        expect((errorFrame?.error as { code?: string; message?: string })?.code).toBe("FORBIDDEN");
        expect((errorFrame?.error as { code?: string; message?: string })?.message).toBe("kaboom");
        expect(frames.filter((f) => f.type === "complete")).toHaveLength(0);
    });

    it("redacts a bare (codeless) handler throw from the stream error frame", async () => {
        expect.assertions(4);

        const shard = new StreamShard(state, {});
        const sensitive = "SELECT secret_token FROM users WHERE id = 42";

        shard.registered.set("metrics:leak", async function* leakGen() {
            yield 1;
            // A plain Error with no `code` is the generic catch-all — its message
            // may carry SQL / internal identifiers and must be redacted.
            throw new Error(sensitive);
        });

        const ws = createFakeWebSocket();
        const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

        shard.registerSocket(ws, { subs: {} });
        await shard.driveMessage(ws, { id: "stream_7", query: { functionPath: "metrics:leak" }, type: "stream" });
        await waitForTerminator(ws);

        const frames = parseFrames(ws);
        const errorFrame = frames.find((f) => f.type === "error");

        expect(errorFrame).toBeDefined();
        // The raw message must not leak; the code falls back to the generic code.
        expect((errorFrame?.error as { code?: string; message?: string })?.code).toBe("INTERNAL_SERVER_ERROR");
        expect((errorFrame?.error as { code?: string; message?: string })?.message).toBe("internal error");
        // ...but it is logged server-side for diagnosis.
        expect(errorSpy).toHaveBeenCalledWith("[@lunora/do] unhandled stream error:", expect.anything());

        errorSpy.mockRestore();
    });

    it("carries a LunoraError's client-visible why on the stream error frame", async () => {
        expect.assertions(2);

        const shard = new StreamShard(state, {});

        shard.registered.set("metrics:conflict", async function* conflictGen() {
            yield 1;
            throw new LunoraError("CONFLICT", "stale", { internal: { query: "SELECT 1" }, why: "row moved" });
        });

        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { subs: {} });
        await shard.driveMessage(ws, { id: "stream_why", query: { functionPath: "metrics:conflict" }, type: "stream" });
        await waitForTerminator(ws);

        const errorFrame = parseFrames(ws).find((f) => f.type === "error");

        expect((errorFrame?.error as { code?: string })?.code).toBe("CONFLICT");
        // The explanation reaches the client; the operator-only `internal` must not.
        expect(errorFrame?.error).toStrictEqual({
            code: "CONFLICT",
            docsUrl: "https://lunora.sh/docs/errors#conflict",
            hint: resolveHint({ code: "CONFLICT" }),
            message: "stale",
            why: "row moved",
        });
    });

    it("sends no hint on a redacted stream error frame", async () => {
        expect.assertions(1);

        const shard = new StreamShard(state, {});

        shard.registered.set("metrics:boom", async function* boomGen() {
            yield 1;
            throw new LunoraError("INTERNAL", "secret path /etc/passwd");
        });

        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { subs: {} });
        await shard.driveMessage(ws, { id: "stream_boom", query: { functionPath: "metrics:boom" }, type: "stream" });
        await waitForTerminator(ws);

        expect(parseFrames(ws).find((f) => f.type === "error")?.error).toStrictEqual({ code: "INTERNAL", message: "internal error" });
    });

    // -----------------------------------------------------------------------
    // A `.stream()` handler runs under the SOCKET's identity — never the shared
    // per-request fields, which a concurrently in-flight `/rpc` owns.
    // -----------------------------------------------------------------------
    const socketAttachment: SocketAttachment = {
        connectionId: "c1",
        identity: { roles: ["member"], userId: "socket-user" },
        subs: {},
        userId: "socket-user",
    };

    it("threads the socket's identity into executeStream when nothing else is in flight", async () => {
        expect.assertions(1);

        const shard = new StreamShard(state, {});

        shard.registered.set("chat:answer", async function* answer() {
            yield { token: "hi" };
        });

        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { ...socketAttachment, subs: {} });
        await shard.driveMessage(ws, { id: "s1", query: { functionPath: "chat:answer" }, type: "stream" });
        await waitForTerminator(ws);

        // Without the explicit thread the ctx falls back to the per-request
        // fields, which no dispatch has set here: an `rls()`-scoped stream
        // would evaluate as nobody and return an empty result.
        expect(shard.streamIdentities).toEqual([{ identity: { roles: ["member"], userId: "socket-user" }, userId: "socket-user" }]);
    });

    it("does not let a concurrently in-flight /rpc's identity reach a stream handler", async () => {
        expect.assertions(2);

        const shard = new StreamShard(state, {});

        shard.registered.set("chat:answer", async function* answer() {
            yield { token: "hi" };
        });

        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { ...socketAttachment, subs: {} });

        // Park an `/rpc` for a DIFFERENT, privileged user mid-handler. The
        // stream frame below interleaves with it: the shared per-request
        // identity fields are stamped with `rpc-user`/`admin` right now.
        let releaseRpc!: () => void;

        shard.rpcGate = new Promise<void>((resolve) => {
            releaseRpc = resolve;
        });

        const rpc = shard.fetch(
            new Request("https://shard.internal/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "notes:list" }),
                headers: {
                    "content-type": "application/json",
                    "x-lunora-identity": encodeIdentityHeader({ roles: ["admin"], userId: "rpc-user" }),
                    "x-lunora-userid": encodeUserIdHeader("rpc-user"),
                },
                method: "POST",
            }),
        );

        await shard.driveMessage(ws, { id: "s2", query: { functionPath: "chat:answer" }, type: "stream" });
        await waitForTerminator(ws);

        releaseRpc();
        await rpc;

        expect(shard.streamIdentities).toHaveLength(1);
        expect(shard.streamIdentities[0]).toEqual({ identity: { roles: ["member"], userId: "socket-user" }, userId: "socket-user" });
    });

    it("refuses a paid (.x402) stream instead of serving it free", async () => {
        expect.assertions(3);

        const shard = new StreamShard(state, {});

        shard.paidPaths.add("reports:generate");
        shard.registered.set("reports:generate", async function* generate() {
            yield { row: 1 };
        });

        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { subs: {} });
        await shard.driveMessage(ws, { id: "s3", query: { functionPath: "reports:generate" }, type: "stream" });

        // The paywall lives at the origin worker, which a WS frame never
        // crosses — mirrors the `subscribe` refusal.
        expect(parseFrames(ws)).toEqual([
            {
                code: "BAD_REQUEST",
                error: {
                    code: "BAD_REQUEST",
                    docsUrl: "https://lunora.sh/docs/errors#bad_request",
                    message: 'paid (`.x402`) function "reports:generate" cannot be streamed; call it individually over /_lunora/rpc',
                },
                id: "s3",
                type: "error",
            },
        ]);
        expect(shard.streamIdentities).toHaveLength(0);
        expect(ws.sent).toHaveLength(1);
    });

    it("tears a long-running stream down when the socket's credential lapses mid-run", async () => {
        expect.assertions(3);

        // Only `Date`: the credential check reads `Date.now()`, and the pump's own turns stay real.
        vi.useFakeTimers({ now: 1_000_000, toFake: ["Date"] });

        const shard = new StreamShard(state, {});
        const expiresAt = Date.now() + 25;
        let yielded = 0;
        const stopped = createDeferred();

        shard.registered.set("metrics:tick", async function* tickGen(_args, signal) {
            try {
                for (let index = 0; index < 200 && !signal.aborted; index += 1) {
                    yielded += 1;
                    yield index;

                    // Live for the first few chunks, lapsed from then on.
                    if (index === 2) {
                        vi.setSystemTime(expiresAt);
                    }

                    // eslint-disable-next-line no-await-in-loop -- intentional per-yield event-loop turn
                    await new Promise<void>((resolve) => {
                        setImmediate(resolve);
                    });
                }
            } finally {
                stopped.resolve();
            }
        });

        const ws = createFakeWebSocket();

        try {
            // Live at the inbound check that started the stream, lapsed a few chunks
            // in — the window the one-shot inbound check structurally cannot see.
            shard.registerSocket(ws, { expiresAt, subs: {} });
            await shard.driveMessage(ws, { id: "tick", query: { functionPath: "metrics:tick" }, type: "stream" });
            await waitForFrames(ws, (sent) => sent.some((f) => f.code === "TOKEN_EXPIRED"));
            await stopped.promise;
        } finally {
            vi.useRealTimers();
        }

        const frames = parseFrames(ws);

        expect(frames.some((f) => f.code === "TOKEN_EXPIRED")).toBe(true);
        expect(frames.map((f) => f.type)).not.toContain("complete");
        expect(yielded).toBeLessThan(200);
    });

    it("sends no chunk when the revalidation window passes while the pump waits for the socket to drain", async () => {
        expect.assertions(2);

        vi.useFakeTimers({ now: 1_000_000 });

        try {
            const shard = new StreamShard(state, {});
            const drainStarted = createDeferred();
            let bufferedAmount = 1_048_576;
            const ws = createFakeWebSocket();

            Object.defineProperty(ws, "bufferedAmount", {
                get() {
                    drainStarted.resolve();

                    return bufferedAmount;
                },
            });
            shard.registered.set("metrics:slow", async function* slowGen() {
                yield "row";
            });
            shard.registerSocket(ws, { revalidateAt: 1_060_000, subs: {}, userId: "user-1" });
            await shard.driveMessage(ws, { id: "slow", query: { functionPath: "metrics:slow" }, type: "stream" });
            await drainStarted.promise;

            // The window passes while the consumer is still slow, then the buffer clears.
            vi.setSystemTime(1_060_000);
            bufferedAmount = 0;
            await vi.advanceTimersByTimeAsync(20);

            expect(parseFrames(ws).filter((frame) => frame.type === "chunk")).toHaveLength(0);
            expect(parseFrames(ws).map((frame) => frame.type)).not.toContain("complete");
        } finally {
            vi.useRealTimers();
        }
    });

    it("caps concurrent streams per socket at MAX_STREAMS_PER_SOCKET", async () => {
        expect.assertions(3);

        const cap = StreamShard.cap();
        const shard = new StreamShard(state, {});
        let started = 0;

        shard.registered.set("metrics:hold", async function* holdGen(_args, signal) {
            started += 1;
            yield { open: true };
            await parkUntilAborted(signal);
        });

        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { subs: {} });

        for (let index = 0; index < cap + 1; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- each frame must register its canceller before the next is sent
            await shard.driveMessage(ws, { id: `hold_${String(index)}`, query: { functionPath: "metrics:hold" }, type: "stream" });
        }

        const errors = parseFrames(ws).filter((f) => f.type === "error");

        expect(started).toBe(cap);
        expect(errors).toHaveLength(1);
        expect(errors[0]?.error).toStrictEqual({
            code: "TOO_MANY_STREAMS",
            docsUrl: "https://lunora.sh/docs/errors#too_many_streams",
            message: `stream cap of ${String(cap)} reached on this socket`,
        });

        await shard.driveClose(ws);
    });

    it("refuses a duplicate stream id instead of running a second pump under one cap slot", async () => {
        expect.assertions(4);

        const cap = StreamShard.cap();
        const shard = new StreamShard(state, {});
        let started = 0;
        let aborted = 0;
        const firstAborted = createDeferred();

        shard.registered.set("metrics:hold", async function* holdGen(_args, signal) {
            started += 1;
            yield { open: true };
            await parkUntilAborted(signal);
            aborted += 1;
            firstAborted.resolve();
        });

        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { subs: {} });

        // The cap reads `cancellers.size` and the id is client-chosen, so without a
        // dedup every one of these frames lands in the SAME map entry: all of them
        // pass the cap and each runs its own pump.
        for (let index = 0; index < cap + 4; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- each frame must register its canceller before the next is sent
            await shard.driveMessage(ws, { id: "same", query: { functionPath: "metrics:hold" }, type: "stream" });
        }

        const errors = parseFrames(ws).filter((f) => f.type === "error");

        expect(started).toBe(1);
        expect(errors).toHaveLength(cap + 3);
        expect(errors[0]?.error).toStrictEqual({
            code: "STREAM_ID_IN_USE",
            docsUrl: "https://lunora.sh/docs/errors#stream_id_in_use",
            message: `stream id "same" is already live on this socket`,
        });

        // The other half of the same bug: a second `set` under one id orphaned the
        // incumbent controller, so `unsubscribe` reached only the newest pump.
        await shard.driveMessage(ws, { id: "same", type: "unsubscribe" });
        await firstAborted.promise;

        expect(aborted).toBe(1);
    });
});
