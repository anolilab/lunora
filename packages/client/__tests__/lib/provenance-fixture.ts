import { stableWireKey } from "@lunora/wire";

import { LunoraClient } from "../../src/lunora-client";
import { createInMemoryQueryCache, queryCacheKey } from "../../src/query-cache";
import type { FunctionReference, LunoraClientOptions, QueryCacheAdapter } from "../../src/types";
import type { HarnessSocket } from "./harness";
import { createSocketHarness } from "./harness";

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

export interface ProvenanceFixture {
    /** Answer the newest socket's subscribe frame for {@link QUERY} with a `data` frame. */
    answer: (value: unknown, cursor?: number) => void;

    /**
     * The client, over the fixture's socket; with a `queryCache` it hydrates on start. `socket: false` builds
     * one with no WebSocket, whose queries take the HTTP path through `fetch`.
     */
    makeClient: (queryCache?: QueryCacheAdapter, options?: { client?: Partial<LunoraClientOptions>; fetch?: typeof fetch; socket?: boolean }) => LunoraClient;
    /** Open the newest socket. */
    open: () => void;
    /** A read cache holding what an earlier session saved for {@link QUERY}. */
    savedCache: (value?: unknown) => Promise<QueryCacheAdapter>;
    socket: () => HarnessSocket | undefined;
    sockets: HarnessSocket[];
    subscribeId: () => unknown;
}

export const createProvenanceFixture = (): ProvenanceFixture => {
    const { sockets, WebSocket } = createSocketHarness();
    const socket = (): HarnessSocket | undefined => sockets.at(-1);
    const subscribeId = (): unknown =>
        socket()
            ?.frames()
            .findLast((frame) => frame.type === "subscribe")?.id;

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
                ...(options.socket === false ? {} : { WebSocket }),
                ...options.client,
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
