import { stableWireKey } from "@lunora/wire";

import { LunoraClient } from "../../src/lunora-client";
import { createInMemoryQueryCache, queryCacheKey } from "../../src/query-cache";
import type { FunctionReference, QueryCacheAdapter } from "../../src/types";

/**
 * A real `LunoraClient` over a mock socket and an in-memory read cache, shared by the client's
 * provenance tests and every adapter's: the status they assert comes from the client's own frame
 * handling, not from a fake that would have to guess it. Test-only, imported by relative path, so
 * no adapter gains a runtime edge on the client's test tree.
 */

/** What an earlier session saved for {@link QUERY}. */
export const SAVED_AT = 1_700_000_000_000;
export const SAVED_ROWS = [{ _id: "t1", text: "saved row" }];

export const QUERY: FunctionReference = { __lunoraRef: "todos.list" };

export interface MockSocket {
    drop: () => void;
    open: () => void;
    receive: (payload: unknown) => void;
    sent: Record<string, unknown>[];
}

export const createMockWebSocket = (sockets: MockSocket[]): typeof WebSocket => {
    class WS {
        public readonly url: string;

        public readyState = 0;

        private readonly sent: Record<string, unknown>[] = [];

        private readonly listeners = new Map<string, ((event?: unknown) => void)[]>();

        public constructor(url: string) {
            this.url = url;
            sockets.push({
                drop: () => {
                    this.readyState = 3;
                    this.emit("close", { code: 1006 });
                },
                open: () => {
                    this.readyState = 1;
                    this.emit("open");
                },
                receive: (payload: unknown) => {
                    this.emit("message", { data: JSON.stringify(payload) });
                },
                sent: this.sent,
            });
        }

        public addEventListener(type: string, listener: (event?: unknown) => void): void {
            const existing = this.listeners.get(type) ?? [];

            existing.push(listener);
            this.listeners.set(type, existing);
        }

        public close(): void {
            this.readyState = 3;
        }

        public removeEventListener(type: string): void {
            this.listeners.delete(type);
        }

        public send(raw: string): void {
            this.sent.push(JSON.parse(raw));
        }

        private emit(type: string, event?: unknown): void {
            for (const listener of this.listeners.get(type) ?? []) {
                listener(event);
            }
        }
    }

    return WS as unknown as typeof WebSocket;
};

export interface ProvenanceFixture {
    /** Answer the newest socket's subscribe frame for {@link QUERY} with a `data` frame. */
    answer: (value: unknown, cursor?: number) => void;

    /**
     * The client, over the fixture's socket; with a `queryCache` it hydrates on start. `socket: false` builds
     * one with no WebSocket, whose queries take the HTTP path through `fetch`.
     */
    makeClient: (queryCache?: QueryCacheAdapter, options?: { fetch?: typeof fetch; socket?: boolean }) => LunoraClient;
    /** Open the newest socket. */
    open: () => void;
    /** A read cache holding what an earlier session saved for {@link QUERY}. */
    savedCache: (value?: unknown) => Promise<QueryCacheAdapter>;
    socket: () => MockSocket | undefined;
    sockets: MockSocket[];
    subscribeId: () => unknown;
}

export const createProvenanceFixture = (): ProvenanceFixture => {
    const sockets: MockSocket[] = [];
    const socket = (): MockSocket | undefined => sockets.at(-1);
    const subscribeId = (): unknown => socket()?.sent.findLast((message) => message.type === "subscribe")?.id;

    return {
        answer: (value, cursor = 5) => {
            socket()?.receive({ cursor, data: value, id: subscribeId(), type: "data" });
        },
        makeClient: (queryCache, options = {}) =>
            new LunoraClient({
                fetch: options.fetch ?? (async () => Response.json({})),
                heartbeatIntervalMs: 0,
                hydrateOnStart: queryCache !== undefined,
                persistence: false,
                queryCache,
                url: "http://app.test",
                ...(options.socket === false ? {} : { WebSocket: createMockWebSocket(sockets) }),
            }),
        open: () => {
            socket()?.open();
        },
        savedCache: async (value = SAVED_ROWS) => {
            const queryCache = createInMemoryQueryCache();

            await queryCache.put(queryCacheKey(QUERY.__lunoraRef, stableWireKey({})), {
                identity: null,
                serverCursor: 4,
                serverEpoch: "e1",
                ts: SAVED_AT,
                value,
            });

            return queryCache;
        },
        socket,
        sockets,
        subscribeId,
    };
};
