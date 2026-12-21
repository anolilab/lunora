import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import initSqlJs from "sql.js";
import { afterEach, describe, expect, it } from "vitest";

import { createSqlJsEngine } from "../src/adapters/sqljs";
import { fileByteStore } from "../src/storage/node";
import { createSnapshotStorage } from "../src/storage/snapshot-storage";

const directories: string[] = [];

// eslint-disable-next-line vitest/require-top-level-describe -- the temporary directories are shared by every block, so the cleanup is file-scoped
afterEach(async () => {
    await Promise.all(directories.splice(0).map(async (directory) => rm(directory, { force: true, recursive: true })));
});

const temporaryDirectory = async (): Promise<string> => {
    const directory = await mkdtemp(join(tmpdir(), "lunora-replica-"));

    directories.push(directory);

    return directory;
};

/** The names in `directory`, sorted: the order a file system lists them in is not part of any contract. */
const listed = async (directory: string): Promise<string[]> => {
    const names = await readdir(directory);

    return names.toSorted();
};

const bytes = (value: number): Uint8Array => new Uint8Array(1024).fill(value);

describe("fileByteStore staging files", () => {
    it("lets two writers of one name finish, leaving one complete file and no staging file", async () => {
        expect.assertions(3);

        const directory = await temporaryDirectory();
        const store = fileByteStore(directory);

        // Two writers of one partition (two processes, or two sessions of one identity) must not share a staging file: one's
        // rename would publish the bytes the other is still writing, and the other's own rename would find nothing to move.
        await expect(Promise.all([store.write("a.sqlite", bytes(1)), store.write("a.sqlite", bytes(2))])).resolves.toBeDefined();

        const stored = await store.read("a.sqlite");

        expect([bytes(1), bytes(2)].some((candidate) => stored?.every((byte, index) => byte === candidate[index]))).toBe(true);
        await expect(readdir(directory)).resolves.toStrictEqual(["a.sqlite"]);
    });

    it("lets two stores over one directory write one name at once", async () => {
        expect.assertions(2);

        const directory = await temporaryDirectory();

        // Two stores in one process (two clients, or a client and a tool) number their writes alike unless the count is the process's.
        await expect(
            Promise.all([fileByteStore(directory).write("a.sqlite", bytes(1)), fileByteStore(directory).write("a.sqlite", bytes(2))]),
        ).resolves.toBeDefined();
        await expect(readdir(directory)).resolves.toStrictEqual(["a.sqlite"]);
    });

    it("erases the staging file of a write that never finished, whatever it is called", async () => {
        expect.assertions(2);

        const directory = await temporaryDirectory();
        const store = fileByteStore(directory);

        await store.write("a.sqlite", bytes(1));
        // What a process killed mid-write leaves: rows of the partition in a file the snapshot's name does not give away.
        await writeFile(join(directory, "a.sqlite.4242-7.tmp"), bytes(2));
        await writeFile(join(directory, "a.sqlite.retired"), new Uint8Array([1]));
        await writeFile(join(directory, "b.sqlite.4242-7.tmp"), bytes(3));

        await store.remove("a.sqlite");

        // Only this partition's staging files go: the marker and another partition's file are not its to remove.
        await expect(listed(directory)).resolves.toStrictEqual(["a.sqlite.retired", "b.sqlite.4242-7.tmp"]);

        await store.write("a.sqlite", bytes(1));
        await writeFile(join(directory, "a.sqlite.4242-8.tmp"), bytes(2));

        await store.removeIfMarked("a.sqlite", "a.sqlite.retired");

        await expect(listed(directory)).resolves.toStrictEqual(["a.sqlite.retired", "b.sqlite.4242-7.tmp"]);
    });
});

describe("partition names of long identities", () => {
    it("opens, persists and erases the partition of an identity too long for a file name", async () => {
        expect.assertions(4);

        const directory = await temporaryDirectory();
        const storage = createSnapshotStorage({ engine: createSqlJsEngine(await initSqlJs()), store: fileByteStore(directory) });
        const identity = `subj:${"é".repeat(300)}`;

        const session = await storage.open(identity);

        session.mirror.applyDiff({ changes: [{ data: { id: "1" }, type: "insert" }], table: "todos", timestamp: 0 });
        await session.close();

        const [file] = await readdir(directory);

        // Every name the storage derives from it (marker, staging file) stays inside the 255-byte limit of a file name.
        expect(Buffer.byteLength(`${file ?? ""}.retired.99999999-99999999.tmp`)).toBeLessThan(255);

        const reopened = await storage.open(identity);

        expect(reopened.mirror.query("SELECT id FROM todos")).toStrictEqual([{ id: "1" }]);

        await reopened.destroy();

        await expect(readdir(directory)).resolves.toStrictEqual([]);

        // Identities that differ only past the point the name is cut do not share a file.
        const sibling = await storage.open(`${identity}x`);

        expect(sibling.mirror.query("SELECT name FROM sqlite_master WHERE name = 'todos'")).toStrictEqual([]);

        await sibling.close();
    });

    it("keeps the exact name of an identity that fits", async () => {
        expect.assertions(1);

        const directory = await temporaryDirectory();
        const storage = createSnapshotStorage({ engine: createSqlJsEngine(await initSqlJs()), store: fileByteStore(directory) });
        const session = await storage.open("subj:a");

        await session.close();

        // A store has no `list`: a partition renamed by a later build could not be found to erase.
        await expect(readdir(directory)).resolves.toStrictEqual(["lunora-replica-u-subj%3Aa.sqlite"]);
    });
});
