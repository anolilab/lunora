import { mkdir, mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { IDBFactory } from "fake-indexeddb";
import { afterEach, describe, expect, it, vi } from "vitest";

import { indexedDbByteStore, opfsByteStore } from "../src/storage/byte-stores";
import { fileByteStore } from "../src/storage/node";
import { fakeOpfsDirectory } from "./_helpers/fake-opfs";
import { removeTemporaryDirectories, temporaryDirectories } from "./_helpers/storage-fixtures";

/** The published names in `directory`: staging files have a directory of their own, which stays once a write has used it. */
const published = async (directory: string): Promise<string[]> => {
    const names = await readdir(directory);

    return names.filter((name) => ![".lunora-staging", ".lunora-staging.d"].includes(name));
};

// eslint-disable-next-line vitest/require-top-level-describe -- the temporary directories are shared by every block of the file, so the cleanup is file-scoped
afterEach(removeTemporaryDirectories);

// The request succeeds, then the commit fails (as a quota error does): only the transaction's outcome says whether it landed.
const failCommit = (transaction: IDBTransaction): void => {
    const objects = transaction.objectStore("snapshots");

    Object.assign(transaction, {
        objectStore: () => ({
            put: (...arguments_: Parameters<IDBObjectStore["put"]>) => {
                const request = objects.put(...arguments_);

                request.addEventListener("success", () => {
                    transaction.abort();
                });

                return request;
            },
        }),
    });
};

const failCommits = (database: IDBDatabase): void => {
    const original = database.transaction.bind(database);

    Object.assign(database, {
        transaction: (...arguments_: Parameters<IDBDatabase["transaction"]>) => {
            const transaction = original(...arguments_);

            failCommit(transaction);

            return transaction;
        },
    });
};

describe("byte stores", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("opfsByteStore reports an environment without the origin-private file system", async () => {
        expect.assertions(1);

        vi.stubGlobal("navigator", {});

        await expect(opfsByteStore().read("x")).rejects.toThrow("origin-private file system is not available");
    });

    it("opfsByteStore uses navigator.storage.getDirectory by default", async () => {
        expect.assertions(1);

        const directory = fakeOpfsDirectory();

        vi.stubGlobal("navigator", { storage: { getDirectory: async () => directory } });

        const store = opfsByteStore();

        await store.write("x", new Uint8Array([1, 2, 3]));

        expect([...((await store.read("x")) ?? [])]).toStrictEqual([1, 2, 3]);
    });

    it("opfsByteStore rethrows a failure that is not a missing file", async () => {
        expect.assertions(2);

        const store = opfsByteStore({
            directory: async () => {
                throw new Error("quota");
            },
        });

        await expect(store.read("x")).rejects.toThrow("quota");
        await expect(store.remove("x")).rejects.toThrow("quota");
    });

    it("opfsByteStore.remove of a missing file is not an error", async () => {
        expect.assertions(1);

        const store = opfsByteStore({ directory: async () => fakeOpfsDirectory() });

        await expect(store.remove("never-written")).resolves.toBeUndefined();
    });

    it("indexedDbByteStore retries an open that failed", async () => {
        expect.assertions(2);

        const real = new IDBFactory();
        let failures = 1;
        const factory = {
            open: (name: string, version?: number) => {
                if (failures > 0) {
                    failures -= 1;

                    const request = new EventTarget() as unknown as IDBOpenDBRequest;

                    Object.assign(request, { error: new Error("blocked") });
                    queueMicrotask(() => {
                        request.dispatchEvent(new Event("error"));
                    });

                    return request;
                }

                return real.open(name, version);
            },
        } as unknown as IDBFactory;
        const store = indexedDbByteStore({ factory });

        await expect(store.read("x")).rejects.toThrow("blocked");

        await store.write("x", new Uint8Array([9]));

        expect([...((await store.read("x")) ?? [])]).toStrictEqual([9]);
    });

    it("indexedDbByteStore rejects a write whose transaction aborts", async () => {
        expect.assertions(1);

        const real = new IDBFactory();
        const factory = {
            open: (name: string, version?: number) => {
                const request = real.open(name, version);

                request.addEventListener("success", () => {
                    failCommits(request.result);
                });

                return request;
            },
        } as unknown as IDBFactory;

        await expect(indexedDbByteStore({ factory }).write("x", new Uint8Array([1]))).rejects.toBeInstanceOf(Error);
    });

    it("opfsByteStore aborts the swap file and surfaces the write failure even when the abort fails", async () => {
        expect.assertions(2);

        const abort = vi.fn<() => Promise<void>>(async () => {
            throw new Error("abort failed");
        });
        const store = opfsByteStore({
            directory: async () => ({
                getFileHandle: async () => ({
                    createWritable: async () => ({
                        abort,
                        close: async () => undefined,
                        write: async () => {
                            throw new Error("disk full");
                        },
                    }),
                    getFile: async () => ({ arrayBuffer: async () => new ArrayBuffer(0) }),
                }),
                removeEntry: async () => undefined,
            }),
        });

        await expect(store.write("x", new Uint8Array([1]))).rejects.toThrow("disk full");
        expect(abort).toHaveBeenCalledTimes(1);
    });

    it("indexedDbByteStore releases its connection for another tab's upgrade and reopens on the next call", async () => {
        expect.assertions(2);

        const real = new IDBFactory();
        // No version: after the upgrade below the database is at version 2, and a reopen at 1 would be refused.
        const open = vi.fn<(name: string) => IDBOpenDBRequest>((name) => real.open(name));
        const store = indexedDbByteStore({ factory: { open } as unknown as IDBFactory });

        await store.write("x", new Uint8Array([7]));

        // The upgrade stays blocked until every open connection closes, so it only completes if the store let go.
        await new Promise<void>((resolve, reject) => {
            const upgrade = real.open("lunora-replica", 2);

            upgrade.addEventListener("success", () => {
                upgrade.result.close();
                resolve();
            });
            upgrade.addEventListener("error", () => {
                reject(upgrade.error ?? new Error("upgrade failed"));
            });
        });

        expect([...((await store.read("x")) ?? [])]).toStrictEqual([7]);
        expect(open).toHaveBeenCalledTimes(2);
    });

    it("indexedDbByteStore.remove of a missing record is not an error", async () => {
        expect.assertions(1);

        await expect(indexedDbByteStore({ factory: new IDBFactory() }).remove("never-written")).resolves.toBeUndefined();
    });

    it("fileByteStore rethrows a failure that is not a missing file", async () => {
        expect.assertions(1);

        const directory = await mkdtemp(join(tmpdir(), "lunora-replica-"));

        temporaryDirectories.push(directory);

        // A directory where the file should be: readFile fails with EISDIR, not ENOENT.
        await mkdir(join(directory, "x"));

        await expect(fileByteStore(directory).read("x")).rejects.toThrow("EISDIR");
    });
});

describe("file byte store erasure", () => {
    it("removes a staging file a crash left behind together with the snapshot", async () => {
        expect.assertions(1);

        const directory = await mkdtemp(join(tmpdir(), "lunora-replica-"));

        temporaryDirectories.push(directory);

        const store = fileByteStore(directory);

        await store.write("x", new Uint8Array([1]));
        // A process killed between writing the staging file and renaming it leaves this behind, with rows in it.
        await writeFile(join(directory, "x.tmp"), new Uint8Array([2]));
        await store.remove("x");

        await expect(published(directory)).resolves.toStrictEqual([]);
    });

    it("does not leave its staging file behind when the rename fails", async () => {
        expect.assertions(2);

        const directory = await mkdtemp(join(tmpdir(), "lunora-replica-"));

        temporaryDirectories.push(directory);

        // A non-empty directory where the snapshot should go: the rename cannot replace it.
        await mkdir(join(directory, "x"));
        await writeFile(join(directory, "x", "keep"), new Uint8Array([1]));

        await expect(fileByteStore(directory).write("x", new Uint8Array([2]))).rejects.toBeInstanceOf(Error);
        await expect(published(directory)).resolves.toStrictEqual(["x"]);
    });

    it("reports a removal that failed instead of treating the snapshot as erased", async () => {
        expect.assertions(1);

        const directory = await mkdtemp(join(tmpdir(), "lunora-replica-"));

        temporaryDirectories.push(directory);
        await mkdir(join(directory, "x"));

        await expect(fileByteStore(directory).remove("x")).rejects.toBeInstanceOf(Error);
    });
});
