import { stableWireKey } from "@lunora/wire";
import { describe, expect, it, vi } from "vitest";

import type { IdentityStore, InitialAuth } from "../src/auth";
import { getIdentityStore } from "../src/auth";
import { LunoraClient } from "../src/lunora-client";
import { createInMemoryQueryCache, queryCacheKey } from "../src/query-cache";
import type { LunoraClientOptions, User } from "../src/types";
import { createSocketHarness, fnRef, jsonResponse } from "./lib/harness";

/**
 * `initialAuth`: what a server render knew about the session, shown until `getCurrentUser()` answers.
 * It is display state. The second half of this file pins what it must never do: stand in for an
 * answer at the offline-queue and read-cache gates, or reach a tree it was not given to.
 */

const ADA: User = { id: "ada", name: "Ada" };
const BOB: User = { id: "bob", name: "Bob" };
const SIGNED_IN: InitialAuth = { status: "authenticated", user: ADA };
const SIGNED_OUT: InitialAuth = { status: "unauthenticated", user: null };
const LIST = fnRef("todos.list");

/** A `/get-session` the test answers by hand, beside an RPC endpoint that records what reached it. */
const createApi = () => {
    const sessions: { reject: (error: Error) => void; resolve: (response: Response) => void }[] = [];
    const rpc: string[] = [];
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
        const url = String(input instanceof Request ? input.url : input);

        if (url.includes("get-session")) {
            return new Promise<Response>((resolve, reject) => {
                sessions.push({ reject, resolve });
            });
        }

        rpc.push(url);

        return jsonResponse({ result: null });
    });

    return {
        answer: (user: User | null): void => {
            sessions.shift()?.resolve(jsonResponse(user === null ? null : { session: { id: "s" }, user }));
        },
        fail: (): void => {
            sessions.shift()?.reject(new TypeError("Failed to fetch"));
        },
        fetchImpl,
        rpc,
        sessions,
    };
};

const createClient = (fetchImpl: typeof fetch, options: Partial<LunoraClientOptions> = {}) => {
    const { sockets, WebSocket } = createSocketHarness();
    const client = new LunoraClient({ fetch: fetchImpl, heartbeatIntervalMs: 0, persistence: false, url: "http://app.test", WebSocket, ...options });

    return { client, sockets };
};

const view = (store: IdentityStore): [string, string | undefined] => [store.getStatus(), store.getUser()?.id];

/** Resolves once `store` reads as `expected`: the milestone of a session probe's outcome. */
const reaches = async (store: IdentityStore, status: string, id?: string): Promise<void> =>
    new Promise((resolve) => {
        const check = (): void => {
            const [currentStatus, currentId] = view(store);

            if (currentStatus === status && currentId === id) {
                resolve();
            }
        };

        store.subscribe(check);
        check();
    });

describe("initialAuth", () => {
    it("shows the seed while the first resolve is in flight, then the server's answer", async () => {
        expect.hasAssertions();

        const api = createApi();
        const { client } = createClient(api.fetchImpl);
        const store = getIdentityStore(client, { auth: SIGNED_IN, client });

        expect(view(store)).toStrictEqual(["authenticated", "ada"]);

        store.subscribe(() => undefined);

        // The seed did not stand in for the question: it was asked, and the seed shows meanwhile.
        expect(api.sessions).toHaveLength(1);
        expect(view(store)).toStrictEqual(["authenticated", "ada"]);

        api.answer({ ...ADA, name: "Ada Lovelace" });
        await vi.waitUntil(() => store.getUser()?.name === "Ada Lovelace");

        expect(store.getStatus()).toBe("authenticated");

        client.close();
    });

    it("gives way to an answer that contradicts it", async () => {
        expect.hasAssertions();

        const api = createApi();
        const { client } = createClient(api.fetchImpl);
        const store = getIdentityStore(client, { auth: SIGNED_IN, client });
        const signedOut = reaches(store, "unauthenticated");

        api.answer(null);
        await signedOut;

        expect(view(store)).toStrictEqual(["unauthenticated", undefined]);

        client.close();
    });

    it("keeps a signed-out seed through the first resolve, and through one that got no answer", async () => {
        expect.hasAssertions();

        const api = createApi();
        const { client } = createClient(api.fetchImpl);
        const store = getIdentityStore(client, { auth: SIGNED_OUT, client });
        const unreachable = reaches(getIdentityStore(client), "unreachable");

        expect(store.getStatus()).toBe("unauthenticated");

        api.fail();
        await unreachable;

        expect(store.getStatus()).toBe("unauthenticated");

        client.close();
    });

    it("keeps the seeded user when the first resolve got no answer", async () => {
        expect.hasAssertions();

        const api = createApi();
        const { client } = createClient(api.fetchImpl);
        const store = getIdentityStore(client, { auth: SIGNED_IN, client });
        const unreachable = reaches(store, "unreachable", "ada");

        api.fail();
        await unreachable;

        expect(view(store)).toStrictEqual(["unreachable", "ada"]);

        client.close();
    });

    it("stands when the app restores the same user's token, and ends, telling its listeners, on another's", () => {
        expect.hasAssertions();

        const api = createApi();
        const { client } = createClient(api.fetchImpl);
        const store = getIdentityStore(client, { auth: SIGNED_IN, client });
        const seen: [string, string | undefined][] = [];

        store.subscribe(() => {
            seen.push(view(store));
        });
        client.setAuthToken("token-ada", "ada");

        expect(view(store)).toStrictEqual(["authenticated", "ada"]);

        client.setAuthToken("token-bob", "bob");

        expect(seen.at(-1)).toStrictEqual(["loading", undefined]);

        client.close();
    });

    it("ends on a sign-out made before the first answer", () => {
        expect.hasAssertions();

        const { client } = createClient(createApi().fetchImpl);
        const store = getIdentityStore(client, { auth: SIGNED_IN, client });

        store.subscribe(() => undefined);
        client.setAuthToken("token-ada", "ada");
        client.setAuthToken(null, null);

        expect(store.getUser()).toBeNull();
        expect(store.getStatus()).not.toBe("authenticated");

        client.close();
    });
});

describe("initialAuth is not a resolved identity", () => {
    it("serves no cached read on the seed, and does once the server has answered", async () => {
        expect.hasAssertions();

        const queryCache = createInMemoryQueryCache();

        await queryCache.put(queryCacheKey(LIST.__lunoraRef, stableWireKey({})), {
            identity: "subj:ada",
            serverCursor: 4,
            serverEpoch: "e1",
            ts: 1,
            value: ["ada's row"],
        });

        const api = createApi();
        const { client } = createClient(api.fetchImpl, { hydrateOnStart: true, queryCache });

        await client.whenReady();

        const store = getIdentityStore(client, { auth: SIGNED_IN, client });
        const values: unknown[] = [];

        store.subscribe(() => undefined);
        client.subscribe(LIST, {}, (value) => {
            values.push(value);
        });

        expect(view(store)).toStrictEqual(["authenticated", "ada"]);
        expect(client.currentIdentity()).toBeNull();
        expect(values).toStrictEqual([]);

        api.answer(ADA);
        await vi.waitUntil(() => client.currentIdentity() !== null);

        expect(client.currentIdentity()).toBe("subj:ada");
        expect(values).toStrictEqual([["ada's row"]]);

        client.close();
    });

    it("sends no queued write on the seed, and does once the server has answered", async () => {
        expect.hasAssertions();

        const api = createApi();
        const { client, sockets } = createClient(api.fetchImpl, { offlineQueue: { queueBeforeFirstConnect: true } });
        const store = getIdentityStore(client, { auth: SIGNED_IN, client });

        store.subscribe(() => undefined);
        client.subscribe(LIST, {}, () => undefined);

        const written = client.mutation(fnRef("todos.add"), { text: "queued" });

        sockets[0]?.open();
        // The flush the open starts has run by the time an unrelated round trip made after it is back.
        await client.query(LIST, {});
        const sentOnTheSeed = api.rpc.length;

        expect(store.getStatus()).toBe("authenticated");
        expect(client.replayIdentityVerdict("subj:ada").verdict).toBe("unknown");
        expect(client.replayIdentityVerdict(null).verdict).toBe("unknown");

        api.answer(ADA);
        await vi.waitUntil(() => client.currentIdentity() !== null);

        expect(client.replayIdentityVerdict("subj:ada").verdict).toBe("match");
        expect(client.replayIdentityVerdict("subj:bob").verdict).toBe("mismatch");

        await written;

        // The query alone before the answer, the write after it.
        expect(sentOnTheSeed).toBe(1);
        expect(api.rpc.length).toBeGreaterThan(1);

        client.close();
    });

    it("never reaches the client's shared store, another seed's view, or another client", () => {
        expect.hasAssertions();

        const { client } = createClient(createApi().fetchImpl);
        const { client: other } = createClient(createApi().fetchImpl);

        // One client serving two requests, as a server that keeps a module-level client does.
        const ada = getIdentityStore(client, { auth: SIGNED_IN, client });
        const bob = getIdentityStore(client, { auth: { status: "authenticated", user: BOB }, client });

        expect(view(ada)).toStrictEqual(["authenticated", "ada"]);
        expect(view(bob)).toStrictEqual(["authenticated", "bob"]);
        expect(view(getIdentityStore(client))).toStrictEqual(["loading", undefined]);
        expect(getIdentityStore(client).initial).toStrictEqual({ status: "loading", user: null });
        expect(view(getIdentityStore(other, { auth: SIGNED_IN, client }))).toStrictEqual(["loading", undefined]);

        client.close();
        other.close();
    });
});
