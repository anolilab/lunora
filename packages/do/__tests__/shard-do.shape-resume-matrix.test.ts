/**
 * Characterization matrix for the `seedOpLogShape` resume-vs-reseed decision.
 *
 * `canResume` in `computeOpLogShapeSeed` (packages/do/src/shard-do.ts) is a five-clause
 * conjunction — every clause must hold for the server to send a lightweight diff
 * instead of a full membership snapshot:
 *
 * 0. the checkpoint's signature verifies for this subscriber and shape (else it is treated as no checkpoint at all)
 * 1. `cdcEnabled()` — the `__cdc_log` table exists (CDC was on when the shard was migrated)
 * 2. `shape.sinceSeq !== undefined` — the client supplied a checkpoint hint
 * 3. `shape.sinceEpoch === epoch` — both sides are on the same CDC timeline
 * 4. `shape.sinceSeq <= cursor` — the client is not ahead of the server
 * 5a. `shape.sinceSeq === cursor` — trivial: already at cursor, nothing missed; OR
 * 5b. `floor !== undefined && floor <= shape.sinceSeq + 1` — the oldest retained op still covers the client's gap
 *
 * **Observable distinction (wire protocol):**
 * - **Resume** — `pokeStart.baseCheckpoint` is a number (`=== shape.sinceSeq`); `rowsPatch` holds only the diff ops for `(sinceSeq, cursor]`; the `pokePart` carries no `reset`.
 * - **Reseed** — `pokeStart.baseCheckpoint` is `undefined`; `rowsPatch` holds the full current membership as inserts, and the `pokePart` is flagged `reset: true`.
 *
 * Each `it.each` row covers one cell of the matrix. This file pins CURRENT behaviour so plan-072's
 * `buildShapeDiff` optimisation has a safety-net before and after.
 */

import type { SocketAttachment, SqlExec } from "@lunora/shard-engine";
import { createShardCtxDb as createShardContextDatabase, readCdcEpoch, runShardMigrations, trimCdcChanges } from "@lunora/shard-engine";
import { describe, expect, it } from "vitest";

import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import messagesSchema from "./_helpers/messages-schema";
import createSqliteExec from "./_helpers/node-sqlite";
import { shapeTestEnv, signCheckpoint } from "./_helpers/shape-checkpoint";

/** The signature a checkpoint on `messagesByChannel(c1)` carries when the shard signed it for `userId` (anonymous when absent). */
const signMessages = (cursor: number, epoch: string, userId?: string): string | undefined =>
    signCheckpoint({ args: { channelId: "c1" }, cursor, effectiveWhere: { channelId: "c1" }, epoch, name: "messagesByChannel", table: "messages", userId });

// ---------------------------------------------------------------------------
// Wire-frame helpers
// ---------------------------------------------------------------------------

interface ParsedFrame {
    baseCheckpoint?: number;
    reset?: boolean;
    rowsPatch?: { key: string; op: string; value?: Record<string, unknown> }[];
    type: string;
}

/** Extract `baseCheckpoint` from the first `pokeStart` frame a socket received. */
const firstPokeStartBase = (sent: string[]): number | undefined => {
    for (const raw of sent) {
        const frame = JSON.parse(raw) as ParsedFrame;

        if (frame.type === "pokeStart") {
            return frame.baseCheckpoint;
        }
    }

    return undefined;
};

/** Extract `reset` from the first `pokePart` frame a socket received. */
const firstPokePartReset = (sent: string[]): boolean | undefined => {
    for (const raw of sent) {
        const frame = JSON.parse(raw) as ParsedFrame;

        if (frame.type === "pokePart") {
            return frame.reset;
        }
    }

    return undefined;
};

/** Collect all row-ops delivered across every `pokePart` frame. */
const allPokeOps = (sent: string[]): ParsedFrame["rowsPatch"] => {
    const ops: NonNullable<ParsedFrame["rowsPatch"]> = [];

    for (const raw of sent) {
        const frame = JSON.parse(raw) as ParsedFrame;

        if (frame.type === "pokePart") {
            ops.push(...(frame.rowsPatch ?? []));
        }
    }

    return ops;
};

/** Return `true` when the socket received a final `ack` frame (subscribe succeeded). */
const gotAck = (sent: string[]): boolean => sent.some((raw) => (JSON.parse(raw) as ParsedFrame).type === "ack");

// ---------------------------------------------------------------------------
// Fake socket and state factories (mirrors shard-do.shape-poke.test.ts)
// ---------------------------------------------------------------------------

interface FakeSocket {
    attachment: SocketAttachment | undefined;
    deserializeAttachment: () => unknown;
    send: (data: string) => void;
    sent: string[];
    serializeAttachment: (value: unknown) => void;
}

const createFakeSocket = (): FakeSocket => {
    return {
        attachment: { subs: {} },
        deserializeAttachment() {
            return this.attachment;
        },
        send(data: string) {
            this.sent.push(data);
        },
        sent: [],
        serializeAttachment(value: unknown) {
            this.attachment = value as SocketAttachment | undefined;
        },
    };
};

// ---------------------------------------------------------------------------
// Test shard: resolves `messagesByChannel(channelId)` shapes only.
// ---------------------------------------------------------------------------

/**
 * `ShardDO` subclass that resolves the single `messagesByChannel` shape used
 * across every matrix case. `handleRpc` is a required abstract stub that the
 * shape-subscribe path never calls (no write-flush in these seed-only tests).
 */
class MatrixShapeShard extends ShardDO {
    // eslint-disable-next-line class-methods-use-this -- required abstract implementation; shape-subscribe path never calls handleRpc
    public override handleRpc(): Promise<unknown> {
        return Promise.resolve({ ok: true });
    }

    // eslint-disable-next-line class-methods-use-this -- test stub: resolves by shape name + args alone, no instance state
    protected override resolveShape(name: string, args: Record<string, unknown>): { effectiveWhere?: Record<string, unknown>; table: string } | undefined {
        if (name !== "messagesByChannel") {
            return undefined;
        }

        return { effectiveWhere: { channelId: args["channelId"] }, table: "messages" };
    }
}

// ---------------------------------------------------------------------------
// Matrix definition
// ---------------------------------------------------------------------------

type HarnessLike = ReturnType<typeof createSqliteExec>;

interface MatrixRow {
    /** The shape is a registered address reader (`LUNORA_IP_READER_PATHS`), so it is never resumed warm. */
    addressReader?: true;
    /** Whether `runShardMigrations` is called with `{ cdc: true }` for this case. */
    cdcMigrate: boolean;
    /** Expected number of row-ops in `pokePart` frames (diff length or full-seed length). */
    expectedOpsLen: number;
    /** Whether the subscribe should trigger the resume (diff) path. */
    expectResume: boolean;

    /** Human-readable label used as the test description. */
    label: string;

    /**
     * Populate the SQLite database before the subscribe. Receives the live harness so
     * setup functions can use the writer, trim the CDC log, or insert raw rows (for the
     * CDC-disabled case where no `__cdc_log` table exists).
     */
    setup: (harness: HarnessLike) => Promise<void>;
    /** Whom the checkpoint's signature was minted for; defaults to the socket's own (anonymous) claims. `null` sends the checkpoint unsigned. */
    signedFor?: null | string;

    /**
     * Derive the `sinceEpoch` string to embed in the subscribe envelope. Receives the
     * live SQL handle so callers can read the real epoch (`readCdcEpoch`) or return a
     * hard-coded stale value to trigger a mismatch.
     */
    sinceEpochFn: (sql: SqlExec) => string | undefined;
    /** `sinceCheckpoint` value placed in the subscribe envelope; `undefined` = no hint (fresh sub). */
    sinceSeq: number | undefined;
}

/** Convenience: create a CDC-enabled writer over the test harness's SQL handle. */
const makeWriter = (sql: SqlExec) =>
    createShardContextDatabase({
        broadcast: () => undefined,
        cdc: true,
        clock: () => 1_700_000_000_000,
        schema: messagesSchema,
        sql,
    });

const matrix: MatrixRow[] = [
    {
        label: "1 — happy path: CDC on, epoch match, log covers sinceSeq → diff resume",
        cdcMigrate: true,
        setup: async (harness) => {
            const writer = makeWriter(harness.sql);

            // seq=1: m1 in c1; seq=2: m2 in c1. sinceSeq=1 diffs only (1, 2] = m2.
            await writer.insert("messages", { _id: "m1", authorId: "u1", channelId: "c1", text: "alpha" }, { allowExplicitId: true });
            await writer.insert("messages", { _id: "m2", authorId: "u1", channelId: "c1", text: "beta" }, { allowExplicitId: true });
        },
        sinceSeq: 1,
        sinceEpochFn: (sql) => readCdcEpoch(sql),
        expectResume: true,
        expectedOpsLen: 1, // only m2 is in (sinceSeq=1, cursor=2]
    },
    {
        label: "1b — a checkpoint signed for another subscriber is not resumed → full reseed",
        cdcMigrate: true,
        setup: async (harness) => {
            const writer = makeWriter(harness.sql);

            // seq=1: m1 in c1; seq=2: m2 in c1. sinceSeq=1 diffs only (1, 2] = m2.
            await writer.insert("messages", { _id: "m1", authorId: "u1", channelId: "c1", text: "alpha" }, { allowExplicitId: true });
            await writer.insert("messages", { _id: "m2", authorId: "u1", channelId: "c1", text: "beta" }, { allowExplicitId: true });
        },
        sinceSeq: 1,
        signedFor: "user-x",
        sinceEpochFn: (sql) => readCdcEpoch(sql),
        expectResume: false,
        expectedOpsLen: 2, // the full membership, not the diff
    },
    {
        label: "1d — a shape registered as an address reader is never resumed, whatever fingerprint is presented → full reseed",
        addressReader: true,
        cdcMigrate: true,
        setup: async (harness) => {
            const writer = makeWriter(harness.sql);

            await writer.insert("messages", { _id: "m1", authorId: "u1", channelId: "c1", text: "alpha" }, { allowExplicitId: true });
            await writer.insert("messages", { _id: "m2", authorId: "u1", channelId: "c1", text: "beta" }, { allowExplicitId: true });
        },
        sinceSeq: 1,
        sinceEpochFn: (sql) => readCdcEpoch(sql),
        expectResume: false,
        expectedOpsLen: 2,
    },
    {
        label: "1c — an unsigned checkpoint (an older client) → full reseed",
        cdcMigrate: true,
        setup: async (harness) => {
            const writer = makeWriter(harness.sql);

            // seq=1: m1 in c1; seq=2: m2 in c1. sinceSeq=1 diffs only (1, 2] = m2.
            await writer.insert("messages", { _id: "m1", authorId: "u1", channelId: "c1", text: "alpha" }, { allowExplicitId: true });
            await writer.insert("messages", { _id: "m2", authorId: "u1", channelId: "c1", text: "beta" }, { allowExplicitId: true });
        },
        sinceSeq: 1,
        signedFor: null,
        sinceEpochFn: (sql) => readCdcEpoch(sql),
        expectResume: false,
        expectedOpsLen: 2, // the full membership, not the diff
    },
    {
        label: "2 — epoch mismatch: sinceEpoch differs from server epoch → full reseed",
        cdcMigrate: true,
        setup: async (harness) => {
            const writer = makeWriter(harness.sql);

            await writer.insert("messages", { _id: "m1", authorId: "u1", channelId: "c1", text: "alpha" }, { allowExplicitId: true });
        },
        sinceSeq: 1,
        sinceEpochFn: () => "stale-epoch-00000000-0000-0000-0000-000000000000",
        expectResume: false,
        expectedOpsLen: 1, // full seed: m1 is the only c1 member
    },
    {
        label: "3 — client ahead: sinceSeq > cursor (rollback guard) → full reseed",
        cdcMigrate: true,
        setup: async (harness) => {
            const writer = makeWriter(harness.sql);

            await writer.insert("messages", { _id: "m1", authorId: "u1", channelId: "c1", text: "alpha" }, { allowExplicitId: true });
        },
        sinceSeq: 99, // far beyond cursor=1
        sinceEpochFn: (sql) => readCdcEpoch(sql),
        expectResume: false,
        expectedOpsLen: 1, // full seed: m1
    },
    {
        label: "4 — retention gap: floor > sinceSeq + 1 (compacted past client) → full reseed",
        cdcMigrate: true,
        setup: async (harness) => {
            const writer = makeWriter(harness.sql);

            // seq=1 (m1), seq=2 (m2). Trim seq≤1 → floor=2. sinceSeq=0 → gap.
            await writer.insert("messages", { _id: "m1", authorId: "u1", channelId: "c1", text: "alpha" }, { allowExplicitId: true });
            await writer.insert("messages", { _id: "m2", authorId: "u1", channelId: "c1", text: "beta" }, { allowExplicitId: true });
            // Delete CDC rows ≤ 1; cursor stays at 2 (AUTOINCREMENT); floor becomes 2.
            trimCdcChanges(harness.sql, 1, 100);
        },
        sinceSeq: 0, // floor(2) > sinceSeq+1(1) → gap
        sinceEpochFn: (sql) => readCdcEpoch(sql),
        expectResume: false,
        expectedOpsLen: 2, // full seed: m1 + m2 both in c1
    },
    {
        label: "5a — fully-compacted log, client at cursor → trivial resume (empty diff)",
        cdcMigrate: true,
        setup: async (harness) => {
            const writer = makeWriter(harness.sql);

            // seq=1 (m1). Trim all CDC rows; floor becomes undefined; cursor stays at 1.
            await writer.insert("messages", { _id: "m1", authorId: "u1", channelId: "c1", text: "alpha" }, { allowExplicitId: true });
            trimCdcChanges(harness.sql, 1, 100);
        },
        sinceSeq: 1, // === cursor=1 → sinceSeq === cursor branch fires
        sinceEpochFn: (sql) => readCdcEpoch(sql),
        expectResume: true,
        expectedOpsLen: 0, // already at cursor — diff range (1,1] is empty
    },
    {
        label: "5b — fully-compacted log, client lagging → full reseed (gap unprovable)",
        cdcMigrate: true,
        setup: async (harness) => {
            const writer = makeWriter(harness.sql);

            // seq=1 (m1), seq=2 (m2). Trim all; floor=undefined; cursor=2.
            await writer.insert("messages", { _id: "m1", authorId: "u1", channelId: "c1", text: "alpha" }, { allowExplicitId: true });
            await writer.insert("messages", { _id: "m2", authorId: "u1", channelId: "c1", text: "beta" }, { allowExplicitId: true });
            trimCdcChanges(harness.sql, 2, 100);
        },
        sinceSeq: 1, // < cursor=2; floor=undefined → can't prove (1, 2] was gap-free
        sinceEpochFn: (sql) => readCdcEpoch(sql),
        expectResume: false,
        expectedOpsLen: 2, // full seed: m1 + m2
    },
    {
        label: "7 — fresh sub: no sinceSeq supplied → full reseed (first-time subscribe)",
        cdcMigrate: true,
        setup: async (harness) => {
            const writer = makeWriter(harness.sql);

            await writer.insert("messages", { _id: "m1", authorId: "u1", channelId: "c1", text: "alpha" }, { allowExplicitId: true });
        },
        sinceSeq: undefined, // no hint → sinceSeq === undefined branch → canResume=false
        sinceEpochFn: () => undefined,
        expectResume: false,
        expectedOpsLen: 1, // full seed: m1
    },
];

// ---------------------------------------------------------------------------
// Matrix tests
// ---------------------------------------------------------------------------

describe("seedOpLogShape resume-vs-reseed decision matrix", () => {
    it.each(matrix)("$label", async ({ addressReader, cdcMigrate, expectedOpsLen, expectResume, setup, signedFor, sinceEpochFn, sinceSeq }) => {
        expect.assertions(4);

        // Each case gets its own in-memory SQLite database so there is no state bleed.
        const testHarness = createSqliteExec();

        try {
            runShardMigrations(testHarness.sql, messagesSchema, { cdc: cdcMigrate });

            await setup(testHarness);

            // Build the shard over the same SQL handle so `cdcEnabled()`, `currentCdcCursor()`,
            // `currentCdcEpoch()`, and the shape seed/diff all read the same database.
            const sockets: FakeSocket[] = [];
            const state: ShardDOState = {
                acceptWebSocket(ws: WebSocket) {
                    sockets.push(ws as unknown as FakeSocket);
                },
                getWebSockets(): WebSocket[] {
                    return sockets as unknown as WebSocket[];
                },
                storage: { sql: testHarness.sql as unknown as ShardDOState["storage"]["sql"] },
            };
            const shard = new MatrixShapeShard(state, shapeTestEnv);

            if (addressReader) {
                (shard as unknown as { ipKeyedFunctionPaths: Set<string> }).ipKeyedFunctionPaths.add("messagesByChannel");
            }

            const ws = createFakeSocket();
            sockets.push(ws);

            // Derive the epoch string AFTER setup so it reflects the real DB state.
            const epoch = sinceEpochFn(testHarness.sql);

            // Send the shape_subscribe envelope. `sinceCheckpoint`/`sinceEpoch` are
            // omitted when undefined so the server treats it as a fresh subscription.
            await shard.webSocketMessage(
                ws as unknown as WebSocket,
                JSON.stringify({
                    id: "shape-1",
                    shape: { args: { channelId: "c1" }, name: "messagesByChannel" },
                    type: "shape_subscribe",
                    ...(sinceSeq !== undefined && { sinceCheckpoint: sinceSeq }),
                    ...(sinceSeq !== undefined &&
                        epoch !== undefined &&
                        signedFor !== null && { sinceCheckpointSig: signMessages(sinceSeq, epoch, signedFor) }),
                    ...(epoch !== undefined && { sinceEpoch: epoch }),
                }),
            );

            const baseCheckpoint = firstPokeStartBase(ws.sent);
            const ops = allPokeOps(ws.sent);
            const acked = gotAck(ws.sent);

            // Primary: resume path stamps baseCheckpoint; reseed leaves it undefined.
            expect(baseCheckpoint !== undefined).toBe(expectResume);
            // The reseed branch ships the full membership as inserts, which can only
            // ever ADD rows — so it MUST be flagged `reset` on the wire or a client
            // splices it onto a stale view and keeps every row that left the shape
            // while it was disconnected. A resume diff must never carry the flag.
            expect(firstPokePartReset(ws.sent) === true).toBe(!expectResume);
            // Secondary: diff length (resume) or full-membership count (reseed).
            expect(ops).toHaveLength(expectedOpsLen);
            // Sanity: subscription completed successfully (no error frame, got ack).
            expect(acked).toBe(true);
        } finally {
            testHarness.close();
        }
    });

    it("seals the timeline for later shape clients once one proves the log rolled back", async () => {
        expect.assertions(3);

        const testHarness = createSqliteExec();

        try {
            runShardMigrations(testHarness.sql, messagesSchema, { cdc: true });

            const writer = makeWriter(testHarness.sql);

            await writer.insert("messages", { _id: "m1", authorId: "u1", channelId: "c1", text: "alpha" }, { allowExplicitId: true });
            await writer.insert("messages", { _id: "m2", authorId: "u1", channelId: "c1", text: "beta" }, { allowExplicitId: true });

            const sockets: FakeSocket[] = [];
            const state: ShardDOState = {
                acceptWebSocket(ws: WebSocket) {
                    sockets.push(ws as unknown as FakeSocket);
                },
                getWebSockets(): WebSocket[] {
                    return sockets as unknown as WebSocket[];
                },
                storage: { sql: testHarness.sql as unknown as ShardDOState["storage"]["sql"] },
            };
            const shard = new MatrixShapeShard(state, shapeTestEnv);
            const beforeFork = readCdcEpoch(testHarness.sql);

            const subscribe = async (socket: FakeSocket, sinceCheckpoint: number, sinceEpoch: string): Promise<void> => {
                sockets.push(socket);

                await shard.webSocketMessage(
                    socket as unknown as WebSocket,
                    JSON.stringify({
                        id: "shape-1",
                        shape: { args: { channelId: "c1" }, name: "messagesByChannel" },
                        sinceCheckpoint,
                        sinceCheckpointSig: signMessages(sinceCheckpoint, sinceEpoch),
                        sinceEpoch,
                        type: "shape_subscribe",
                    }),
                );
            };

            // Case 3 of the matrix above establishes that a client AHEAD of the
            // cursor re-seeds. The fork it names is a property of the SHARD, not
            // of that one client: a PITR restore reverts `__cdc_meta` along with
            // the log, so the epoch cannot report it and this checkpoint is the
            // only surviving evidence. Acting on it has to seal the timeline for
            // everyone, not just refuse the messenger.
            const ahead = createFakeSocket();

            await subscribe(ahead, 99, beforeFork);

            expect(firstPokeStartBase(ahead.sent)).toBeUndefined();
            expect(readCdcEpoch(testHarness.sql)).not.toBe(beforeFork);

            // The client the per-client guard cannot save: its checkpoint sits
            // BELOW the rewound cursor and inside the retained window, so every
            // other clause of `canResume` holds. Only the sealed epoch stops it
            // resuming onto a diff computed over a forked log.
            const behind = createFakeSocket();

            await subscribe(behind, 1, beforeFork);

            expect(firstPokeStartBase(behind.sent)).toBeUndefined();
        } finally {
            testHarness.close();
        }
    });
});

/**
 * Case 6 of the matrix, which is not a resume-vs-reseed cell at all.
 *
 * A shard-local shape replicates OUT OF the changelog — `pokeShapeSubscribers`
 * diffs it from `__cdc_log` on every flush — so with CDC off there is nothing to
 * replicate from. The seed itself would succeed (it reads the table, not the
 * log) and every later diff throws `no such table` into a per-shape catch, which
 * is how this configuration used to render one snapshot and then go silent for
 * the life of the socket, reported only on a counter.
 */
describe("shape_subscribe with CDC disabled", () => {
    it("refuses the subscribe naming .cdc(), instead of seeding a shape that can never update", async () => {
        expect.assertions(3);

        const testHarness = createSqliteExec();

        try {
            runShardMigrations(testHarness.sql, messagesSchema, { cdc: false });

            // Inserted raw: there is no CDC-enabled writer, and the point is that
            // the row IS present — a seed would have found it and succeeded.
            testHarness.raw(
                "INSERT INTO messages (id, _creationTime, __doc__) VALUES (?, ?, ?)",
                "m1",
                1_700_000_000_000,
                JSON.stringify({ authorId: "u1", channelId: "c1", text: "alpha" }),
            );

            const sockets: FakeSocket[] = [];
            const state: ShardDOState = {
                acceptWebSocket(ws: WebSocket) {
                    sockets.push(ws as unknown as FakeSocket);
                },
                getWebSockets(): WebSocket[] {
                    return sockets as unknown as WebSocket[];
                },
                storage: { sql: testHarness.sql as unknown as ShardDOState["storage"]["sql"] },
            };
            const shard = new MatrixShapeShard(state, shapeTestEnv);
            const ws = createFakeSocket();

            sockets.push(ws);

            await shard.webSocketMessage(
                ws as unknown as WebSocket,
                JSON.stringify({ id: "shape-1", shape: { args: { channelId: "c1" }, name: "messagesByChannel" }, type: "shape_subscribe" }),
            );

            const frames = ws.sent.map((raw) => JSON.parse(raw) as { code?: string; message?: string; type: string });
            const failure = frames.find((frame) => frame.type === "error");

            expect(failure?.code).toBe("SHAPE_REQUIRES_CDC");
            // Not acked, and no seed on the wire — the client is told, not left holding a frozen view.
            expect(gotAck(ws.sent)).toBe(false);
            expect(frames.some((frame) => frame.type === "pokeStart")).toBe(false);
        } finally {
            testHarness.close();
        }
    });
});
