import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import Database from "better-sqlite3";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, describe, expect, it } from "vitest";

import { createBetterSqlite3Engine } from "../src/adapters/better-sqlite3";
import { indexedDbByteStore, memoryByteStore, opfsByteStore } from "../src/storage/byte-stores";
import { fileByteStore } from "../src/storage/node";
import { createSnapshotStorage } from "../src/storage/snapshot-storage";
import type { ByteStore } from "../src/storage/types";
import { createTableDiff } from "../src/table-diff";
import { fakeLocks, fakeOpfsDirectory } from "./_helpers/fake-opfs";

const PARTITION = "lunora-replica-u-subj%3Aa.sqlite";

const temporaryDirectories: string[] = [];

// eslint-disable-next-line vitest/require-top-level-describe -- the temporary directories are shared by every block, so the cleanup is file-scoped
afterEach(async () => {
    await Promise.all(temporaryDirectories.splice(0).map(async (directory) => rm(directory, { force: true, recursive: true })));
});

const stores: [name: string, make: () => Promise<ByteStore>][] = [
    ["memory", async () => memoryByteStore()],
    [
        "file",
        async () => {
            const directory = await mkdtemp(join(tmpdir(), "lunora-replica-"));

            temporaryDirectories.push(directory);

            return fileByteStore(directory);
        },
    ],
    ["indexedDB", async () => indexedDbByteStore({ factory: new IDBFactory() })],
    [
        "opfs",
        async () => {
            const directory = fakeOpfsDirectory();

            return opfsByteStore({ directory: async () => directory, locks: fakeLocks() });
        },
    ],
];

const todos = (...ids: string[]) =>
    createTableDiff(
        "todos",
        ids.map((id) => ({ data: { id, title: `todo ${id}` }, type: "insert" as const })),
    );

const storageOver = (store: ByteStore) => createSnapshotStorage({ engine: createBetterSqlite3Engine(Database), store });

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

/**
 * A previous leader whose export is parked before it reaches the store, so the test decides when it lands: the shape of an
 * export that was in flight when another tab became leader and retired the partition.
 */
const parkedLeader = async (inner: ByteStore) => {
    const queued = gate();
    const landing = gate();
    let parking = false;
    const store: ByteStore = {
        ...inner,
        write: async (name, data) => {
            if (parking && name === PARTITION) {
                queued.open();
                await landing.closed;
            }

            await inner.write(name, data);
        },
    };
    const session = await storageOver(store).open("subj:a");

    session.mirror.applyDiff(todos("secret"));
    await session.flush();

    return {
        /** Starts an export of the rows read under the claims that are about to be retired, and waits until it is parked. */
        async startExport(): Promise<void> {
            parking = true;
            session.mirror.applyDiff(todos("more"));
            await queued.closed;
        },
        /** Lets the parked export land and waits for the leader to see it through. */
        async land(): Promise<void> {
            landing.open();
            await session.flush();
        },
        session,
    };
};

describe.each(stores)("an export that lands after its partition was retired (%s)", (_name, make) => {
    it("does not make the retired rows readable again", async () => {
        expect.assertions(3);

        const inner = await make();
        const leader = await parkedLeader(inner);

        await leader.startExport();

        // The other tab became leader, and retired the claims: the erase runs to its end, marker cleared.
        const retiring = await storageOver(inner).open("subj:a");

        await retiring.destroy();

        await leader.land();

        const reopened = await storageOver(inner).open("subj:a");

        expect(reopened.mirror.query("SELECT name FROM sqlite_master WHERE name = 'todos'")).toStrictEqual([]);

        await reopened.flush();

        expect(contains(await inner.read(PARTITION), "secret")).toBe(false);
        expect(contains(await inner.read(PARTITION), "more")).toBe(false);

        await reopened.close();
    });

    it("does not keep the retired rows when the new leader already published its own file", async () => {
        expect.assertions(2);

        const inner = await make();
        const leader = await parkedLeader(inner);

        await leader.startExport();

        const retiring = await storageOver(inner).open("subj:a");

        await retiring.destroy();

        // Rows read under the new claims, published before the old leader's export lands over them.
        const fresh = await storageOver(inner).open("subj:a");

        fresh.mirror.applyDiff(todos("fresh"));
        await fresh.flush();

        await leader.land();

        const reopened = await storageOver(inner).open("subj:a");

        // Dropping the fresh rows too costs a refetch; serving the retired ones is the leak.
        expect(reopened.mirror.query("SELECT name FROM sqlite_master WHERE name = 'todos'")).toStrictEqual([]);

        await reopened.flush();

        expect(contains(await inner.read(PARTITION), "secret")).toBe(false);

        await Promise.all([reopened.close(), fresh.close()]);
    });

    it("still reads what a session persisted when nothing retired the partition", async () => {
        expect.assertions(1);

        const inner = await make();
        const first = await storageOver(inner).open("subj:a");

        first.mirror.applyDiff(todos("kept"));
        await first.close();

        const second = await storageOver(inner).open("subj:a");

        expect(second.mirror.query("SELECT title FROM todos")).toStrictEqual([{ title: "todo kept" }]);

        await second.close();
    });
});

describe("the epoch a retirement moves", () => {
    it("leaves the erase owed, with the file gone, when the store cannot take the epoch", async () => {
        expect.assertions(4);

        const inner = memoryByteStore();
        let failing = false;
        const store: ByteStore = {
            ...inner,
            write: async (name, data) => {
                if (failing && name.endsWith(".epoch")) {
                    throw new Error("epoch unavailable");
                }

                await inner.write(name, data);
            },
        };
        const session = await storageOver(store).open("subj:a");

        session.mirror.applyDiff(todos("secret"));
        await session.flush();

        failing = true;

        await expect(session.destroy()).rejects.toThrow("epoch unavailable");

        await expect(inner.read(PARTITION)).resolves.toBeUndefined();
        // The marker stands: the next open runs the erase again instead of trusting a finish that never guarded the file.
        await expect(inner.read(`${PARTITION}.retired`)).resolves.toBeDefined();

        failing = false;

        const reopened = await storageOver(store).open("subj:a");

        await expect(inner.read(`${PARTITION}.retired`)).resolves.toBeUndefined();

        await reopened.close();
    });

    it("is not moved by an open that finds the erase already finished, so a live session keeps its file", async () => {
        expect.assertions(1);

        const inner = memoryByteStore();
        const earlier = await storageOver(inner).open("subj:a");

        earlier.mirror.applyDiff(todos("secret"));
        await earlier.close();
        await inner.write(`${PARTITION}.retired`, new Uint8Array([1]));

        const parked = gate();
        const reached = gate();
        // Every step of this open's erase that could move the partition on waits here, whichever order it runs them in.
        const slow: ByteStore = {
            ...inner,
            removeIfMarked: async (name, marker) => {
                reached.open();
                await parked.closed;

                return inner.removeIfMarked(name, marker);
            },
            write: async (name, data) => {
                if (name.endsWith(".epoch")) {
                    reached.open();
                    await parked.closed;
                }

                await inner.write(name, data);
            },
        };
        const late = storageOver(slow).open("subj:a");

        await reached.closed;

        // Another tab opens the marked partition and finishes the erase, then persists rows read under the new claims.
        const other = await storageOver(inner).open("subj:a");

        other.mirror.applyDiff(todos("fresh"));
        await other.flush();

        parked.open();

        const lateSession = await late;

        // The late open found the marker gone and moved nothing, so `other`'s next export is still in the current epoch.
        other.mirror.applyDiff(todos("more"));
        await other.flush();

        const reopened = await storageOver(inner).open("subj:a");

        expect(reopened.mirror.query("SELECT title FROM todos ORDER BY title")).toStrictEqual([{ title: "todo fresh" }, { title: "todo more" }]);

        await Promise.all([reopened.close(), lateSession.close(), other.close()]);
    });

    it("is adopted by a follower that kept its session through the retirement once it becomes the writer", async () => {
        expect.assertions(1);

        const inner = memoryByteStore();
        const leader = await storageOver(inner).open("subj:a");

        leader.mirror.applyDiff(todos("secret"));
        await leader.flush();

        const follower = await storageOver(inner).open("subj:a", { writer: false });

        // The leader retires the claims and erases; the follower empties its own rows in place and keeps its session.
        await leader.destroy();
        follower.mirror.clearData();
        follower.mirror.applyDiff(todos("fresh"));

        // The leader is gone, and the follower takes over.
        follower.setWriter(true);
        await follower.flush();

        const reopened = await storageOver(inner).open("subj:a");

        expect(reopened.mirror.query("SELECT title FROM todos")).toStrictEqual([{ title: "todo fresh" }]);

        await Promise.all([reopened.close(), follower.close()]);
    });
});
