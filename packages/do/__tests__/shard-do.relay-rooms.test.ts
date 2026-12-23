import { encodeWire } from "@lunora/wire";
import { describe, expect, it } from "vitest";

import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import { makeRelayRig } from "./_helpers/relay-rig";

/**
 * A room on a relay-hosted socket. The relay holds the socket and its membership, but
 * the room's handler runs on the owner: join, message and leave are forwarded there over
 * the relay control channel, and a refused join is undone on the relay. Both DOs run for
 * real against their own SQLite; the namespace binding routes each to the other in-process.
 */

const TOPIC = "room:chat";

interface RoomCall {
    args: Record<string, unknown>;
    functionPath: string;
}

/** The room handler stands in for the app's `onJoin` / `onMessage` / `onLeave`; a join it refuses throws. */
class RoomShard extends ShardDO {
    public readonly calls: RoomCall[] = [];

    public constructor(
        state: ShardDOState,
        env: unknown,
        private readonly admitJoin: () => boolean,
    ) {
        super(state, env);
    }

    public override handleRpc(functionPath: string, args: Record<string, unknown>): Promise<unknown> {
        this.calls.push({ args, functionPath });

        if (args["kind"] === "join" && !this.admitJoin()) {
            return Promise.reject(new Error("join refused by the room handler"));
        }

        if (args["kind"] === "message") {
            (args["socket"] as { broadcast: (message: unknown) => void }).broadcast({ echo: args["message"] });
        }

        if (args["kind"] === "join") {
            (args["socket"] as { broadcast: (message: unknown) => void }).broadcast({ joined: (args["socket"] as { userId: string }).userId });
        }

        return Promise.resolve(undefined);
    }

    // eslint-disable-next-line class-methods-use-this -- test fixture: one fixed room topic, no instance state
    protected override roomHandlerPath(topic: string): string | undefined {
        return topic === TOPIC ? "rooms:chat" : undefined;
    }
}

const flush = async (): Promise<void> => {
    await new Promise((resolve) => {
        setTimeout(resolve, 5);
    });
};

describe("shardDO rooms on a relay", () => {
    const makeRig = (admitJoin: () => boolean = () => true) => {
        const { open, peers } = makeRelayRig((role, state, env) => new RoomShard(state, env, role === "owner" ? admitJoin : () => true));
        const { send, socket } = open({ connectionId: "conn-1", userId: "user-a" });

        return { open, owner: peers.owner, relay: peers.relay, send, socket };
    };

    it("forwards a join to the owner, which runs onJoin as the relay socket, and records membership on the relay", async () => {
        expect.assertions(4);

        const { owner, send, socket } = makeRig();

        await send({ topic: TOPIC, type: "whisper_subscribe" });

        const calls = owner.calls.filter((call) => call.functionPath === "rooms:chat");

        expect(calls).toHaveLength(1);
        expect(calls[0]?.args["kind"]).toBe("join");
        expect((calls[0]?.args["socket"] as { userId: string }).userId).toBe("user-a");
        expect((socket.deserializeAttachment() as { whispers?: string[] }).whispers).toEqual([TOPIC]);
    });

    it("forwards a message to the owner's handler and delivers the owner's broadcast back to the relay socket", async () => {
        expect.assertions(2);

        const { owner, send, socket } = makeRig();

        await send({ topic: TOPIC, type: "whisper_subscribe" });
        await send({ data: encodeWire({ text: "hi" }), topic: TOPIC, type: "whisper" });
        await flush();

        const message = owner.calls.find((call) => call.args["kind"] === "message");

        expect(message?.args["message"]).toEqual({ text: "hi" });
        expect(socket.frames.filter((frame) => frame.type === "whisper" && frame.topic === TOPIC)).toHaveLength(1);
    });

    it("does not send a relay-hosted joiner its own join broadcast, but sends it to the other members on that relay", async () => {
        expect.assertions(2);

        const { open, send, socket } = makeRig();
        const { send: sendAsPeer, socket: peer } = open({ connectionId: "conn-2", userId: "user-b" });

        await sendAsPeer({ topic: TOPIC, type: "whisper_subscribe" });
        await send({ topic: TOPIC, type: "whisper_subscribe" });
        await flush();

        // The joiner's own `{ joined: "user-a" }` broadcast is skipped on its socket...
        expect(socket.frames.filter((frame) => frame.type === "whisper")).toHaveLength(0);
        // ...while the member who was already there receives it.
        expect(peer.frames.filter((frame) => frame.type === "whisper" && frame.topic === TOPIC)).toHaveLength(1);
    });

    it("keeps no per-socket state on the owner: a relay socket's stand-in is not retained between events", async () => {
        expect.assertions(1);

        const { owner, send } = makeRig();

        await send({ topic: TOPIC, type: "whisper_subscribe" });
        await flush();

        // A relay socket can vanish without a close; nothing on the owner may wait for one.
        expect(Object.keys(owner)).not.toContain("relayRoomProxies");
    });

    it("forwards a leave to the owner's onLeave and clears the relay membership", async () => {
        expect.assertions(3);

        const { owner, send, socket } = makeRig();

        await send({ topic: TOPIC, type: "whisper_subscribe" });
        await send({ topic: TOPIC, type: "whisper_unsubscribe" });

        const leave = owner.calls.find((call) => call.args["kind"] === "leave");

        expect(leave).toBeDefined();
        expect(leave?.functionPath).toBe("rooms:chat");
        expect((socket.deserializeAttachment() as { whispers?: string[] }).whispers).toBeUndefined();
    });

    it("refuses a join the owner refuses: no membership on the relay, and the refusal is logged", async () => {
        expect.assertions(3);

        const { owner, relay, send, socket } = makeRig(() => false);

        await send({ topic: TOPIC, type: "whisper_subscribe" });

        expect(owner.calls.some((call) => call.args["kind"] === "join")).toBe(true);
        expect((socket.deserializeAttachment() as { whispers?: string[] }).whispers).toBeUndefined();

        const logs = (relay as unknown as { logs: { buffer: { functionPath: string; level: string }[] } }).logs.buffer;

        expect(logs.some((entry) => entry.functionPath === "rooms:chat" && entry.level === "error")).toBe(true);
    });

    it("forwards the leave when the relay socket closes while still in the room", async () => {
        expect.assertions(3);

        const { owner, relay, send, socket } = makeRig();

        await send({ topic: TOPIC, type: "whisper_subscribe" });
        await relay.webSocketClose(socket as unknown as WebSocket, 1000, "", true);

        expect(owner.calls.filter((call) => call.args["kind"] === "leave")).toHaveLength(1);
        expect((owner.calls.find((call) => call.args["kind"] === "leave")?.args["socket"] as { connectionId?: string }).connectionId).toBe("conn-1");
        expect(owner.calls.find((call) => call.args["kind"] === "leave")?.functionPath).toBe("rooms:chat");
    });
});
