import { decodeWire } from "@lunora/wire";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LunoraClient } from "../src/lunora-client";
import type { HarnessSocket } from "./lib/harness";
import { createSocketHarness } from "./lib/harness";

/**
 * Phase 6 — the client half of the poke protocol. `subscribeShape` sends a
 * `shape_subscribe` envelope, then materializes the shape's rowset from the
 * server's atomically-applied poke frames (`pokeStart` → `pokePart*` →
 * `pokeEnd`). These tests drive a controllable mock socket through a seed poke,
 * a live membership diff, and a reconnect-resume.
 */

const { sockets, WebSocket } = createSocketHarness({ emitCloseOnClose: true });

const latestSocket = (): HarnessSocket => {
    const last = sockets.at(-1);

    if (!last) {
        throw new Error("no socket created");
    }

    return last;
};

const makeClient = (): LunoraClient =>
    new LunoraClient({
        url: "https://app.example",
        WebSocket,
    });

describe("lunoraClient subscribeShape", () => {
    afterEach(() => {
        vi.useRealTimers();
        sockets.length = 0;
    });

    it("seeds + diffs a shape from atomic poke frames", () => {
        expect.assertions(3);

        const client = makeClient();
        const seen: Record<string, unknown>[][] = [];

        client.subscribeShape({ args: { channelId: "c1" }, name: "messagesByChannel" }, (rows) => seen.push(rows));

        const socket = latestSocket();

        socket.open();

        // The shape_subscribe envelope went out on open (cold — no resume cursor).
        const subscribe = socket.frames().find((frame) => frame.type === "shape_subscribe");

        expect(subscribe).toMatchObject({ shape: { args: { channelId: "c1" }, name: "messagesByChannel" }, type: "shape_subscribe" });

        const shapeId = subscribe?.id as string;

        // Seed poke: one insert, committed at checkpoint 5 / epoch e1.
        socket.receive({ epoch: "e1", pokeId: "p1", type: "pokeStart" });
        socket.receive({
            pokeId: "p1",
            rowsPatch: [{ key: "m1", op: "insert", table: "messages", value: { _id: "m1", text: "a" } }],
            shapeId,
            type: "pokePart",
        });
        socket.receive({ checkpoint: 5, epoch: "e1", pokeId: "p1", type: "pokeEnd" });

        expect(seen.at(-1)).toStrictEqual([{ _id: "m1", text: "a" }]);

        // Live poke: add m2, drop m1 — applied atomically at pokeEnd.
        socket.receive({ epoch: "e1", pokeId: "p2", type: "pokeStart" });
        socket.receive({
            pokeId: "p2",
            rowsPatch: [
                { key: "m2", op: "insert", table: "messages", value: { _id: "m2", text: "b" } },
                { key: "m1", op: "delete", table: "messages" },
            ],
            shapeId,
            type: "pokePart",
        });
        socket.receive({ checkpoint: 9, epoch: "e1", pokeId: "p2", type: "pokeEnd" });

        expect(seen.at(-1)).toStrictEqual([{ _id: "m2", text: "b" }]);
    });

    it("surfaces the advanced watermark to onCheckpoint after each applied poke", () => {
        expect.assertions(1);

        const client = makeClient();
        const watermarks: { checkpoint?: number; mutationId?: number }[] = [];

        client.subscribeShape({ args: { channelId: "c1" }, name: "messagesByChannel" }, () => undefined, {
            onCheckpoint: (watermark) => watermarks.push(watermark),
        });

        const socket = latestSocket();

        socket.open();
        const shapeId = socket.frames().find((frame) => frame.type === "shape_subscribe")?.id as string;

        // A poke whose part carries this client's echoed `lastMutationId`,
        // committed at op-log checkpoint 5.
        socket.receive({ epoch: "e1", pokeId: "p1", type: "pokeStart" });
        socket.receive({
            lastMutationId: 3,
            pokeId: "p1",
            rowsPatch: [{ key: "m1", op: "insert", table: "messages", value: { _id: "m1" } }],
            shapeId,
            type: "pokePart",
        });
        socket.receive({ checkpoint: 5, epoch: "e1", pokeId: "p1", type: "pokeEnd" });

        // The collection learns both the op-log checkpoint and the mutation id it
        // has now synced — so it can drop the overlay for client-seq ≤ 3.
        expect(watermarks).toStrictEqual([{ checkpoint: 5, mutationId: 3 }]);
    });

    it("does not apply a poke missing its pokeStart (connected mid-poke)", () => {
        expect.assertions(1);

        const client = makeClient();
        const seen: Record<string, unknown>[][] = [];

        client.subscribeShape({ name: "all" }, (rows) => seen.push(rows));
        const socket = latestSocket();

        socket.open();
        const shapeId = socket.frames().find((frame) => frame.type === "shape_subscribe")?.id as string;

        // A pokePart/pokeEnd with no opening pokeStart must be ignored.
        socket.receive({ pokeId: "orphan", rowsPatch: [{ key: "x", op: "insert", table: "t", value: { _id: "x" } }], shapeId, type: "pokePart" });
        socket.receive({ checkpoint: 1, pokeId: "orphan", type: "pokeEnd" });

        expect(seen).toStrictEqual([]);
    });

    it("keeps a shape's view and checkpoint when one of its parts carries an undecodable row", () => {
        expect.assertions(3);

        vi.useFakeTimers();

        const client = makeClient();
        const seen: Record<string, unknown>[][] = [];
        const errors: { code?: string }[] = [];

        client.subscribeShape({ name: "all" }, (rows) => seen.push(rows), { onError: (error) => errors.push(error) });
        const socket = latestSocket();

        socket.open();
        const shapeId = socket.frames().find((frame) => frame.type === "shape_subscribe")?.id as string;

        // Seed a valid row at checkpoint 5.
        socket.receive({ epoch: "e1", pokeId: "seed", type: "pokeStart" });
        socket.receive({ pokeId: "seed", rowsPatch: [{ key: "m1", op: "insert", table: "t", value: { _id: "m1" } }], shapeId, type: "pokePart" });
        socket.receive({ checkpoint: 5, epoch: "e1", pokeId: "seed", type: "pokeEnd" });

        // A live poke whose one shape carries a valid row AND a refused row. The
        // decodable row must not land, because the checkpoint would advance past a
        // row the view never held.
        socket.receive({ epoch: "e1", pokeId: "live", type: "pokeStart" });
        socket.receive({ pokeId: "live", rowsPatch: [{ key: "m2", op: "insert", table: "t", value: { _id: "m2" } }], shapeId, type: "pokePart" });
        socket.receive({
            pokeId: "live",
            rowsPatch: [{ key: "bad", op: "insert", table: "t", value: ["$lunora.wire$", "bigint", "not-a-number"] }],
            shapeId,
            type: "pokePart",
        });
        socket.receive({ checkpoint: 9, epoch: "e1", pokeId: "live", type: "pokeEnd" });

        expect(seen.at(-1)).toStrictEqual([{ _id: "m1" }]);
        expect(errors.map((error) => error.code)).toContain("WIRE_DECODE_FAILED");

        // The checkpoint stays at 5: a reconnect resumes from it, not from the refused poke's 9.
        socket.triggerClose();
        vi.runOnlyPendingTimers();
        const resumed = latestSocket();

        resumed.open();

        expect(resumed.frames().find((frame) => frame.type === "shape_subscribe")).toMatchObject({ sinceCheckpoint: 5, sinceEpoch: "e1" });
    });

    it("echoes the signature the shard sent with the checkpoint, and only that one", () => {
        expect.assertions(4);

        vi.useFakeTimers();

        const client = makeClient();

        client.subscribeShape({ args: { channelId: "c1" }, name: "messagesByChannel" }, () => undefined);

        const first = latestSocket();

        first.open();
        const shapeId = first.frames().find((frame) => frame.type === "shape_subscribe")?.id as string;

        first.receive({ epoch: "e1", pokeId: "p1", type: "pokeStart" });
        first.receive({ checkpointSig: "sig-7", pokeId: "p1", rowsPatch: [], shapeId, type: "pokePart" });
        first.receive({ checkpoint: 7, epoch: "e1", pokeId: "p1", type: "pokeEnd" });

        first.triggerClose();
        vi.runOnlyPendingTimers();

        const second = latestSocket();

        second.open();

        expect(second.frames().find((frame) => frame.type === "shape_subscribe")).toMatchObject({
            sinceCheckpoint: 7,
            sinceCheckpointSig: "sig-7",
            sinceEpoch: "e1",
        });

        // A later poke the shard did not sign (a relay with no key) leaves no signature to echo beside its checkpoint,
        // and a resume carrying the previous poke's would be a pair the shard never signed.
        second.receive({ epoch: "e1", pokeId: "p2", type: "pokeStart" });
        second.receive({ pokeId: "p2", rowsPatch: [], shapeId, type: "pokePart" });
        second.receive({ checkpoint: 9, epoch: "e1", pokeId: "p2", type: "pokeEnd" });

        second.triggerClose();
        vi.runOnlyPendingTimers();

        const third = latestSocket();

        third.open();

        const resume = third.frames().find((frame) => frame.type === "shape_subscribe");

        expect(resume).toMatchObject({ sinceCheckpoint: 9, sinceEpoch: "e1" });
        expect(resume).not.toHaveProperty("sinceCheckpointSig");
        // The claims fingerprint is no longer part of a shape resume: the signature already binds it.
        expect(resume).not.toHaveProperty("sinceClaims");
    });

    it("resumes from the last applied checkpoint on reconnect", () => {
        expect.assertions(2);

        vi.useFakeTimers();

        const client = makeClient();

        client.subscribeShape({ args: { channelId: "c1" }, name: "messagesByChannel" }, () => undefined);

        const first = latestSocket();

        first.open();
        const shapeId = first.frames().find((frame) => frame.type === "shape_subscribe")?.id as string;

        first.receive({ epoch: "e1", pokeId: "p1", type: "pokeStart" });
        first.receive({ pokeId: "p1", rowsPatch: [{ key: "m1", op: "insert", table: "messages", value: { _id: "m1" } }], shapeId, type: "pokePart" });
        first.receive({ checkpoint: 7, epoch: "e1", pokeId: "p1", type: "pokeEnd" });

        // Drop the socket; the client arms a backoff-timed reconnect that opens a new one.
        first.triggerClose();
        vi.runOnlyPendingTimers();
        const second = latestSocket();

        expect(second).not.toBe(first);

        second.open();

        // The resumed subscribe carries the checkpoint + epoch we last applied.
        const resume = second.frames().find((frame) => frame.type === "shape_subscribe");

        expect(resume).toMatchObject({ sinceCheckpoint: 7, sinceEpoch: "e1" });
    });

    it("wire-encodes bigint/Date shape args on the shape_subscribe frame (and on reconnect resends)", () => {
        expect.assertions(3);

        vi.useFakeTimers();

        const client = makeClient();

        // The args ride in tagged wire form; the shard decodes them at entry.
        client.subscribeShape({ args: { at: new Date(5000), since: 123n }, name: "messagesSince" }, () => undefined);

        const socket = latestSocket();

        socket.open();

        const subscribe = socket.frames().find((frame) => frame.type === "shape_subscribe");

        expect(decodeWire((subscribe?.shape as { args: unknown }).args)).toStrictEqual({ at: new Date(5000), since: 123n });

        // Reconnect: the resend reuses the pre-encoded args (no throw in the
        // open handler) and stays decodable.
        socket.triggerClose();
        vi.runOnlyPendingTimers();
        const second = latestSocket();

        second.open();

        const resent = second.frames().find((frame) => frame.type === "shape_subscribe");

        expect(decodeWire((resent?.shape as { args: unknown }).args)).toStrictEqual({ at: new Date(5000), since: 123n });

        // A shape arg the wire refuses fails loud at the subscribeShape call site.
        expect(() => client.subscribeShape({ args: { pattern: /abc/ }, name: "bad" }, () => undefined)).toThrow(TypeError);
    });
});
