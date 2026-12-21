import { afterEach, describe, expect, it, vi } from "vitest";

import { memoryByteStore } from "../src/storage/byte-stores";
import type { ByteStore } from "../src/storage/types";
import { ANON_FILE, closers, fileOf, LIST, localChanged, newClient, recorder, serverSends, todos, track } from "./_helpers/lunora-client-fixtures";
import type { HarnessSocket } from "./_helpers/socket-harness";
import { jsonResponse } from "./_helpers/socket-harness";

/** Past the 3s a tab waits for a leader to answer, and short of the 10s a socket has to open. */
const LEADER_CLAIM_MS = 3500;

// eslint-disable-next-line vitest/require-top-level-describe -- the clients opened by every block below are closed in one file-scoped hook
afterEach(() => {
    for (const close of closers.splice(0)) {
        close();
    }

    vi.useRealTimers();
});

describe("localReplica readiness through the client", () => {
    it("ends a whenLocalReady asked before any subscription when a session probe names the user", async () => {
        expect.assertions(2);

        const replica = recorder();
        const probe = Promise.withResolvers<Response>();
        const { client } = newClient(
            replica,
            {},
            vi.fn<typeof fetch>(async () => probe.promise),
        );

        track(client);
        // A cookie app: nobody is known until the probe answers, and nothing has subscribed yet.
        client.expectIdentityResolution();

        const ready = client.whenLocalReady();
        const probing = client.getCurrentUser();

        probe.resolve(jsonResponse({ user: { id: "user-a" } }));
        await probing;

        // No frame, no read and no second call: the answer alone opens the partition of the user it names.
        await expect(ready).resolves.toBeUndefined();
        expect(replica.log.filter((entry) => entry.startsWith("read") && !entry.endsWith(".epoch"))).toStrictEqual([`read ${fileOf("subj:user-a")}`]);
    }, 2000);

    it("serves the next identity after the signed-out partition failed to open and the user signs in", async () => {
        expect.assertions(3);

        const inner = memoryByteStore();
        const unreadable: ByteStore = {
            ...inner,
            read: async (name) => {
                if (name === ANON_FILE) {
                    throw new Error("storage unavailable");
                }

                return inner.read(name);
            },
        };
        const { client } = newClient(recorder(unreadable));

        track(client);

        await expect(client.whenLocalReady()).rejects.toThrow("storage unavailable");

        // A first sign-in retires nothing, so no frame or retirement follows: the sign-in alone moves on to the user's partition.
        client.setAuthToken("tok-a", "user-a");

        await expect(client.whenLocalReady()).resolves.toBeUndefined();
        expect(client.localQuery("SELECT 1 AS one")).toStrictEqual([{ one: 1 }]);
    }, 2000);
});

describe("localReplica on two tabs of one origin", () => {
    it("serves a follower tab the rows its leader confirmed, and persists them from the leader only", async () => {
        expect.assertions(4);

        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });

        // One origin: the tabs share the byte store, and each holds its own in-memory replica.
        const store = memoryByteStore();
        const leaderReplica = recorder(store);
        const followerReplica = recorder(store);
        const leader = newClient(leaderReplica, { crossTabSync: true });

        track(leader.client);
        leader.client.setAuthToken("tok-a", "user-a");
        leader.client.subscribe(LIST, {}, () => undefined, { mirror: true });

        // No other tab answers the claim, so the first one takes the lead and opens its socket (before its connect timeout).
        await vi.advanceTimersByTimeAsync(LEADER_CLAIM_MS);

        const follower = newClient(followerReplica, { crossTabSync: true });

        track(follower.client);
        follower.client.setAuthToken("tok-a", "user-a");
        follower.client.subscribe(LIST, {}, () => undefined, { mirror: true });

        await vi.advanceTimersByTimeAsync(LEADER_CLAIM_MS);
        await Promise.all([leader.client.whenLocalReady(), follower.client.whenLocalReady()]);

        const arrived = localChanged(follower.client);

        serverSends(leader.sockets[0] as HarnessSocket, [{ id: "1", title: "one" }]);
        await arrived;

        // The follower never connected: what it reads came through the leader's frame, into its own replica.
        expect(follower.sockets).toHaveLength(0);
        expect(todos(follower.client)).toStrictEqual([{ id: "1", title: "one" }]);

        await leaderReplica.replicas[0]?.flush();
        await followerReplica.replicas[0]?.flush();

        expect(leaderReplica.log.filter((entry) => entry.startsWith("write"))).toStrictEqual([`write ${fileOf("subj:user-a")}`]);
        expect(followerReplica.log.filter((entry) => entry.startsWith("write"))).toStrictEqual([]);
    });
});
