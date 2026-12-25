import type { SocketAttachment } from "@lunora/shard-engine";
import {
    compactCdcDocs,
    createShardCtxDb as createShardContextDatabase,
    readCdcCursor,
    readCdcEpoch,
    runShardMigrations,
    trimCdcChanges,
} from "@lunora/shard-engine";
import { describe, expect, it } from "vitest";

import { claimsFingerprint } from "../../../shared/claims-fingerprint";
import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import messagesSchema from "./_helpers/messages-schema";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * A `shape_subscribe` carries a client-chosen `sinceCheckpoint`. The shard signs every checkpoint it sends, binding it
 * to the claims of the socket it went to and to the shape, and resumes only from one that verifies for the subscriber
 * and shape asking. Everything else is a full seed with `reset: true`. `resolveShape` is stubbed the way the emitted
 * override returns it: one `effectiveWhere` per subscriber.
 *
 * The tokens in these tests are minted by the shard itself (a real subscribe, read off the wire), never by calling the
 * signer, so a test cannot pass by agreeing with a mistake in it.
 */

interface Frame {
    checkpoint?: number;
    checkpointSig?: string;
    epoch?: string;
    reset?: boolean;
    rowsPatch?: { key: string; op: string; value?: Record<string, unknown> }[];
    type: string;
}

interface FakeSocket {
    attachment: SocketAttachment | undefined;
    deserializeAttachment: () => unknown;
    send: (data: string) => void;
    sent: string[];
    serializeAttachment: (value: unknown) => void;
}

const createFakeSocket = (userId?: string): FakeSocket => {
    return {
        attachment: { connectionId: `conn-${crypto.randomUUID()}`, subs: {}, ...(userId === undefined ? {} : { userId }) },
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

class TenantShapeShard extends ShardDO {
    // eslint-disable-next-line class-methods-use-this -- abstract stub; the shape path never dispatches
    public override handleRpc(): Promise<unknown> {
        return Promise.resolve({ ok: true });
    }

    // eslint-disable-next-line class-methods-use-this -- test stub: a tenant-scoped shape
    protected override resolveShape(name: string, args: Record<string, unknown>): { effectiveWhere?: Record<string, unknown>; table: string } | undefined {
        return name === "tenantMessages" ? { effectiveWhere: { channelId: args["tenant"] }, table: "messages" } : undefined;
    }
}

const framesOf = (sent: string[]): Frame[] => sent.map((raw) => JSON.parse(raw) as Frame);

const resetOf = (sent: string[]): boolean | undefined => framesOf(sent).find((frame) => frame.type === "pokePart")?.reset;

const keysReceived = (sent: string[]): string[] =>
    framesOf(sent)
        .filter((frame) => frame.type === "pokePart")
        .flatMap((frame) => (frame.rowsPatch ?? []).map((op) => `${op.op}:${op.key}`));

/** What a client stores from a poke: its checkpoint, epoch and the part's signature. */
interface Token {
    checkpoint: number;
    epoch: string;
    sig: string;
}

const tokenOf = (sent: string[]): Token => {
    const frames = framesOf(sent);
    const end = frames.find((frame) => frame.type === "pokeEnd");
    const part = frames.find((frame) => frame.type === "pokePart");

    return { checkpoint: end?.checkpoint as number, epoch: end?.epoch as string, sig: part?.checkpointSig as string };
};

/** The checkpoint, epoch and signature of the LAST poke a socket received: what a client holds after a live update. */
const lastTokenOf = (sent: string[]): Token => {
    const frames = framesOf(sent);
    const end = frames.findLast((frame) => frame.type === "pokeEnd");
    const part = frames.findLast((frame) => frame.type === "pokePart");

    return { checkpoint: end?.checkpoint as number, epoch: end?.epoch as string, sig: part?.checkpointSig as string };
};

const setup = async (env: Record<string, unknown> = {}) => {
    const harness = createSqliteExec();

    runShardMigrations(harness.sql, messagesSchema, { cdc: true });

    const writer = createShardContextDatabase({
        broadcast: () => undefined,
        cdc: true,
        clock: () => 1_700_000_000_000,
        schema: messagesSchema,
        sql: harness.sql,
    });

    await writer.insert("messages", { _id: "a1", authorId: "u1", channelId: "tenantA", text: "mine" }, { allowExplicitId: true });

    // Another tenant's activity on the same shard (the default single-root topology).
    for (const id of ["acme-invoice-1", "acme-invoice-2", "acme-invoice-3"]) {
        // eslint-disable-next-line no-await-in-loop -- sequential writes advance the changelog in order
        await writer.insert("messages", { _id: id, authorId: "u2", channelId: "tenantB", text: `secret-${id}` }, { allowExplicitId: true });
        // eslint-disable-next-line no-await-in-loop -- as above
        await writer.patch("messages", id, { text: `secret-v2-${id}` });
    }

    await writer.delete("messages", "acme-invoice-3");

    const sockets: FakeSocket[] = [];
    const state: ShardDOState = {
        acceptWebSocket(ws: WebSocket) {
            sockets.push(ws as unknown as FakeSocket);
        },
        getWebSockets(): WebSocket[] {
            return sockets as unknown as WebSocket[];
        },
        storage: { sql: harness.sql as unknown as ShardDOState["storage"]["sql"] },
    };
    const shard = new TenantShapeShard(state, env);

    const subscribe = async (tenant: string, userId?: string, resume?: Token, signed = true): Promise<FakeSocket> => {
        const ws = createFakeSocket(userId);

        sockets.push(ws);

        await shard.webSocketMessage(
            ws as unknown as WebSocket,
            JSON.stringify({
                id: "s1",
                shape: { args: { tenant }, name: "tenantMessages" },
                type: "shape_subscribe",
                ...(resume === undefined
                    ? {}
                    : {
                          sinceCheckpoint: resume.checkpoint,
                          // What a client that predates the signature (or an attacker) sends: its own fingerprint, which the shard
                          // used to take as proof. It must now change nothing.
                          sinceClaims: claimsFingerprint(userId, undefined),
                          sinceEpoch: resume.epoch,
                          ...(signed ? { sinceCheckpointSig: resume.sig } : {}),
                      }),
            }),
        );

        return ws;
    };

    /** Run the flush fan-out the write path runs after a commit, so the shard pokes its subscribers. */
    const flush = async (): Promise<void> => {
        await (shard as unknown as { pokeShapeSubscribers: (changed: Set<string>, cursor: number, epoch: string) => Promise<void> }).pokeShapeSubscribers(
            new Set(["messages"]),
            readCdcCursor(harness.sql),
            readCdcEpoch(harness.sql),
        );
    };

    /** Subscribe and keep what a client would store from the seed: its checkpoint, epoch and signature. */
    const mint = async (tenant: string, userId?: string): Promise<Token> => {
        const ws = await subscribe(tenant, userId);

        return tokenOf(ws.sent);
    };

    return { flush, harness, mint, shard, subscribe, writer };
};

describe("shape resume from a client-chosen checkpoint", () => {
    it("cONTROL: a fresh subscribe seeds only the subscriber's own rows and signs the checkpoint it sends", async () => {
        expect.assertions(3);

        const { harness, subscribe } = await setup();

        try {
            const ws = await subscribe("tenantA");

            expect(keysReceived(ws.sent)).toStrictEqual(["insert:a1"]);
            expect(resetOf(ws.sent)).toBe(true);
            expect(tokenOf(ws.sent).sig).toStrictEqual(expect.any(String));
        } finally {
            harness.close();
        }
    });

    it("cONTROL: a checkpoint the shard signed for this subscriber and shape resumes with only the delta", async () => {
        expect.assertions(4);

        const { harness, subscribe, writer } = await setup();

        try {
            const first = await subscribe("tenantA");
            const token = tokenOf(first.sent);

            await writer.patch("messages", "a1", { text: "mine-edited" });
            await writer.patch("messages", "acme-invoice-1", { text: "foreign-edit" });
            await writer.delete("messages", "acme-invoice-2");

            const second = await subscribe("tenantA", undefined, token);

            expect(keysReceived(second.sent)).toStrictEqual(["update:a1"]);
            expect(resetOf(second.sent)).not.toBe(true);
            expect(second.sent.join("")).not.toContain("acme");
            expect(tokenOf(second.sent).checkpoint).toBe(readCdcCursor(harness.sql));
        } finally {
            harness.close();
        }
    });

    it("the same resume without the signature re-seeds: the checkpoint alone proves nothing", async () => {
        expect.assertions(3);

        const { harness, mint, subscribe, writer } = await setup();

        try {
            const token = await mint("tenantA");

            await writer.patch("messages", "a1", { text: "mine-edited" });

            const unsigned = await subscribe("tenantA", undefined, token, false);

            expect(resetOf(unsigned.sent)).toBe(true);
            expect(keysReceived(unsigned.sent)).toStrictEqual(["insert:a1"]);
            expect(unsigned.sent.join("")).not.toContain("acme");
        } finally {
            harness.close();
        }
    });

    it("cONTROL: a reconnect after the connection closed still resumes, though its cursor rows are purged", async () => {
        expect.assertions(4);

        const { harness, shard, subscribe, writer } = await setup();

        try {
            const first = await subscribe("tenantA");
            const token = tokenOf(first.sent);

            await shard.webSocketClose(first as unknown as WebSocket, 1006, "", false);

            expect(harness.raw("SELECT COUNT(*) AS n FROM __shape_poke_cursor")[0]?.["n"]).toBe(0);

            await writer.patch("messages", "a1", { text: "while-away" });
            await writer.patch("messages", "acme-invoice-1", { text: "foreign-while-away" });

            const second = await subscribe("tenantA", undefined, token);

            expect(keysReceived(second.sent)).toStrictEqual(["update:a1"]);
            expect(resetOf(second.sent)).not.toBe(true);
            expect(second.sent.join("")).not.toContain("acme");
        } finally {
            harness.close();
        }
    });

    it("cONTROL: a checkpoint from a live poke resumes too, so the signature survives the first flush after a seed", async () => {
        expect.assertions(5);

        const { flush, harness, shard, subscribe, writer } = await setup();

        try {
            const first = await subscribe("tenantA");

            await writer.patch("messages", "a1", { text: "live-edit" });
            await writer.patch("messages", "acme-invoice-1", { text: "foreign-live" });
            await flush();

            // The live poke names its own part and checkpoint; those, not the seed's, are what the client now holds.
            const live = lastTokenOf(first.sent);

            expect(keysReceived(first.sent)).toStrictEqual(["insert:a1", "update:a1"]);
            expect(live.checkpoint).toBe(readCdcCursor(harness.sql));

            await shard.webSocketClose(first as unknown as WebSocket, 1006, "", false);
            await writer.patch("messages", "a1", { text: "while-away" });

            const second = await subscribe("tenantA", undefined, live);

            expect(keysReceived(second.sent)).toStrictEqual(["update:a1"]);
            expect(resetOf(second.sent)).not.toBe(true);
            expect(second.sent.join("")).not.toContain("acme");
        } finally {
            harness.close();
        }
    });

    it("a forged checkpoint ahead of the cursor does not seal the epoch, so it cannot cost every other subscriber its resume", async () => {
        expect.assertions(4);

        const { harness, mint, subscribe } = await setup();

        try {
            const before = readCdcEpoch(harness.sql);
            const real = await mint("tenantA");

            // Claims to have seen far more than this shard ever wrote: the proof of a rolled-back timeline, if it were real.
            // A signed checkpoint ahead of the cursor is what seals the epoch; that is the matrix suite's `seals the timeline` case.
            const forged = await subscribe("tenantA", undefined, { checkpoint: real.checkpoint + 100, epoch: before, sig: "forged" });

            expect(resetOf(forged.sent)).toBe(true);
            expect(readCdcEpoch(harness.sql)).toBe(before);

            // CONTROL: the shard's real token still resumes, which the seal would have refused.
            const resumed = await subscribe("tenantA", undefined, real);

            expect(resetOf(resumed.sent)).not.toBe(true);
            expect(keysReceived(resumed.sent)).toStrictEqual([]);
        } finally {
            harness.close();
        }
    });

    it("a forged checkpoint, with a made-up signature or none, re-seeds and names no foreign id", async () => {
        expect.assertions(9);

        const { harness, subscribe } = await setup();

        try {
            const epoch = readCdcEpoch(harness.sql);

            for (const sig of ["forged", "", "AAAAAAAAAAAAAAAAAAAAAA"]) {
                // eslint-disable-next-line no-await-in-loop -- one subscribe per forged signature
                const ws = await subscribe("tenantA", undefined, { checkpoint: 0, epoch, sig });

                expect(resetOf(ws.sent)).toBe(true);
                expect(keysReceived(ws.sent)).toStrictEqual(["insert:a1"]);
                expect(ws.sent.join("")).not.toContain("acme");
            }
        } finally {
            harness.close();
        }
    });

    it("a signed checkpoint with its cursor altered is refused: the cursor is part of what was signed", async () => {
        expect.assertions(3);

        const { harness, mint, subscribe, writer } = await setup();

        try {
            const token = await mint("tenantA");

            await writer.patch("messages", "acme-invoice-1", { text: "later" });

            // Reaching back to a cursor before the shape was seeded would name the tenant's departed rows.
            const altered = await subscribe("tenantA", undefined, { ...token, checkpoint: 0 });

            expect(resetOf(altered.sent)).toBe(true);
            expect(keysReceived(altered.sent)).toStrictEqual(["insert:a1"]);
            expect(altered.sent.join("")).not.toContain("acme");
        } finally {
            harness.close();
        }
    });

    it("a checkpoint signed for another identity re-seeds, and names no foreign or departed id", async () => {
        expect.assertions(4);

        const { harness, mint, subscribe, writer } = await setup();

        try {
            // `bob` holds the same shape, so the checkpoint is real, just not alice's.
            const bobs = await mint("tenantA", "bob");
            const control = await subscribe("tenantA", "bob", bobs);

            await writer.patch("messages", "a1", { text: "changed" });
            await writer.delete("messages", "a1");

            expect(resetOf(control.sent)).not.toBe(true);

            const alice = await subscribe("tenantA", "alice", bobs);

            expect(resetOf(alice.sent)).toBe(true);
            expect(keysReceived(alice.sent)).toStrictEqual([]);
            // Quoted: the frames also carry a random epoch UUID and checkpoint signature, which can hold `a1` unquoted.
            expect(alice.sent.join("")).not.toContain('"a1"');
        } finally {
            harness.close();
        }
    });

    it("a checkpoint signed for another shape re-seeds, and names no foreign id", async () => {
        expect.assertions(3);

        const { harness, mint, subscribe, writer } = await setup();

        try {
            // Same subscriber, same epoch, same cursor: only the shape differs.
            const tenantB = await mint("tenantB");

            await writer.patch("messages", "acme-invoice-1", { text: "later" });

            const ws = await subscribe("tenantA", undefined, tenantB);

            expect(resetOf(ws.sent)).toBe(true);
            expect(keysReceived(ws.sent)).toStrictEqual(["insert:a1"]);
            expect(ws.sent.join("")).not.toContain("acme");
        } finally {
            harness.close();
        }
    });

    it("a forged checkpoint on a trimmed log re-seeds instead of diffing, naming no foreign id", async () => {
        expect.assertions(3);

        const { harness, subscribe, writer } = await setup();

        try {
            // Retention has trimmed the oldest entries, so a key with no entry at the base may still have existed.
            const trimmedThrough = readCdcCursor(harness.sql) - 3;

            trimCdcChanges(harness.sql, trimmedThrough, 1000);
            await writer.patch("messages", "acme-invoice-1", { text: "later" });

            const ws = await subscribe("tenantA", undefined, { checkpoint: trimmedThrough, epoch: readCdcEpoch(harness.sql), sig: "forged" });

            expect(keysReceived(ws.sent)).toStrictEqual(["insert:a1"]);
            expect(resetOf(ws.sent)).toBe(true);
            expect(ws.sent.join("")).not.toContain("acme");
        } finally {
            harness.close();
        }
    });

    it("signs and verifies under LUNORA_RELAY_SECRET when the deployment sets it", async () => {
        expect.assertions(2);

        const { harness, mint, subscribe, writer } = await setup({ LUNORA_RELAY_SECRET: "a-shared-secret" });

        try {
            const token = await mint("tenantA");

            await writer.patch("messages", "a1", { text: "edited" });

            const resumed = await subscribe("tenantA", undefined, token);

            expect(keysReceived(resumed.sent)).toStrictEqual(["update:a1"]);
            expect(resetOf(resumed.sent)).not.toBe(true);
        } finally {
            harness.close();
        }
    });

    it("a checkpoint minted under one secret does not resume under another", async () => {
        expect.assertions(1);

        const first = await setup({ LUNORA_RELAY_SECRET: "secret-one" });

        try {
            const token = await first.mint("tenantA");
            const sockets: FakeSocket[] = [];
            const other = new TenantShapeShard(
                {
                    acceptWebSocket: (ws) => sockets.push(ws as unknown as FakeSocket),
                    getWebSockets: () => sockets as unknown as WebSocket[],
                    storage: { sql: first.harness.sql as unknown as ShardDOState["storage"]["sql"] },
                },
                { LUNORA_RELAY_SECRET: "secret-two" },
            );
            const ws = createFakeSocket();

            sockets.push(ws);
            await other.webSocketMessage(
                ws as unknown as WebSocket,
                JSON.stringify({
                    id: "s1",
                    shape: { args: { tenant: "tenantA" }, name: "tenantMessages" },
                    sinceCheckpoint: token.checkpoint,
                    sinceCheckpointSig: token.sig,
                    // As a client that predates the signature sends it: it must change nothing.
                    sinceClaims: claimsFingerprint(undefined, undefined),
                    sinceEpoch: token.epoch,
                    type: "shape_subscribe",
                }),
            );

            expect(resetOf(ws.sent)).toBe(true);
        } finally {
            first.harness.close();
        }
    });
});

describe("live flush diff when the log cannot say whether the subscriber held a key", () => {
    /** Frames the socket was sent after `from`, i.e. what one flush delivered. */
    const since = (ws: FakeSocket, from: number): string[] => ws.sent.slice(from);

    it("cONTROL: on an untrimmed log a write to another tenant's row sends this subscriber nothing, and its own edit a plain delta", async () => {
        expect.assertions(4);

        const { flush, harness, subscribe, writer } = await setup();

        try {
            const ws = await subscribe("tenantA");
            const seeded = ws.sent.length;

            await writer.patch("messages", "acme-invoice-1", { text: "foreign-edit" });
            await flush();

            expect(since(ws, seeded)).toStrictEqual([]);

            await writer.patch("messages", "a1", { text: "mine-edited" });
            await writer.patch("messages", "acme-invoice-2", { text: "foreign-edit-2" });
            await flush();

            expect(keysReceived(since(ws, seeded))).toStrictEqual(["update:a1"]);
            expect(resetOf(since(ws, seeded))).not.toBe(true);
            expect(since(ws, seeded).join("")).not.toContain("acme");
        } finally {
            harness.close();
        }
    });

    it("a trimmed log: a write to another tenant's row names nothing to this subscriber, who is re-seeded with only its own rows", async () => {
        expect.assertions(3);

        const { flush, harness, subscribe, writer } = await setup();

        try {
            const ws = await subscribe("tenantA");
            const seeded = ws.sent.length;

            // The history of every key written so far is gone, as after retention.
            trimCdcChanges(harness.sql, readCdcCursor(harness.sql), 1000);

            await writer.patch("messages", "acme-invoice-1", { text: "foreign-edit" });
            await flush();

            const delivered = since(ws, seeded);

            expect(delivered.join("")).not.toContain("acme");
            expect(resetOf(delivered)).toBe(true);
            expect(keysReceived(delivered)).toStrictEqual(["insert:a1"]);
        } finally {
            harness.close();
        }
    });

    it("compacted payloads: the same write is not named either, and the reset is sent once however many keys are unresolved", async () => {
        expect.assertions(3);

        const { flush, harness, subscribe, writer } = await setup();

        try {
            const ws = await subscribe("tenantA");
            const seeded = ws.sent.length;

            compactCdcDocs(harness.sql, readCdcCursor(harness.sql), 1000);

            await writer.patch("messages", "acme-invoice-1", { text: "foreign-edit" });
            await writer.patch("messages", "acme-invoice-2", { text: "foreign-edit-2" });
            await flush();

            const delivered = since(ws, seeded);

            expect(delivered.join("")).not.toContain("acme");
            expect(framesOf(delivered).filter((frame) => frame.type === "pokePart" && frame.reset === true)).toHaveLength(1);
            expect(keysReceived(delivered)).toStrictEqual(["insert:a1"]);
        } finally {
            harness.close();
        }
    });

    it("a subscriber's own row deleted after compaction still disappears: the reset carries no row for it", async () => {
        expect.assertions(3);

        const { flush, harness, subscribe, writer } = await setup();

        try {
            const ws = await subscribe("tenantA");
            const seeded = ws.sent.length;

            compactCdcDocs(harness.sql, readCdcCursor(harness.sql), 1000);

            await writer.delete("messages", "a1");
            await flush();

            const delivered = since(ws, seeded);

            expect(resetOf(delivered)).toBe(true);
            expect(keysReceived(delivered)).toStrictEqual([]);
            expect(delivered.join("")).not.toContain("acme");
        } finally {
            harness.close();
        }
    });

    it("cONTROL: the same delete on an uncompacted log is a plain delete of that one key", async () => {
        expect.assertions(2);

        const { flush, harness, subscribe, writer } = await setup();

        try {
            const ws = await subscribe("tenantA");
            const seeded = ws.sent.length;

            await writer.delete("messages", "a1");
            await flush();

            expect(keysReceived(since(ws, seeded))).toStrictEqual(["delete:a1"]);
            expect(resetOf(since(ws, seeded))).not.toBe(true);
        } finally {
            harness.close();
        }
    });
});
