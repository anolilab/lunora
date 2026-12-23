import { env, evictDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vitest";

/**
 * Plan 075 Phase 3 (slice B.1) — a reactive shape subscribed on a RELAY is seeded
 * through the owner. The relay holds no op-log, so it forwards the `shape_subscribe`
 * to the owner, which resolves the shape under the socket's verified identity
 * (RLS-correct) and computes the seed; the relay delivers the owner's frames
 * verbatim. Proven against real Durable Objects.
 */

interface OpenSocket {
    received: string[];
    ws: WebSocket;
}

const waitFor = async (predicate: () => boolean, attempts = 120, intervalMs = 15): Promise<void> => {
    for (let index = 0; index < attempts; index += 1) {
        if (predicate()) {
            return;
        }

        // eslint-disable-next-line no-await-in-loop -- polling loop must wait between predicate checks
        await new Promise((resolve) => {
            setTimeout(resolve, intervalMs);
        });
    }

    if (!predicate()) {
        throw new Error("waitFor: predicate never became true");
    }
};

const openRelaySocket = async (stub: DurableObjectStub, room: string): Promise<OpenSocket> => {
    const upgrade = await stub.fetch(`https://${room}.internal/_ws`, { headers: { Upgrade: "websocket", "x-lunora-shard-binding": "SYNC" } });

    if (!upgrade.webSocket) {
        throw new Error(`expected ws upgrade, got ${String(upgrade.status)}`);
    }

    const ws = upgrade.webSocket;
    const received: string[] = [];

    ws.addEventListener("message", (event) => {
        if (typeof event.data === "string") {
            received.push(event.data);
        }
    });
    ws.accept();

    return { received, ws };
};

const sendRpc = (stub: DurableObjectStub, functionPath: string, args: Record<string, unknown>, binding?: string): Promise<Response> =>
    stub.fetch("https://owner.internal/rpc", {
        body: JSON.stringify({ args, functionPath }),
        // The runtime stamps `x-lunora-shard-binding` on EVERY forwarded request,
        // and the owner only keeps it in memory — so a cold-woken owner relearns it
        // from the request that woke it. The eviction tests below therefore send it;
        // the warm tests inherit it from the relay's seed hop and don't need to.
        headers: binding === undefined ? { "content-type": "application/json" } : { "content-type": "application/json", "x-lunora-shard-binding": binding },
        method: "POST",
    });

/**
 * Fire an RPC and drain its body before returning.
 *
 * `evictDurableObject` waits for in-flight requests to drain, and an unread
 * `Response` body counts as in-flight forever — so anything sent to a DO that is
 * about to be evicted has to be drained first. Same footgun as
 * `eviction.workerd.test.ts`; see its harness note.
 */
const sendDrained = async (stub: DurableObjectStub, functionPath: string, args: Record<string, unknown>, binding?: string): Promise<void> => {
    const response = await sendRpc(stub, functionPath, args, binding);

    await response.text();
};

const frameTypes = (socket: OpenSocket): string[] => socket.received.map((raw) => (JSON.parse(raw) as { type: string }).type);

const pokeOps = (socket: OpenSocket): { key: string; op: string }[] =>
    socket.received
        .map((raw) => JSON.parse(raw) as { rowsPatch?: { key: string; op: string }[]; type: string })
        .filter((frame) => frame.type === "pokePart")
        .flatMap((frame) => frame.rowsPatch ?? []);

const keysOf = (socket: OpenSocket): string[] => pokeOps(socket).map((op) => op.key);

/** Subscribe a socket to the `c1` `messagesByChannel` shape and wait for its (next) ack. */
const subscribeToC1 = async (socket: OpenSocket): Promise<void> => {
    const before = frameTypes(socket).filter((type) => type === "ack").length;

    socket.ws.send(JSON.stringify({ id: "s1", shape: { args: { channelId: "c1" }, name: "messagesByChannel" }, type: "shape_subscribe" }));
    await waitFor(() => frameTypes(socket).filter((type) => type === "ack").length > before);
};

describe("relay shape seed (workerd e2e)", () => {
    it("seeds a shape subscribed on a relay through the owner's data", async () => {
        expect.assertions(4);

        const owner = env.SYNC.get(env.SYNC.idFromName("shape-room"));
        const relay = env.SYNC.get(env.SYNC.idFromName("shape-room::relay::0"));

        // The data lives on the OWNER: two messages, one in each channel.
        await sendRpc(owner, "messages:send", { _id: "m1", channelId: "c1", text: "t1" });
        await sendRpc(owner, "messages:send", { _id: "m2", channelId: "c2", text: "t2" });

        // A socket on the RELAY subscribes to the c1 shape.
        const socket = await openRelaySocket(relay, "shape-room-relay-0");
        socket.ws.send(JSON.stringify({ id: "s1", shape: { args: { channelId: "c1" }, name: "messagesByChannel" }, type: "shape_subscribe" }));

        await waitFor(() => frameTypes(socket).includes("ack"));

        // The relay delivered the owner-computed seed: the c1 membership (m1 only),
        // not c2, in the standard pokeStart → pokePart → pokeEnd → ack order.
        expect(frameTypes(socket)).toStrictEqual(["pokeStart", "pokePart", "pokeEnd", "ack"]);

        const ops = pokeOps(socket);

        expect(ops).toHaveLength(1);
        expect(ops[0]?.key).toBe("m1");
        expect(ops[0]?.op).toBe("insert");
    });

    it("multicasts live shape deltas to a relay cohort, and a late seeder never double-applies", async () => {
        expect.assertions(5);

        const owner = env.SYNC.get(env.SYNC.idFromName("cohort-room"));
        const relay = env.SYNC.get(env.SYNC.idFromName("cohort-room::relay::0"));

        await sendRpc(owner, "messages:send", { _id: "m1", channelId: "c1", text: "t1" });

        // Two sockets join the cohort at the same cursor and seed with m1.
        const a = await openRelaySocket(relay, "cohort-room-relay-0");
        const b = await openRelaySocket(relay, "cohort-room-relay-0");
        await subscribeToC1(a);
        await subscribeToC1(b);

        // A write fans out ONE owner-computed delta to the whole cohort.
        await sendRpc(owner, "messages:send", { _id: "m2", channelId: "c1", text: "t2" });
        await waitFor(() => keysOf(a).includes("m2") && keysOf(b).includes("m2"));

        // A third socket seeds AFTER m2 — its seed already contains m1+m2.
        const c = await openRelaySocket(relay, "cohort-room-relay-0");
        await subscribeToC1(c);

        // The next write reaches the whole (merged) cohort exactly once.
        await sendRpc(owner, "messages:send", { _id: "m3", channelId: "c1", text: "t3" });
        await waitFor(() => keysOf(a).includes("m3") && keysOf(c).includes("m3"));

        // Every socket converges on the full membership, each key exactly once.
        expect(keysOf(a).toSorted((x, y) => x.localeCompare(y))).toStrictEqual(["m1", "m2", "m3"]);
        expect(keysOf(c).toSorted((x, y) => x.localeCompare(y))).toStrictEqual(["m1", "m2", "m3"]);
        // The late seeder got m2 ONCE (in its seed), never as a re-applied live delta.
        expect(keysOf(c).filter((key) => key === "m2")).toHaveLength(1);
        // A got two live pokes (m2, m3); C, seeding after m2, got only one (m3).
        expect(frameTypes(a).filter((type) => type === "pokeStart")).toHaveLength(3);
        expect(frameTypes(c).filter((type) => type === "pokeStart")).toHaveLength(2);
    });

    it("keeps a late joiner in the cohort after an unrelated write moved the global cursor", async () => {
        expect.assertions(2);

        const owner = env.SYNC.get(env.SYNC.idFromName("drift-room"));
        const relay = env.SYNC.get(env.SYNC.idFromName("drift-room::relay::0"));

        await sendRpc(owner, "messages:send", { _id: "m1", channelId: "c1", text: "d1" });

        // Early joiner anchors the cohort frontier at m1's cursor.
        const a = await openRelaySocket(relay, "drift-room-relay-0");
        await subscribeToC1(a);

        // An unrelated-channel write advances the GLOBAL cursor but not the c1
        // cohort frontier (c1's membership is unchanged) — this is the gap that
        // used to strand a joiner whose memo was stamped at the global cursor.
        await sendRpc(owner, "messages:send", { _id: "x1", channelId: "c2", text: "d2" });

        // Late joiner subscribes while global cursor > cohort frontier.
        const b = await openRelaySocket(relay, "drift-room-relay-0");
        await subscribeToC1(b);

        // A real c1 membership change must reach BOTH cohort members.
        await sendRpc(owner, "messages:send", { _id: "m3", channelId: "c1", text: "d3" });
        await waitFor(() => keysOf(a).includes("m3") && keysOf(b).includes("m3"));

        // The late joiner is live, not silently frozen — it got the multicast delta.
        expect(keysOf(b)).toContain("m3");
        expect(keysOf(a)).toContain("m3");
    });

    /** A relay socket that has seeded `c1` and learned the checkpoint, epoch and signature a later resume is made under. */
    const seededRelaySocket = async (room: string) => {
        const owner = env.SYNC.get(env.SYNC.idFromName(room));
        const relay = env.SYNC.get(env.SYNC.idFromName(`${room}::relay::0`));

        await sendRpc(owner, "messages:send", { _id: "m1", channelId: "c1", text: "t1" });

        // First socket seeds the full membership and learns the checkpoint + epoch
        // the owner computed it at (carried on the seed's pokeEnd frame), and the
        // owner's signature over that checkpoint (carried on the seed's pokePart).
        const first = await openRelaySocket(relay, `${room}-relay-0`);

        first.ws.send(JSON.stringify({ type: "connect" }));
        first.ws.send(JSON.stringify({ id: "s1", shape: { args: { channelId: "c1" }, name: "messagesByChannel" }, type: "shape_subscribe" }));
        await waitFor(() => frameTypes(first).includes("ack") && frameTypes(first).includes("identity"));

        const frames = first.received.map((raw) => JSON.parse(raw) as { checkpoint?: number; checkpointSig?: string; epoch?: string; type: string });
        const pokeEnd = frames.find((frame) => frame.type === "pokeEnd");
        const checkpointSig = frames.find((frame) => frame.type === "pokePart")?.checkpointSig;

        return { checkpointSig, first, pokeEnd, relay, room };
    };

    /** A second socket reconnects at the first one's checkpoint with no writes in between, presenting `sinceCheckpointSig`. */
    const resumeOnSecondSocket = async (seeded: Awaited<ReturnType<typeof seededRelaySocket>>, sinceCheckpointSig: string | undefined) => {
        const second = await openRelaySocket(seeded.relay, `${seeded.room}-relay-0`);

        second.ws.send(
            JSON.stringify({
                id: "s1",
                shape: { args: { channelId: "c1" }, name: "messagesByChannel" },
                sinceCheckpoint: seeded.pokeEnd?.checkpoint,
                ...(sinceCheckpointSig === undefined ? {} : { sinceCheckpointSig }),
                sinceEpoch: seeded.pokeEnd?.epoch,
                type: "shape_subscribe",
            }),
        );
        await waitFor(() => frameTypes(second).includes("ack"));

        const start = second.received.map((raw) => JSON.parse(raw) as { baseCheckpoint?: number; type: string }).find((frame) => frame.type === "pokeStart");

        return { second, start };
    };

    it("resumes a still-current relay shape through the owner with no re-seed", async () => {
        expect.assertions(4);

        const seeded = await seededRelaySocket("resume-room");

        expect(pokeOps(seeded.first)).toHaveLength(1);
        expect(seeded.checkpointSig).toBeDefined();

        // The owner's resume fast-path returns an EMPTY catch-up diff (rowsPatch []),
        // proving the relay round-trip carried sinceSeq/sinceEpoch/sinceSig.
        const { second, start } = await resumeOnSecondSocket(seeded, seeded.checkpointSig);

        // The resume seed carries the catch-up baseCheckpoint (a full re-seed would
        // have none) and an empty membership diff — no rows re-sent.
        expect(start?.baseCheckpoint).toBe(seeded.pokeEnd?.checkpoint);
        expect(pokeOps(second)).toHaveLength(0);
    });

    it("resumes from a checkpoint the relay signed on a live poke, through the owner's verification", async () => {
        expect.assertions(3);

        const seeded = await seededRelaySocket("resume-room-live");
        const owner = env.SYNC.get(env.SYNC.idFromName(seeded.room));

        // A write the relay multicasts to its socket: the relay, not the owner, frames and signs this poke.
        await sendRpc(owner, "messages:send", { _id: "m2", channelId: "c1", text: "t2" });
        await waitFor(() => keysOf(seeded.first).includes("m2"));

        const frames = seeded.first.received.map((raw) => JSON.parse(raw) as { checkpoint?: number; checkpointSig?: string; epoch?: string; type: string });
        const end = frames.findLast((frame) => frame.type === "pokeEnd");
        const part = frames.findLast((frame) => frame.type === "pokePart");

        expect(part?.checkpointSig).toBeDefined();

        // The reconnect presents the live poke's checkpoint and signature; the owner verifies what the relay signed.
        const second = await openRelaySocket(seeded.relay, `${seeded.room}-relay-0`);

        second.ws.send(
            JSON.stringify({
                id: "s1",
                shape: { args: { channelId: "c1" }, name: "messagesByChannel" },
                sinceCheckpoint: end?.checkpoint,
                sinceCheckpointSig: part?.checkpointSig,
                sinceEpoch: end?.epoch,
                type: "shape_subscribe",
            }),
        );
        await waitFor(() => frameTypes(second).includes("ack"));

        const start = second.received.map((raw) => JSON.parse(raw) as { baseCheckpoint?: number; type: string }).find((frame) => frame.type === "pokeStart");

        expect(start?.baseCheckpoint).toBe(end?.checkpoint);
        expect(pokeOps(second)).toHaveLength(0);
    });

    it.each([
        ["a forged signature", "AAAAAAAAAAAAAAAAAAAAAA"],
        ["no signature", undefined],
    ])("seeds a relay shape in full when the resume presents %s", async (_name, sinceCheckpointSig) => {
        expect.assertions(2);

        const seeded = await seededRelaySocket(sinceCheckpointSig === undefined ? "resume-room-missing" : "resume-room-wrong");
        const { second, start } = await resumeOnSecondSocket(seeded, sinceCheckpointSig);

        // A full re-seed: no catch-up base, and the whole membership is sent again.
        expect(start?.baseCheckpoint).toBeUndefined();
        expect(pokeOps(second)).toHaveLength(1);
    });

    it("delivers live updates to a non-uniform relay shape via the per-socket owner proxy", async () => {
        expect.assertions(3);

        const owner = env.SYNC.get(env.SYNC.idFromName("proxy-room"));
        const relay = env.SYNC.get(env.SYNC.idFromName("proxy-room::relay::0"));

        // `myInbox` resolves under the caller's identity (here anonymous → authorId
        // "anon"), so the RLS-uniform gate keeps it off the cohort multicast. It must
        // still get live updates — via the owner's per-socket proxy, not silently frozen.
        const scoped = await openRelaySocket(relay, "proxy-room-relay-0");
        scoped.ws.send(JSON.stringify({ id: "s1", shape: { args: {}, name: "myInbox" }, type: "shape_subscribe" }));
        await waitFor(() => frameTypes(scoped).includes("ack"));

        const seedPokes = frameTypes(scoped).filter((type) => type === "pokeStart").length;

        expect(seedPokes).toBe(1); // the one-time seed (no "anon" rows yet)

        // A write that lands in THIS socket's identity-scoped membership must arrive
        // as a live targeted poke; an out-of-scope write (different author) must not.
        await sendRpc(owner, "messages:send", { _id: "p1", authorId: "u1", channelId: "c1", text: "p1" });
        await sendRpc(owner, "messages:send", { _id: "p2", authorId: "anon", channelId: "c1", text: "p2" });
        await waitFor(() => pokeOps(scoped).some((op) => op.key === "p2"));

        const keys = pokeOps(scoped).map((op) => op.key);

        expect(keys).toContain("p2"); // the in-scope write reached the proxied socket
        expect(keys).not.toContain("p1"); // the out-of-scope (other author) write did not
    });
});

/**
 * The owner's relayed-shape registry across an owner EVICTION.
 *
 * This is the transition the registry table was built for, and the one a
 * `RelayHost` double cannot produce: an owner in relay mode holds no sockets of
 * its own, so nothing keeps it warm between writes and it is freely evictable.
 * While the registry lived in in-memory `Map`s, that eviction silently emptied
 * it — the multicast then returned at its empty-registry guard and NO relayed
 * subscriber heard anything again, for any write, until it happened to
 * reconnect. Nothing logged and nothing retried, so nothing noticed.
 *
 * Both tests drain every owner response before evicting; see `sendDrained`.
 */
describe("relay shape registry across owner eviction (workerd e2e)", () => {
    it("still multicasts to a relayed cohort after the owner is evicted from memory", async () => {
        expect.assertions(2);

        const owner = env.SYNC.get(env.SYNC.idFromName("relay-evict-room"));
        const relay = env.SYNC.get(env.SYNC.idFromName("relay-evict-room::relay::0"));

        await sendDrained(owner, "messages:send", { _id: "m1", channelId: "c1", text: "ev1" }, "SYNC");

        // Registers the cohort entry on the OWNER: the relay forwards the
        // subscribe, the owner computes the seed and records the shape.
        const socket = await openRelaySocket(relay, "relay-evict-room-relay-0");

        await subscribeToC1(socket);

        expect(keysOf(socket)).toStrictEqual(["m1"]);

        // Tear the owner down. The relay and its socket are untouched — the
        // subscriber is still connected and still expecting deltas.
        await evictDurableObject(owner);

        // This write cold-wakes the owner. Its registry now exists only in
        // `__lunora_relay_shapes`, so the multicast happens at all only if the
        // wake rehydrated it from there.
        await sendDrained(owner, "messages:send", { _id: "m2", channelId: "c1", text: "ev2" }, "SYNC");
        await waitFor(() => keysOf(socket).includes("m2"));

        // Delivered exactly once, from the rehydrated frontier — a registry that
        // came back at cursor 0 would have re-sent m1 alongside it.
        expect(keysOf(socket)).toStrictEqual(["m1", "m2"]);
    });

    it("keeps a real op-log retention floor after the owner is evicted", async () => {
        expect.assertions(2);

        const owner = env.SYNC.get(env.SYNC.idFromName("relay-floor-room"));
        const relay = env.SYNC.get(env.SYNC.idFromName("relay-floor-room::relay::0"));

        await sendDrained(owner, "messages:send", { _id: "m1", channelId: "c1", text: "fl1" }, "SYNC");

        const socket = await openRelaySocket(relay, "relay-floor-room-relay-0");

        await subscribeToC1(socket);

        const warmFloor = await owner.relayShapeFloor();

        expect(warmFloor).toBeGreaterThan(0);

        await evictDurableObject(owner);

        // `ShardDO.retentionFloor` folds this into the changelog sweep's cutoff.
        // `undefined` here means the sweep sees a fully relayed shard as having no
        // subscribers at all, and is free to delete the exact range the next
        // relayed diff has to read — and a just-evicted owner is precisely when
        // that used to happen.
        await expect(owner.relayShapeFloor()).resolves.toBe(warmFloor);

        socket.ws.close(1000, "done");
    });
});
