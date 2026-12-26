import { mkdir, mkdtemp, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import initSqlJs from "sql.js";
import { afterEach, describe, expect, it, vi } from "vitest";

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

const STAGING = ".lunora-staging";
const STAGING_ROOTS = [STAGING, ".lunora-staging.d"];

/** The published names in `directory`, sorted: the order a file system lists them in is not part of any contract. */
const listed = async (directory: string): Promise<string[]> => {
    const names = await readdir(directory);

    return names.filter((name) => !STAGING_ROOTS.includes(name)).toSorted();
};

/** The staging files in `directory`, as `<blob>/<id>`, sorted: one directory per blob, under each of the store's staging roots. */
const staging = async (directory: string): Promise<string[]> => {
    const found: string[] = [];

    for (const root of STAGING_ROOTS) {
        const blobs = await readdir(join(directory, root)).catch(() => [] as string[]);

        for (const blob of blobs) {
            const files = await readdir(join(directory, root, blob));

            found.push(...files.map((file) => `${blob}/${file}`));
        }
    }

    return found.toSorted();
};

const bytes = (value: number): Uint8Array => new Uint8Array(1024).fill(value);

describe("fileByteStore staging files", () => {
    it("lets two writers of one name finish, leaving one complete file and no staging file", async () => {
        expect.assertions(4);

        const directory = await temporaryDirectory();
        const store = fileByteStore(directory);

        // Two writers of one partition (two processes, or two sessions of one identity) must not share a staging file: one's
        // rename would publish the bytes the other is still writing, and the other's own rename would find nothing to move.
        await expect(Promise.all([store.write("a.sqlite", bytes(1)), store.write("a.sqlite", bytes(2))])).resolves.toBeDefined();

        const stored = await store.read("a.sqlite");

        expect([bytes(1), bytes(2)].some((candidate) => stored?.every((byte, index) => byte === candidate[index]))).toBe(true);
        await expect(listed(directory)).resolves.toStrictEqual(["a.sqlite"]);
        await expect(staging(directory)).resolves.toStrictEqual([]);
    });

    it("lets two stores over one directory write one name at once", async () => {
        expect.assertions(3);

        const directory = await temporaryDirectory();

        // Two stores in one process (two clients, or a client and a tool) number their writes alike unless the count is the process's.
        await expect(
            Promise.all([fileByteStore(directory).write("a.sqlite", bytes(1)), fileByteStore(directory).write("a.sqlite", bytes(2))]),
        ).resolves.toBeDefined();
        await expect(listed(directory)).resolves.toStrictEqual(["a.sqlite"]);
        await expect(staging(directory)).resolves.toStrictEqual([]);
    });

    it("never takes a published blob for the staging file of another name", async () => {
        expect.assertions(4);

        const directory = await temporaryDirectory();
        const store = fileByteStore(directory);

        // Named like a staging file of "a", but written through the store: it is a published blob, whoever chose its name.
        await store.write("a.123-1.tmp", bytes(3));
        await store.write("a", bytes(1));
        await store.write("a.retired", new Uint8Array([1]));
        await store.remove("a");

        await expect(store.read("a")).resolves.toBeUndefined();
        await expect(store.read("a.123-1.tmp")).resolves.toStrictEqual(bytes(3));

        await store.write("a", bytes(1));

        await expect(store.removeIfMarked("a", "a.retired")).resolves.toBe(true);
        await expect(store.read("a.123-1.tmp")).resolves.toStrictEqual(bytes(3));
    });

    it("lets two copies of the module write one name at once, as two worker threads load it", async () => {
        expect.assertions(2);

        const directory = await temporaryDirectory();

        // A copy of the module has its own state, and shares the process id: whatever tells their writes apart cannot be either.
        vi.resetModules();

        const { fileByteStore: firstStore } = await import("../src/storage/node");

        vi.resetModules();

        const { fileByteStore: secondStore } = await import("../src/storage/node");
        const first = firstStore(directory);
        const second = secondStore(directory);

        await expect(Promise.all([first.write("a.sqlite", bytes(1)), second.write("a.sqlite", bytes(2))])).resolves.toBeDefined();
        await expect(staging(directory)).resolves.toStrictEqual([]);
    });

    it("keeps working when a file is in the staging directory's place, and refuses that name for a blob", async () => {
        expect.assertions(6);

        const directory = await temporaryDirectory();
        const store = fileByteStore(directory);

        // The directory's name is the store's own: no blob is written under it.
        await expect(store.write(STAGING, bytes(1))).rejects.toThrow("staging");

        // A blob an earlier build published under it is in the way of that directory only: other names still write, read and erase.
        await writeFile(join(directory, STAGING), bytes(1));
        await store.write("a.sqlite", bytes(2));

        await expect(store.read("a.sqlite")).resolves.toStrictEqual(bytes(2));
        await expect(store.read(STAGING)).resolves.toStrictEqual(bytes(1));

        // The blob stays where it was, and staging has moved to the store's second name.
        await store.remove("a.sqlite");

        await expect(store.read("a.sqlite")).resolves.toBeUndefined();

        await store.write("b.sqlite", bytes(3));
        await store.write("b.retired", new Uint8Array([1]));

        await expect(store.removeIfMarked("b.sqlite", "b.retired")).resolves.toBe(true);
        await expect(store.read("b.sqlite")).resolves.toBeUndefined();
    });

    it("says which names are in the way when files occupy both of the store's staging directories", async () => {
        expect.assertions(2);

        const directory = await temporaryDirectory();
        const store = fileByteStore(directory);

        await writeFile(join(directory, STAGING), bytes(1));
        await writeFile(join(directory, STAGING_ROOTS[1] ?? ""), bytes(1));

        await expect(store.write("a.sqlite", bytes(2))).rejects.toThrow("staging");
        // Nothing to erase is not an error: an erase of a partition never has to reach a directory that is not one.
        await expect(store.remove("a.sqlite")).resolves.toBeUndefined();
    });

    it("erases the staging files of a write whatever the spelling its name is looked up by, since they sit where the file system resolves it", async () => {
        expect.hasAssertions();

        const directory = await temporaryDirectory();
        const store = fileByteStore(directory);

        // What a write of "Bob" left when it stopped: in a directory named for the blob, so the file system, which decides
        // whether "bob" is the same blob, decides whether it is the same staging directory too.
        await mkdir(join(directory, STAGING, "Bob.sqlite"), { recursive: true });
        await writeFile(join(directory, STAGING, "Bob.sqlite", "11111111-1111-4111-8111-111111111111"), bytes(2));
        await mkdir(join(directory, STAGING, "bob.sqlite"), { recursive: true });
        await writeFile(join(directory, STAGING, "bob.sqlite", "22222222-2222-4222-8222-222222222222"), bytes(3));

        // Whether this file system tells the two spellings apart: a case-insensitive volume (macOS and Windows by default)
        // resolves both to one directory, so there is one blob and one staging directory.
        const [upper, lower] = await Promise.all([stat(join(directory, STAGING, "Bob.sqlite")), stat(join(directory, STAGING, "bob.sqlite"))]);
        const distinct = upper.ino !== lower.ino;
        const survivors = distinct ? ["Bob.sqlite"] : [];

        await store.remove("bob.sqlite");

        // Where they are two blobs, one's erase does not take the other's staging; where they are one, it takes it all.
        await expect(readdir(join(directory, STAGING))).resolves.toStrictEqual(survivors);

        await Promise.all(
            survivors.map(async (name) => expect(readdir(join(directory, STAGING, name))).resolves.toStrictEqual(["11111111-1111-4111-8111-111111111111"])),
        );

        await store.remove("Bob.sqlite");

        await expect(readdir(join(directory, STAGING))).resolves.toStrictEqual([]);
    });

    it("erases the staging file of a write that never finished, whatever it is called", async () => {
        expect.assertions(4);

        const directory = await temporaryDirectory();
        const store = fileByteStore(directory);

        await store.write("a.sqlite", bytes(1));
        // What a process killed mid-write leaves: rows of the partition in a file the snapshot's name does not give away.
        await mkdir(join(directory, STAGING, "a.sqlite"), { recursive: true });
        await mkdir(join(directory, STAGING, "b.sqlite"), { recursive: true });
        await writeFile(join(directory, STAGING, "a.sqlite", "11111111-1111-4111-8111-111111111111"), bytes(2));
        await writeFile(join(directory, "a.sqlite.retired"), new Uint8Array([1]));
        await writeFile(join(directory, STAGING, "b.sqlite", "22222222-2222-4222-8222-222222222222"), bytes(3));
        // What an earlier build staged the same name in.
        await writeFile(join(directory, "a.sqlite.tmp"), bytes(4));

        await store.remove("a.sqlite");

        // Only this partition's staging files go: the marker and another partition's file are not its to remove.
        await expect(listed(directory)).resolves.toStrictEqual(["a.sqlite.retired"]);
        await expect(staging(directory)).resolves.toStrictEqual(["b.sqlite/22222222-2222-4222-8222-222222222222"]);

        await store.write("a.sqlite", bytes(1));
        await mkdir(join(directory, STAGING, "a.sqlite"), { recursive: true });
        await writeFile(join(directory, STAGING, "a.sqlite", "33333333-3333-4333-8333-333333333333"), bytes(2));

        await store.removeIfMarked("a.sqlite", "a.sqlite.retired");

        await expect(listed(directory)).resolves.toStrictEqual(["a.sqlite.retired"]);
        await expect(staging(directory)).resolves.toStrictEqual(["b.sqlite/22222222-2222-4222-8222-222222222222"]);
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

        const [file] = await listed(directory);

        // Every name the storage derives from it (marker, staging file) stays inside the 255-byte limit of a file name.
        expect(Buffer.byteLength(`${file ?? ""}.retired.99999999-9999-4999-8999-999999999999`)).toBeLessThan(255);

        const reopened = await storage.open(identity);

        expect(reopened.mirror.query("SELECT id FROM todos")).toStrictEqual([{ id: "1" }]);

        await reopened.destroy();

        // The erase leaves the epoch that tells a retired export from a live one: the one blob it never removes.
        await expect(listed(directory)).resolves.toStrictEqual([`${file ?? ""}.epoch`]);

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
        await expect(listed(directory)).resolves.toStrictEqual(["lunora-replica-u-subj%3Aa.sqlite"]);
    });
});
