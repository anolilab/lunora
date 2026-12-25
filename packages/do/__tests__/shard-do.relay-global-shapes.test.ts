import type { ResolvedShape, SocketAttachment, SubscriptionIdentity } from "@lunora/shard-engine";
import { advanceClientWatermark, GLOBAL_SHAPE_SNAPSHOT_TABLE, runShardMigrations } from "@lunora/shard-engine";
import { beforeEach, describe, expect, it } from "vitest";

import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import messagesSchema from "./_helpers/messages-schema";
import type { RelaySocket } from "./_helpers/relay-rig";
import { makeRelayRig, OWNER } from "./_helpers/relay-rig";

/**
 * `.global()` shapes on a relay-held socket. Their rows live outside every shard, so the relay reads and polls them
 * itself; the owner is not involved. Both DOs run for real against their own SQLite.
 */

interface Profile {
    name: string;
    room: string;
    userId: string;
}

/** The global store: outside both DOs' storage, and written by neither. */
const profiles = new Map<string, Profile>();

class GlobalShapeShard extends ShardDO {
    /** Every hook this DO dispatched. */
    public readonly hookCalls: { args: Record<string, unknown>; functionPath: string }[] = [];

    /** The user each membership read ran as, in order. */
    public readonly reads: (string | undefined)[] = [];

    public readonly rawSql: Parameters<typeof runShardMigrations>[0];

    public constructor(state: ShardDOState, env: unknown) {
        super(state, env);
        this.rawSql = state.storage.sql as unknown as Parameters<typeof runShardMigrations>[0];
        runShardMigrations(this.rawSql, messagesSchema, { cdc: true });
    }

    public override handleRpc(functionPath: string, args: Record<string, unknown>): Promise<unknown> {
        this.hookCalls.push({ args, functionPath });

        return Promise.resolve(undefined);
    }

    protected override async runShardInit(): Promise<void> {
        await this.dispatchShardInit();
    }

    // eslint-disable-next-line class-methods-use-this -- test fixture: a fixed manifest
    protected override lifecycleHookPaths(event: string): ReadonlyArray<string> {
        return event === "init" ? ["hooks:init"] : [];
    }

    protected override resolveShape(name: string, _args: Record<string, unknown>, identity?: SubscriptionIdentity): ResolvedShape | undefined {
        switch (name) {
            case "allProfiles": {
                return { effectiveWhere: {}, global: true, table: "profiles" };
            }
            case "messages": {
                return { effectiveWhere: {}, global: false, table: "messages" };
            }
            case "myProfiles": {
                return { effectiveWhere: { userId: identity?.userId ?? "nobody" }, global: true, table: "profiles" };
            }
            case "roomProfiles": {
                // What a generated `where: (ctx) => ({ room: ctx.shardKey })` compiles to.
                return { effectiveWhere: { room: this.currentShardKey() }, global: true, table: "profiles" };
            }
            default: {
                return undefined;
            }
        }
    }

    protected override readGlobalShapeRows(resolved: ResolvedShape, identity?: SubscriptionIdentity): Promise<{ doc: Record<string, unknown>; id: string }[]> {
        this.reads.push(identity?.userId);

        const where = Object.entries(resolved.effectiveWhere ?? {});

        return Promise.resolve(
            [...profiles]
                .filter(([, profile]) => where.every(([field, value]) => profile[field as keyof Profile] === value))
                .map(([id, profile]) => {
                    return { doc: { _id: id, ...profile }, id };
                }),
        );
    }
}

/** Each poke the `g1` shape received, as `op:key` entries; a full re-seed is prefixed with `reset`. */
const pokes = (socket: RelaySocket): string[][] =>
    socket.frames
        .filter((frame) => frame.type === "pokePart" && frame.shapeId === "g1")
        .map((frame) => [...(frame.reset === true ? ["reset"] : []), ...(frame.rowsPatch ?? []).map(({ key, op }) => `${op}:${key}`)]);

const subscribe = (name: string, id = "g1"): Record<string, unknown> => {
    return { id, shape: { args: {}, name }, type: "shape_subscribe" };
};

const makeRig = () => makeRelayRig((_role, state, env) => new GlobalShapeShard(state, env));

const storedSnapshots = (shard: GlobalShapeShard): unknown[] =>
    shard.rawSql.exec(`SELECT connection_id, sub_id FROM "${GLOBAL_SHAPE_SNAPSHOT_TABLE}"`).toArray();

describe("shardDO global shapes on a relay", () => {
    beforeEach(() => {
        profiles.clear();
        profiles.set("a1", { name: "Ada", room: OWNER, userId: "user-a" });
        profiles.set("b1", { name: "Bob", room: OWNER, userId: "user-b" });
    });

    it("seeds the shape, then pokes each insert, update and delete", async () => {
        expect.assertions(4);

        const rig = makeRig();
        const { send, socket } = rig.open({});

        await send(subscribe("allProfiles"));

        expect(socket.frames.map((frame) => frame.type)).toStrictEqual(["pokeStart", "pokePart", "pokeEnd", "ack"]);
        expect(rig.alarms).toHaveLength(1);

        profiles.set("c1", { name: "Cy", room: OWNER, userId: "user-c" });
        await rig.peers.relay.alarm();
        profiles.set("a1", { name: "Ada L.", room: OWNER, userId: "user-a" });
        await rig.peers.relay.alarm();
        profiles.delete("b1");
        await rig.peers.relay.alarm();

        expect(pokes(socket)).toStrictEqual([["reset", "insert:a1", "insert:b1"], ["insert:c1"], ["update:a1"], ["delete:b1"]]);
        // The owner holds none of these rows and is never asked for them.
        expect(rig.peers.owner.reads).toStrictEqual([]);
    });

    it("reads each socket's rows as that socket's own user", async () => {
        expect.assertions(3);

        const rig = makeRig();
        const ada = rig.open({ userId: "user-a" });
        const bob = rig.open({ userId: "user-b" });

        await ada.send(subscribe("myProfiles"));
        await bob.send(subscribe("myProfiles"));
        profiles.set("b2", { name: "Bea", room: OWNER, userId: "user-b" });
        await rig.peers.relay.alarm();

        expect(pokes(ada.socket)).toStrictEqual([["reset", "insert:a1"]]);
        expect(pokes(bob.socket)).toStrictEqual([["reset", "insert:b1"], ["insert:b2"]]);
        expect(rig.peers.relay.reads).toStrictEqual(["user-a", "user-b", "user-a", "user-b"]);
    });

    it("scopes a shape by the shard's key, not by the relay's own name", async () => {
        expect.assertions(1);

        const rig = makeRig();
        const { send, socket } = rig.open({});

        await send(subscribe("roomProfiles"));

        expect(pokes(socket)).toStrictEqual([["reset", "insert:a1", "insert:b1"]]);
    });

    it("stops polling and drops the baseline on unsubscribe", async () => {
        expect.assertions(4);

        const rig = makeRig();
        const { send, socket } = rig.open({});

        await send(subscribe("allProfiles"));

        expect(storedSnapshots(rig.peers.relay)).toHaveLength(1);

        await send({ id: "g1", type: "shape_unsubscribe" });
        profiles.delete("a1");
        await rig.peers.relay.alarm();

        expect(storedSnapshots(rig.peers.relay)).toStrictEqual([]);
        expect(pokes(socket)).toHaveLength(1);
        // Only the seed armed the alarm: a tick with no shape left does not arm the next.
        expect(rig.alarms).toHaveLength(1);
    });

    it("drops the baseline when the socket closes, and keeps the relay's other sockets live", async () => {
        expect.assertions(2);

        const rig = makeRig();
        const leaving = rig.open({});
        const staying = rig.open({});

        await leaving.send(subscribe("allProfiles"));
        await staying.send(subscribe("allProfiles"));
        await leaving.close();
        profiles.delete("a1");
        await rig.peers.relay.alarm();

        expect(storedSnapshots(rig.peers.relay)).toHaveLength(1);
        expect(pokes(staying.socket)).toStrictEqual([["reset", "insert:a1", "insert:b1"], ["delete:a1"]]);
    });

    it("re-seeds in full for a client that resumes from an owner-held socket", async () => {
        expect.assertions(3);

        const rig = makeRig();
        const before = rig.open({}, "owner");

        await before.send(subscribe("allProfiles"));
        await before.close();
        profiles.delete("a1");

        const seeded = before.socket.frames.find((frame) => frame.type === "pokeEnd") as { checkpoint?: number; epoch?: string } | undefined;
        const resume = { sinceCheckpoint: seeded?.checkpoint, sinceEpoch: seeded?.epoch };
        const after = rig.open({});

        await after.send({ ...subscribe("allProfiles"), ...resume });

        expect(pokes(before.socket)).toStrictEqual([["reset", "insert:a1", "insert:b1"]]);
        expect(resume).toStrictEqual({ sinceCheckpoint: expect.any(Number), sinceEpoch: expect.any(String) });
        // `reset` is what drops the row deleted while the client was away.
        expect(pokes(after.socket)).toStrictEqual([["reset", "insert:b1"]]);
    });

    it("still reports a delete that happened while the relay hibernated", async () => {
        expect.assertions(2);

        const rig = makeRig();
        const { send, socket } = rig.open({ userId: "user-a" });

        await send(subscribe("myProfiles"));
        rig.hibernateRelay();
        profiles.delete("a1");
        await rig.peers.relay.alarm();

        expect(pokes(socket)).toStrictEqual([["reset", "insert:a1"], ["delete:a1"]]);
        // A client that sees the epoch change drops its rows and subscribes again.
        expect(new Set(socket.frames.filter((frame) => frame.type === "pokeEnd").map((frame) => frame.epoch)).size).toBe(1);
    });

    it("keeps an owner-held subscriber live once new sockets land on a relay", async () => {
        expect.assertions(2);

        const rig = makeRig();
        const held = rig.open({}, "owner");

        await held.send(subscribe("allProfiles"));

        const relayed = rig.open({});

        await relayed.send(subscribe("allProfiles"));
        profiles.delete("a1");
        await rig.peers.owner.alarm();
        await rig.peers.relay.alarm();

        expect(pokes(held.socket)).toStrictEqual([["reset", "insert:a1", "insert:b1"], ["delete:a1"]]);
        expect(pokes(relayed.socket)).toStrictEqual([["reset", "insert:a1", "insert:b1"], ["delete:a1"]]);
    });

    it("still seeds the same socket's shard-local shape through the owner", async () => {
        expect.assertions(3);

        const rig = makeRig();
        const { send, socket } = rig.open({});

        await send(subscribe("allProfiles"));

        expect(rig.posts).not.toContain("relay_shape_subscribe");

        await send(subscribe("messages", "m1"));

        expect(rig.posts).toContain("relay_shape_subscribe");
        expect(socket.frames.filter((frame) => frame.type === "ack" || frame.type === "error").map(({ id, type }) => `${type}:${String(id)}`)).toStrictEqual([
            "ack:g1",
            "ack:m1",
        ]);
    });

    it("sends no mutation watermark, since the relay does not hold the client's", async () => {
        expect.assertions(2);

        const rig = makeRig();
        const attachment: Partial<SocketAttachment> = { clientId: "client-1", userId: "user-a" };

        advanceClientWatermark(rig.peers.owner.rawSql, "user-a", "client-1", 5, Date.now());

        const held = rig.open(attachment, "owner");
        const relayed = rig.open(attachment);

        await held.send(subscribe("myProfiles"));
        await relayed.send(subscribe("myProfiles"));

        const watermarks = (socket: RelaySocket): (number | undefined)[] =>
            socket.frames.filter((frame) => frame.type === "pokePart").map((frame) => frame.lastMutationId);

        expect(watermarks(held.socket)).toStrictEqual([5]);
        // A `0` would read as "none of your writes landed" and overwrite the 5 the client already has.
        expect(watermarks(relayed.socket)).toStrictEqual([undefined]);
    });

    it("refuses to seed one from the owner's op-log for a relay that asks anyway", async () => {
        expect.assertions(1);

        const rig = makeRig();
        const response = await rig.peers.owner.fetch(
            new Request("https://owner.internal/_lunora/relay", {
                body: JSON.stringify({ args: {}, connectionId: "conn-0", name: "allProfiles", relayIndex: 0, subId: "g1", type: "relay_shape_subscribe" }),
                method: "POST",
            }),
        );

        await expect(response.json()).resolves.toMatchObject({ error: { code: "RELAY_SHAPE_UNROUTABLE" } });
    });

    it("leaves the shard's init hooks to the owner", async () => {
        expect.assertions(2);

        const rig = makeRig();

        await rig.open({}).send(subscribe("allProfiles"));
        await rig.open({}, "owner").send(subscribe("allProfiles"));

        expect(rig.peers.relay.hookCalls).toStrictEqual([]);
        expect(rig.peers.owner.hookCalls).toStrictEqual([{ args: { shardKey: OWNER }, functionPath: "hooks:init" }]);
    });

    it("syncs no vectors for a row the relay stored itself", () => {
        expect.assertions(2);

        const { owner, relay } = makeRig().peers;
        const target = { onWrite: async () => undefined, tables: new Set(["messages"]) };

        // The sync writes to the shard's namespace, where the relay's private copy would be a row the owner does not have.
        expect(relay["vectorSyncWriter"](target)).toStrictEqual({});
        expect(Object.keys(owner["vectorSyncWriter"](target))).toStrictEqual(["onRowStored", "onWrite"]);
    });

    it("refuses an unknown shape without asking the owner", async () => {
        expect.assertions(2);

        const rig = makeRig();
        const { send, socket } = rig.open({});

        await send(subscribe("missing"));

        expect(socket.frames.map(({ code, type }) => `${type}:${String(code)}`)).toStrictEqual(["error:SHAPE_NOT_FOUND"]);
        expect(rig.posts).not.toContain("relay_shape_subscribe");
    });
});
