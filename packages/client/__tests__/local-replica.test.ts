import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { LunoraClient } from "../src/lunora-client";
import { SubscriptionRegistry } from "../src/subscription";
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
        reconcile: vi.fn<LocalReplicaPort["reconcile"]>(),
        register: vi.fn<LocalReplicaPort["register"]>(behaviour.register),
        release: vi.fn<LocalReplicaPort["release"]>(),
        rows: vi.fn<LocalReplicaPort["rows"]>(() => [{ answer: 42 }]),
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

describe("localReplica port contract", () => {
    it("refuses a port without `reconcile` when the client is built, not at its first use", () => {
        expect.assertions(1);

        const { port } = fakeStorage();
        const incomplete = Object.fromEntries(Object.entries(port).filter(([name]) => name !== "reconcile"));
        const storage: LocalReplicaStorage = { connect: () => incomplete as unknown as LocalReplicaPort };

        expect(() => newClient(storage, { crossTabSync: true })).toThrow(
            new TypeError("LunoraClient: the local replica port has no `reconcile`; update the storage package"),
        );
    });
});

describe("localReplica option absent", () => {
    it("changes nothing: mirror and the local reads are refused with a clear error", () => {
        expect.assertions(4);

        const { client } = newClient(undefined);

        expect(() => client.subscribe(LIST, {}, () => undefined, { mirror: true })).toThrow("`localReplica` option");
        expect(() => client.localQuery("SELECT 1")).toThrow("`localReplica` option");
        expect(() => client.localRows(LIST, {})).toThrow("`localReplica` option");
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

    it("retires the replica of the previous identity when the client retires it", () => {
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

    it("releases the replica's table when the last mirror opt-in leaves, though a network subscriber of the query stays", () => {
        expect.assertions(5);

        const { port, storage } = fakeStorage();
        const { client, sockets } = newClient(storage);
        const network = client.subscribe(LIST, {}, () => undefined);
        const mirror = client.subscribe(LIST, {}, () => undefined, { mirror: true });
        const key = port.register.mock.calls[0]?.[0] as string;

        serverSends(sockets[0] as HarnessSocket, [{ id: "1" }]);
        mirror();

        // The table is no longer held for a query nobody reads locally: another argument set may take it.
        expect(port.release).toHaveBeenCalledTimes(1);
        expect(port.release).toHaveBeenCalledWith(key);

        // The network subscription is untouched, and a later opt-in is handed the value it already confirmed.
        client.subscribe(LIST, {}, () => undefined, { mirror: true });

        expect(port.register).toHaveBeenLastCalledWith(key, LIST, [{ id: "1" }]);
        expect(sockets[0]?.frames().filter((frame) => frame.type === "unsubscribe")).toHaveLength(0);

        network();

        // One release per opt-in that ended; a query the network leaves last is dropped without a second one here.
        expect(port.release).toHaveBeenCalledTimes(1);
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

    it("delivers nothing to the subscribers when a local listener closes the client while the replica takes the frame", () => {
        expect.assertions(2);

        const { port, storage } = fakeStorage();
        const { client, sockets } = newClient(storage);
        const seen: unknown[] = [];

        client.subscribe(LIST, {}, (value) => seen.push(value), { mirror: true });
        // The replica wakes `subscribeLocal` listeners as it takes the frame; one of them closes the client.
        port.confirmed.mockImplementationOnce(() => {
            client.close();
        });

        serverSends(sockets[0] as HarnessSocket, [{ id: "1" }]);

        expect(port.confirmed).toHaveBeenCalledTimes(1);
        // A closed client shows its subscribers nothing more: the frame was dropped, not refolded.
        expect(seen).toStrictEqual([]);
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
        expect.assertions(7);

        const { port, storage } = fakeStorage();
        const { client } = newClient(storage);
        const listener = vi.fn<() => void>();

        expect(client.localQuery("SELECT 42 AS answer", [1])).toStrictEqual([{ answer: 42 }]);
        expect(port.query).toHaveBeenCalledWith("SELECT 42 AS answer", [1]);

        // A hook's read names the query, not a SQL string: the port gets the registry key of function, arguments and shard.
        expect(client.localRows(LIST, { list: "a" }, "tenant")).toStrictEqual([{ answer: 42 }]);
        expect(port.rows).toHaveBeenCalledWith(SubscriptionRegistry.key("todos.list", { list: "a" }, "tenant"), LIST);

        client.subscribeLocal(listener);

        expect(port.subscribe).toHaveBeenCalledWith(listener);

        await client.whenLocalReady();

        expect(port.whenReady).toHaveBeenCalledTimes(1);

        client.close();

        expect(port.close).toHaveBeenCalledTimes(1);
    });
});

describe("localReplica identity and resume", () => {
    it("tells the replica when a session probe answers, whatever the answer", async () => {
        expect.assertions(2);

        const { port, storage } = fakeStorage();
        // A 403 is no verdict on anyone: nothing is adopted, so only the probe's own settling can say the identity is known.
        const probe = vi
            .fn<typeof fetch>()
            .mockResolvedValueOnce(new Response("{}", { status: 403 }))
            .mockRejectedValueOnce(new Error("offline"));
        const { client } = newClient(storage, { fetch: probe });

        port.reconcile.mockClear();

        await client.getCurrentUser();

        expect(port.reconcile).toHaveBeenCalledTimes(1);

        // A probe that cannot reach its endpoint answers nothing, and the replica is told that it stopped waiting too.
        port.reconcile.mockClear();

        await client.getCurrentUser().catch(() => undefined);

        expect(port.reconcile).toHaveBeenCalledTimes(1);
    });

    it("tells the replica when a cookie session is named for the first time", () => {
        expect.assertions(1);

        const { port, storage } = fakeStorage();
        const { client } = newClient(storage);

        port.reconcile.mockClear();
        // Named, not changed: the previous identity is not retired, so nothing else would open the named partition.
        client.setAuthToken(null, "user-a");

        expect(port.reconcile).toHaveBeenCalledTimes(1);
    });

    it("tells the replica a client that cannot ask has settled, so a wait on it ends", async () => {
        expect.assertions(1);

        const { port, storage } = fakeStorage();
        const { client } = newClient(storage);

        client.close();
        port.reconcile.mockClear();

        // Closed, with no transport to ask over: as settled as the answer gets.
        await client.getCurrentUser();

        expect(port.reconcile).toHaveBeenCalledTimes(1);
    });

    it("leaves the replica's rows alone when a resume answers a subscription that holds no value", () => {
        expect.assertions(1);

        const { port, storage } = fakeStorage();
        const { client, sockets } = newClient(storage);

        client.subscribe(LIST, {}, () => undefined, { mirror: true });

        const [socket] = sockets as [HarnessSocket];

        socket.open();
        port.confirmed.mockClear();
        // Nothing was ever confirmed: a withdrawal here would empty rows an earlier session persisted.
        socket.receive({ cursor: 1, id: socket.frames().find((frame) => frame.type === "subscribe")?.id, type: "resume" });

        expect(port.confirmed).not.toHaveBeenCalled();
    });

    it("hands the replica the confirmed value again when the server answers a resume", () => {
        expect.assertions(2);

        const { port, storage } = fakeStorage();
        const { client, sockets } = newClient(storage);

        client.subscribe(LIST, {}, () => undefined, { mirror: true });

        const [socket] = sockets as [HarnessSocket];

        serverSends(socket, [{ id: "1" }]);

        const key = SubscriptionRegistry.key("todos.list", {});

        expect(port.confirmed).toHaveBeenLastCalledWith(key, [{ id: "1" }]);

        port.confirmed.mockClear();
        // A reconnect that resumes from the held cursor is answered with no data: the value it proves current is the base.
        socket.receive({ cursor: 1, id: socket.frames().find((frame) => frame.type === "subscribe")?.id, type: "resume" });

        expect(port.confirmed).toHaveBeenCalledExactlyOnceWith(key, [{ id: "1" }]);
    });
});

describe("localReplica claims on a follower tab", () => {
    const url = "https://app.example";
    const rows = [{ id: "1" }];
    const frame = (key: string, data: unknown, claims?: string): object => {
        return { ...(claims === undefined ? {} : { claims }), cursor: 1, data, identity: "subj:user-a", key, tabId: "leader-tab", type: "subscription-data" };
    };

    /** A signed-in follower whose leader (this test, over the channel) sends frames, and whose claims lookup answers `claims.current`. */
    const follower = (): {
        claims: { current: string };
        client: LunoraClient;
        confirmed: () => Promise<unknown[][]>;
        key: string;
        leader: BroadcastChannel;
        port: Fakes;
    } => {
        const claims = { current: "c1" };
        const { port, storage } = fakeStorage();
        const { WebSocket } = createSocketHarness();
        const client = new LunoraClient({
            crossTabSync: true,
            fetch: vi.fn<typeof fetch>(async () => jsonResponse({ claims: claims.current })),
            heartbeatIntervalMs: 0,
            localReplica: { storage },
            persistence: false,
            queryCache: false,
            url,
            WebSocket,
        });

        closers.push(() => {
            client.close();
        });
        client.setAuthToken("tok-1", "user-a");
        client.subscribe(LIST, {}, () => undefined, { mirror: true });

        const leader = new BroadcastChannel(`lunora-bridge::${url}::${client.currentIdentity() ?? "anon"}`);

        closers.push(() => {
            leader.close();
        });

        /** Resolves with every call the replica has had, once the next one lands. */
        const confirmed = async (): Promise<unknown[][]> =>
            new Promise((resolve) => {
                port.confirmed.mockImplementationOnce(() => {
                    resolve([...port.confirmed.mock.calls]);
                });
            });

        return { claims, client, confirmed, key: SubscriptionRegistry.key("todos.list", {}), leader, port };
    };

    it("empties the replica's rows when the leader relays a query result that is undefined", async () => {
        expect.assertions(2);

        const { confirmed, key, leader, port } = follower();
        const shown = confirmed();

        leader.postMessage(frame(key, rows, "c1"));

        const first = await shown;

        expect(first.at(-1)).toStrictEqual([key, rows]);

        const withdrawn = confirmed();

        leader.postMessage(frame(key, undefined));
        await withdrawn;

        expect(port.confirmed).toHaveBeenLastCalledWith(key, undefined);
    });

    it("never mirrors the marked blank a leader relays when it retires the claims", async () => {
        expect.assertions(2);

        const { confirmed, key, leader, port } = follower();
        const shown = confirmed();

        leader.postMessage(frame(key, rows, "c1"));
        await shown;
        port.confirmed.mockClear();

        // The marked blank, with no cursor, must add nothing: frames arrive in order, so the next call the replica
        // takes is the one for the frame sent after it.
        const next = confirmed();

        leader.postMessage({ blank: true, data: undefined, identity: "subj:user-a", key, tabId: "leader-tab", type: "subscription-data" });
        leader.postMessage(frame(key, rows, "c1"));
        await next;

        expect(port.confirmed).toHaveBeenCalledTimes(1);
        expect(port.confirmed).toHaveBeenLastCalledWith(key, rows);
    });

    it("takes the rows off the replica while this tab's own claims are unknown, and puts back those read under the same ones", async () => {
        expect.assertions(3);

        const { client, confirmed, key, leader, port } = follower();
        const shown = confirmed();

        leader.postMessage(frame(key, rows, "c1"));
        await shown;
        port.confirmed.mockClear();

        // A credential refresh: this tab's fingerprint is no longer known, so what was read under it is not shown.
        client.setAuthToken("tok-2", "user-a");

        expect(port.confirmed).toHaveBeenLastCalledWith(key, undefined);

        // The leader speaks again; the lookup answers the same claims, and the suspended value returns before the frame.
        const back = confirmed();

        leader.postMessage(frame(key, rows, "c1"));

        const calls = await back;

        expect(calls.at(-1)).toStrictEqual([key, rows]);
        expect(calls.map(([, value]) => value)).toStrictEqual([undefined, rows]);
    });

    it("keeps the rows off the replica when the claims it finds are not those they were read under", async () => {
        expect.assertions(2);

        const { claims, client, confirmed, key, leader, port } = follower();
        const shown = confirmed();

        leader.postMessage(frame(key, rows, "c1"));
        await shown;
        port.confirmed.mockClear();

        client.setAuthToken("tok-2", "user-a");
        claims.current = "c2";

        const narrowed = confirmed();
        const other = [{ id: "2" }];

        leader.postMessage(frame(key, other, "c2"));

        const calls = await narrowed;

        // Withdrawn, then replaced by what was read under the claims this tab holds: the old rows never come back.
        expect(calls.map(([, value]) => value)).toStrictEqual([undefined, other]);
        expect(JSON.stringify(calls)).not.toContain('"id":"1"');
    });
});
