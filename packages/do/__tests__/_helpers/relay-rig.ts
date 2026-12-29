import type { SocketAttachment } from "@lunora/shard-engine";
import { onTestFinished } from "vitest";

import type { ShardDO, ShardDOState } from "../../src/shard-do";
import createSqliteExec from "./node-sqlite";

const OWNER = "room-1";
const RELAY = `${OWNER}::relay::0`;

interface Frame {
    code?: string;
    cursor?: number;
    data?: unknown;
    delta?: unknown;
    epoch?: string;
    error?: { code: string; message: string; retryAfterMs?: number };
    id?: string;
    lastMutationId?: number;
    reset?: boolean;
    rowsPatch?: { key: string; op: string }[];
    shapeId?: string;
    topic?: string;
    type: string;
}

const isValue = (frame: Frame): boolean => frame.type === "data" || frame.type === "delta";

/** Round-trips the hibernation attachment and lets a test wait for a frame rather than for time to pass. */
class RelaySocket {
    /** The code the server closed this socket with. */
    public closedWith: number | undefined;

    public readonly frames: Frame[] = [];

    private attachment: unknown;

    private readonly waiters = new Set<() => void>();

    public constructor(initial: Partial<SocketAttachment>) {
        this.attachment = { subs: {}, ...initial };
    }

    public close(code?: number): void {
        this.closedWith = code;
    }

    public deserializeAttachment(): unknown {
        return structuredClone(this.attachment);
    }

    public send(data: string): void {
        this.frames.push(JSON.parse(data) as Frame);

        for (const waiter of this.waiters) {
            waiter();
        }
    }

    public serializeAttachment(value: unknown): void {
        this.attachment = structuredClone(value);
    }

    /** Resolve once `count` frames for `id` match, in the order they arrived. */
    public async until(id: string, match: (frame: Frame) => boolean, count = 1): Promise<Frame[]> {
        return this.untilFrames((frame) => frame.id === id && match(frame), count);
    }

    /** As {@link RelaySocket.until}, for frames that carry no id, such as whispers. */
    public async untilFrames(match: (frame: Frame) => boolean, count = 1): Promise<Frame[]> {
        const found = (): Frame[] => this.frames.filter((frame) => match(frame));

        if (found().length < count) {
            await new Promise<void>((resolve) => {
                const check = (): void => {
                    if (found().length >= count) {
                        this.waiters.delete(check);
                        resolve();
                    }
                };

                this.waiters.add(check);
            });
        }

        return found();
    }

    /** The data of the `count`th value sent for `id`, once it has arrived. */
    public async value(id: string, count = 1): Promise<unknown> {
        const frames = await this.until(id, isValue, count);

        return frames[count - 1]?.data;
    }
}

interface RelayRigSocket {
    close: () => Promise<void>;
    send: (envelope: Record<string, unknown>) => Promise<void>;
    socket: RelaySocket;
}

interface RelayRig<Shard> {
    alarms: number[];
    /** Break every streamed response body still open, as a lost link or a dead owner does: the relay's read fails, and the owner sees a cancel. */
    cut: () => Promise<void>;
    drop: { matches?: (frameType: string) => boolean };
    hibernateOwner: () => void;
    hibernateRelay: () => void;
    open: (attachment: Partial<SocketAttachment>, on?: "owner" | "relay") => RelayRigSocket;
    peers: { owner: Shard; relay: Shard };
    posts: string[];
}

/**
 * An owner and one of its relays, each a real `ShardDO` over its own SQLite, wired to reach the other in-process. `drop` loses a
 * control frame before it arrives; `posts` lists the type of every one sent.
 *
 * Only the first instance of each DO is told its namespace binding, as the runtime does on a WebSocket upgrade. One rebuilt by
 * `hibernate*` is not: a socket frame, an alarm and an `/rpc` call do not carry it.
 */
const makeRelayRig = <Shard extends ShardDO>(
    create: (role: "owner" | "relay", state: ShardDOState, env: unknown) => Shard,
    env: Record<string, unknown> = {},
): RelayRig<Shard> => {
    const drop: RelayRig<Shard>["drop"] = {};
    const posts: string[] = [];
    const alarms: number[] = [];
    const peers = {} as { owner: Shard; relay: Shard };
    const bodies = new Set<() => Promise<void>>();

    /** Pass a body through unbuffered, so a test can cut it without changing how fast the other side reads. */
    const cuttable = (response: Response): Response => {
        const reader = response.body?.getReader();

        if (reader === undefined) {
            return response;
        }

        const body = new ReadableStream<Uint8Array>(
            {
                cancel: (reason) => reader.cancel(reason),
                pull: async (controller) => {
                    const { done, value } = await reader.read();

                    if (done) {
                        controller.close();
                    } else {
                        controller.enqueue(value);
                    }
                },
                start: (controller) => {
                    bodies.add(async () => {
                        controller.error(new Error("network lost"));
                        await reader.cancel();
                    });
                },
            },
            { highWaterMark: 0 },
        );

        return new Response(body, response);
    };
    const sockets: { owner: RelaySocket[]; relay: RelaySocket[] } = { owner: [], relay: [] };

    const builder = (role: "owner" | "relay"): (() => void) => {
        const database = createSqliteExec();

        onTestFinished(() => {
            database.close();
        });

        const state = {
            acceptWebSocket() {},
            getWebSockets: () => sockets[role],
            id: { name: role === "owner" ? OWNER : RELAY },
            storage: {
                setAlarm: async (at: number) => {
                    alarms.push(at);
                },
                sql: database.sql as unknown as ShardDOState["storage"]["sql"],
            },
        } as unknown as ShardDOState;
        // The name is ignored: each DO has one sibling.
        const sibling = {
            fetch: async (url: string, init: RequestInit): Promise<Response> => {
                const { type } = JSON.parse(init.body as string) as { type: string };

                posts.push(type);

                if (drop.matches?.(type) === true) {
                    throw new Error("network lost");
                }

                const response = await peers[role === "owner" ? "relay" : "owner"].fetch(new Request(url, init));

                return type === "relay_stream_open" ? cuttable(response) : response;
            },
        };

        return () => {
            peers[role] = create(role, state, { ...env, SHARD: { get: () => sibling, idFromName: (name: string) => name } });
        };
    };
    const hibernateOwner = builder("owner");
    const hibernateRelay = builder("relay");

    hibernateOwner();
    hibernateRelay();
    Object.assign(peers.owner, { shardBinding: "SHARD" });
    Object.assign(peers.relay, { shardBinding: "SHARD" });

    const open = (attachment: Partial<SocketAttachment>, on: "owner" | "relay" = "relay"): RelayRigSocket => {
        const socket = new RelaySocket({ connectionId: `conn-${String(sockets.owner.length + sockets.relay.length)}`, ...attachment });
        const held = sockets[on];

        held.push(socket);

        return {
            close: async (): Promise<void> => {
                held.splice(held.indexOf(socket), 1);
                await peers[on].webSocketClose(socket as unknown as WebSocket, 1000, "", true);
            },
            send: (envelope: Record<string, unknown>): Promise<void> => peers[on].webSocketMessage(socket as unknown as WebSocket, JSON.stringify(envelope)),
            socket,
        };
    };

    const cut = async (): Promise<void> => {
        const ends = [...bodies];

        bodies.clear();
        await Promise.all(ends.map((end) => end()));
    };

    return { alarms, cut, drop, hibernateOwner, hibernateRelay, open, peers, posts };
};

export type { Frame };
export { isValue, makeRelayRig, OWNER, RelaySocket };
