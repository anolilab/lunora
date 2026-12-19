import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { LunoraClient } from "../src/lunora-client";
import type { LocalReplicaHost, LocalReplicaPort, LocalReplicaStorage } from "../src/types";
import type { HarnessSocket } from "./lib/harness";
import { createSocketHarness, fnRef, jsonResponse } from "./lib/harness";

/**
 * The client's end of the local replica: what it asks of the port and when. The replica behind the port (identity
 * partitioning, deletion on sign-out, frame ordering, the writer role) is tested in `@lunora/replica`, which drives a
 * real `LunoraClient` over a real database.
 */

const LIST = fnRef("todos.list");

type Connect = LocalReplicaStorage["connect"];
type Fakes = { [Name in keyof LocalReplicaPort]: ReturnType<typeof vi.fn> };

interface FakeStorage {
    connected: { host: LocalReplicaHost; options: Parameters<Connect>[1] }[];
    port: Fakes;
    storage: LocalReplicaStorage;
}

/** A port that records every call, handed to the client through `storage.connect`. */
const fakeStorage = (behaviour: { register?: LocalReplicaPort["register"] } = {}): FakeStorage => {
    const port: Fakes = {
        close: vi.fn<LocalReplicaPort["close"]>(),
        confirmed: vi.fn<LocalReplicaPort["confirmed"]>(),
        identityRetired: vi.fn<LocalReplicaPort["identityRetired"]>(),
        query: vi.fn<LocalReplicaPort["query"]>(() => [{ answer: 42 }] as never),
        register: vi.fn<LocalReplicaPort["register"]>(behaviour.register),
        release: vi.fn<LocalReplicaPort["release"]>(),
        subscribe: vi.fn<LocalReplicaPort["subscribe"]>(() => () => undefined),
        whenReady: vi.fn<LocalReplicaPort["whenReady"]>(async () => undefined),
    };
    const connected: FakeStorage["connected"] = [];

    return {
        connected,
        port,
        storage: {
            connect: (host, options) => {
                connected.push({ host, options });

                return port as unknown as LocalReplicaPort;
            },
        },
    };
};

const closers: (() => void)[] = [];

const newClient = (
    storage: LocalReplicaStorage | undefined,
    options: Partial<ConstructorParameters<typeof LunoraClient>[0]> = {},
): { client: LunoraClient; sockets: HarnessSocket[] } => {
    const { sockets, WebSocket } = createSocketHarness();
    const client = new LunoraClient({
        fetch: vi.fn<typeof fetch>(async () => jsonResponse({ result: null })),
        heartbeatIntervalMs: 0,
        persistence: false,
        queryCache: false,
        url: "http://app.test",
        WebSocket,
        ...(storage === undefined ? {} : { localReplica: { storage, tables: { fn_todos_list: { primaryKey: "id" } } } }),
        ...options,
    });

    closers.push(() => {
        client.close();
    });

    return { client, sockets };
};

/** Open the socket and answer its `subscribe` with a full frame. */
const serverSends = (socket: HarnessSocket, rows: unknown[]): void => {
    socket.open();
    socket.receive({ cursor: 1, data: rows, id: socket.frames().find((frame) => frame.type === "subscribe")?.id, type: "data" });
};

const hostOf = (fake: FakeStorage): LocalReplicaHost => (fake.connected[0] as FakeStorage["connected"][number]).host;

// eslint-disable-next-line vitest/require-top-level-describe -- the clients opened by every block below are closed in one file-scoped hook
afterEach(() => {
    for (const close of closers.splice(0)) {
        close();
    }

    vi.useRealTimers();
});

describe("localReplica option absent", () => {
    it("changes nothing: mirror and the local reads are refused with a clear error", () => {
        expect.assertions(3);

        const { client } = newClient(undefined);

        expect(() => client.subscribe(LIST, {}, () => undefined, { mirror: true })).toThrow("`localReplica` option");
        expect(() => client.localQuery("SELECT 1")).toThrow("`localReplica` option");
        expect(() => client.subscribeLocal(() => undefined)).toThrow("`localReplica` option");
    });

    it("never imports the replica package, so an app that does not opt in pays no bytes", () => {
        expect.assertions(1);

        const files: string[] = [];
        const walk = (directory: string): void => {
            for (const entry of readdirSync(directory)) {
                const path = join(directory, entry);

                if (statSync(path).isDirectory()) {
                    walk(path);
                } else if (path.endsWith(".ts")) {
                    files.push(path);
                }
            }
        };

        walk(join(import.meta.dirname, "..", "src"));

        const importing = files.filter((file) => /(?:from|import\()\s*["']@lunora\/replica/u.test(readFileSync(file, "utf8")));

        expect(importing).toStrictEqual([]);
    });

    it("subscribes a query without mirror exactly as before", () => {
        expect.assertions(1);

        const { client } = newClient(undefined);

        expect(() => client.subscribe(LIST, {}, () => undefined)).not.toThrow();
    });
});

describe("localReplica port", () => {
    it("connects once with the tables and the persistence version, and the host answers for the client", () => {
        expect.assertions(6);

        const fake = fakeStorage();
        const { client } = newClient(fake.storage, { persistenceVersion: "7" });

        expect(fake.connected).toHaveLength(1);
        expect(fake.connected[0]?.options).toStrictEqual({ tables: { fn_todos_list: { primaryKey: "id" } }, version: "7" });
        // No auth in play: signed out is an identity of its own, and this client is its own writer.
        expect(hostOf(fake).fingerprint()).toBeNull();
        expect(hostOf(fake).unresolved()).toBe(false);
        expect(hostOf(fake).isWriter()).toBe(true);

        client.setAuthToken("tok-a", "user-a");

        expect(hostOf(fake).fingerprint()).toBe("subj:user-a");
    });

    it("reports the identity as unknown while a `null` fingerprint may still become a user", () => {
        expect.assertions(2);

        const fake = fakeStorage();
        const { client } = newClient(fake.storage);

        client.expectIdentityResolution();

        expect(hostOf(fake).unresolved()).toBe(true);

        client.setAuthToken("tok-a", "user-a");

        // A named user is an identity whatever may still be in flight.
        expect(hostOf(fake).fingerprint()).toBe("subj:user-a");
    });

    it("retires the replica of the previous identity when the client retires it, whichever route led there", () => {
        expect.assertions(2);

        const { port, storage } = fakeStorage();
        const { client } = newClient(storage);

        client.setAuthToken("tok-a", "user-a");

        expect(port.identityRetired).not.toHaveBeenCalled();

        client.setAuthToken("tok-b", "user-b");

        expect(port.identityRetired).toHaveBeenCalledTimes(1);
    });

    it("registers a mirrored query before the subscription exists, so a refusal changes nothing", () => {
        expect.assertions(3);

        const { port, storage } = fakeStorage({
            register: () => {
                throw new Error("already mirrored with other arguments");
            },
        });
        const { client, sockets } = newClient(storage);

        expect(() => client.subscribe(LIST, { list: "b" }, () => undefined, { mirror: true })).toThrow("already mirrored with other arguments");
        expect(port.register).toHaveBeenCalledWith(expect.stringContaining("todos.list"), LIST, undefined);
        // Nothing was subscribed: no socket was even asked for.
        expect(sockets).toHaveLength(0);
    });

    it("hands the replica each confirmed frame, and releases the query when its last subscriber leaves", () => {
        expect.assertions(4);

        const { port, storage } = fakeStorage();
        const { client, sockets } = newClient(storage);
        const stop = client.subscribe(LIST, {}, () => undefined, { mirror: true });
        const key = port.register.mock.calls[0]?.[0] as string;

        serverSends(sockets[0] as HarnessSocket, [{ id: "1" }]);

        expect(port.confirmed).toHaveBeenCalledWith(key, [{ id: "1" }]);

        // A second subscriber to the same query hands over the value the first one already confirmed.
        const second = client.subscribe(LIST, {}, () => undefined, { mirror: true });

        expect(port.register).toHaveBeenLastCalledWith(key, LIST, [{ id: "1" }]);

        stop();

        expect(port.release).not.toHaveBeenCalled();

        second();

        expect(port.release).toHaveBeenCalledWith(key);
    });

    it("hands over only the server's value: an optimistic write is not a confirmed frame", () => {
        expect.assertions(2);

        const { port, storage } = fakeStorage();
        const { client, sockets } = newClient(storage);

        client.subscribe(LIST, {}, () => undefined, { mirror: true });
        serverSends(sockets[0] as HarnessSocket, [{ id: "1" }]);
        port.confirmed.mockClear();

        client
            .mutation(
                fnRef("todos.add"),
                { title: "two" },
                {
                    optimisticUpdate: (store) => {
                        store.setQuery(LIST, {}, [{ id: "1" }, { id: "2" }]);
                    },
                },
            )
            .catch(() => undefined);

        expect(port.confirmed).not.toHaveBeenCalled();

        const socket = sockets[0] as HarnessSocket;

        socket.receive({ cursor: 2, data: [{ id: "1" }, { id: "2" }], id: socket.frames().find((frame) => frame.type === "subscribe")?.id, type: "data" });

        expect(port.confirmed).toHaveBeenCalledWith(expect.any(String), [{ id: "1" }, { id: "2" }]);
    });

    it("answers for the cross-tab role: not the writer until this tab leads", async () => {
        expect.assertions(2);

        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });

        const fake = fakeStorage();

        newClient(fake.storage, { crossTabSync: true });

        expect(hostOf(fake).isWriter()).toBe(false);

        // No other tab answers the claim, so this one takes the lead.
        await vi.advanceTimersByTimeAsync(60_000);

        expect(hostOf(fake).isWriter()).toBe(true);
    });

    it("delegates the local reads and closes the replica with the client", async () => {
        expect.assertions(5);

        const { port, storage } = fakeStorage();
        const { client } = newClient(storage);
        const listener = vi.fn<() => void>();

        expect(client.localQuery("SELECT 42 AS answer", [1])).toStrictEqual([{ answer: 42 }]);
        expect(port.query).toHaveBeenCalledWith("SELECT 42 AS answer", [1]);

        client.subscribeLocal(listener);

        expect(port.subscribe).toHaveBeenCalledWith(listener);

        await client.whenLocalReady();

        expect(port.whenReady).toHaveBeenCalledTimes(1);

        client.close();

        expect(port.close).toHaveBeenCalledTimes(1);
    });
});
