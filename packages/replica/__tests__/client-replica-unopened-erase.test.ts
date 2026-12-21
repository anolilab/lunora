import { describe, expect, it } from "vitest";

import LocalReplicaNotReadyError from "../src/storage/local-replica-not-ready-error";
import type { ByteStore } from "../src/storage/types";
import { connect, fileOf, hostFor, LIST, loggedStore, persisted, removalFails, switchable } from "./_helpers/client-replica-fixtures";

describe("clientReplica erasing the partition of an open that failed", () => {
    /**
     * A store whose reads of `file` fail while `down.reads` is on and whose removes of it fail while `down.removes` is on:
     * the byte store is unavailable, so neither the open of the partition nor the erase can get through. The first read
     * waits on `gate` so a retirement can be decided while that open is in flight.
     */
    const unavailable = (inner: ByteStore, file: string) => {
        const down = { markerWrites: false, reads: true, removes: true };
        const reads: string[] = [];
        let opening!: () => void;
        let release!: () => void;
        const inFlight = new Promise<void>((resolve) => {
            opening = resolve;
        });
        const gate = new Promise<void>((resolve) => {
            release = resolve;
        });
        let first = true;
        const store: ByteStore = {
            read: async (name) => {
                reads.push(name);

                if (down.reads && name === file) {
                    if (first) {
                        first = false;
                        opening();
                        await gate;
                    }

                    throw new Error("storage unavailable");
                }

                return inner.read(name);
            },
            remove: async (name) => {
                if (down.removes && name === file) {
                    throw new Error("storage unavailable");
                }

                await inner.remove(name);
            },
            removeIfMarked: async (name, marker) => {
                if (down.removes && name === file) {
                    throw new Error("storage unavailable");
                }

                return inner.removeIfMarked(name, marker);
            },
            write: async (name, bytes) => {
                if (down.markerWrites && name.endsWith(".retired")) {
                    throw new Error("marker unavailable");
                }

                await inner.write(name, bytes);
            },
        };

        return { down, inFlight, reads, release, store };
    };

    it("refuses the identity while the partition of a failed open cannot be erased, and erases it before serving it once storage is back", async () => {
        expect.assertions(4);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        const { down, inFlight, release, store } = unavailable(inner, fileOf("subj:a"));
        const replica = connect(store, hostFor());

        replica.register("k", LIST);
        replica.reconcile();
        await inFlight;
        replica.identityRetired();
        release();

        await expect(replica.whenReady()).rejects.toThrow("storage unavailable");
        expect(() => replica.query("SELECT id FROM fn_todos_list")).toThrow(LocalReplicaNotReadyError);

        // Storage is back: the next retirement erases the partition before it opens, and serves it empty.
        down.reads = false;
        down.removes = false;
        replica.identityRetired();
        await replica.whenReady();

        expect(replica.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);

        await replica.flush();

        expect(Buffer.from((await inner.read(fileOf("subj:a"))) ?? []).toString("latin1")).not.toContain("secret");

        await replica.close();
    });

    it("does not read a partition again after a reload when its open and its erase both failed", async () => {
        expect.assertions(8);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        const before = unavailable(inner, fileOf("subj:a"));
        const replica = connect(before.store, hostFor());

        replica.register("k", LIST);
        replica.reconcile();
        await before.inFlight;
        replica.identityRetired();
        before.release();

        await expect(replica.whenReady()).rejects.toThrow("storage unavailable");

        await replica.close();

        // The obligation reached the store, not only this page: the partition is marked although no session ever opened.
        await expect(inner.read(`${fileOf("subj:a")}.retired`)).resolves.toBeDefined();

        // The page reloaded and the store still cannot remove: the old rows are not read, and the open says why.
        const still = unavailable(inner, fileOf("subj:a"));

        still.down.reads = false;

        const reloaded = connect(still.store, hostFor());

        reloaded.register("k", LIST);

        await expect(reloaded.whenReady()).rejects.toThrow("storage unavailable");
        expect(still.reads).not.toContain(fileOf("subj:a"));
        expect(() => reloaded.query("SELECT id FROM fn_todos_list")).toThrow(LocalReplicaNotReadyError);

        // The store recovered: a later page erases the partition first, serves it empty and clears the marker.
        still.down.removes = false;
        reloaded.identityRetired();
        await reloaded.whenReady();

        expect(reloaded.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);

        await reloaded.flush();

        await expect(inner.read(`${fileOf("subj:a")}.retired`)).resolves.toBeUndefined();
        expect(Buffer.from((await inner.read(fileOf("subj:a"))) ?? []).toString("latin1")).not.toContain("secret");

        await reloaded.close();
    });

    it("erases through the store alone while every read of the partition still fails", async () => {
        expect.assertions(4);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        const { down, inFlight, release, store } = unavailable(inner, fileOf("subj:a"));
        const replica = connect(store, hostFor());

        replica.register("k", LIST);
        replica.reconcile();
        await inFlight;

        // Reads of the partition are down for good: only the removal works, and the erase must not depend on a read.
        down.removes = false;
        replica.identityRetired();
        release();

        // The identity's next open fails like the first one, which is after the erase has run.
        await expect(replica.whenReady()).rejects.toThrow("storage unavailable");

        await expect(inner.read(fileOf("subj:a"))).resolves.toBeUndefined();
        await expect(inner.read(`${fileOf("subj:a")}.retired`)).resolves.toBeUndefined();
        expect(() => replica.query("SELECT id FROM fn_todos_list")).toThrow(LocalReplicaNotReadyError);

        await replica.close();
    });

    it("keeps the obligation in memory when neither the marker nor the erase could be written, and erases once storage is back", async () => {
        expect.assertions(4);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        const { down, inFlight, release, store } = unavailable(inner, fileOf("subj:a"));
        const replica = connect(store, hostFor());

        down.markerWrites = true;
        replica.register("k", LIST);
        replica.reconcile();
        await inFlight;
        replica.identityRetired();
        release();

        await expect(replica.whenReady()).rejects.toThrow("storage unavailable");
        // Nothing durable could be written: only this page remembers.
        await expect(inner.read(`${fileOf("subj:a")}.retired`)).resolves.toBeUndefined();

        down.reads = false;
        down.removes = false;
        down.markerWrites = false;
        replica.identityRetired();
        await replica.whenReady();

        expect(replica.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);

        await replica.flush();

        expect(Buffer.from((await inner.read(fileOf("subj:a"))) ?? []).toString("latin1")).not.toContain("secret");

        await replica.close();
    });

    it("erases the partition of an identity retired while its open still waited its turn", async () => {
        expect.assertions(2);

        const inner = await persisted("subj:b", [{ id: "secret" }]);
        let id: string | null = "subj:a";
        const { hold, store } = loggedStore(inner);
        const replica = connect(store, hostFor({ fingerprint: () => id }));

        replica.register("k", LIST);
        await replica.whenReady();

        // The previous identity's erase is held, so the next identity's open waits behind it.
        const release = hold("remove");

        id = "subj:b";
        replica.reconcile();
        // Its claims are retired before the open ever started.
        replica.identityRetired();
        release();
        await replica.whenReady();

        expect(replica.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);

        await replica.flush();

        expect(Buffer.from((await inner.read(fileOf("subj:b"))) ?? []).toString("latin1")).not.toContain("secret");

        await replica.close();
    });

    it("does not remove a fresh snapshot another session published after it finished the erase this one left unfinished", async () => {
        expect.assertions(3);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        const { state, store } = switchable(inner);
        let id: string | null = "subj:a";
        const first = connect(store, hostFor({ fingerprint: () => id }));

        first.register("k", LIST);
        await first.whenReady();

        // The erase fails once its marker is down: the file is still there, marked, and this client remembers the session.
        state.removes = true;
        first.identityRetired();

        await expect(first.whenReady()).rejects.toThrow("storage unavailable");

        // Another tab opens the marked partition: it finishes the erase and publishes rows read under the new claims.
        const second = connect(inner, hostFor());

        second.register("k", LIST);
        await second.whenReady();
        second.confirmed("k", [{ id: "fresh" }]);
        await second.flush();

        // Storage is back and this client returns to the subject: its saved erase is for a snapshot that is gone.
        state.removes = false;
        id = "subj:b";
        first.identityRetired();
        await first.whenReady();
        id = "subj:a";
        first.identityRetired();
        await first.whenReady();

        expect(first.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "fresh" }]);
        expect(Buffer.from((await inner.read(fileOf("subj:a"))) ?? []).toString("latin1")).toContain("fresh");

        await Promise.all([first.close(), second.close()]);
    });

    it("does not remove a fresh snapshot when the erase of an unopened partition had already marked it and failed", async () => {
        expect.assertions(4);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        const { down, inFlight, release, store } = unavailable(inner, fileOf("subj:a"));
        const first = connect(store, hostFor());

        first.register("k", LIST);
        first.reconcile();
        await inFlight;

        // The open fails after the retirement was decided, and the erase marks the partition but cannot remove it.
        first.identityRetired();
        release();

        await expect(first.whenReady()).rejects.toThrow("storage unavailable");
        await expect(inner.read(`${fileOf("subj:a")}.retired`)).resolves.toBeDefined();

        // Another tab opens the marked partition: it finishes the erase and publishes rows read under the new claims.
        down.reads = false;
        down.removes = false;

        const second = connect(inner, hostFor());

        second.register("k", LIST);
        await second.whenReady();
        second.confirmed("k", [{ id: "fresh" }]);
        await second.flush();

        // This client retries: that retirement was finished by another session, and the snapshot is not its to remove.
        first.identityRetired();
        await first.whenReady();

        expect(first.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "fresh" }]);
        expect(Buffer.from((await inner.read(fileOf("subj:a"))) ?? []).toString("latin1")).toContain("fresh");

        await Promise.all([first.close(), second.close()]);
    });

    it("stays closed to the partition when erasing it keeps failing, and says why", async () => {
        expect.assertions(4);

        const replica = connect(removalFails(await persisted("subj:a", [{ id: "secret" }]), Number.POSITIVE_INFINITY), hostFor());

        replica.register("k", LIST);
        await replica.whenReady();

        replica.identityRetired();

        await expect(replica.whenReady()).rejects.toThrow("storage unavailable");

        // Nothing reads the retired rows: a read is refused, with the failure as its cause.
        expect(() => replica.query("SELECT id FROM fn_todos_list")).toThrow(LocalReplicaNotReadyError);
        expect(() => replica.query("SELECT id FROM fn_todos_list")).toThrow(
            expect.objectContaining({ cause: expect.objectContaining({ message: "storage unavailable" }) }),
        );

        // A later retirement tries the erase again.
        await expect(replica.close()).resolves.toBeUndefined();
    });

    /** A store whose first read of `file` rejects (an engine or storage failure while opening): the identity's open fails once, with nothing opened to erase. */
    const readFailsOnce = (inner: ByteStore, file: string): ByteStore => {
        let failed = false;

        return {
            ...inner,
            read: async (name) => {
                if (name === file && !failed) {
                    failed = true;

                    throw new Error("storage unavailable");
                }

                return inner.read(name);
            },
        };
    };

    it("erases the partition when the claims are retired after its open failed, so the next open does not serve the old rows", async () => {
        expect.assertions(3);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        const replica = connect(readFailsOnce(inner, fileOf("subj:a")), hostFor());

        replica.register("k", LIST);

        await expect(replica.whenReady()).rejects.toThrow("storage unavailable");

        // The same user's claims changed after the failure was recorded: nothing was opened, but the rows on disk were read under the old ones.
        replica.identityRetired();
        await replica.whenReady();

        expect(replica.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);

        await replica.flush();

        expect(Buffer.from((await inner.read(fileOf("subj:a"))) ?? []).toString("latin1")).not.toContain("secret");

        await replica.close();
    });

    it("erases the previous user's partition when they sign out after its open failed", async () => {
        expect.assertions(3);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        let id: string | null = "subj:a";
        const replica = connect(readFailsOnce(inner, fileOf("subj:a")), hostFor({ fingerprint: () => id }));

        replica.register("k", LIST);

        await expect(replica.whenReady()).rejects.toThrow("storage unavailable");

        id = null;
        replica.identityRetired();
        await replica.whenReady();

        // Signed out: the previous user's file is gone from the store, not merely unread.
        await expect(inner.read(fileOf("subj:a"))).resolves.toBeUndefined();
        await expect(inner.read(`${fileOf("subj:a")}.retired`)).resolves.toBeUndefined();

        await replica.close();
    });

    it("erases the previous user's partition when the identity changes with no retirement after its open failed", async () => {
        expect.assertions(2);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        let id: string | null = "subj:a";
        const replica = connect(readFailsOnce(inner, fileOf("subj:a")), hostFor({ fingerprint: () => id }));

        replica.register("k", LIST);

        await expect(replica.whenReady()).rejects.toThrow("storage unavailable");

        id = "subj:b";
        replica.reconcile();
        await replica.whenReady();

        await expect(inner.read(fileOf("subj:a"))).resolves.toBeUndefined();

        await replica.close();
    });

    it("leaves the file of a tab that is not the writer alone when its open failed, and empties what it reads", async () => {
        expect.assertions(3);

        const inner = await persisted("subj:a", [{ id: "old" }]);
        const follower = connect(readFailsOnce(inner, fileOf("subj:a")), hostFor({ isWriter: () => false }));

        follower.register("k", LIST);

        await expect(follower.whenReady()).rejects.toThrow("storage unavailable");

        // The writer owns the file and has already rewritten it under the new claims: this tab must not erase it.
        follower.identityRetired();
        await follower.whenReady();

        await expect(inner.read(fileOf("subj:a"))).resolves.toBeDefined();
        // What this tab read from it is emptied once in, as for a tab that is retired while its open is in flight.
        expect(follower.query("SELECT id FROM fn_todos_list")).toStrictEqual([]);

        await follower.close();
    });
});
