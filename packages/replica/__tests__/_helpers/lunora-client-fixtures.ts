import type { FunctionReference, LocalReplicaStorage } from "@lunora/client";
import { LunoraClient } from "@lunora/client";
import Database from "better-sqlite3";
import { vi } from "vitest";

import { createBetterSqlite3Engine } from "../../src/adapters/better-sqlite3";
import { memoryByteStore } from "../../src/storage/byte-stores";
import type { ClientReplica } from "../../src/storage/client-replica";
import { createSnapshotStorage } from "../../src/storage/snapshot-storage";
import type { ByteStore, SnapshotEngine } from "../../src/storage/types";
import type { HarnessSocket } from "./socket-harness";
import { createSocketHarness, fnRef, jsonResponse } from "./socket-harness";

/** `LunoraClient` driving the real replica storage: the identity, offline, ordering and writer behaviour end to end. */

const LIST = fnRef("todos.list");
const TABLE = "fn_todos_list";
const fileOf = (identity: string): string => `lunora-replica-u-${encodeURIComponent(identity)}.sqlite`;
const ANON_FILE = "lunora-replica-anon.sqlite";

/** Past the 3s a tab waits for a leader to answer, and short of the 10s a socket has to open. */
const LEADER_CLAIM_MS = 3500;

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

export { ANON_FILE, closers, fileOf, LEADER_CLAIM_MS, LIST, localChanged, newClient, recorder, reload, serverSends, signedInWith, TABLE, todos, track };
export type { Recorder };
