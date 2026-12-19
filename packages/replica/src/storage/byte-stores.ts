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
        async write(name, bytes) {
            files.set(name, new Uint8Array(bytes));
        },
    };
};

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
 * @param options Where to look for the directory.
 * @param options.directory Resolves the directory the files live in. Defaults to
 * `navigator.storage.getDirectory()`.
 * @experimental
 */
const opfsByteStore = (options: { directory?: () => Promise<OpfsDirectory> } = {}): ByteStore => {
    const directory = options.directory ?? originPrivateDirectory;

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
            try {
                const root = await directory();

                await root.removeEntry(name);
            } catch (error) {
                if (!isNotFound(error)) {
                    throw error;
                }
            }
        },
        async write(name, bytes) {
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
        },
    };
};

const IDB_STORE = "snapshots";

/**
 * Run one request and settle on its transaction, not on the request: a commit can still
 * abort after the request succeeded (quota exceeded), and a write that did not land must
 * not read as written.
 */
const transact = async <T>(database: IDBDatabase, mode: IDBTransactionMode, run: (objects: IDBObjectStore) => IDBRequest<T>): Promise<T> =>
    new Promise((resolve, reject) => {
        const transaction = database.transaction(IDB_STORE, mode);
        const source = run(transaction.objectStore(IDB_STORE));

        transaction.addEventListener("complete", () => {
            resolve(source.result);
        });
        transaction.addEventListener("abort", () => {
            reject(transaction.error ?? source.error ?? new Error("@lunora/replica: an IndexedDB transaction was aborted"));
        });
    });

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
            const value = (await transact(await open(), "readonly", (objects) => objects.get(name))) as ArrayBuffer | Uint8Array | undefined;

            return value === undefined ? undefined : new Uint8Array(value);
        },
        async remove(name) {
            await transact(await open(), "readwrite", (objects) => objects.delete(name));
        },
        async write(name, bytes) {
            await transact(await open(), "readwrite", (objects) => objects.put(new Uint8Array(bytes), name));
        },
    };
};

export { indexedDbByteStore, memoryByteStore, opfsByteStore };
export type { OpfsDirectory };
