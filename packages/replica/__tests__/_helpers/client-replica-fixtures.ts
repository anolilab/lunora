import Database from "better-sqlite3";

import { createBetterSqlite3Engine } from "../../src/adapters/better-sqlite3";
import { memoryByteStore } from "../../src/storage/byte-stores";
import type { ClientReplica, ClientReplicaHost } from "../../src/storage/client-replica";
import { createSnapshotStorage } from "../../src/storage/snapshot-storage";
import type { ByteStore } from "../../src/storage/types";

const LIST = { __lunoraRef: "todos:list" };
const fileOf = (identity: string): string => `lunora-replica-u-${encodeURIComponent(identity)}.sqlite`;

interface LoggedStore {
    hold: (operation: "read" | "remove" | "write") => () => void;
    inner: ByteStore;
    log: string[];
    reached: (entry: string) => Promise<void>;
    store: ByteStore;
}

interface FailingStore {
    reads: string[];
    state: { markerWrites: boolean; removes: boolean };
    store: ByteStore;
}

/** A byte store whose calls are logged, and whose `write` / `remove` can each be held until released. */
const loggedStore = (inner: ByteStore = memoryByteStore()): LoggedStore => {
    const log: string[] = [];
    const gates = new Map<string, Promise<void>>();
    let waiting: { entry: string; resolve: () => void }[] = [];

    const record = (entry: string): void => {
        log.push(entry);

        for (const waiter of waiting.filter((candidate) => candidate.entry === entry)) {
            waiter.resolve();
        }

        waiting = waiting.filter((candidate) => candidate.entry !== entry);
    };

    /** Resolves once the store has been asked for `entry` (for example `read <file>`). */
    const reached = async (entry: string): Promise<void> =>
        new Promise<void>((resolve) => {
            if (log.includes(entry)) {
                resolve();
            } else {
                waiting.push({ entry, resolve });
            }
        });

    const hold = (operation: "read" | "remove" | "write"): (() => void) => {
        let release: () => void = () => undefined;

        gates.set(
            operation,
            new Promise<void>((resolve) => {
                release = resolve;
            }),
        );

        return () => {
            release();
            gates.delete(operation);
        };
    };

    // The retirement marker of a partition rides the same store: it is neither logged nor held, so these tests keep
    // watching the partition's own file.
    const isMarker = (name: string): boolean => name.endsWith(".retired");
    const store: ByteStore = {
        read: async (name) => {
            if (isMarker(name)) {
                return inner.read(name);
            }

            record(`read ${name}`);
            await gates.get("read");

            return inner.read(name);
        },
        remove: async (name) => {
            if (!isMarker(name)) {
                record(`remove ${name}`);
                await gates.get("remove");
            }

            await inner.remove(name);
        },
        removeIfMarked: async (name, marker) => {
            record(`remove ${name}`);
            await gates.get("remove");

            return inner.removeIfMarked(name, marker);
        },
        write: async (name, bytes) => {
            if (!isMarker(name)) {
                record(`write ${name}`);
                await gates.get("write");
            }

            await inner.write(name, bytes);
        },
    };

    return { hold, inner, log, reached, store };
};

const hostFor = (overrides: Partial<ClientReplicaHost> = {}): ClientReplicaHost => {
    return {
        fingerprint: () => "subj:a",
        isWriter: () => true,
        unresolved: () => false,
        ...overrides,
    };
};

const connect = (store: ByteStore, host: ClientReplicaHost): ClientReplica =>
    createSnapshotStorage({ engine: createBetterSqlite3Engine(Database), store }).connect(host);

/** A store holding `rows` of `LIST` for `identity`, as an earlier session left them. */
const persisted = async (identity: string, rows: Record<string, unknown>[]): Promise<ByteStore> => {
    const inner = memoryByteStore();
    const earlier = connect(inner, hostFor({ fingerprint: () => identity }));

    earlier.register("k", LIST);
    await earlier.whenReady();
    earlier.confirmed("k", rows);
    await earlier.close();

    return inner;
};

/** A store whose `remove` of `file` rejects `times` times, then works. */
const removalFails = (inner: ByteStore, times: number): ByteStore => {
    let left = times;
    const store: ByteStore = {
        read: async (name) => inner.read(name),
        remove: async (name) => {
            if (left > 0) {
                left -= 1;

                throw new Error("storage unavailable");
            }

            await inner.remove(name);
        },
        removeIfMarked: async (name, marker) => {
            if (left > 0) {
                left -= 1;

                throw new Error("storage unavailable");
            }

            return inner.removeIfMarked(name, marker);
        },
        write: async (name, bytes) => inner.write(name, bytes),
    };

    return store;
};

/** A store whose `remove` and, separately, `write` of a retirement marker fail while the matching switch is on. */
const switchable = (inner: ByteStore): FailingStore => {
    const state = { markerWrites: false, removes: false };
    const reads: string[] = [];
    const store: ByteStore = {
        read: async (name) => {
            reads.push(name);

            return inner.read(name);
        },
        remove: async (name) => {
            if (state.removes) {
                throw new Error("storage unavailable");
            }

            await inner.remove(name);
        },
        removeIfMarked: async (name, marker) => {
            if (state.removes) {
                throw new Error("storage unavailable");
            }

            return inner.removeIfMarked(name, marker);
        },
        write: async (name, bytes) => {
            if (state.markerWrites && name.endsWith(".retired")) {
                throw new Error("marker unavailable");
            }

            await inner.write(name, bytes);
        },
    };

    return { reads, state, store };
};

export { connect, fileOf, hostFor, LIST, loggedStore, persisted, removalFails, switchable };
