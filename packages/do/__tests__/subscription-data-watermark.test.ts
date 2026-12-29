/**
 * Plain `{type:"data"}` and `{type:"delta"}` subscription frames carry the
 * per-client `lastMutationId` stamp, like the `{type:"settled"}` frame.
 *
 * This suite drives the real `node:sqlite` harness: a fake `sql.exec()` returns
 * no rows, so `socketClientWatermark` would read `0` for every clientId and a
 * non-zero stamp could not be observed.
 */
import type { SocketAttachment, SubscriptionEnvelope } from "@lunora/shard-engine";
import { runShardMigrations } from "@lunora/shard-engine";
import { describe, expect, it } from "vitest";

import type { ShardDOState, SubscriptionOutcome } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import type { FakeWebSocket } from "./_helpers/fake-websocket";
import { createFakeWebSocket } from "./_helpers/fake-websocket";
import messagesSchema from "./_helpers/messages-schema";
import createSqliteExec from "./_helpers/node-sqlite";

const makeState = (database: ReturnType<typeof createSqliteExec>): ShardDOState & { sockets: FakeWebSocket[] } => {
    const sockets: FakeWebSocket[] = [];

    return {
        acceptWebSocket(ws) {
            sockets.push(ws as unknown as FakeWebSocket);
        },
        getWebSockets() {
            return sockets as unknown as WebSocket[];
        },
        sockets,
        storage: { sql: database.sql as unknown as ShardDOState["storage"]["sql"] },
    };
};

/** The socket plumbing and custom-mutator classification both fixtures below share. */
abstract class DriveableShard extends ShardDO {
    public registerSocket(ws: FakeWebSocket, attachment?: SocketAttachment): void {
        this.state.acceptWebSocket(ws as unknown as WebSocket);
        ws.serializeAttachment(attachment ?? { subs: {} });
    }

    public driveMessage(ws: FakeWebSocket, envelope: SubscriptionEnvelope): Promise<void> {
        return this.webSocketMessage(ws as unknown as WebSocket, JSON.stringify(envelope));
    }

    // eslint-disable-next-line class-methods-use-this -- test stub override: classifies by `functionPath` alone, no instance state.
    protected override isCustomMutator(functionPath: string): boolean {
        return functionPath === "messages:sendMutator";
    }
}

/**
 * A shard whose `messages:list` subscription returns a NEW result (a fresh
 * row) on every call — so a refresh always takes the plain `data` frame path,
 * never the `settled` (byte-identical) suppression path — and whose
 * `handleRpc` runs a real custom-mutator commit for `messages:sendMutator`
 * (advancing `__client_watermark` via `commitMutationBookkeeping`, exactly
 * like `CountingMutatorShard` in `shard-do.client-watermark.test.ts`) while
 * also recording `messages` as changed so the write triggers the
 * subscription-refresh pipeline.
 */
class DataWatermarkShard extends DriveableShard {
    private nextRow = 0;

    public override handleRpc(functionPath: string): Promise<unknown> {
        return this.runInTransaction(() => {
            this.recordChangedTable("messages");

            const result = { ok: true, path: functionPath };

            this.commitMutationBookkeeping(result);

            return result;
        });
    }

    protected override executeSubscription(_functionPath: string, _args: Record<string, unknown>): Promise<SubscriptionOutcome | null> {
        this.nextRow += 1;

        const outcome: SubscriptionOutcome = {
            result: [{ _id: `m${String(this.nextRow)}`, text: `row ${String(this.nextRow)}` }],
            tables: new Set(["messages"]),
        };

        return Promise.resolve(outcome);
    }
}

/** Push a custom-mutator write (advances `__client_watermark` for `clientId`) and touches "messages" — shared by both shard fixtures below. */
const pushMutatorWrite = (shard: ShardDO, clientId: string, seq: number): Promise<Response> =>
    shard.fetch(
        new Request("https://shard.internal/rpc", {
            body: JSON.stringify({ args: {}, functionPath: "messages:sendMutator" }),
            headers: { "content-type": "application/json", "x-lunora-client-id": clientId, "x-lunora-client-seq": String(seq) },
            method: "POST",
        }),
    );

/** `{type:"data"}` frames for a given subId, with their (optional) `lastMutationId`. */
const dataFrames = (ws: FakeWebSocket, subId: string): { data?: unknown; lastMutationId?: number }[] =>
    ws.sent
        .map((line) => JSON.parse(line) as { data?: unknown; id: string; lastMutationId?: number; type: string })
        .filter((frame) => frame.type === "data" && frame.id === subId)
        .map((frame) => {
            return { data: frame.data, lastMutationId: frame.lastMutationId };
        });

/** The raw (unmapped) last `{type:"data"}` frame for a subId — used to check field ABSENCE, not just `undefined`. */
const lastRawDataFrame = (ws: FakeWebSocket, subId: string): Record<string, unknown> | undefined =>
    ws.sent.map((line) => JSON.parse(line) as Record<string, unknown>).findLast((frame) => frame.type === "data" && frame.id === subId);

const subscribeSocket = (shard: DriveableShard, ws: FakeWebSocket, subId: string, functionPath: string): Promise<void> =>
    shard.driveMessage(ws, { id: subId, query: { args: {}, functionPath }, type: "subscribe" });

describe("shardDO: plain data frame carries the per-client lastMutationId", () => {
    it("stamps lastMutationId on a data frame for a clientId socket with an advanced watermark; omits it for a socket with no clientId", async () => {
        expect.assertions(4);

        const database = createSqliteExec();

        try {
            runShardMigrations(database.sql, messagesSchema, { cdc: true });

            const shard = new DataWatermarkShard(makeState(database), {});

            // Socket A announces a clientId (a custom-mutator @lunora/db client).
            const wsA = createFakeWebSocket();

            shard.registerSocket(wsA, { clientId: "client-A", subs: {}, userId: "" });

            // Socket B is a plain useQuery client — no clientId.
            const wsB = createFakeWebSocket();

            shard.registerSocket(wsB);

            await subscribeSocket(shard, wsA, "sub-A", "messages:list");
            await subscribeSocket(shard, wsB, "sub-B", "messages:list");

            // The seed frame already carries client-A's watermark (0 — the
            // resting default `readClientWatermark` returns for a clientId
            // with no row yet, since it announced a clientId).
            expect(dataFrames(wsA, "sub-A")[0]?.lastMutationId).toBe(0);

            // Client A's mutator write advances ITS watermark to 1 and touches
            // "messages", refreshing both subscriptions with a NEW row (never
            // byte-identical, so this always takes the plain `data` path).
            await pushMutatorWrite(shard, "client-A", 1);

            const framesA = dataFrames(wsA, "sub-A");
            const framesB = dataFrames(wsB, "sub-B");

            // The refreshed frame on socket A (clientId "client-A") carries the
            // now-advanced watermark.
            expect(framesA.at(-1)?.lastMutationId).toBe(1);

            // The refreshed frame on socket B (no clientId) carries no field at
            // all — not `undefined`-valued, ABSENT (wire-compat: an old client
            // checking `"lastMutationId" in frame` must see it missing).
            const rawFrameB = lastRawDataFrame(wsB, "sub-B");

            expect(rawFrameB && "lastMutationId" in rawFrameB).toBe(false);
            // The refresh still delivered a (new, non-suppressed) row.
            expect(framesB.at(-1)?.data).not.toStrictEqual(framesB[0]?.data);
        } finally {
            database.close();
        }
    });
});

/**
 * A `@lunora/db` list collection is id-keyed and order-preserving, so every write after the first
 * snapshot goes out as `{type:"delta"}` frames. Growing the row set by one id per write keeps the
 * change expressible as deltas and cheaper than a snapshot, which puts a delta frame on the wire.
 */
class GrowingListShard extends DriveableShard {
    private readonly rows: { _id: string; text: string }[] = [];

    private nextRow = 0;

    public override handleRpc(functionPath: string): Promise<unknown> {
        return this.runInTransaction(() => {
            this.appendRow();
            this.recordChangedTable("messages");

            const result = { ok: true, path: functionPath };

            this.commitMutationBookkeeping(result);

            return result;
        });
    }

    /**
     * Lengthen the list WITHOUT going through a write.
     *
     * `subscriptionFrames` chooses deltas over a snapshot by measuring both, so a
     * one-row insert only takes the delta path against a list-sized baseline —
     * and this test needs the delta path to have a frame to assert on. Seeding
     * through `pushMutatorWrite` under a second `clientId` would also produce the
     * rows, but it would make the setup depend on per-client watermark
     * isolation, which is the very property the assertions verify: a regression
     * in it would poison the fixture, and the test could no longer tell "the
     * watermark leaked" from "the seeding leaked". Writing straight to the
     * fixture keeps the subject out of the setup.
     */
    public seedRows(count: number): void {
        for (let index = 0; index < count; index += 1) {
            this.appendRow();
        }
    }

    protected override executeSubscription(_functionPath: string, _args: Record<string, unknown>): Promise<SubscriptionOutcome | null> {
        // A fresh array each call — `subscriptionListDeltas` diffs by VALUE,
        // not by reference, but a fresh array also matches how a real query
        // re-run would produce a fresh result object.
        return Promise.resolve({ result: [...this.rows], tables: new Set(["messages"]) });
    }

    /** Append one row to the in-memory list `executeSubscription` reports. */
    private appendRow(): void {
        this.nextRow += 1;
        this.rows.push({ _id: `m${String(this.nextRow)}`, text: `row ${String(this.nextRow)}` });
    }
}

/** `{type:"delta"}` frames for a given subId, with their (optional) `lastMutationId`. */
const deltaFrames = (ws: FakeWebSocket, subId: string): { delta?: unknown; lastMutationId?: number }[] =>
    ws.sent
        .map((line) => JSON.parse(line) as { delta?: unknown; id: string; lastMutationId?: number; type: string })
        .filter((frame) => frame.type === "delta" && frame.id === subId)
        .map((frame) => {
            return { delta: frame.delta, lastMutationId: frame.lastMutationId };
        });

describe("shardDO: delta frames also carry the per-client lastMutationId", () => {
    it("stamps lastMutationId on delta frames, not just the first snapshot", async () => {
        expect.assertions(3);

        const database = createSqliteExec();

        try {
            runShardMigrations(database.sql, messagesSchema, { cdc: true });

            const shard = new GrowingListShard(makeState(database), {});
            const ws = createFakeWebSocket();

            shard.registerSocket(ws, { clientId: "client-A", subs: {}, userId: "" });

            // Deepen the list so the single-row change below is genuinely cheaper
            // as a delta than as a snapshot — see `seedRows`, which deliberately
            // bypasses the write path so the setup does not lean on the watermark
            // isolation these assertions exist to check.
            shard.seedRows(16);

            // Seed row + subscribe: the FIRST frame is always a snapshot
            // (nothing to diff against yet).
            await pushMutatorWrite(shard, "client-A", 1);
            await subscribeSocket(shard, ws, "sub-A", "messages:list");

            expect(dataFrames(ws, "sub-A")).toHaveLength(1);

            // A second write GROWS the list (keeps row 1, adds row 2) — an
            // id-keyed, order-preserving change `subscriptionListDeltas`
            // accepts, so this refresh goes out as a `{type:"delta"}` frame,
            // not another snapshot.
            await pushMutatorWrite(shard, "client-A", 2);

            const deltas = deltaFrames(ws, "sub-A");

            expect(deltas.length).toBeGreaterThan(0);
            // The delta frame carries client-A's now-advanced watermark (2). A list collection is
            // in delta mode for every write after the first, so a snapshot-only stamp would never
            // reach it again after its initial subscribe.
            expect(deltas.at(-1)?.lastMutationId).toBe(2);
        } finally {
            database.close();
        }
    });
});
