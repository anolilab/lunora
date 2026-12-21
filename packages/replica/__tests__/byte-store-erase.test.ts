import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import Database from "better-sqlite3";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createBetterSqlite3Engine } from "../src/adapters/better-sqlite3";
import { indexedDbByteStore, memoryByteStore, opfsByteStore } from "../src/storage/byte-stores";
import { fileByteStore } from "../src/storage/node";
import { createSnapshotStorage } from "../src/storage/snapshot-storage";
import type { ByteStore } from "../src/storage/types";
import { createTableDiff } from "../src/table-diff";
import { fakeLocks, fakeOpfsDirectory } from "./_helpers/fake-opfs";

/** The published names in `directory`: staging files have a directory of their own, which stays once a write has used it. */
const published = async (directory: string): Promise<string[]> => {
    const names = await readdir(directory);

    return names.filter((name) => ![".lunora-staging", ".lunora-staging.d"].includes(name));
};

const PARTITION = "lunora-replica-u-subj%3Aa.sqlite";
const MARKER = `${PARTITION}.retired`;

const temporaryDirectories: string[] = [];

// eslint-disable-next-line vitest/require-top-level-describe -- the temporary directories and the stubbed globals are shared by every block, so the cleanup is file-scoped
afterEach(async () => {
    vi.unstubAllGlobals();
    await Promise.all(temporaryDirectories.splice(0).map(async (directory) => rm(directory, { force: true, recursive: true })));
});

const temporaryDirectory = async (): Promise<string> => {
    const directory = await mkdtemp(join(tmpdir(), "lunora-replica-"));

    temporaryDirectories.push(directory);

    return directory;
};

const stores: [name: string, make: () => Promise<ByteStore>][] = [
    ["memory", async () => memoryByteStore()],
    ["file", async () => fileByteStore(await temporaryDirectory())],
    ["indexedDB", async () => indexedDbByteStore({ factory: new IDBFactory() })],
    [
        "opfs",
        async () => {
            const directory = fakeOpfsDirectory();

            return opfsByteStore({ directory: async () => directory, locks: fakeLocks() });
        },
    ],
];

const bytes = (...values: number[]): Uint8Array => new Uint8Array(values);

describe.each(stores)("removeIfMarked (%s)", (_name, make) => {
    it("deletes the file while the marker stands and leaves the marker for the caller to clear", async () => {
        expect.assertions(3);

        const store = await make();

        await store.write(PARTITION, bytes(1));
        await store.write(MARKER, bytes(1));

        await expect(store.removeIfMarked(PARTITION, MARKER)).resolves.toBe(true);
        await expect(store.read(PARTITION)).resolves.toBeUndefined();
        await expect(store.read(MARKER)).resolves.toBeDefined();
    });

    it("touches nothing once the marker is gone, so a fresh file another session published stays", async () => {
        expect.assertions(2);

        const store = await make();

        await store.write(PARTITION, bytes(7));

        await expect(store.removeIfMarked(PARTITION, MARKER)).resolves.toBe(false);
        expect([...((await store.read(PARTITION)) ?? [])]).toStrictEqual([7]);
    });

    it("counts a missing file as deleted while the marker stands", async () => {
        expect.assertions(1);

        const store = await make();

        await store.write(MARKER, bytes(1));

        await expect(store.removeIfMarked(PARTITION, MARKER)).resolves.toBe(true);
    });
});

describe("opfsByteStore removeIfMarked", () => {
    it("refuses to delete without the Web Locks API instead of deleting unguarded", async () => {
        expect.assertions(2);

        // Whatever the Node version offers on `navigator`, none is the browser's lock manager here.
        vi.stubGlobal("navigator", {});

        const directory = fakeOpfsDirectory();
        const store = opfsByteStore({ directory: async () => directory });

        await store.write(PARTITION, bytes(1));
        await store.write(MARKER, bytes(1));

        await expect(store.removeIfMarked(PARTITION, MARKER)).rejects.toThrow("Web Locks");
        expect(directory.files.has(PARTITION)).toBe(true);
    });

    it("takes the lock of the file in write, remove and removeIfMarked, so a write cannot land inside the check and the delete", async () => {
        expect.assertions(3);

        const locks = fakeLocks();
        const directory = fakeOpfsDirectory();
        const store = opfsByteStore({ directory: async () => directory, locks });

        await store.write(PARTITION, bytes(1));
        await store.write(MARKER, bytes(1));
        await store.removeIfMarked(PARTITION, MARKER);
        await store.write(PARTITION, bytes(2));
        await store.remove(PARTITION);

        expect(locks.held.filter((name) => name === `lunora-replica:${PARTITION}`)).toHaveLength(4);
        // The marker is only a guard: it is written and read without the partition's lock.
        expect(directory.files.has(PARTITION)).toBe(false);
        expect(directory.files.has(MARKER)).toBe(true);
    });

    it("holds the lock across the marker check and the delete", async () => {
        expect.assertions(2);

        const directory = fakeOpfsDirectory();
        let reachedCheck!: () => void;
        let release!: () => void;
        const checking = new Promise<void>((resolve) => {
            reachedCheck = resolve;
        });
        const gate = new Promise<void>((resolve) => {
            release = resolve;
        });
        const gated = {
            ...directory,
            getFileHandle: async (name: string, options?: { create?: boolean }) => {
                const handle = await directory.getFileHandle(name, options);

                if (name === MARKER && options?.create !== true) {
                    reachedCheck();
                    await gate;
                }

                return handle;
            },
        };
        const store = opfsByteStore({ directory: async () => gated, locks: fakeLocks() });

        await store.write(PARTITION, bytes(1));
        await store.write(MARKER, bytes(1));

        const erasing = store.removeIfMarked(PARTITION, MARKER);

        await checking;

        // A publish that arrives while the check is parked must queue behind it, not land between the check and the delete.
        const publishing = store.write(PARTITION, bytes(9));

        release();
        await erasing;
        await publishing;

        expect([...((await store.read(PARTITION)) ?? [])]).toStrictEqual([9]);
        expect(directory.files.get(PARTITION)).toStrictEqual(bytes(9));
    });
});

describe("indexedDbByteStore removeIfMarked", () => {
    it("checks and deletes in one transaction", async () => {
        expect.assertions(2);

        const real = new IDBFactory();
        const transactions: IDBTransactionMode[] = [];
        const factory = {
            open: (name: string, version?: number) => {
                const request = real.open(name, version);

                request.addEventListener("success", () => {
                    const database = request.result;
                    const original = database.transaction.bind(database);

                    Object.assign(database, {
                        transaction: (...arguments_: Parameters<IDBDatabase["transaction"]>) => {
                            transactions.push(arguments_[1] ?? "readonly");

                            return original(...arguments_);
                        },
                    });
                });

                return request;
            },
        } as unknown as IDBFactory;
        const store = indexedDbByteStore({ factory });

        await store.write(PARTITION, bytes(1));
        await store.write(MARKER, bytes(1));

        transactions.length = 0;

        await expect(store.removeIfMarked(PARTITION, MARKER)).resolves.toBe(true);
        expect(transactions).toStrictEqual(["readwrite"]);
    });
});

describe("fileByteStore removeIfMarked", () => {
    it("removes the staging file of a write that never finished together with the snapshot", async () => {
        expect.assertions(2);

        const directory = await temporaryDirectory();
        const store = fileByteStore(directory);

        await store.write(PARTITION, bytes(1));
        await store.write(MARKER, bytes(1));
        await writeFile(join(directory, `${PARTITION}.tmp`), bytes(2));

        await expect(store.removeIfMarked(PARTITION, MARKER)).resolves.toBe(true);
        await expect(published(directory)).resolves.toStrictEqual([MARKER]);
    });

    it("puts the file back under its name when the marker is gone, leaving nothing aside", async () => {
        expect.assertions(2);

        const directory = await temporaryDirectory();
        const store = fileByteStore(directory);

        await store.write(PARTITION, bytes(5));

        await expect(store.removeIfMarked(PARTITION, MARKER)).resolves.toBe(false);
        await expect(published(directory)).resolves.toStrictEqual([PARTITION]);
    });

    it("erases a file a crashed erase left aside, with the marker standing or in a plain remove", async () => {
        expect.assertions(2);

        const directory = await temporaryDirectory();
        const store = fileByteStore(directory);

        // A process killed between moving the partition aside and deleting it leaves rows under the aside name.
        await writeFile(join(directory, `${PARTITION}.erasing`), bytes(3));
        await store.write(MARKER, bytes(1));

        await expect(store.removeIfMarked(PARTITION, MARKER)).resolves.toBe(true);

        await writeFile(join(directory, `${PARTITION}.erasing`), bytes(3));
        await store.remove(PARTITION);

        await expect(published(directory)).resolves.toStrictEqual([MARKER]);
    });

    it("reports a failure that is not a missing file instead of treating the partition as erased", async () => {
        expect.assertions(1);

        const directory = await temporaryDirectory();

        // A directory where the aside file should go: the rename cannot replace a non-empty directory with a file.
        await mkdir(join(directory, `${PARTITION}.erasing`));
        await writeFile(join(directory, `${PARTITION}.erasing`, "keep"), bytes(1));
        await writeFile(join(directory, PARTITION), bytes(1));

        await expect(fileByteStore(directory).removeIfMarked(PARTITION, MARKER)).rejects.toBeInstanceOf(Error);
    });
});

const todos = (...ids: string[]) =>
    createTableDiff(
        "todos",
        ids.map((id) => ({ data: { id, title: `todo ${id}` }, type: "insert" as const })),
    );

const storageOver = (store: ByteStore) => createSnapshotStorage({ engine: createBetterSqlite3Engine(Database), store });

/** A promise with its resolver, for holding one store call until the test says so. */
const gate = () => {
    let open!: () => void;
    const closed = new Promise<void>((resolve) => {
        open = resolve;
    });

    return { closed, open };
};

const contains = (stored: Uint8Array | undefined, text: string): boolean =>
    Buffer.from(stored ?? [])
        .toString("latin1")
        .includes(text);

describe("erasing a partition another session may be erasing too", () => {
    it("does not delete the fresh file another session published once it finished the erase this one retries", async () => {
        expect.assertions(3);

        const inner = memoryByteStore();
        let failing = false;
        const parked = gate();
        const reached = gate();
        let holding = false;
        const delayed = async (): Promise<void> => {
            if (failing) {
                throw new Error("storage unavailable");
            }

            if (holding) {
                reached.open();
                await parked.closed;
            }
        };
        // Every delete of the partition passes here first, as a retry that was started before the other session finished does.
        const slow: ByteStore = {
            ...inner,
            remove: async (name) => {
                if (name === PARTITION) {
                    await delayed();
                }

                await inner.remove(name);
            },
            removeIfMarked: async (name, marker) => {
                await delayed();

                return inner.removeIfMarked(name, marker);
            },
        };
        const first = await storageOver(slow).open("subj:a");

        first.mirror.applyDiff(todos("secret"));
        await first.flush();

        // The erase fails once its marker is down: the marker stays and this session keeps the debt.
        failing = true;

        await expect(first.destroy()).rejects.toThrow("storage unavailable");

        failing = false;
        holding = true;

        const retry = first.destroy();

        await reached.closed;

        // Meanwhile another tab opens the marked partition, finishes the erase and publishes rows read under the new claims.
        const second = await storageOver(inner).open("subj:a");

        second.mirror.applyDiff(todos("fresh"));
        await second.flush();

        parked.open();
        await retry;

        expect(contains(await inner.read(PARTITION), "fresh")).toBe(true);
        expect(contains(await inner.read(PARTITION), "secret")).toBe(false);

        await second.close();
    });

    it("does not delete the fresh file another session published while this open was about to erase the marked partition", async () => {
        expect.assertions(2);

        const inner = memoryByteStore();
        const earlier = await storageOver(inner).open("subj:a");

        earlier.mirror.applyDiff(todos("secret"));
        await earlier.close();
        await inner.write(MARKER, bytes(1));

        const parked = gate();
        const reached = gate();
        let held = false;
        const slow: ByteStore = {
            ...inner,
            remove: async (name) => {
                if (name === PARTITION) {
                    held = true;
                    reached.open();
                    await parked.closed;
                }

                await inner.remove(name);
            },
            removeIfMarked: async (name, marker) => {
                // The marker was read as present before this call; the other session finishes before the delete runs.
                held = true;
                reached.open();
                await parked.closed;

                return inner.removeIfMarked(name, marker);
            },
        };
        const opening = storageOver(slow).open("subj:a");

        await reached.closed;

        const other = await storageOver(inner).open("subj:a");

        other.mirror.applyDiff(todos("fresh"));
        await other.flush();

        parked.open();

        const late = await opening;

        expect(held).toBe(true);
        // The late open read the fresh file instead of deleting it and starting empty.
        expect(late.mirror.query("SELECT title FROM todos")).toStrictEqual([{ title: "todo fresh" }]);

        await Promise.all([late.close(), other.close()]);
    });

    it("removes a file a previous leader's write recreated after the erase deleted it, while the marker still stands", async () => {
        expect.assertions(1);

        const inner = memoryByteStore();
        const landing = gate();
        const queued = gate();
        let holdWrites = false;
        const leaderStore: ByteStore = {
            ...inner,
            write: async (name, data) => {
                if (holdWrites && name === PARTITION) {
                    queued.open();
                    await landing.closed;
                }

                await inner.write(name, data);
            },
        };
        const markerCleared = gate();
        const eraserStore: ByteStore = {
            ...inner,
            remove: async (name) => {
                // The erase has deleted the file and is about to clear its marker: the leader's export lands in between.
                if (name === MARKER) {
                    await markerCleared.closed;
                }

                await inner.remove(name);
            },
        };
        const leader = await storageOver(leaderStore).open("subj:a");

        leader.mirror.applyDiff(todos("secret"));
        await leader.flush();

        // A newer export is in flight when the other tab retires the partition.
        holdWrites = true;
        leader.mirror.applyDiff(todos("more"));
        await queued.closed;

        const eraser = await storageOver(eraserStore).open("subj:a");
        const erasing = eraser.destroy();

        await vi.waitFor(async () => {
            if ((await inner.read(PARTITION)) !== undefined) {
                throw new Error("the erase has not deleted the file yet");
            }
        });

        landing.open();
        await leader.flush();
        markerCleared.open();
        await erasing;

        await expect(inner.read(PARTITION)).resolves.toBeUndefined();
    });

    it("never deletes the partition without the marker check once the marker is down", async () => {
        expect.assertions(3);

        const inner = memoryByteStore();
        const unguarded: string[] = [];
        const refusing: ByteStore = {
            ...inner,
            remove: async (name) => {
                if (name === PARTITION) {
                    unguarded.push(name);
                }

                await inner.remove(name);
            },
            // A store that cannot make the check and the delete atomic.
            removeIfMarked: async () => {
                throw new Error("no atomic delete");
            },
        };
        const session = await storageOver(refusing).open("subj:a");

        session.mirror.applyDiff(todos("secret"));
        await session.flush();

        await expect(session.destroy()).rejects.toThrow("no atomic delete");

        expect(unguarded).toStrictEqual([]);
        // The partition stays marked, so the next open refuses it rather than serving the retired rows.
        await expect(storageOver(refusing).open("subj:a")).rejects.toThrow("no atomic delete");
    });
});

describe("an erase that failed in this page", () => {
    /** A store whose delete of the partition and, separately, write of its marker fail while the matching switch is on. */
    const flaky = (inner: ByteStore) => {
        const down = { markerWrites: false, removes: false };
        const store: ByteStore = {
            ...inner,
            remove: async (name) => {
                if (down.removes) {
                    throw new Error("storage unavailable");
                }

                await inner.remove(name);
            },
            removeIfMarked: async (name, marker) => {
                if (down.removes) {
                    throw new Error("storage unavailable");
                }

                return inner.removeIfMarked(name, marker);
            },
            write: async (name, data) => {
                if (down.markerWrites && name === MARKER) {
                    throw new Error("marker unavailable");
                }

                await inner.write(name, data);
            },
        };

        return { down, store };
    };

    it("is erased again before the same storage opens the identity, though neither the erase nor its marker could be written", async () => {
        expect.assertions(4);

        const inner = memoryByteStore();
        const { down, store } = flaky(inner);
        const storage = storageOver(store);
        const session = await storage.open("subj:a");

        session.mirror.applyDiff(todos("secret"));
        await session.flush();

        down.removes = true;
        down.markerWrites = true;

        await expect(session.destroy()).rejects.toThrow("storage unavailable");
        // Nothing durable records it, so only this storage remembers: a direct open must not read the retired rows.
        await expect(storage.open("subj:a")).rejects.toThrow("storage unavailable");

        down.removes = false;
        down.markerWrites = false;

        const reopened = await storage.open("subj:a");

        expect(reopened.mirror.query("SELECT name FROM sqlite_master WHERE name = 'todos'")).toStrictEqual([]);
        expect(contains(await inner.read(PARTITION), "secret")).toBe(false);

        await reopened.close();
    });

    it("does not stop another identity from opening", async () => {
        expect.assertions(2);

        const { down, store } = flaky(memoryByteStore());
        const storage = storageOver(store);
        const session = await storage.open("subj:a");

        down.removes = true;
        down.markerWrites = true;

        await expect(session.destroy()).rejects.toThrow("storage unavailable");

        down.removes = false;

        await expect(storage.open("subj:b")).resolves.toBeDefined();
    });
});
