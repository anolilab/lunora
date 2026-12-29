import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";

import { createIndexedDbPersistence } from "../src/persistence";
import { createIndexedDbQueryCache, queryCacheKey } from "../src/query-cache";
import type { PersistedMutation } from "../src/types";

const mutation = (id: string): PersistedMutation => {
    return { args: { id }, functionPath: "posts:create", id };
};

/**
 * The offline outbox and the read cache must open DISTINCT IndexedDB databases: the version belongs to
 * the database, so two adapters at different schema versions on one would throw `VersionError`.
 */
describe("offline outbox + query cache coexistence (shared IDBFactory)", () => {
    it("survives a reload boundary — fresh adapters on the same factory re-open cleanly", async () => {
        expect.assertions(2);

        const indexedDB = new IDBFactory();

        // Session 1: both databases created.
        await createIndexedDbQueryCache({ indexedDB }).put(queryCacheKey("messages:list", "{}"), { identity: "u1", ts: 1, value: { count: 1 } });
        await createIndexedDbPersistence({ indexedDB }).append(mutation("a"));

        // Session 2 (reload): brand-new adapter instances re-open the existing
        // databases. The outbox re-opening its DB must not collide with whatever
        // version the query cache left behind.
        const outbox = createIndexedDbPersistence({ indexedDB });
        const queryCache = createIndexedDbQueryCache({ indexedDB });

        await expect(outbox.load()).resolves.toHaveLength(1);
        await expect(queryCache.load()).resolves.toHaveLength(1);
    });

    it("keeps the outbox and read cache in separate databases", async () => {
        expect.assertions(3);

        const indexedDB = new IDBFactory();

        await createIndexedDbPersistence({ indexedDB }).append(mutation("a"));
        await createIndexedDbQueryCache({ indexedDB }).put(queryCacheKey("messages:list", "{}"), { identity: "u1", ts: 1, value: { count: 1 } });

        const databases = await indexedDB.databases();
        const names = databases.map((database) => database.name);

        expect(names).toContain("lunora-outbox");
        expect(names).toContain("lunora-query-cache");
        expect(names).toHaveLength(2);
    });
});
