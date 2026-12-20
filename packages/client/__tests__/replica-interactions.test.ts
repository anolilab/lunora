import { stableWireKey } from "@lunora/wire";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { LunoraClient } from "../src/lunora-client";
import { createInMemoryQueryCache, queryCacheKey } from "../src/query-cache";
import sealQueryCache from "../src/sealed-query-cache";
import type { LocalReplicaPort, LocalReplicaStorage, PersistenceEncryption, QueryProvenance } from "../src/types";
import type { ProvenanceFixture } from "./lib/provenance-fixture";
import { createProvenanceFixture, QUERY, SAVED_AT, SAVED_ROWS } from "./lib/provenance-fixture";

/**
 * The local replica beside the features that landed around it: query provenance, the sealed read cache and
 * keep-warm. Each case drives a real client over a mock socket, with a port that records its calls.
 */

const WINDOW_MS = 4321;

type Fakes = { [Name in keyof LocalReplicaPort]: ReturnType<typeof vi.fn> };

const fakePort = (log: string[] = []): { connects: unknown[]; port: Fakes; storage: LocalReplicaStorage } => {
    const port: Fakes = {
        close: vi.fn<LocalReplicaPort["close"]>(),
        confirmed: vi.fn<LocalReplicaPort["confirmed"]>(() => {
            log.push("confirmed");
        }),
        identityRetired: vi.fn<LocalReplicaPort["identityRetired"]>(),
        query: vi.fn<LocalReplicaPort["query"]>(() => []),
        reconcile: vi.fn<LocalReplicaPort["reconcile"]>(),
        register: vi.fn<LocalReplicaPort["register"]>(),
        release: vi.fn<LocalReplicaPort["release"]>(),
        rows: vi.fn<LocalReplicaPort["rows"]>(),
        subscribe: vi.fn<LocalReplicaPort["subscribe"]>(() => () => undefined),
        whenReady: vi.fn<LocalReplicaPort["whenReady"]>(async () => undefined),
    };
    const connects: unknown[] = [];

    return {
        connects,
        port,
        storage: {
            connect: (host, options) => {
                connects.push({ host: Object.keys(host).toSorted((a, b) => a.localeCompare(b)), options });

                return port as unknown as LocalReplicaPort;
            },
        },
    };
};

const sealingKey = async (): Promise<PersistenceEncryption> => {
    const key = await crypto.subtle.generateKey({ length: 256, name: "AES-GCM" }, false, ["encrypt", "decrypt"]);

    return { getKey: async () => key };
};

let fixture: ProvenanceFixture;

const makeClient = (storage: LocalReplicaStorage, client: Partial<ConstructorParameters<typeof LunoraClient>[0]> = {}): LunoraClient =>
    fixture.makeClient(undefined, { client: { localReplica: { storage }, ...client } });

describe("local replica beside query provenance", () => {
    beforeEach(() => {
        fixture = createProvenanceFixture();
    });

    it("hands the replica a frame before the subscription's provenance reports it", () => {
        expect.assertions(2);

        const log: string[] = [];
        const { storage } = fakePort(log);
        const client = makeClient(storage);

        client.subscribe(QUERY, {}, () => undefined, {
            mirror: true,
            onProvenance: (provenance: QueryProvenance) => {
                log.push(`provenance:${provenance.status}`);
            },
        });
        log.length = 0;
        fixture.open();
        fixture.answer(["row"]);

        expect(log).toContain("provenance:complete");
        expect(log.indexOf("confirmed")).toBeLessThan(log.indexOf("provenance:complete"));

        client.close();
    });

    it("hands the replica the value a resume proves current before provenance reports complete", async () => {
        expect.assertions(2);

        const log: string[] = [];
        const { storage } = fakePort(log);
        const cache = await fixture.savedCache();
        const client = fixture.makeClient(cache, { client: { localReplica: { storage } } });

        await client.whenReady();
        client.subscribe(QUERY, {}, () => undefined, {
            mirror: true,
            onProvenance: (provenance: QueryProvenance) => {
                log.push(`provenance:${provenance.status}`);
            },
        });
        fixture.open();
        log.length = 0;
        fixture.socket()?.receive({ cursor: 4, epoch: "e1", id: fixture.subscribeId(), type: "resume" });

        expect(log).toContain("provenance:complete");
        expect(log.indexOf("confirmed")).toBeLessThan(log.indexOf("provenance:complete"));

        client.close();
    });
});

describe("local replica beside the sealed read cache", () => {
    beforeEach(() => {
        fixture = createProvenanceFixture();
    });

    it.each([{ sealed: false }, { sealed: true }])(
        "is never handed a value a cache seed put in the subscription, which no server has confirmed (sealed: $sealed)",
        async ({ sealed }) => {
            expect.assertions(4);

            const { port, storage } = fakePort();
            const encryption = sealed ? await sealingKey() : undefined;
            const inner = createInMemoryQueryCache();

            await sealQueryCache(inner, encryption).put(queryCacheKey(QUERY.__lunoraRef, stableWireKey({})), {
                identity: null,
                serverCursor: 4,
                serverEpoch: "e1",
                ts: SAVED_AT,
                value: SAVED_ROWS,
            });

            const client = fixture.makeClient(inner, { client: { encryption, localReplica: { storage } } });
            const seen: unknown[] = [];

            await client.whenReady();
            // A plain consumer holds the query first, so the mirrored one joins a subscription the cache has seeded.
            client.subscribe(QUERY, {}, (value) => seen.push(value));
            client.subscribe(QUERY, {}, () => undefined, { mirror: true });

            expect(seen).toStrictEqual([SAVED_ROWS]);
            expect(port.register).toHaveBeenCalledTimes(1);
            expect(port.register.mock.calls[0]?.[2]).toBeUndefined();
            expect(port.confirmed).not.toHaveBeenCalled();

            client.close();
        },
    );

    it("hands the replica the server's value once a frame confirms it, not the seed", async () => {
        expect.assertions(1);

        const { port, storage } = fakePort();
        const client = fixture.makeClient(await fixture.savedCache(SAVED_ROWS), { client: { localReplica: { storage } } });

        await client.whenReady();
        client.subscribe(QUERY, {}, () => undefined, { mirror: true });
        fixture.open();
        fixture.answer(["server row"]);

        expect(port.confirmed).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("todos.list"), ["server row"]);

        client.close();
    });

    it("keeps the replica's partition inputs apart from the encryption and read-cache options", async () => {
        expect.assertions(2);

        const sealed = fakePort();
        const plain = fakePort();
        const first = makeClient(sealed.storage, { encryption: await sealingKey(), persistenceVersion: "v7", queryCache: createInMemoryQueryCache() });
        const second = makeClient(plain.storage, { persistenceVersion: "v7" });

        // The identity, the version and the tables are the whole of what the replica partitions on.
        expect(sealed.connects).toStrictEqual(plain.connects);
        expect(sealed.connects).toStrictEqual([{ host: ["fingerprint", "isWriter", "unresolved"], options: { tables: undefined, version: "v7" } }]);

        first.close();
        second.close();
    });
});

describe("local replica beside keep-warm", () => {
    beforeEach(() => {
        fixture = createProvenanceFixture();
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("releases a warm query's replica registration when its last mirrored consumer leaves, and registers again after the window", () => {
        expect.assertions(4);

        const { port, storage } = fakePort();
        const client = makeClient(storage, { keepWarmMs: WINDOW_MS });
        const stop = client.subscribe(QUERY, {}, () => undefined, { mirror: true });

        fixture.open();
        fixture.answer(["row"]);
        stop();

        // Released at once, not when the window ends: the query stays warm for its network value, and another argument set
        // of the function may mirror meanwhile. Its persisted rows stay.
        expect(port.release).toHaveBeenCalledExactlyOnceWith(port.register.mock.calls[0]?.[0]);

        vi.advanceTimersByTime(WINDOW_MS);

        // The window is over and the query is gone, so a new subscribe has no confirmed value to hand the replica.
        const again = client.subscribe(QUERY, {}, () => undefined, { mirror: true });

        expect(port.register).toHaveBeenCalledTimes(2);
        expect(port.register.mock.calls[1]?.[2]).toBeUndefined();
        expect(port.release).toHaveBeenCalledTimes(2);

        again();
        client.close();
    });

    it("hands a re-attach inside the window the value the first consumer confirmed", () => {
        expect.assertions(2);

        const { port, storage } = fakePort();
        const client = makeClient(storage, { keepWarmMs: WINDOW_MS });
        const stop = client.subscribe(QUERY, {}, () => undefined, { mirror: true });

        fixture.open();
        fixture.answer(["row"]);
        stop();
        client.subscribe(QUERY, {}, () => undefined, { mirror: true });

        expect(port.release).toHaveBeenCalledTimes(1);
        expect(port.register).toHaveBeenLastCalledWith(expect.stringContaining("todos.list"), QUERY, ["row"]);

        client.close();
    });
});
