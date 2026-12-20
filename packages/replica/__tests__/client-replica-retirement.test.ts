import { describe, expect, it } from "vitest";

import { ClientReplica } from "../src/storage/client-replica";
import LocalReplicaNotReadyError from "../src/storage/local-replica-not-ready-error";
import type { ByteStore, ReplicaSession } from "../src/storage/types";
import { connect, fileOf, hostFor, LIST, loggedStore, persisted, removalFails, switchable } from "./_helpers/client-replica-fixtures";

describe("clientReplica erasing a retired partition after a failed erase", () => {
    it("does not serve the old rows again when erasing them failed once, and erases them before it opens", async () => {
        expect.assertions(3);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        const replica = connect(removalFails(inner, 1), hostFor());

        replica.register("k", LIST);
        await replica.whenReady();

        expect(replica.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "secret" }]);

        // The same user's claims changed: the rows read under the old ones must go.
        replica.identityRetired();
        await replica.whenReady();

        expect(replica.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);

        await replica.close();

        const next = connect(inner, hostFor());

        await next.whenReady();

        expect(next.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);

        await next.close();
    });

    it("does not read a retired partition again after a reload when its erase had failed", async () => {
        expect.assertions(7);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        const before = switchable(inner);
        const replica = connect(before.store, hostFor());

        replica.register("k", LIST);
        await replica.whenReady();

        before.state.removes = true;
        replica.identityRetired();

        await expect(replica.whenReady()).rejects.toThrow("storage unavailable");

        await replica.close();

        // The page was reloaded and storage is still failing: nothing remembers the failure but the store.
        const after = switchable(inner);

        after.state.removes = true;

        const reloaded = connect(after.store, hostFor());

        reloaded.register("k", LIST);

        await expect(reloaded.whenReady()).rejects.toThrow("storage unavailable");
        expect(() => reloaded.query("SELECT id FROM fn_todos_list")).toThrow(LocalReplicaNotReadyError);
        expect(after.reads).not.toContain(fileOf("subj:a"));

        // Storage came back: the next retirement of that identity erases the partition, clears the marker and serves it empty.
        after.state.removes = false;
        reloaded.identityRetired();
        await reloaded.whenReady();

        expect(reloaded.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);

        await reloaded.flush();

        await expect(inner.read(`${fileOf("subj:a")}.retired`)).resolves.toBeUndefined();
        // The fresh file written after the erase holds nothing of the old rows.
        expect(Buffer.from((await inner.read(fileOf("subj:a"))) ?? []).toString("latin1")).not.toContain("secret");

        await reloaded.close();
    });

    it("refuses the partition for the page when neither the erase nor the marker could be written", async () => {
        expect.assertions(3);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        const { state, store } = switchable(inner);
        const replica = connect(store, hostFor());

        replica.register("k", LIST);
        await replica.whenReady();

        state.removes = true;
        state.markerWrites = true;
        replica.identityRetired();

        await expect(replica.whenReady()).rejects.toThrow("storage unavailable");
        expect(() => replica.query("SELECT id FROM fn_todos_list")).toThrow(LocalReplicaNotReadyError);

        // Nothing durable could be written, so only the page's memory holds the refusal: the rows are still on disk.
        await expect(inner.read(`${fileOf("subj:a")}.retired`)).resolves.toBeUndefined();
    });

    it("erases the partition when only the marker could not be written", async () => {
        expect.assertions(2);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        const { state, store } = switchable(inner);
        const replica = connect(store, hostFor());

        replica.register("k", LIST);
        await replica.whenReady();

        state.markerWrites = true;
        replica.identityRetired();
        await replica.whenReady();

        await replica.flush();

        expect(replica.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);
        expect(Buffer.from((await inner.read(fileOf("subj:a"))) ?? []).toString("latin1")).not.toContain("secret");

        await replica.close();
    });

    it("empties only its own tables, and leaves the file, when a tab that is not the writer retires the claims", async () => {
        expect.assertions(3);

        const inner = await persisted("subj:a", [{ id: "old" }]);
        const leader = connect(inner, hostFor());
        const follower = connect(inner, hostFor({ isWriter: () => false }));

        leader.register("k", LIST);
        follower.register("k", LIST);
        await leader.whenReady();
        await follower.whenReady();

        expect(follower.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "old" }]);

        // The leader retires first: it erases the file and writes what it holds under the new claims.
        leader.identityRetired();
        await leader.whenReady();
        leader.confirmed("k", [{ id: "new" }]);
        await leader.flush();

        // The follower retires after: what it read under the old claims goes, and the leader's file stays.
        follower.identityRetired();

        expect(follower.query("SELECT id FROM fn_todos_list")).toStrictEqual([]);

        const reopened = connect(inner, hostFor());

        reopened.register("k", LIST);
        await reopened.whenReady();

        expect(reopened.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "new" }]);

        await Promise.all([leader.close(), follower.close(), reopened.close()]);
    });

    it("erases the partition of an open that failed after its retirement was decided, before the identity is served again", async () => {
        expect.assertions(3);

        const inner = await persisted("subj:a", [{ id: "secret" }]);
        let failing = true;
        let opening!: () => void;
        let release!: () => void;
        const reading = new Promise<void>((resolve) => {
            opening = resolve;
        });
        const gate = new Promise<void>((resolve) => {
            release = resolve;
        });
        // The first read of the partition rejects once the retirement has overtaken it; storage works again after that.
        const store: ByteStore = {
            read: async (name) => {
                if (failing && name === fileOf("subj:a")) {
                    failing = false;
                    opening();
                    await gate;

                    throw new Error("storage unavailable");
                }

                return inner.read(name);
            },
            remove: async (name) => inner.remove(name),
            removeIfMarked: async (name, marker) => inner.removeIfMarked(name, marker),
            write: async (name, bytes) => inner.write(name, bytes),
        };
        const replica = connect(store, hostFor());

        replica.register("k", LIST);
        replica.reconcile();
        await reading;

        // The claims were retired while the file was opening, then the open failed: no session came back to erase.
        replica.identityRetired();
        release();
        await replica.whenReady();

        expect(replica.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);

        await replica.flush();

        expect(Buffer.from((await inner.read(fileOf("subj:a"))) ?? []).toString("latin1")).not.toContain("secret");
        await expect(inner.read(`${fileOf("subj:a")}.retired`)).resolves.toBeUndefined();

        await replica.close();
    });

    /** A replica whose open of `subj:a` fails after the retirement of that identity was decided: only the eraser can still act on it. */
    const retiredWhileOpening = async (eraserOf: ConstructorParameters<typeof ClientReplica>[1]): Promise<ClientReplica> => {
        let opening!: () => void;
        let fail!: () => void;
        const reading = new Promise<void>((resolve) => {
            opening = resolve;
        });
        const gate = new Promise<ReplicaSession>((_resolve, reject) => {
            fail = () => {
                reject(new Error("storage unavailable"));
            };
        });
        const replica = new ClientReplica(
            async () => {
                opening();

                return gate;
            },
            eraserOf,
            hostFor(),
        );

        replica.register("k", LIST);
        replica.reconcile();
        await reading;
        replica.identityRetired();
        fail();

        return replica;
    };

    it("erases through the eraser it was given, so one that relies on its receiver still works", async () => {
        expect.assertions(1);

        class ReceiverBoundEraser {
            public readonly erased: string[] = [];

            private readonly owner = "partition-store";

            public async erase(): Promise<void> {
                this.erased.push(this.owner);
            }
        }

        const eraser = new ReceiverBoundEraser();
        const replica = await retiredWhileOpening(() => eraser);

        // `close` waits for the queued erase; `flush` has no session to wait on.
        await replica.close();

        expect(eraser.erased).toStrictEqual(["partition-store"]);
    });

    it("keeps working when the eraser for an identity cannot even be built", async () => {
        expect.assertions(2);

        // An identity with a lone surrogate cannot be encoded into a file name, so the factory throws for it.
        const replica = await retiredWhileOpening(() => {
            throw new URIError("URI malformed");
        });

        // The queued erase threw, yet the open that waits behind it still ran (and failed as the test's open does).
        await expect(replica.whenReady()).rejects.toThrow("storage unavailable");
        await expect(replica.close()).resolves.toBeUndefined();
    });
});

describe("clientReplica close after a retirement", () => {
    it("still erases a retired partition whose open finished after the client closed", async () => {
        expect.assertions(1);

        const inner = await persisted("subj:a", [{ id: "old" }]);
        const { hold, reached, store } = loggedStore(inner);
        const release = hold("read");
        const replica = connect(store, hostFor());

        replica.register("k", LIST);
        replica.reconcile();
        await reached(`read ${fileOf("subj:a")}`);

        // The claims were retired while the file was opening, then the client closed before it finished.
        replica.identityRetired();

        const closing = replica.close();

        release();
        await closing;

        await expect(inner.read(fileOf("subj:a"))).resolves.toBeUndefined();
    });
});
