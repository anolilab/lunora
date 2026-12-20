import type { FunctionReference, LocalReplicaStorage } from "@lunora/client";
import { LunoraClient, SubscriptionRegistry } from "@lunora/client";
import Database from "better-sqlite3";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createBetterSqlite3Engine } from "../src/adapters/better-sqlite3";
import { memoryByteStore } from "../src/storage/byte-stores";
import type { ClientReplica } from "../src/storage/client-replica";
import LocalReplicaNotReadyError from "../src/storage/local-replica-not-ready-error";
import { createSnapshotStorage } from "../src/storage/snapshot-storage";
import type { ByteStore, SnapshotEngine } from "../src/storage/types";
import type { HarnessSocket } from "./_helpers/socket-harness";
import { createSocketHarness, fnRef, jsonResponse } from "./_helpers/socket-harness";

/** `LunoraClient` driving the real replica storage: the identity, offline, ordering and writer behaviour end to end. */

const LIST = fnRef("todos.list");
const TABLE = "fn_todos_list";
const fileOf = (identity: string): string => `lunora-replica-u-${encodeURIComponent(identity)}.sqlite`;
const ANON_FILE = "lunora-replica-anon.sqlite";

interface Recorder {
    /** Hold every database open until `release()`. */
    hold: () => () => void;
    /** Every store call, in order: `read <file>`, `write <file>`, `remove <file>`. */
    readonly log: string[];
    /** Resolves once the store has been asked for `entry`. */
    reached: (entry: string) => Promise<void>;
    /** The replicas the client connected, in order. */
    readonly replicas: ClientReplica[];
    readonly storage: LocalReplicaStorage;
    readonly store: ByteStore;
}

/** The real durable storage over better-sqlite3 and an in-memory byte store, with every store call and open observable. */
const recorder = (store: ByteStore = memoryByteStore()): Recorder => {
    const log: string[] = [];
    const replicas: ClientReplica[] = [];
    let waiting: { entry: string; resolve: () => void }[] = [];
    let gate: Promise<void> | undefined;

    const record = (entry: string): void => {
        log.push(entry);

        for (const waiter of waiting.filter((candidate) => candidate.entry === entry)) {
            waiter.resolve();
        }

        waiting = waiting.filter((candidate) => candidate.entry !== entry);
    };

    // A partition's retirement marker rides the same store; the log follows the partition's own file.
    const logged = (entry: string, name: string): void => {
        if (!name.endsWith(".retired")) {
            record(entry);
        }
    };
    const observed: ByteStore = {
        read: async (name) => {
            logged(`read ${name}`, name);

            return store.read(name);
        },
        remove: async (name) => {
            logged(`remove ${name}`, name);
            await store.remove(name);
        },
        removeIfMarked: async (name, marker) => {
            logged(`remove ${name}`, name);

            return store.removeIfMarked(name, marker);
        },
        write: async (name, bytes) => {
            logged(`write ${name}`, name);
            await store.write(name, bytes);
        },
    };
    const engine = createBetterSqlite3Engine(Database);
    // A held open is a file still being read: nothing can be served or applied until it is released.
    const gated: SnapshotEngine = {
        open: async (bytes) => {
            await gate;

            return engine.open(bytes);
        },
    };
    const inner = createSnapshotStorage({ engine: gated, store: observed });

    return {
        hold: () => {
            let release: () => void = () => undefined;

            gate = new Promise<void>((resolve) => {
                release = resolve;
            });

            return () => {
                release();
                gate = undefined;
            };
        },
        log,
        reached: async (entry) =>
            new Promise<void>((resolve) => {
                if (log.includes(entry)) {
                    resolve();
                } else {
                    waiting.push({ entry, resolve });
                }
            }),
        replicas,
        storage: {
            connect: (host, options) => {
                const replica = inner.connect(host, options);

                replicas.push(replica);

                return replica;
            },
        },
        store,
    };
};

const newClient = (
    replica: Recorder | undefined,
    options: ConstructorParameters<typeof LunoraClient>[0] extends infer O ? Partial<NonNullable<O>> : never = {},
    fetchImpl: typeof fetch = vi.fn<typeof fetch>(async () => jsonResponse({ result: null })),
): { client: LunoraClient; sockets: HarnessSocket[] } => {
    const { sockets, WebSocket } = createSocketHarness();
    const client = new LunoraClient({
        fetch: fetchImpl,
        heartbeatIntervalMs: 0,
        persistence: false,
        queryCache: false,
        url: "http://app.test",
        WebSocket,
        ...(replica === undefined ? {} : { localReplica: { storage: replica.storage } }),
        ...options,
    });

    return { client, sockets };
};

/** Open the latest socket and answer its `subscribe` for `reference` with a full frame. */
const serverSends = (socket: HarnessSocket, rows: unknown[], reference?: FunctionReference): void => {
    socket.open();

    const subscribe = socket
        .frames()
        .find((frame) => frame.type === "subscribe" && (reference === undefined || JSON.stringify(frame).includes(reference.__lunoraRef)));

    socket.receive({ cursor: 1, data: rows, id: subscribe?.id, type: "data" });
};

const todos = (client: LunoraClient): unknown[] => client.localQuery(`SELECT id, title FROM ${TABLE} ORDER BY id`);

/** Resolves on the next change to the replica of `client`. */
const localChanged = async (client: LunoraClient): Promise<void> =>
    new Promise((resolve) => {
        const stop = client.subscribeLocal(() => {
            stop();
            resolve();
        });
    });

const closers: (() => void)[] = [];

// eslint-disable-next-line vitest/require-top-level-describe -- the clients opened by every block below are closed in one file-scoped hook
afterEach(() => {
    for (const close of closers.splice(0)) {
        close();
    }

    vi.useRealTimers();
});

const track = (client: LunoraClient): LunoraClient => {
    closers.push(() => {
        client.close();
    });

    return client;
};

/** A client signed in as `user`, subscribed with `mirror: true`, whose server has sent `rows`, with the replica open. */
const signedInWith = async (
    replica: Recorder,
    rows: unknown[],
    options: Parameters<typeof newClient>[1] = {},
    user = "user-a",
): Promise<{ client: LunoraClient; sockets: HarnessSocket[] }> => {
    const made = newClient(replica, options);

    track(made.client);
    made.client.setAuthToken(`tok-${user}`, user);
    made.client.subscribe(LIST, {}, () => undefined, { mirror: true });
    serverSends(made.sockets[0] as HarnessSocket, rows);
    await made.client.whenLocalReady();

    return made;
};

/** Close `client` and wait until its replica has written everything: what a page reload leaves on disk. */
const reload = async (client: LunoraClient, replica: Recorder): Promise<void> => {
    await replica.replicas.at(-1)?.flush();
    client.close();
};

describe("localReplica", () => {
    it("serves localQuery from a cold start with no network", async () => {
        expect.assertions(3);

        const first = recorder();
        const online = await signedInWith(first, [
            { id: "1", title: "one" },
            { id: "2", title: "two" },
        ]);

        await reload(online.client, first);

        // A new page load: same store, a socket that never connects.
        const second = recorder(first.store);
        const offline = newClient(second);

        track(offline.client);
        offline.client.setAuthToken("tok-user-a", "user-a");
        await offline.client.whenLocalReady();

        expect(todos(offline.client)).toStrictEqual([
            { id: "1", title: "one" },
            { id: "2", title: "two" },
        ]);
        expect(offline.sockets.every((socket) => socket.sent.length === 0)).toBe(true);
        expect(second.log.filter((entry) => entry.startsWith("read"))).toStrictEqual([`read ${fileOf("subj:user-a")}`]);
    });

    it("applies the first network frame only after the persisted rows are in place", async () => {
        expect.assertions(4);

        const seeded = recorder();
        const seeding = await signedInWith(seeded, [
            { id: "1", title: "one" },
            { id: "2", title: "deleted while away" },
        ]);

        await reload(seeding.client, seeded);

        const replica = recorder(seeded.store);
        const release = replica.hold();
        const { client, sockets } = newClient(replica);

        track(client);
        client.setAuthToken("tok-user-a", "user-a");
        client.subscribe(LIST, {}, () => undefined, { mirror: true });
        serverSends(sockets[0] as HarnessSocket, [{ id: "1", title: "one, edited" }]);

        // The frame is in, the file is still opening: nothing can be read, nothing is applied yet.
        expect(() => todos(client)).toThrow(LocalReplicaNotReadyError);
        expect(replica.replicas).toHaveLength(1);

        release();
        await client.whenLocalReady();

        // The seeded row the server no longer sends is gone, and the edited one is updated.
        expect(todos(client)).toStrictEqual([{ id: "1", title: "one, edited" }]);
        expect(replica.log.filter((entry) => entry.startsWith("read"))).toStrictEqual([`read ${fileOf("subj:user-a")}`]);
    });

    it("applies only the latest of several frames held while the file opens", async () => {
        expect.assertions(1);

        const replica = recorder();
        const release = replica.hold();
        const { client, sockets } = newClient(replica);

        track(client);
        client.setAuthToken("tok-user-a", "user-a");
        client.subscribe(LIST, {}, () => undefined, { mirror: true });

        const socket = sockets[0] as HarnessSocket;

        serverSends(socket, [{ id: "1", title: "first" }]);
        socket.receive({ cursor: 2, data: [{ id: "1", title: "second" }], id: socket.frames().find((frame) => frame.type === "subscribe")?.id, type: "data" });

        release();
        await client.whenLocalReady();

        expect(todos(client)).toStrictEqual([{ id: "1", title: "second" }]);
    });

    it("deletes the replica and opens a fresh one for the next user on an identity switch", async () => {
        expect.assertions(5);

        const replica = recorder();
        const { client } = await signedInWith(replica, [{ id: "a1", title: "alice's" }]);

        await replica.replicas[0]?.flush();

        expect(todos(client)).toStrictEqual([{ id: "a1", title: "alice's" }]);
        await expect(replica.store.read(fileOf("subj:user-a"))).resolves.toBeDefined();

        client.setAuthToken("tok-b", "user-b");

        // Between the switch and the next replica opening nobody is served: alice's rows are not bob's to read.
        expect(() => todos(client)).toThrow(LocalReplicaNotReadyError);

        await client.whenLocalReady();

        expect(client.localQuery(`SELECT name FROM sqlite_master WHERE name = '${TABLE}'`)).toStrictEqual([]);
        await expect(replica.store.read(fileOf("subj:user-a"))).resolves.toBeUndefined();
    });

    it("deletes the replica on sign-out and serves the signed-out partition", async () => {
        expect.assertions(5);

        const replica = recorder();
        const { client } = await signedInWith(replica, [{ id: "a1", title: "alice's" }]);

        await replica.replicas[0]?.flush();

        client.setAuthToken(null, null);

        expect(() => todos(client)).toThrow(LocalReplicaNotReadyError);

        await client.whenLocalReady();
        await replica.replicas[0]?.flush();

        await expect(replica.store.read(fileOf("subj:user-a"))).resolves.toBeUndefined();
        await expect(replica.store.read(ANON_FILE)).resolves.toBeDefined();
        expect(client.localQuery(`SELECT name FROM sqlite_master WHERE name = '${TABLE}'`)).toStrictEqual([]);
        expect(replica.log.filter((entry) => entry.startsWith("read"))).toStrictEqual([`read ${fileOf("subj:user-a")}`, `read ${ANON_FILE}`]);
    });

    it("never reads another identity's file even when it is still on disk", async () => {
        expect.assertions(2);

        const seeded = recorder();
        const seeding = await signedInWith(seeded, [{ id: "a1", title: "alice's" }]);

        await reload(seeding.client, seeded);

        const replica = recorder(seeded.store);
        const { client } = newClient(replica);

        track(client);
        client.setAuthToken("tok-b", "user-b");
        await client.whenLocalReady();

        expect(client.localQuery(`SELECT name FROM sqlite_master WHERE name = '${TABLE}'`)).toStrictEqual([]);
        // Alice's file was left alone: only a retired identity is erased, and bob never was alice.
        await expect(replica.store.read(fileOf("subj:user-a"))).resolves.toBeDefined();
    });

    it("opens no replica while the identity is still unknown", async () => {
        expect.assertions(4);

        const replica = recorder();
        const { client } = newClient(replica);

        track(client);
        // A cookie app whose session has not been resolved: a `null` fingerprint may still become a user.
        client.expectIdentityResolution();

        await Promise.resolve();
        await Promise.resolve();

        expect(replica.log).toStrictEqual([]);
        expect(() => todos(client)).toThrow(LocalReplicaNotReadyError);

        client.setAuthToken("tok-a", "user-a");
        await client.whenLocalReady();

        expect(replica.log.filter((entry) => entry.startsWith("read"))).toStrictEqual([`read ${fileOf("subj:user-a")}`]);
        expect(client.localQuery(`SELECT name FROM sqlite_master WHERE name = '${TABLE}'`)).toStrictEqual([]);
    });

    it("resumes a whenLocalReady that began while the session probe was pending, when it answers signed out", async () => {
        expect.assertions(2);

        const replica = recorder();
        const probe = Promise.withResolvers<Response>();
        const { client } = newClient(
            replica,
            {},
            vi.fn<typeof fetch>(async () => probe.promise),
        );

        track(client);

        const probing = client.getCurrentUser();
        const ready = client.whenLocalReady();

        // Unknown whether a user is coming: nothing is opened yet.
        expect(replica.log).toStrictEqual([]);

        probe.resolve(jsonResponse(null));
        await probing;

        // No frame, no read and no second call: the answer alone ends the wait, on the signed-out partition.
        await expect(ready).resolves.toBeUndefined();
    }, 2000);

    it("empties the rows a follower tab read when the leader withdraws the value with a blank", async () => {
        expect.assertions(3);

        const replica = recorder();
        const { client } = newClient(replica, { crossTabSync: true });

        track(client);
        client.setAuthToken("tok-a", "user-a");
        client.subscribe(LIST, {}, () => undefined, { mirror: true });

        const leader = new BroadcastChannel(`lunora-bridge::http://app.test::${client.currentIdentity() ?? "anon"}`);

        closers.push(() => {
            leader.close();
        });

        const key = SubscriptionRegistry.key("todos.list", {});
        const frame = (data: unknown): object => {
            return { cursor: 1, data, identity: "subj:user-a", key, tabId: "leader-tab", type: "subscription-data" };
        };
        const changed = async (): Promise<void> => localChanged(client);

        await client.whenLocalReady();

        let seen = changed();

        leader.postMessage(frame([{ id: "1", title: "a" }]));
        await seen;

        expect(todos(client)).toStrictEqual([{ id: "1", title: "a" }]);

        // The leader retired the claims: the blank it relays has no stamp, and the tab commits it as the value.
        seen = changed();
        leader.postMessage(frame(undefined));
        await seen;

        expect(todos(client)).toStrictEqual([]);
        expect(client.localQuery(`SELECT name FROM sqlite_master WHERE name = '${TABLE}'`)).toStrictEqual([{ name: TABLE }]);
    });

    it("empties the rows of a function a follower tab no longer subscribes to when the leader retires the claims", async () => {
        expect.assertions(2);

        const replica = recorder();
        const { client } = newClient(replica, { crossTabSync: true });

        track(client);
        client.setAuthToken("tok-a", "user-a");

        const unsubscribe = client.subscribe(LIST, {}, () => undefined, { mirror: true });
        const leader = new BroadcastChannel(`lunora-bridge::http://app.test::${client.currentIdentity() ?? "anon"}`);

        closers.push(() => {
            leader.close();
        });

        const key = SubscriptionRegistry.key("todos.list", {});
        const changed = async (): Promise<void> => localChanged(client);

        await client.whenLocalReady();

        const seen = changed();

        leader.postMessage({ cursor: 1, data: [{ id: "1", title: "a" }], identity: "subj:user-a", key, tabId: "leader-tab", type: "subscription-data" });
        await seen;

        expect(todos(client)).toStrictEqual([{ id: "1", title: "a" }]);

        // The function was unmounted: the tab holds no subscription and no registration for it, only its mirrored rows. The
        // leader holds none either, so the only thing it relays is that the claims were retired.
        unsubscribe();

        const retired = changed();

        // The empty key is the one frame a leader relays for a claims change, whatever it still subscribes to.
        leader.postMessage({ data: undefined, identity: "subj:user-a", key: "", tabId: "leader-tab", type: "subscription-data" });
        await retired;

        expect(todos(client)).toStrictEqual([]);
    });

    it("does not hand a retired identity's rows back to subscribers when a local listener signs out mid-frame", async () => {
        expect.assertions(2);

        const replica = recorder();
        const { client, sockets } = newClient(replica);
        const seen: unknown[] = [];

        track(client);
        client.setAuthToken("tok-a", "user-a");
        client.subscribe(
            LIST,
            {},
            (rows) => {
                seen.push(rows);
            },
            { mirror: true },
        );
        await client.whenLocalReady();

        // A listener reacting to the first rows by switching user, from inside the frame that carries them.
        const stop = client.subscribeLocal(() => {
            stop();
            client.setAuthToken("tok-b", "user-b");
        });

        serverSends(sockets[0] as HarnessSocket, [{ id: "1", title: "a" }]);

        expect(client.currentIdentity()).toContain("user-b");
        expect(seen).not.toContainEqual([{ id: "1", title: "a" }]);
    });

    it("does not hand a retired identity's rows back to a follower tab's subscribers when a local listener signs out mid-frame", async () => {
        expect.assertions(2);

        const replica = recorder();
        const { client } = newClient(replica, { crossTabSync: true });
        const seen: unknown[] = [];

        track(client);
        client.setAuthToken("tok-a", "user-a");
        client.subscribe(
            LIST,
            {},
            (rows) => {
                seen.push(rows);
            },
            { mirror: true },
        );

        const leader = new BroadcastChannel(`lunora-bridge::http://app.test::${client.currentIdentity() ?? "anon"}`);

        closers.push(() => {
            leader.close();
        });

        await client.whenLocalReady();

        const stop = client.subscribeLocal(() => {
            stop();
            client.setAuthToken("tok-b", "user-b");
        });
        const switched = new Promise<void>((resolve) => {
            client.onIdentityChange(resolve);
        });

        leader.postMessage({
            cursor: 1,
            data: [{ id: "1", title: "a" }],
            identity: "subj:user-a",
            key: SubscriptionRegistry.key("todos.list", {}),
            tabId: "leader-tab",
            type: "subscription-data",
        });
        await switched;
        // The rest of the frame handler runs in the same task as the identity change.
        await Promise.resolve();

        expect(client.currentIdentity()).toContain("user-b");
        expect(seen).not.toContainEqual([{ id: "1", title: "a" }]);
    });

    it("drops a replica written under another persistenceVersion", async () => {
        expect.assertions(2);

        const seeded = recorder();
        const seeding = await signedInWith(seeded, [{ id: "1", title: "one" }], { persistenceVersion: "1" });

        await reload(seeding.client, seeded);

        const same = newClient(recorder(seeded.store), { persistenceVersion: "1" });

        track(same.client);
        same.client.setAuthToken("tok-user-a", "user-a");
        await same.client.whenLocalReady();

        expect(todos(same.client)).toStrictEqual([{ id: "1", title: "one" }]);

        const bumped = newClient(recorder(seeded.store), { persistenceVersion: "2" });

        track(bumped.client);
        bumped.client.setAuthToken("tok-user-a", "user-a");
        await bumped.client.whenLocalReady();

        expect(bumped.client.localQuery(`SELECT name FROM sqlite_master WHERE name = '${TABLE}'`)).toStrictEqual([]);
    });

    it("shows confirmed server state only: an optimistic write reaches the replica with its confirming frame", async () => {
        expect.assertions(3);

        const seen: unknown[] = [];
        const replica = recorder();
        const { client, sockets } = newClient(
            replica,
            {},
            vi.fn<typeof fetch>(
                async () =>
                    await new Promise<Response>(() => {
                        /* the write never confirms */
                    }),
            ),
        );

        track(client);
        client.setAuthToken("tok-a", "user-a");
        client.subscribe(LIST, {}, (value) => seen.push(value), { mirror: true });
        serverSends(sockets[0] as HarnessSocket, [{ id: "1", title: "one" }]);
        await client.whenLocalReady();

        client
            .mutation(
                fnRef("todos.add"),
                { title: "two" },
                {
                    optimisticUpdate: (store) => {
                        store.setQuery(LIST, {}, [
                            { id: "1", title: "one" },
                            { id: "2", title: "two" },
                        ]);
                    },
                },
            )
            .catch(() => undefined);

        // The subscriber sees the optimistic row; the replica does not.
        expect(seen.at(-1)).toStrictEqual([
            { id: "1", title: "one" },
            { id: "2", title: "two" },
        ]);
        expect(todos(client)).toStrictEqual([{ id: "1", title: "one" }]);

        const socket = sockets[0] as HarnessSocket;

        socket.receive({
            cursor: 2,
            data: [
                { id: "1", title: "one" },
                { id: "2", title: "two" },
            ],
            id: socket.frames().find((frame) => frame.type === "subscribe")?.id,
            type: "data",
        });

        expect(todos(client)).toHaveLength(2);
    });

    it("refuses a second argument set of a mirrored function and keeps the first working", async () => {
        expect.assertions(3);

        const replica = recorder();
        const { client, sockets } = newClient(replica);

        track(client);
        client.setAuthToken("tok-a", "user-a");
        client.subscribe(LIST, { list: "a" }, () => undefined, { mirror: true });

        expect(() => client.subscribe(LIST, { list: "b" }, () => undefined, { mirror: true })).toThrow("already mirrored with other arguments");

        serverSends(sockets[0] as HarnessSocket, [{ id: "1", title: "one" }]);
        await client.whenLocalReady();

        expect(todos(client)).toStrictEqual([{ id: "1", title: "one" }]);
        // The same arguments again join the same registration.
        expect(() => client.subscribe(LIST, { list: "a" }, () => undefined, { mirror: true })).not.toThrow();
    });

    it("notifies subscribeLocal when rows change and when the replica opens", async () => {
        expect.assertions(2);

        const replica = recorder();
        const { client, sockets } = newClient(replica);
        const listener = vi.fn<() => void>();

        track(client);
        client.subscribeLocal(listener);
        client.setAuthToken("tok-a", "user-a");
        client.subscribe(LIST, {}, () => undefined, { mirror: true });
        await client.whenLocalReady();

        const afterOpen = listener.mock.calls.length;

        serverSends(sockets[0] as HarnessSocket, [{ id: "1", title: "one" }]);

        expect(afterOpen).toBeGreaterThan(0);
        expect(listener.mock.calls.length).toBeGreaterThan(afterOpen);
    });

    it("opens as a non-writer until this tab leads, then persists", async () => {
        expect.assertions(2);

        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });

        const replica = recorder();
        const { client, sockets } = newClient(replica, { crossTabSync: true });

        track(client);
        client.setAuthToken("tok-a", "user-a");
        client.subscribe(LIST, {}, () => undefined, { mirror: true });

        await vi.advanceTimersByTimeAsync(0);
        await client.whenLocalReady();
        await replica.replicas[0]?.flush();

        // Opened while another tab might lead: this one does not write, not even the fresh file.
        expect(replica.log.filter((entry) => entry.startsWith("write"))).toStrictEqual([]);

        // No other tab answers the claim, so this one takes the lead, opens its socket and persists the first frame.
        await vi.advanceTimersByTimeAsync(60_000);
        serverSends(sockets.at(-1) as HarnessSocket, [{ id: "1", title: "one" }]);
        await replica.replicas[0]?.flush();

        expect(replica.log.filter((entry) => entry.startsWith("write"))).toStrictEqual([`write ${fileOf("subj:user-a")}`]);
    });

    it("rejects the option inside a Cloudflare Worker", () => {
        expect.assertions(1);

        vi.stubGlobal("navigator", { userAgent: "Cloudflare-Workers" });

        try {
            expect(() => newClient(recorder())).toThrow("not supported inside a Cloudflare Worker");
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it("reports a storage that fails to open from whenLocalReady and localQuery", async () => {
        expect.assertions(3);

        const failing = createSnapshotStorage({
            engine: {
                open: async () => {
                    throw new Error("disk unavailable");
                },
            },
            store: memoryByteStore(),
        });
        const { sockets, WebSocket } = createSocketHarness();
        const client = new LunoraClient({
            fetch: vi.fn<typeof fetch>(),
            heartbeatIntervalMs: 0,
            localReplica: { storage: failing },
            persistence: false,
            queryCache: false,
            url: "http://app.test",
            WebSocket,
        });

        track(client);

        await expect(client.whenLocalReady()).rejects.toThrow("disk unavailable");
        expect(() => client.localQuery("SELECT 1")).toThrow(LocalReplicaNotReadyError);
        expect(sockets).toHaveLength(0);
    });

    it("persists on close and keeps the file", async () => {
        expect.assertions(2);

        const replica = recorder();
        const { client } = await signedInWith(replica, [{ id: "1", title: "one" }]);

        await replica.replicas[0]?.flush();
        client.close();

        expect(() => todos(client)).toThrow(LocalReplicaNotReadyError);
        await expect(replica.store.read(fileOf("subj:user-a"))).resolves.toBeDefined();
    });
});
