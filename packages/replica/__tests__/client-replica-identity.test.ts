import { describe, expect, it, vi } from "vitest";

import { memoryByteStore } from "../src/storage/byte-stores";
import LocalReplicaNotReadyError from "../src/storage/local-replica-not-ready-error";
import { connect, fileOf, hostFor, LIST, loggedStore, persisted } from "./_helpers/client-replica-fixtures";

describe("clientReplica identity edges", () => {
    it("opens once a frame arrives for an identity that settled without a setAuthToken", async () => {
        expect.assertions(3);

        let current: string | null | undefined;
        const replica = connect(loggedStore().store, hostFor({ fingerprint: () => current ?? null, unresolved: () => current === undefined }));
        const waiting = replica.whenReady();

        replica.register("k", LIST);
        // The open attempt queued at construction has run and found the identity unknown.
        await Promise.resolve();

        // A session probe answered "nobody": the identity is known, and nothing called reconcile.
        current = null;
        replica.confirmed("k", [{ id: "1" }]);

        await waiting;

        expect(replica.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "1" }]);

        // A read re-checks too.
        const second = connect(loggedStore().store, hostFor({ fingerprint: () => current ?? null, unresolved: () => current === undefined }));

        current = undefined;
        second.register("k", LIST);
        current = "subj:a";

        expect(() => second.query("SELECT 1")).toThrow(LocalReplicaNotReadyError);

        await second.whenReady();

        expect(second.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);

        await replica.close();
        await second.close();
    });

    it("erases the replica of a user whose claims changed, though the identity is the same", async () => {
        expect.assertions(3);

        const { log, reached, store } = loggedStore();
        const replica = connect(store, hostFor());

        replica.register("k", LIST);
        await replica.whenReady();
        replica.confirmed("k", [{ id: "1" }]);
        await replica.flush();

        replica.identityRetired();
        await reached(`remove ${fileOf("subj:a")}`);
        await replica.whenReady();

        // The rows read under the old claims are gone from memory and from disk, and the file is read again afterwards.
        expect(replica.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);
        expect(log.filter((entry) => entry.startsWith("read") && !entry.endsWith(".epoch"))).toHaveLength(2);
        expect(log.lastIndexOf(`read ${fileOf("subj:a")}`)).toBeGreaterThan(log.indexOf(`remove ${fileOf("subj:a")}`));

        await replica.close();
    });
});

describe("clientReplica open races", () => {
    it("takes the writer role as it is when the held frames are applied, not as it was when the open began", async () => {
        expect.assertions(2);

        let writer = true;
        const { hold, log, reached, store } = loggedStore(await persisted("subj:a", [{ id: "old" }]));
        const release = hold("read");
        const replica = connect(store, hostFor({ isWriter: () => writer }));

        replica.reconcile();
        // The open has asked for the role (as a writer) once it reads the file.
        await reached(`read ${fileOf("subj:a")}`);
        replica.register("k", LIST);
        replica.confirmed("k", [{ id: "held" }]);

        // This tab lost the lead while its file was opening.
        writer = false;
        release();
        await replica.whenReady();
        await replica.flush();

        expect(replica.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "held" }]);
        // A follower never writes the shared file: the held frame must not have scheduled a write.
        expect(log.filter((entry) => entry.startsWith("write"))).toHaveLength(0);

        await replica.close();
    });

    it("opens the identity that is current when a stale open finishes, and keeps waiters for it", async () => {
        expect.assertions(2);

        let id: string | null = "subj:a";
        const { hold, inner, reached, store } = loggedStore();
        const release = hold("read");
        const replica = connect(store, hostFor({ fingerprint: () => id }));

        replica.reconcile();
        await reached(`read ${fileOf("subj:a")}`);

        const waiting = replica.whenReady();

        // The first sign-in changed the identity with no `identityRetired` and no frame to say so.
        id = "subj:b";
        release();
        await waiting;

        expect(replica.query("SELECT 1 AS one")).toStrictEqual([{ one: 1 }]);
        await expect(inner.read(fileOf("subj:a"))).resolves.toBeUndefined();

        await replica.close();
    });

    it("keeps the waiters queued when a listener moves the identity while the held frames are applied", async () => {
        expect.assertions(2);

        let id: string | null = "subj:a";
        const { hold, store } = loggedStore();
        const release = hold("read");
        const replica = connect(store, hostFor({ fingerprint: () => id }));
        let moved = false;

        replica.subscribe(() => {
            if (!moved && id === "subj:a") {
                moved = true;
                id = "subj:b";
                replica.identityRetired();
            }
        });
        replica.reconcile();
        replica.register("k", LIST);
        replica.confirmed("k", [{ id: "1" }]);

        const waiting = replica.whenReady();

        release();
        await waiting;

        // Resolved only once the session that serves the identity the client now holds is open.
        expect(moved).toBe(true);
        expect(() => replica.query("SELECT 1 AS one")).not.toThrow();

        await replica.close();
    });
});

describe("clientReplica frames held while the identity is unknown", () => {
    const ANON = "lunora-replica-anon.sqlite";

    it("keeps a frame held while a session probe re-opened the question out of the anonymous file until the identity is known", async () => {
        expect.assertions(3);

        let unresolved = false;
        const { hold, inner, reached, store } = loggedStore();
        const replica = connect(store, hostFor({ fingerprint: () => null, unresolved: () => unresolved }));
        const installed = new Promise<void>((resolve) => {
            replica.subscribe(resolve);
        });

        replica.register("k", LIST);

        const release = hold("read");

        replica.reconcile();
        await reached(`read ${ANON}`);

        // A probe starts while the anonymous file opens: a `null` fingerprint may still become a user. The frame is held.
        unresolved = true;
        replica.confirmed("k", [{ id: "leaked" }]);
        release();
        await installed;
        await replica.flush();

        // The session is open for nobody in particular yet: the frame was not confirmed under the anonymous identity.
        expect(Buffer.from((await inner.read(ANON)) ?? []).toString("latin1")).not.toContain("leaked");

        // The probe answered with no user: the held frame is the anonymous session's after all.
        unresolved = false;
        replica.reconcile();
        await replica.flush();

        expect(Buffer.from((await inner.read(ANON)) ?? []).toString("latin1")).toContain("leaked");
        expect(replica.rows("k", LIST)).toStrictEqual([{ id: "leaked" }]);

        await replica.close();
    });
});

describe("clientReplica readiness while the identity is unknown", () => {
    it("keeps a wait pending while the identity is unknown, and ends it when the answer is the same anonymous identity", async () => {
        expect.assertions(4);

        let unresolved = false;
        const { hold, reached, store } = loggedStore();
        const release = hold("read");
        const replica = connect(store, hostFor({ fingerprint: () => null, unresolved: () => unresolved }));
        const opened = new Promise<void>((resolve) => {
            replica.subscribe(resolve);
        });
        let ready = false;

        replica.reconcile();
        await reached(`read lunora-replica-anon.sqlite`);

        // A session probe starts while the anonymous file is still opening.
        unresolved = true;

        const waiting = replica.whenReady().then(() => {
            ready = true;

            return ready;
        });

        release();
        await opened;
        await Promise.resolve();

        expect(ready).toBe(false);
        expect(() => replica.query("SELECT 1")).toThrow(LocalReplicaNotReadyError);

        // The probe answered: nobody is signed in, the same anonymous identity the file was opened for.
        unresolved = false;
        replica.reconcile();
        await waiting;

        expect(ready).toBe(true);
        expect(replica.query("SELECT 1 AS one")).toStrictEqual([{ one: 1 }]);

        await replica.close();
    });
});

describe("clientReplica a session probe that starts while the file opens", () => {
    it("applies the frames held during a session probe once it answers as the identity the session is open for", async () => {
        expect.assertions(4);

        let unresolved = false;
        let writer = false;
        const inner = memoryByteStore();
        const replica = connect(inner, hostFor({ fingerprint: () => null, isWriter: () => writer, unresolved: () => unresolved }));

        replica.register("k", LIST);
        await replica.whenReady();
        replica.confirmed("k", [{ id: "before" }]);

        // A session probe starts: the anonymous file is open and holds rows, but the identity is not known to be anonymous.
        unresolved = true;
        replica.confirmed("k", [{ id: "before" }, { id: "held" }]);

        expect(() => replica.query("SELECT id FROM fn_todos_list")).toThrow(LocalReplicaNotReadyError);

        // The probe answered signed out, and this tab took the lead while it was pending.
        unresolved = false;
        writer = true;
        replica.reconcile();

        expect(replica.query("SELECT id FROM fn_todos_list ORDER BY id")).toStrictEqual([{ id: "before" }, { id: "held" }]);

        // The role was asked again before the held frame was applied, so it was persisted.
        await replica.flush();

        expect(Buffer.from((await inner.read("lunora-replica-anon.sqlite")) ?? []).toString("latin1")).toContain("held");

        // Held frames are not replayed once applied.
        replica.confirmed("k", [{ id: "before" }]);

        expect(replica.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "before" }]);

        await replica.close();
    });

    it("drops the frames held for an identity the client has left", async () => {
        expect.assertions(1);

        let id: string | null = "subj:a";
        let unknown = false;
        const replica = connect(loggedStore().store, hostFor({ fingerprint: () => id, unresolved: () => unknown }));

        replica.register("k", LIST);
        await replica.whenReady();

        // Held while the identity is unknown, then the answer is another user.
        id = null;
        unknown = true;
        replica.confirmed("k", [{ id: "a-only" }]);
        id = "subj:b";
        unknown = false;
        replica.identityRetired();
        await replica.whenReady();

        expect(replica.query("SELECT name FROM sqlite_master WHERE name = 'fn_todos_list'")).toStrictEqual([]);

        await replica.close();
    });
});

describe("clientReplica listeners that read while held frames are applied", () => {
    const DONE = { __lunoraRef: "todos:done" };

    it("applies each held frame once when a listener reads the replica as the open installs", async () => {
        expect.assertions(3);

        const { hold, reached, store } = loggedStore();
        const release = hold("read");
        const replica = connect(store, hostFor());
        const reads: number[] = [];

        replica.subscribe(() => {
            try {
                reads.push(replica.query("SELECT id FROM fn_todos_list").length);
            } catch {
                // Not readable yet: the listener woken before the session is served reads nothing.
            }
        });
        replica.register("a", LIST);
        replica.register("b", DONE);
        replica.reconcile();
        await reached(`read ${fileOf("subj:a")}`);
        replica.confirmed("a", [{ id: "1" }]);
        replica.confirmed("b", [{ id: "2" }]);
        release();
        await replica.whenReady();

        expect(replica.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "1" }]);
        expect(replica.query("SELECT id FROM fn_todos_done")).toStrictEqual([{ id: "2" }]);
        // One notification for each held frame and one for the open: a read inside the listener applies nothing again.
        expect(reads.filter((count) => count > 0)).toHaveLength(3);

        await replica.close();
    });

    it("applies each frame held during a session probe once when a listener reads the replica", async () => {
        expect.assertions(3);

        let unresolved = false;
        const replica = connect(loggedStore().store, hostFor({ fingerprint: () => null, unresolved: () => unresolved }));
        let reading = false;

        replica.register("a", LIST);
        replica.register("b", DONE);
        await replica.whenReady();

        unresolved = true;
        replica.confirmed("a", [{ id: "1" }]);
        replica.confirmed("b", [{ id: "2" }]);

        const changes = vi.fn<() => void>();

        replica.subscribe(() => {
            changes();

            if (!reading) {
                reading = true;
                // `query` reconciles first: it must not apply the frames this listener was woken by a second time.
                replica.query("SELECT 1 AS one");
                reading = false;
            }
        });

        unresolved = false;
        replica.reconcile();

        expect(replica.query("SELECT id FROM fn_todos_list")).toStrictEqual([{ id: "1" }]);
        expect(replica.query("SELECT id FROM fn_todos_done")).toStrictEqual([{ id: "2" }]);
        expect(changes).toHaveBeenCalledTimes(2);

        await replica.close();
    });
});

describe("clientReplica readiness when a listener reacts to the open", () => {
    it("keeps a wait queued when the listener woken by the open retires the session just installed", async () => {
        expect.assertions(3);

        let id: string | null = "subj:a";
        const replica = connect(loggedStore().store, hostFor({ fingerprint: () => id }));
        let moved = false;

        replica.subscribe(() => {
            if (!moved) {
                moved = true;
                id = "subj:b";
                replica.identityRetired();
            }
        });
        replica.reconcile();

        await replica.whenReady();

        // Resolved only once the session of the identity the client holds now is open: the wait never ends on a retired one.
        expect(moved).toBe(true);
        expect(id).toBe("subj:b");
        expect(() => replica.query("SELECT 1 AS one")).not.toThrow();

        await replica.close();
    });
});

describe("clientReplica claims retired while a follower opens", () => {
    it("keeps the writer's file when a follower still opening is told the claims were retired", async () => {
        expect.assertions(3);

        const inner = await persisted("subj:a", [{ id: "old" }]);
        const { hold, log, reached, store } = loggedStore(inner);
        const release = hold("read");
        const follower = connect(store, hostFor({ isWriter: () => false }));

        follower.register("k", LIST);
        follower.reconcile();
        await reached(`read ${fileOf("subj:a")}`);

        follower.identityRetired();
        release();
        await follower.whenReady();

        // The tab holds nothing it read under the old claims, and never erased what the leader persisted.
        expect(follower.query("SELECT id FROM fn_todos_list")).toStrictEqual([]);
        expect(log.filter((entry) => entry.startsWith("remove"))).toStrictEqual([]);
        await expect(inner.read(fileOf("subj:a"))).resolves.toBeDefined();

        await follower.close();
    });
});
