import { webcrypto } from "node:crypto";

import type { PersistenceEncryption } from "@lunora/client";
import type { StorageDiagnostic } from "@tanstack/offline-transactions";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import createEncryptedOutboxStorage from "../src/encrypted-storage";

/** The provider's key type, named through the option so this file never spells the DOM type. */
type Key = Awaited<ReturnType<PersistenceEncryption["getKey"]>>;

const generateKey = async (): Promise<Key> =>
    (await webcrypto.subtle.generateKey({ length: 256, name: "AES-GCM" }, false, ["encrypt", "decrypt"])) as unknown as Key;

/**
 * A runtime with neither IndexedDB nor localStorage: the executor must not probe for itself, so it is handed an
 * in-memory store it never leads over. The store is the executor's `StorageAdapter` contract and nothing else.
 */
const withoutDurableStore = (): ReturnType<typeof createEncryptedOutboxStorage> =>
    createEncryptedOutboxStorage({ encryption: { getKey: generateKey }, onUnreadable: () => undefined });

describe("the in-memory store of an outbox with no durable storage", () => {
    beforeEach(() => {
        vi.stubGlobal("indexedDB", undefined);
        vi.stubGlobal("localStorage", undefined);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("never leads, so the executor's sink declines the write to the client's own queue", async () => {
        expect.assertions(2);

        const { leaderElection } = withoutDurableStore();

        await expect(leaderElection.requestLeadership()).resolves.toBe(false);
        expect(leaderElection.isLeader()).toBe(false);
    });

    it("keeps what it is given and reports a missing row as null", async () => {
        expect.assertions(3);

        const { storage } = withoutDurableStore();

        await expect(storage.get("tx:1")).resolves.toBeNull();

        await storage.set("tx:1", "one");

        await expect(storage.get("tx:1")).resolves.toBe("one");

        await storage.set("tx:1", "again");

        await expect(storage.get("tx:1")).resolves.toBe("again");
    });

    it("lists its keys, deletes one row, and clears the rest", async () => {
        expect.assertions(4);

        const { storage } = withoutDurableStore();

        await storage.set("tx:1", "one");
        await storage.set("tx:2", "two");

        await expect(storage.keys()).resolves.toStrictEqual(["tx:1", "tx:2"]);

        await storage.delete("tx:1");

        await expect(storage.keys()).resolves.toStrictEqual(["tx:2"]);
        await expect(storage.get("tx:1")).resolves.toBeNull();

        await storage.clear();

        await expect(storage.keys()).resolves.toStrictEqual([]);
    });

    it("stores plain text: no durable medium holds it, so nothing is sealed", async () => {
        expect.assertions(1);

        const { storage } = withoutDurableStore();

        await storage.set("tx:1", JSON.stringify({ metadata: {} }));

        await expect(storage.get("tx:1")).resolves.toBe(JSON.stringify({ metadata: {} }));
    });

    it("reports once that no durable storage is available", async () => {
        expect.assertions(2);

        const onStorageFailure = vi.fn<(diagnostic: StorageDiagnostic) => void>();

        createEncryptedOutboxStorage({
            encryption: { getKey: generateKey },
            onStorageFailure,
            onUnreadable: () => undefined,
        });
        await Promise.resolve();

        expect(onStorageFailure).toHaveBeenCalledTimes(1);
        expect(onStorageFailure.mock.calls[0]?.[0]).toMatchObject({ mode: "online-only" });
    });
});
