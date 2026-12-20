import type { ByteStore } from "./types";

/**
 * A {@link ByteStore} held in memory. Nothing survives the page, so it is for
 * tests and for an app that wants the storage contract without durability.
 * @experimental
 */
const memoryByteStore = (): ByteStore => {
    const files = new Map<string, Uint8Array>();

    return {
        // eslint-disable-next-line @typescript-eslint/require-await -- the contract is async; memory answers at once
        async read(name) {
            const bytes = files.get(name);

            return bytes === undefined ? undefined : new Uint8Array(bytes);
        },
        // eslint-disable-next-line @typescript-eslint/require-await -- the contract is async; memory answers at once
        async remove(name) {
            files.delete(name);
        },
        // eslint-disable-next-line @typescript-eslint/require-await -- the contract is async; memory answers at once
        async removeIfMarked(name, marker) {
            // No await between the check and the delete: nothing else runs in between.
            if (!files.has(marker)) {
                return false;
            }

            files.delete(name);

            return true;
        },
        // eslint-disable-next-line @typescript-eslint/require-await -- the contract is async; memory answers at once
        async write(name, bytes) {
            files.set(name, new Uint8Array(bytes));
        },
    };
};

/**
 * The slice of the Web Locks API the OPFS store takes: run `callback` while holding the exclusive lock `name`, shared
 * by every tab and worker of the origin.
 * @experimental
 */
interface OpfsLocks {
    request: <T>(name: string, callback: () => Promise<T>) => Promise<T>;
}

/**
 * The slice of a File System Access directory handle the OPFS store reads.
 * @experimental
 */
interface OpfsDirectory {
    getFileHandle: (
        name: string,
        options?: { create?: boolean },
    ) => Promise<{
        createWritable: () => Promise<{ abort?: () => Promise<void>; close: () => Promise<void>; write: (data: Uint8Array) => Promise<void> }>;
        getFile: () => Promise<{ arrayBuffer: () => Promise<ArrayBuffer> }>;
    }>;
    removeEntry: (name: string) => Promise<void>;
}

const isNotFound = (error: unknown): boolean => typeof error === "object" && error !== null && (error as { name?: unknown }).name === "NotFoundError";

const originPrivateDirectory = async (): Promise<OpfsDirectory> => {
    // eslint-disable-next-line n/no-unsupported-features/node-builtins -- a browser global, read defensively so a non-browser host gets a clear error
    const storage = (globalThis as { navigator?: { storage?: { getDirectory?: () => Promise<OpfsDirectory> } } }).navigator?.storage;

    if (storage?.getDirectory === undefined) {
        throw new Error("@lunora/replica: the origin-private file system is not available in this environment");
    }

    return storage.getDirectory();
};

/**
 * A {@link ByteStore} on the browser's origin-private file system. A write goes to
 * a swap file the browser commits on `close`, so a page killed mid-write leaves the
 * previous snapshot intact.
 *
 * `createWritable` on the main thread needs a browser that ships it there (Chromium,
 * Firefox, Safari 26+); an older one throws on the first write, and
 * {@link indexedDbByteStore} is the store to use instead.
 *
 * OPFS has no delete that is conditional on another file, so `removeIfMarked` runs under a Web Lock that `write` and
 * `remove` of the same name take too. Where `navigator.locks` is missing it rejects instead of deleting unguarded.
 * @param options Where to look for the directory.
 * @param options.directory Resolves the directory the files live in. Defaults to
 * `navigator.storage.getDirectory()`.
 * @param options.locks The Web Locks API. Defaults to `navigator.locks`.
 * @experimental
 */
const opfsByteStore = (options: { directory?: () => Promise<OpfsDirectory>; locks?: OpfsLocks } = {}): ByteStore => {
    const directory = options.directory ?? originPrivateDirectory;
    // eslint-disable-next-line n/no-unsupported-features/node-builtins -- a browser global, read lazily so a non-browser host only fails when it asks for a lock
    const locksOf = (): OpfsLocks | undefined => options.locks ?? (globalThis as { navigator?: { locks?: OpfsLocks } }).navigator?.locks;
    // Serialised with `removeIfMarked` of the same name where locks exist; without them there is nothing to serialise against.
    const locked = async <T>(name: string, run: () => Promise<T>): Promise<T> => {
        const locks = locksOf();

        return locks === undefined ? run() : locks.request(`lunora-replica:${name}`, run);
    };

    const removeEntry = async (name: string): Promise<void> => {
        try {
            const root = await directory();

            await root.removeEntry(name);
        } catch (error) {
            if (!isNotFound(error)) {
                throw error;
            }
        }
    };

    return {
        async read(name) {
            try {
                const root = await directory();
                const handle = await root.getFileHandle(name);
                const file = await handle.getFile();

                return new Uint8Array(await file.arrayBuffer());
            } catch (error) {
                if (isNotFound(error)) {
                    return undefined;
                }

                throw error;
            }
        },
        async remove(name) {
            await locked(name, async () => removeEntry(name));
        },
        async removeIfMarked(name, marker) {
            const locks = locksOf();

            if (locks === undefined) {
                throw new Error(
                    "@lunora/replica: the origin-private file system store needs the Web Locks API (`navigator.locks`) to erase a partition safely",
                );
            }

            return locks.request(`lunora-replica:${name}`, async () => {
                const root = await directory();

                try {
                    await root.getFileHandle(marker);
                } catch (error) {
                    if (isNotFound(error)) {
                        return false;
                    }

                    throw error;
                }

                await removeEntry(name);

                return true;
            });
        },
        async write(name, bytes) {
            await locked(name, async () => {
                const root = await directory();
                const handle = await root.getFileHandle(name, { create: true });
                const writable = await handle.createWritable();

                try {
                    await writable.write(bytes);
                    await writable.close();
                } catch (error) {
                    // Discard the swap file so a failed write never holds the lock a retry needs.
                    await writable.abort?.().catch(() => undefined);

                    throw error;
                }
            });
        },
    };
};

const IDB_STORE = "snapshots";

/**
 * Run requests in one transaction and settle on the transaction, not on a request: a commit can still
 * abort after the request succeeded (quota exceeded), and a write that did not land must
 * not read as written. `run` issues the requests and returns what to resolve with once the transaction committed.
 */
const transact = async <T>(database: IDBDatabase, mode: IDBTransactionMode, run: (objects: IDBObjectStore) => () => T): Promise<T> =>
    new Promise((resolve, reject) => {
        const transaction = database.transaction(IDB_STORE, mode);
        const result = run(transaction.objectStore(IDB_STORE));

        transaction.addEventListener("complete", () => {
            resolve(result());
        });
        transaction.addEventListener("abort", () => {
            reject(transaction.error ?? new Error("@lunora/replica: an IndexedDB transaction was aborted"));
        });
    });

/** The result of a single request, for {@link transact}. */
const resultOf =
    <T>(request: IDBRequest<T>) =>
    (): T =>
        request.result;

const onConnectionLost = (database: IDBDatabase, lost: () => void): void => {
    database.addEventListener("close", lost);
    database.addEventListener("versionchange", () => {
        database.close();
        lost();
    });
};

/**
 * A {@link ByteStore} on IndexedDB: the store for a browser without OPFS. Each
 * name is one record, replaced in a single transaction.
 * @param options Database naming.
 * @param options.databaseName Name of the IndexedDB database. Defaults to `lunora-replica`.
 * @param options.factory The `IDBFactory` to open it on. Defaults to the global `indexedDB`.
 * @experimental
 */
// eslint-disable-next-line unicorn/prevent-abbreviations -- "IndexedDb" is the platform's own name for the API
const indexedDbByteStore = (options: { databaseName?: string; factory?: IDBFactory } = {}): ByteStore => {
    let opened: Promise<IDBDatabase> | undefined;

    const forget = (): void => {
        opened = undefined;
    };

    const open = async (): Promise<IDBDatabase> => {
        opened ??= new Promise<IDBDatabase>((resolve, reject) => {
            const opening = (options.factory ?? indexedDB).open(options.databaseName ?? "lunora-replica", 1);

            opening.addEventListener("upgradeneeded", () => {
                opening.result.createObjectStore(IDB_STORE);
            });
            opening.addEventListener("success", () => {
                // The browser closes a connection it evicts or upgrades; reopen on the next call instead of
                // failing every later transaction on a dead handle.
                onConnectionLost(opening.result, forget);
                resolve(opening.result);
            });
            opening.addEventListener("error", () => {
                // Forget the failed open so a later call retries instead of replaying the rejection.
                opened = undefined;
                reject(opening.error ?? new Error("@lunora/replica: IndexedDB could not be opened"));
            });
        });

        return opened;
    };

    return {
        async read(name) {
            const value = (await transact(await open(), "readonly", (objects) => resultOf(objects.get(name)))) as ArrayBuffer | Uint8Array | undefined;

            return value === undefined ? undefined : new Uint8Array(value);
        },
        async remove(name) {
            await transact(await open(), "readwrite", (objects) => resultOf(objects.delete(name)));
        },
        async removeIfMarked(name, marker) {
            // One readwrite transaction: the delete is issued from the marker lookup's own callback, so no other
            // connection's transaction on the store can commit between the check and the delete.
            return transact(await open(), "readwrite", (objects) => {
                const lookup = objects.getKey(marker);
                let removed = false;

                lookup.addEventListener("success", () => {
                    if (lookup.result !== undefined) {
                        removed = true;
                        objects.delete(name);
                    }
                });

                return () => removed;
            });
        },
        async write(name, bytes) {
            await transact(await open(), "readwrite", (objects) => resultOf(objects.put(new Uint8Array(bytes), name)));
        },
    };
};

export { indexedDbByteStore, memoryByteStore, opfsByteStore };
export type { OpfsDirectory, OpfsLocks };
