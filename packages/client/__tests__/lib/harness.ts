import { vi } from "vitest";

import { LunoraClient } from "../../src/lunora-client";
import type { FunctionReference, PersistenceAdapter } from "../../src/types";

/** A scriptable WebSocket double: the test decides when it opens, what it receives and when it drops. */
export interface HarnessSocket {
    close: () => void;
    /** Parsed control frames sent on this socket, minus `connect` and keepalive pings. */
    frames: () => { [key: string]: unknown; id?: string; type: string }[];
    open: () => void;
    readyState: number;
    receive: (payload: unknown) => void;
    send: (data: string) => void;
    sent: string[];
    triggerClose: (event?: { code?: number; reason?: string }) => void;
    url: string;
}

export const fnRef = (reference: string): FunctionReference => {
    return { __lunoraRef: reference };
};

export const jsonResponse = (body: unknown, init: ResponseInit = {}): Response =>
    Response.json(body, { headers: { "content-type": "application/json" }, status: 200, ...init });

/** Drain pending microtasks and any timer due now (fake timers must be installed). */
export const settle = async (): Promise<void> => {
    for (let index = 0; index < 8; index += 1) {
        // eslint-disable-next-line no-await-in-loop -- intentional sequential drain of promise ticks
        await vi.advanceTimersByTimeAsync(0);
    }
};

export const createSocketHarness = ({
    emitCloseOnClose = false,
    onSocket,
}: {
    /** `close()` fires the `close` event synchronously; by default it is withheld until `triggerClose`, as in a browser. */
    emitCloseOnClose?: boolean;
    onSocket?: () => void;
} = {}): { sockets: HarnessSocket[]; WebSocket: typeof WebSocket } => {
    const sockets: HarnessSocket[] = [];

    class WS {
        public readyState = 0;

        public sent: string[] = [];

        public onclose: ((event?: unknown) => void) | null = null;

        public onerror: ((event?: unknown) => void) | null = null;

        public onmessage: ((event: { data: unknown }) => void) | null = null;

        public onopen: ((event?: unknown) => void) | null = null;

        public readonly url: string;

        private readonly listeners = new Map<string, ((event?: unknown) => void)[]>();

        public constructor(url: string) {
            this.url = url;
            sockets.push(this);
            onSocket?.();
        }

        public addEventListener(type: string, listener: (event?: unknown) => void): void {
            const existing = this.listeners.get(type) ?? [];

            existing.push(listener);
            this.listeners.set(type, existing);
        }

        public removeEventListener(type: string): void {
            this.listeners.delete(type);
        }

        public close(): void {
            this.readyState = 3;

            if (emitCloseOnClose) {
                this.triggerClose({ code: 1000 });
            }
        }

        public frames(): { [key: string]: unknown; id?: string; type: string }[] {
            return this.sent
                .filter((frame) => frame !== "lunora-ping")
                .map((frame) => JSON.parse(frame) as { [key: string]: unknown; id?: string; type: string })
                .filter((frame) => frame.type !== "connect");
        }

        public open(): void {
            this.readyState = 1;
            this.onopen?.();
            this.dispatch("open");
        }

        public receive(payload: unknown): void {
            const data = typeof payload === "string" ? payload : JSON.stringify(payload);

            this.onmessage?.({ data });
            this.dispatch("message", { data });
        }

        public send(data: string): void {
            this.sent.push(data);
        }

        public triggerClose(event?: { code?: number; reason?: string }): void {
            this.readyState = 3;
            this.onclose?.(event);
            this.dispatch("close", event);
        }

        private dispatch(type: string, event?: unknown): void {
            for (const listener of this.listeners.get(type) ?? []) {
                listener(event);
            }
        }
    }

    return { sockets, WebSocket: WS as unknown as typeof WebSocket };
};

/** Deliver one poke carrying no rows to `shapeId`, committed at `checkpoint` on top of `baseCheckpoint`. */
export const poke = (socket: HarnessSocket | undefined, shapeId: string | undefined, checkpoint: number, baseCheckpoint?: number): void => {
    const pokeId = `poke-${checkpoint.toString()}`;

    socket?.receive({ ...(baseCheckpoint === undefined ? {} : { baseCheckpoint }), epoch: "e1", pokeId, type: "pokeStart" });
    socket?.receive({ pokeId, rowsPatch: [], shapeId, type: "pokePart" });
    socket?.receive({ checkpoint, epoch: "e1", pokeId, type: "pokeEnd" });
};

/** The id of the first `shape_subscribe` sent on `socket`. */
export const shapeIdOf = (socket: HarnessSocket | undefined): string | undefined => socket?.frames().find((frame) => frame.type === "shape_subscribe")?.id;

/** A client that queues writes before its first connect, persisting them to `persistence`. Subscribes to `todos.list` unless `subscribe` is false. */
export const createQueueingClient = (
    persistence: PersistenceAdapter,
    { subscribe = true }: { subscribe?: boolean } = {},
    fetchImpl: typeof fetch = vi.fn<typeof fetch>(async () => jsonResponse({ result: { ok: true } })),
): { client: LunoraClient; fetchImpl: typeof fetch; sockets: HarnessSocket[] } => {
    const { sockets, WebSocket } = createSocketHarness();
    const client = new LunoraClient({
        fetch: fetchImpl,
        heartbeatIntervalMs: 0,
        offlineQueue: { queueBeforeFirstConnect: true },
        persistence,
        url: "http://app.test",
        WebSocket,
    });

    if (subscribe) {
        client.subscribe(fnRef("todos.list"), {}, () => undefined);
    }

    return { client, fetchImpl, sockets };
};
