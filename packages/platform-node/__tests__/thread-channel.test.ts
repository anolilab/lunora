import { LunoraError } from "@lunora/errors";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { NodeServerEnd } from "../src/node-socket-pair";
import { createNodeSocketPair, takeUpgradeClient, upgradeMarkerFor } from "../src/node-socket-pair";
import { createShardRequest } from "../src/shard-request";
import { connectThreads } from "./helpers/across-threads";

/** A network socket whose writes finish only when the test says so. */
class SlowTransport {
    public readonly closes: (number | undefined)[] = [];

    public readonly sent: unknown[] = [];

    public terminated = 0;

    #listeners: Record<string, (...parameters: unknown[]) => void> = {};

    readonly #unwritten: (() => void)[] = [];

    // eslint-disable-next-line class-methods-use-this -- the channel reads the count it keeps itself, not this
    public get bufferedAmount(): number {
        return 0;
    }

    public close(code?: number): void {
        this.closes.push(code);
        this.emit("close", code ?? 1005, Buffer.from(""));
    }

    public emit(event: string, ...parameters: unknown[]): void {
        this.#listeners[event]?.(...parameters);
    }

    public on(event: string, listener: unknown): void {
        this.#listeners[event] = listener as (...parameters: unknown[]) => void;
    }

    public send(data: unknown, onWritten?: () => void): void {
        this.sent.push(data);

        if (onWritten !== undefined) {
            this.#unwritten.push(onWritten);
        }
    }

    public terminate(): void {
        this.terminated += 1;
        this.emit("close", 1006, Buffer.from(""));
    }

    public writeAll(): void {
        for (const onWritten of this.#unwritten.splice(0)) {
            onWritten();
        }
    }
}

const startWithOneByte = (controller: ReadableStreamDefaultController<Uint8Array>): void => {
    controller.enqueue(new Uint8Array(1));
};

/** Resolve once `condition` holds. A check inside `vi.waitFor` would count as an assertion on every try. */
const until = async (condition: () => boolean): Promise<void> => {
    await vi.waitFor(() => {
        if (!condition()) {
            throw new Error("the condition never came true");
        }
    });
};

const rpc = (body: string, headers: Record<string, string> = {}): Request =>
    createShardRequest("https://shard.internal/rpc", { body, headers, method: "POST" });

describe("a shard in another thread", () => {
    const closes: (() => void)[] = [];

    afterEach(() => {
        for (const close of closes.splice(0)) {
            close();
        }
    });

    const connect = (onRequest: (key: string, request: Request) => Promise<Response>): ReturnType<typeof connectThreads> => {
        const threads = connectThreads(onRequest);

        closes.push(threads.close);

        return threads;
    };

    /** A socket whose shard is behind the channel: the shard's end, and the network's. */
    const connectSocket = async () => {
        const hub = { close: vi.fn<() => void>(), message: vi.fn<(socket: NodeServerEnd, data: ArrayBuffer | string) => void>() };
        const pair = createNodeSocketPair(hub);
        const { caller } = connect(() => Promise.resolve(upgradeMarkerFor(pair.client)));
        const response = await caller.stub("SHARD", "a").fetch(new Request("https://shard.internal/ws"));
        const client = takeUpgradeClient(response);
        const transport = new SlowTransport();

        if (client === undefined) {
            throw new Error("the response carries no client end");
        }

        return { client, hub, server: pair.server, transport };
    };

    it("answers with the status, every header and the body the shard gave", async () => {
        expect.assertions(6);

        const seen: string[] = [];
        const { caller } = connect(async (key, request) => {
            seen.push(key, request.method, request.headers.get("x-lunora-userid") ?? "", await request.text());

            const headers = new Headers({ "content-type": "application/json", "x-lunora-shard-key": "a" });

            headers.append("set-cookie", "one=1");
            headers.append("set-cookie", "two=2");

            return new Response(`{"name":"Zoë"}`, { headers, status: 201, statusText: "Made" });
        });
        const response = await caller.stub("SHARD", "tenant/42").fetch(rpc(`{"a":"ü"}`, { "x-lunora-userid": "u1" }));

        expect(seen).toStrictEqual(["tenant/42", "POST", "u1", `{"a":"ü"}`]);
        expect([response.status, response.statusText]).toStrictEqual([201, "Made"]);
        expect(response.headers.getSetCookie()).toStrictEqual(["one=1", "two=2"]);
        expect(response.headers.get("x-lunora-shard-key")).toBe("a");

        await expect(response.json()).resolves.toStrictEqual({ name: "Zoë" });

        const { caller: empty } = connect(() => Promise.resolve(new Response(null, { status: 204 })));

        await expect(empty.stub("SHARD", "a").fetch(rpc("{}"))).resolves.toHaveProperty("status", 204);
    });

    it("throws what the shard threw, with all a worker reads of a LunoraError", async () => {
        expect.assertions(3);

        const thrown: unknown[] = [
            new LunoraError("FORBIDDEN", "not yours", { data: { row: 7 }, hint: "ask", internal: { rule: "own" }, status: 418 }),
            new LunoraError("CONFLICT", "odd", { data: { callback: () => undefined } }),
            Object.assign(new TypeError("bad", { cause: Object.assign(new Error("disk full"), { code: "SQLITE_FULL" }) }), { code: "E_BAD" }),
        ];
        const { caller } = connect(() => {
            throw thrown.shift();
        });
        const failure = async (): Promise<unknown> =>
            caller
                .stub("SHARD", "a")
                .fetch(rpc("{}"))
                .then(
                    () => undefined,
                    (error: unknown) => error,
                );

        await expect(failure()).resolves.toMatchObject({
            code: "FORBIDDEN",
            data: { row: 7 },
            hint: "ask",
            internal: { rule: "own" },
            message: "not yours",
            name: "LunoraError",
            status: 418,
        });
        // What cannot be sent is left out; the caller still learns the code.
        await expect(failure()).resolves.toMatchObject({ code: "CONFLICT", data: undefined, message: "odd" });
        await expect(failure()).resolves.toMatchObject({
            cause: { code: "SQLITE_FULL", message: "disk full" },
            code: "E_BAD",
            message: "bad",
            name: "TypeError",
        });
    });

    it("lets a slow reader hold back a streamed body, and delivers it whole", async () => {
        expect.assertions(3);

        const chunk = new Uint8Array(64 * 1024).fill(7);
        let produced = 0;
        const { caller } = connect(() =>
            Promise.resolve(
                new Response(
                    new ReadableStream<Uint8Array>(
                        {
                            pull: (controller) => {
                                if (produced === 32) {
                                    controller.close();
                                } else {
                                    produced += 1;
                                    controller.enqueue(chunk);
                                }
                            },
                        },
                        { highWaterMark: 0 },
                    ),
                ),
            ),
        );
        const response = await caller.stub("SHARD", "a").fetch(rpc("{}"));

        await until(() => produced >= 4);
        // Time for a fifth chunk to be asked for, if nothing held it back.
        await new Promise((resolve) => {
            setImmediate(resolve);
        });

        expect(produced).toBe(4);

        const bytes = await response.arrayBuffer();

        expect(produced).toBe(32);
        expect(bytes.byteLength).toBe(32 * chunk.byteLength);
    });

    it("streams a request's body to the shard", async () => {
        expect.assertions(1);

        const { caller } = connect(async (_key, request) => {
            const text = await request.text();

            return Response.json(text.length);
        });
        const body = new Blob(["x".repeat(600_000)]).stream();
        const response = await caller
            .stub("SHARD", "a")
            .fetch(new Request("https://shard.internal/import", { body, duplex: "half", method: "POST" } as RequestInit));

        await expect(response.json()).resolves.toBe(600_000);
    });

    it("lets go of an upload the shard answered without reading", async () => {
        expect.assertions(3);

        const { caller, owner } = connect(() => Promise.resolve(Response.json({ error: "too large" }, { status: 413 })));
        const cancelled = vi.fn<() => void>();
        const body = new ReadableStream<Uint8Array>({
            cancel: cancelled,
            pull: (controller) => {
                controller.enqueue(new Uint8Array(64 * 1024));
            },
        });
        const response = await caller
            .stub("SHARD", "a")
            .fetch(new Request("https://shard.internal/import", { body, duplex: "half", method: "POST" } as RequestInit));

        expect(response.status).toBe(413);

        await until(() => cancelled.mock.calls.length > 0);

        expect(cancelled).toHaveBeenCalledTimes(1);

        // Nothing crosses any more: neither side still holds the upload.
        const sent = caller.sent + owner.sent;

        await new Promise((resolve) => {
            setTimeout(resolve, 20);
        });

        expect(caller.sent + owner.sent).toBe(sent);
    });

    it("refuses a close the network would refuse, in the shard that asked for it", async () => {
        expect.assertions(3);

        const { client, server, transport } = await connectSocket();

        server.send("attached");
        client.attach(transport);
        await until(() => transport.sent.length === 1);

        expect(() => {
            server.close(1000, "x".repeat(124));
        }).toThrow(RangeError);

        const { client: other, server: otherServer, transport: otherTransport } = await connectSocket();

        otherServer.send("attached");
        other.attach(otherTransport);
        await until(() => otherTransport.sent.length === 1);

        expect(() => {
            otherServer.close(1006);
        }).toThrow(RangeError);
        expect([transport.closes, otherTransport.closes]).toStrictEqual([[], []]);
    });

    it("delivers a frame larger than the limit to a client that has read everything", async () => {
        expect.assertions(1);

        const { client, server, transport } = await connectSocket();

        server.send("small");
        client.attach(transport);
        await until(() => transport.sent.length === 1);
        transport.writeAll();
        server.send("x".repeat(17 * 1024 * 1024));
        await until(() => transport.sent.length === 2 || transport.terminated > 0);

        expect(transport.terminated).toBe(0);
    });

    it("tells the shard when the reader of a stream leaves, and when a caller gives up", async () => {
        expect.assertions(2);

        const cancelled = vi.fn<() => void>();
        const aborted = vi.fn<() => void>();
        const { caller } = connect((key, request) => {
            if (key === "stream") {
                return Promise.resolve(
                    new Response(
                        new ReadableStream({
                            cancel: cancelled,
                            start: startWithOneByte,
                        }),
                    ),
                );
            }

            request.signal.addEventListener("abort", aborted);

            return Promise.withResolvers<Response>().promise;
        });
        const response = await caller.stub("SHARD", "stream").fetch(rpc("{}"));

        await response.body?.cancel();
        await until(() => cancelled.mock.calls.length > 0);

        expect(cancelled).toHaveBeenCalledTimes(1);

        const controller = new AbortController();

        caller
            .stub("SHARD", "waits")
            .fetch(createShardRequest("https://shard.internal/rpc", { body: "{}", headers: {}, method: "POST", signal: controller.signal }))
            .catch(() => undefined);
        controller.abort();
        await until(() => aborted.mock.calls.length > 0);

        expect(aborted).toHaveBeenCalledTimes(1);
    });

    it("fails what waits on a thread that is gone, and refuses new calls to it", async () => {
        expect.assertions(3);

        const { caller, owner } = connect((key) =>
            key === "stream"
                ? Promise.resolve(
                      new Response(
                          new ReadableStream({
                              start: startWithOneByte,
                          }),
                      ),
                  )
                : Promise.withResolvers<Response>().promise,
        );
        const stream = await caller.stub("SHARD", "stream").fetch(rpc("{}"));
        const waiting = caller.stub("SHARD", "waits").fetch(rpc("{}"));
        const read = stream.text();

        owner.close();

        await expect(waiting).rejects.toMatchObject({ code: "SHARD_UNAVAILABLE" });
        await expect(read).rejects.toMatchObject({ code: "SHARD_UNAVAILABLE" });
        await expect(caller.stub("SHARD", "a").fetch(rpc("{}"))).rejects.toMatchObject({ code: "SHARD_UNAVAILABLE" });
    });

    it("delivers a socket's frames in order, both ways", async () => {
        expect.assertions(2);

        const { client, hub, server, transport } = await connectSocket();

        server.send("before the handshake");
        client.attach(transport);
        // Before that the shard's end queues frames, and only so many.
        await until(() => transport.sent.length === 1);

        const sent = Array.from({ length: 500 }, (_, index) => `frame ${String(index)}`);

        for (const frame of sent) {
            server.send(frame);
            transport.emit("message", Buffer.from(frame), false);
        }

        await until(() => transport.sent.length === 501 && hub.message.mock.calls.length === 500);

        expect(transport.sent).toStrictEqual(["before the handshake", ...sent]);
        expect(hub.message.mock.calls.map(([, data]) => data)).toStrictEqual(sent);
    });

    it("sends one update to many sockets as one message", async () => {
        expect.assertions(2);

        const pairs: ReturnType<typeof createNodeSocketPair>[] = [];
        const { caller, owner } = connect(() => {
            const pair = createNodeSocketPair({ close: () => undefined, message: () => undefined });

            pairs.push(pair);

            return Promise.resolve(upgradeMarkerFor(pair.client));
        });
        const transports = await Promise.all(
            Array.from({ length: 50 }, async () => {
                const transport = new SlowTransport();

                takeUpgradeClient(await caller.stub("SHARD", "a").fetch(new Request("https://shard.internal/ws")))?.attach(transport);

                return transport;
            }),
        );

        // A call and a completed handshake for each socket.
        await until(() => owner.received === 100);

        const before = owner.sent;

        for (const { server } of pairs) {
            server.send("the update");
        }

        await until(() => transports.every((transport) => transport.sent.length > 0));

        expect(transports.map((transport) => transport.sent)).toStrictEqual(transports.map(() => ["the update"]));
        expect(owner.sent - before).toBe(1);
    });

    it("counts a frame as buffered until the network has taken it, and cuts off a client that never reads", async () => {
        expect.assertions(3);

        const { client, hub, server, transport } = await connectSocket();

        const frame = "é".repeat(40_000);

        server.send(frame);
        client.attach(transport);
        await until(() => transport.sent.length === 1);

        // Less what may be on the network already.
        expect(server.bufferedAmount).toBe(80_000 - 64 * 1024);

        transport.writeAll();
        await until(() => server.bufferedAmount === 0);

        const large = "x".repeat(9 * 1024 * 1024);

        server.send(large);
        server.send(large);

        await until(() => transport.terminated > 0);

        expect(transport.terminated).toBe(1);
        // Not a second time for the 1006 the cut-off connection then reports.
        expect(hub.close).toHaveBeenCalledExactlyOnceWith(server, 1013, "client is not reading", false);
    });

    it("reports a handshake that never completes to the shard", async () => {
        expect.assertions(1);

        const { client, hub, server } = await connectSocket();

        client.abandon();

        await until(() => hub.close.mock.calls.length > 0);

        expect(hub.close).toHaveBeenCalledWith(server, 1006, "handshake did not complete", false);
    });
});
