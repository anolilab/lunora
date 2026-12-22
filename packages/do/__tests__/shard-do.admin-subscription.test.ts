import type { SocketAttachment, SubscriptionEnvelope } from "@lunora/shard-engine";
import { ADMIN_FUNCTIONS } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ADMIN_SIGNAL_HEADER, mintAdminSignal, verifyAdminSignalGrant } from "../../../shared/admin-token";
import { adminSocketBinding, mintNamedWsAdminToken, mintWsAdminToken } from "../../../shared/ws-admin-token";
import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import createSqliteExec from "./_helpers/node-sqlite";

const ADMIN_TOKEN = "s3cret-admin";

/**
 * Minimal WebSocket double mirroring the `serializeAttachment` /
 * `deserializeAttachment` instance methods workerd exposes, plus a `sent`
 * buffer so pushed envelopes can be asserted.
 */
interface FakeWebSocket {
    attachment: SocketAttachment | undefined;
    deserializeAttachment: () => unknown;
    send: (data: string) => void;
    sent: string[];
    serializeAttachment: (value: unknown) => void;
}

const createFakeWebSocket = (): FakeWebSocket => {
    return {
        attachment: undefined,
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

/** Parse every `{type:"data"}` envelope the socket received, newest last. */
const dataEnvelopes = (ws: FakeWebSocket): { data: unknown; id: string }[] =>
    ws.sent.map((raw) => JSON.parse(raw) as { data?: unknown; id: string; type: string }).filter((m) => m.type === "data") as { data: unknown; id: string }[];

/**
 * A real-SQLite ShardDO whose `handleRpc` optionally mutates the database and
 * records a changed table, so a user write drives `flushChangedTables` exactly
 * as production does — letting admin subscriptions be exercised end-to-end.
 */
class AdminSubShard extends ShardDO {
    /** Run before recording the changed table on the next `handleRpc`. */
    public mutate: (() => void) | undefined;

    /** Table the next `handleRpc` reports as written (drives the refresh). */
    public changedTable: string | undefined;

    public override async handleRpc(): Promise<unknown> {
        this.mutate?.();

        if (this.changedTable !== undefined) {
            this.recordChangedTable(this.changedTable);
        }

        return { ok: true };
    }

    public driveMessage(ws: FakeWebSocket, envelope: SubscriptionEnvelope): Promise<void> {
        return this.webSocketMessage(ws as unknown as WebSocket, JSON.stringify(envelope));
    }

    public registerSocket(ws: FakeWebSocket, attachment: SocketAttachment): void {
        this.state.acceptWebSocket(ws as unknown as WebSocket);
        ws.serializeAttachment(attachment);
    }

    /** Drive a write through the public `fetch` surface so the flush runs. */
    public writeRpc(): Promise<Response> {
        return this.fetch(
            new Request("https://shard.internal/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "messages:touch" }),
                headers: { "content-type": "application/json" },
                method: "POST",
            }),
        );
    }
}

describe("shardDO admin subscriptions", () => {
    let database: ReturnType<typeof createSqliteExec>;
    let sockets: FakeWebSocket[];
    let state: ShardDOState;

    beforeEach(() => {
        database = createSqliteExec();
        database.raw(`CREATE TABLE "messages" ("__id__" TEXT PRIMARY KEY, "text" TEXT)`);
        database.raw(`INSERT INTO "messages" VALUES ('m1', 'hello')`);

        sockets = [];
        state = {
            acceptWebSocket(ws) {
                sockets.push(ws as unknown as FakeWebSocket);
            },
            getWebSockets() {
                return sockets as unknown as WebSocket[];
            },
            id: { name: "shard-a" },
            storage: { sql: database.sql as unknown as ShardDOState["storage"]["sql"] },
        };
    });

    afterEach(() => {
        database.close();
    });

    const adminSub = (id: string, functionPath: string, args: Record<string, unknown> = {}): SubscriptionEnvelope => {
        return {
            id,
            query: { args, functionPath },
            type: "subscribe",
        };
    };

    it("rejects an admin subscription on a non-admin socket without registering it", async () => {
        expect.assertions(3);

        const shard = new AdminSubShard(state, { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN });
        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { admin: false, subs: {} });
        await shard.driveMessage(ws, adminSub("sub-1", ADMIN_FUNCTIONS.getMetrics));

        expect(JSON.parse(ws.sent[0]!)).toMatchObject({ id: "sub-1", type: "error" });
        expect(dataEnvelopes(ws)).toHaveLength(0);
        // The subscription must not have been recorded on the socket.
        expect(ws.attachment).toEqual({ admin: false, subs: {} });
    });

    it("seeds an admin subscription with the current value on an admin socket", async () => {
        expect.assertions(2);

        const shard = new AdminSubShard(state, { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN });
        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { admin: true, adminBinding: await adminSocketBinding(ADMIN_TOKEN), subs: {} });
        await shard.driveMessage(ws, adminSub("sub-1", ADMIN_FUNCTIONS.getMetrics));

        expect(JSON.parse(ws.sent[0]!)).toEqual({ id: "sub-1", type: "ack" });
        expect(dataEnvelopes(ws).at(-1)?.data).toMatchObject({ requests: 0, shard: "shard-a" });
    });

    it("seeds getFanoutMetrics with per-topic subscriber counts folded from every socket", async () => {
        expect.assertions(4);

        const shard = new AdminSubShard(state, { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN });
        const admin = createFakeWebSocket();
        const member1 = createFakeWebSocket();
        const member2 = createFakeWebSocket();

        // Two members share a shape and a whisper topic; the admin socket watches
        // neither, so it contributes to the connection count but no topic.
        shard.registerSocket(admin, { admin: true, adminBinding: await adminSocketBinding(ADMIN_TOKEN), subs: {} });
        shard.registerSocket(member1, { shapes: { s1: { name: "roomMessages" } }, subs: {}, whispers: ["cursor:room"] });
        shard.registerSocket(member2, { shapes: { s2: { name: "roomMessages" } }, subs: {}, whispers: ["cursor:room"] });

        await shard.driveMessage(admin, adminSub("sub-1", ADMIN_FUNCTIONS.getFanoutMetrics));

        const seeded = dataEnvelopes(admin).at(-1)?.data as {
            peakSubscribers: number;
            shapePoke: { passes: number };
            topics: { kind: string; subscribers: number; topic: string }[];
            totalConnections: number;
        };

        expect(seeded.totalConnections).toBe(3);
        expect(seeded.peakSubscribers).toBe(2);
        // Both topics have 2 subscribers; ties break by topic name (cursor:room < roomMessages).
        expect(seeded.topics).toEqual([
            { kind: "whisper", subscribers: 2, topic: "cursor:room" },
            { kind: "shape", subscribers: 2, topic: "roomMessages" },
        ]);
        // No poke/broadcast has run in this test, so the running counters are zero.
        expect(seeded.shapePoke.passes).toBe(0);
    });

    it("re-runs a readTablePage subscription only when its own table is written", async () => {
        expect.assertions(3);

        const shard = new AdminSubShard(state, { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN });
        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { admin: true, adminBinding: await adminSocketBinding(ADMIN_TOKEN), subs: {} });
        await shard.driveMessage(ws, adminSub("sub-1", ADMIN_FUNCTIONS.readTablePage, { table: "messages" }));

        const seeded = dataEnvelopes(ws).at(-1)?.data as { total: number };

        expect(seeded.total).toBe(1);

        // A write to an unrelated table must NOT re-run the messages page.
        shard.changedTable = "documents";
        await shard.writeRpc();

        expect(dataEnvelopes(ws)).toHaveLength(1);

        // A write to messages re-runs it and pushes the grown page.
        shard.mutate = () => {
            database.raw(`INSERT INTO "messages" VALUES ('m2', 'world')`);
        };
        shard.changedTable = "messages";
        await shard.writeRpc();

        expect((dataEnvelopes(ws).at(-1)?.data as { total: number }).total).toBe(2);
    });

    it("stops pushing an admin subscription once LUNORA_ADMIN_TOKEN is rotated", async () => {
        expect.assertions(3);

        const env: { LUNORA_ADMIN_TOKEN: string } = { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN };
        const shard = new AdminSubShard(state, env);
        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { admin: true, adminBinding: await adminSocketBinding(ADMIN_TOKEN), subs: {} });
        await shard.driveMessage(ws, adminSub("sub-1", ADMIN_FUNCTIONS.getMetrics));

        expect(dataEnvelopes(ws)).toHaveLength(1);

        // The upgrade authorized ONCE; the socket then lives for hours. Rotating
        // the master token closes the HTTP admin plane on the next request — it
        // must close this one too, or the sub-token's 60s TTL only bounds how
        // long an attacker has to OPEN a socket that reads `runSql` forever.
        env.LUNORA_ADMIN_TOKEN = "rotated-admin-token";
        shard.changedTable = "documents";
        await shard.writeRpc();

        expect(dataEnvelopes(ws)).toHaveLength(1);
        // The stale subscription is torn down, not merely skipped.
        expect(ws.attachment?.subs).toStrictEqual({});
    });

    it("refuses a NEW admin subscription on a socket whose authorizing token was rotated", async () => {
        expect.assertions(2);

        const env: { LUNORA_ADMIN_TOKEN: string } = { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN };
        const shard = new AdminSubShard(state, env);
        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { admin: true, adminBinding: await adminSocketBinding(ADMIN_TOKEN), subs: {} });
        env.LUNORA_ADMIN_TOKEN = "rotated-admin-token";

        await shard.driveMessage(ws, adminSub("sub-1", ADMIN_FUNCTIONS.getMetrics));

        expect(JSON.parse(ws.sent[0]!)).toMatchObject({ id: "sub-1", type: "error" });
        expect(dataEnvelopes(ws)).toHaveLength(0);
    });

    it("re-runs a wildcard admin subscription (getMetrics) on any write-flush", async () => {
        expect.assertions(1);

        const shard = new AdminSubShard(state, { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN });
        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { admin: true, adminBinding: await adminSocketBinding(ADMIN_TOKEN), subs: {} });
        await shard.driveMessage(ws, adminSub("sub-1", ADMIN_FUNCTIONS.getMetrics));

        // An unrelated-table write still bumps the request counter, so metrics
        // re-run and push despite no table dependency.
        shard.changedTable = "documents";
        await shard.writeRpc();

        expect((dataEnvelopes(ws).at(-1)?.data as { requests: number }).requests).toBe(1);
    });
});

/** A trivial concrete shard for the upgrade-gate tests; `handleRpc` is unused. */
class UpgradeShard extends ShardDO {
    // eslint-disable-next-line class-methods-use-this -- override stub; the upgrade-gate tests never dispatch an RPC
    public override handleRpc(): Promise<unknown> {
        return Promise.resolve(null);
    }
}

// A single in-memory db is fine — the upgrade tests never write, only upgrade.
const upgradeSql = createSqliteExec();

const upgradeState = (): ShardDOState => {
    return {
        acceptWebSocket() {},
        getWebSockets() {
            return [];
        },
        storage: { sql: upgradeSql.sql as unknown as ShardDOState["storage"]["sql"] },
    };
};

describe("shardDO admin-socket upgrade flagging", () => {
    const baseState = upgradeState;

    /** Capture the attachment the upgrade stamps onto the accepted socket. */
    const upgradeAndCaptureAttachment = async (
        env: Record<string, string>,
        url: string,
        headers?: Record<string, string>,
    ): Promise<SocketAttachment | undefined> => {
        let captured: SocketAttachment | undefined;
        const server = {
            serializeAttachment(value: unknown) {
                captured = value as SocketAttachment;
            },
        };

        const globalWithPair = globalThis as { WebSocketPair?: unknown };
        const original = globalWithPair.WebSocketPair;

        globalWithPair.WebSocketPair = function WebSocketPair() {
            return { 0: {}, 1: server } as unknown;
        };

        const shard = new UpgradeShard(baseState(), env);

        try {
            // The attachment is stamped before the `new Response(null, {status:
            // 101})` line, which Node rejects (101 is out of its allowed range).
            // That throw is expected here — `captured` is already set by then.
            await shard.fetch(new Request(url, { headers: new Headers({ Upgrade: "websocket", ...headers }) }));
        } catch (error) {
            if (!(error instanceof RangeError)) {
                throw error;
            }
        } finally {
            globalWithPair.WebSocketPair = original;
        }

        return captured;
    };

    it("refuses (403) the raw master token in ?token=, so the URL never carries it", async () => {
        expect.assertions(1);

        const attachment = await upgradeAndCaptureAttachment({ LUNORA_ADMIN_TOKEN: ADMIN_TOKEN }, `https://shard.internal/?token=${ADMIN_TOKEN}`);

        // No attachment is stamped: the gate rejects before the pair is built.
        expect(attachment).toBeUndefined();
    });

    it("refuses (403) the raw session bearer in ?token=, so the URL never carries it", async () => {
        expect.assertions(1);

        const attachment = await upgradeAndCaptureAttachment(
            { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN, LUNORA_WS_BEARER: "user-bearer" },
            "https://shard.internal/?token=user-bearer",
        );

        expect(attachment).toBeUndefined();
    });

    it("refuses (403) the raw master token in a later ?token= value, not only the first", async () => {
        expect.assertions(1);

        const attachment = await upgradeAndCaptureAttachment(
            { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN },
            `https://shard.internal/?token=harmless&token=${ADMIN_TOKEN}`,
        );

        expect(attachment).toBeUndefined();
    });

    it("admits an unauthenticated upgrade when LUNORA_WS_BEARER gates the socket, to await connect.token", async () => {
        expect.assertions(1);

        const attachment = await upgradeAndCaptureAttachment({ LUNORA_WS_BEARER: "user-bearer" }, "https://shard.internal/");

        expect(attachment).toEqual({ admin: false, authenticated: false, connectionId: expect.any(String), pendingSince: expect.any(Number), subs: {} });
    });

    it("refuses an unauthenticated upgrade with 503, accepting no socket, while the shard holds its full pending cap", async () => {
        expect.assertions(2);

        const pending = Array.from({ length: 1024 }, () => {
            return {
                close() {},
                deserializeAttachment: () => {
                    return { authenticated: false, connectionId: "pending", pendingSince: Date.now(), subs: {} };
                },
                send() {},
                serializeAttachment() {},
            };
        });
        let accepted = 0;
        const state: ShardDOState = {
            acceptWebSocket() {
                accepted += 1;
            },
            getWebSockets: () => pending as unknown as WebSocket[],
            storage: { sql: upgradeSql.sql as unknown as ShardDOState["storage"]["sql"] },
        };
        const shard = new UpgradeShard(state, { LUNORA_WS_BEARER: "user-bearer" });

        const response = await shard.fetch(new Request("https://shard.internal/", { headers: new Headers({ Upgrade: "websocket" }) }));

        expect(response.status).toBe(503);
        expect(accepted).toBe(0);
    });

    it("stamps admin:false when no token is presented", async () => {
        expect.assertions(1);

        const attachment = await upgradeAndCaptureAttachment({ LUNORA_ADMIN_TOKEN: ADMIN_TOKEN }, "https://shard.internal/");

        expect(attachment).toEqual({ admin: false, connectionId: expect.any(String), subs: {} });
    });

    it("accepts the admin token as an alternate credential when LUNORA_WS_BEARER gates the socket", async () => {
        expect.assertions(1);

        const attachment = await upgradeAndCaptureAttachment({ LUNORA_ADMIN_TOKEN: ADMIN_TOKEN, LUNORA_WS_BEARER: "user-bearer" }, "https://shard.internal/", {
            Authorization: `Bearer ${ADMIN_TOKEN}`,
        });

        expect(attachment).toEqual({ admin: true, adminBinding: expect.any(String) as string, connectionId: expect.any(String), subs: {} });
    });

    it("stamps admin:true when the upgrade presents a minted ephemeral token via ?token", async () => {
        expect.assertions(1);

        const minted = await mintWsAdminToken(ADMIN_TOKEN);
        const attachment = await upgradeAndCaptureAttachment(
            { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN },
            `https://shard.internal/?token=${encodeURIComponent(minted.token)}`,
        );

        expect(attachment).toEqual({ admin: true, adminBinding: expect.any(String) as string, connectionId: expect.any(String), subs: {} });
    });

    it("accepts a minted ephemeral token as an alternate credential when LUNORA_WS_BEARER gates the socket", async () => {
        expect.assertions(1);

        const minted = await mintWsAdminToken(ADMIN_TOKEN);
        const attachment = await upgradeAndCaptureAttachment(
            { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN, LUNORA_WS_BEARER: "user-bearer" },
            `https://shard.internal/?token=${encodeURIComponent(minted.token)}`,
        );

        expect(attachment).toEqual({ admin: true, adminBinding: expect.any(String) as string, connectionId: expect.any(String), subs: {} });
    });

    it("stamps admin:true for a ?token ticket when the header carries a session bearer", async () => {
        expect.assertions(1);

        const minted = await mintWsAdminToken(ADMIN_TOKEN);
        const attachment = await upgradeAndCaptureAttachment(
            { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN },
            `https://shard.internal/?token=${encodeURIComponent(minted.token)}`,
            { Authorization: "Bearer session-token" },
        );

        expect(attachment).toEqual({ admin: true, adminBinding: expect.any(String) as string, connectionId: expect.any(String), subs: {} });
    });

    it("stamps admin:false when the minted ephemeral token has expired", async () => {
        expect.assertions(1);

        const minted = await mintWsAdminToken(ADMIN_TOKEN, { now: Date.now() - 120_000, ttlMs: 60_000 });
        const attachment = await upgradeAndCaptureAttachment(
            { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN },
            `https://shard.internal/?token=${encodeURIComponent(minted.token)}`,
        );

        expect(attachment).toEqual({ admin: false, connectionId: expect.any(String), subs: {} });
    });

    it("stamps admin:false when the minted ephemeral token was tampered with", async () => {
        expect.assertions(1);

        const minted = await mintWsAdminToken(ADMIN_TOKEN);
        const [version, exp, signature] = minted.token.split(".") as [string, string, string];
        const flipped = signature.startsWith("A") ? `B${signature.slice(1)}` : `A${signature.slice(1)}`;
        const attachment = await upgradeAndCaptureAttachment(
            { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN },
            `https://shard.internal/?token=${encodeURIComponent(`${version}.${exp}.${flipped}`)}`,
        );

        expect(attachment).toEqual({ admin: false, connectionId: expect.any(String), subs: {} });
    });

    it("admits an expired ephemeral token as no credential when LUNORA_WS_BEARER gates the socket", async () => {
        expect.assertions(1);

        const minted = await mintWsAdminToken(ADMIN_TOKEN, { now: Date.now() - 120_000, ttlMs: 60_000 });

        // The lapsed ticket grants nothing, but the socket is still held open
        // unauthenticated until a connect frame presents the session token.
        const attachment = await upgradeAndCaptureAttachment(
            { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN, LUNORA_WS_BEARER: "user-bearer" },
            `https://shard.internal/?token=${encodeURIComponent(minted.token)}`,
        );

        expect(attachment).toEqual({ admin: false, authenticated: false, connectionId: expect.any(String), pendingSince: expect.any(Number), subs: {} });
    });

    it("refuses the raw master token in ?token= when it also equals LUNORA_WS_BEARER", async () => {
        expect.assertions(1);

        // Bearer set to the master token: the query-string copy must not pass the
        // bearer gate, or the master token rides the URL past the admin rule.
        const attachment = await upgradeAndCaptureAttachment(
            { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN, LUNORA_WS_BEARER: ADMIN_TOKEN },
            `https://shard.internal/?token=${ADMIN_TOKEN}`,
        );

        expect(attachment).toBeUndefined();
    });

    describe("ephemeral WS token enforcement (master token never admitted via ?token=)", () => {
        const ADMIN_ENV = { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN };

        it("refuses the raw master token in ?token=, admin or not", async () => {
            expect.assertions(1);

            const attachment = await upgradeAndCaptureAttachment(ADMIN_ENV, `https://shard.internal/?token=${ADMIN_TOKEN}`);

            expect(attachment).toBeUndefined();
        });

        it("still stamps admin:true for a minted ephemeral token in ?token=", async () => {
            expect.assertions(1);

            const minted = await mintWsAdminToken(ADMIN_TOKEN);
            const attachment = await upgradeAndCaptureAttachment(ADMIN_ENV, `https://shard.internal/?token=${encodeURIComponent(minted.token)}`);

            expect(attachment).toEqual({ admin: true, adminBinding: expect.any(String) as string, connectionId: expect.any(String), subs: {} });
        });

        it("still stamps admin:true for the master token in the Authorization HEADER (no URL leak)", async () => {
            expect.assertions(1);

            const attachment = await upgradeAndCaptureAttachment(ADMIN_ENV, "https://shard.internal/", {
                Authorization: `Bearer ${ADMIN_TOKEN}`,
            });

            expect(attachment).toEqual({ admin: true, adminBinding: expect.any(String) as string, connectionId: expect.any(String), subs: {} });
        });
    });
});

describe("shardDO named admin-token sockets", () => {
    const ENV = { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN };

    const upgradeAndCapture = async (headers: Record<string, string>, url = "https://shard.internal/"): Promise<SocketAttachment | undefined> => {
        let captured: SocketAttachment | undefined;
        const server = {
            serializeAttachment(value: unknown) {
                captured = value as SocketAttachment;
            },
        };
        const globalWithPair = globalThis as { WebSocketPair?: unknown };
        const original = globalWithPair.WebSocketPair;

        globalWithPair.WebSocketPair = function WebSocketPair() {
            return { 0: {}, 1: server } as unknown;
        };

        try {
            await new UpgradeShard(upgradeState(), ENV).fetch(new Request(url, { headers: new Headers({ Upgrade: "websocket", ...headers }) }));
        } catch (error) {
            if (!(error instanceof RangeError)) {
                throw error;
            }
        } finally {
            globalWithPair.WebSocketPair = original;
        }

        return captured;
    };

    it("stamps the token's name and the signal's expiry on a socket the worker vouched for", async () => {
        expect.assertions(1);

        const signal = await mintAdminSignal(ADMIN_TOKEN, "console", Date.now(), Number.POSITIVE_INFINITY, ["studio:live"], 90_000);
        const attachment = await upgradeAndCapture({ [ADMIN_SIGNAL_HEADER]: signal });

        expect(attachment).toMatchObject({
            admin: true,
            adminBinding: expect.any(String),
            adminToken: "console",
            adminUntil: expect.any(Number),
        });
    });

    it("does not admit a socket on its ticket alone", async () => {
        expect.assertions(1);

        const ticket = await mintNamedWsAdminToken(ADMIN_TOKEN, { createdAt: 1, name: "console", scopes: ["studio:live"] });
        // No signal: the ticket in the URL admits nothing at the shard, so a revoked token's ticket opens at most an ordinary socket.
        const attachment = await upgradeAndCapture({}, `https://shard.internal/?token=${encodeURIComponent(ticket.token)}`);

        expect(attachment?.admin).toBe(false);
    });

    it("refuses the upgrade of a signal it does not accept, rather than leaving an ordinary socket where the worker skipped the tenant gate", async () => {
        expect.assertions(3);

        const foreign = await mintAdminSignal("another-root", "console", Date.now(), Number.POSITIVE_INFINITY, ["studio:live"]);
        const lapsed = await mintAdminSignal(ADMIN_TOKEN, "console", Date.now() - 120_000, Number.POSITIVE_INFINITY, ["studio:live"]);
        const unscoped = await mintAdminSignal(ADMIN_TOKEN, "console", Date.now(), Number.POSITIVE_INFINITY, ["migrations"]);

        // Nothing is stamped: the gate answers 403 before the pair is built.
        await expect(upgradeAndCapture({ [ADMIN_SIGNAL_HEADER]: foreign })).resolves.toBeUndefined();
        await expect(upgradeAndCapture({ [ADMIN_SIGNAL_HEADER]: lapsed })).resolves.toBeUndefined();
        await expect(upgradeAndCapture({ [ADMIN_SIGNAL_HEADER]: unscoped })).resolves.toBeUndefined();
    });

    it("arms the alarm for the deadline, so an idle socket closes on time", async () => {
        expect.assertions(1);

        const armed: number[] = [];
        const state = upgradeState();

        (state.storage as { setAlarm?: (at: number | Date) => Promise<void> }).setAlarm = async (at) => {
            armed.push(typeof at === "number" ? at : at.getTime());
        };

        const signal = await mintAdminSignal(ADMIN_TOKEN, "console", Date.now(), Number.POSITIVE_INFINITY, ["studio:live"], 90_000);
        const grant = await verifyAdminSignalGrant(ADMIN_TOKEN, signal);
        const globalWithPair = globalThis as { WebSocketPair?: unknown };
        const original = globalWithPair.WebSocketPair;

        globalWithPair.WebSocketPair = function WebSocketPair() {
            return { 0: {}, 1: { serializeAttachment() {} } } as unknown;
        };

        try {
            await new UpgradeShard(state, ENV).fetch(
                new Request("https://shard.internal/", { headers: new Headers({ [ADMIN_SIGNAL_HEADER]: signal, Upgrade: "websocket" }) }),
            );
        } catch (error) {
            if (!(error instanceof RangeError)) {
                throw error;
            }
        } finally {
            globalWithPair.WebSocketPair = original;
        }

        expect(armed).toContain(grant?.expiresAtMs);
    });

    it("leaves a root socket without a token name or deadline", async () => {
        expect.assertions(2);

        const attachment = await upgradeAndCapture({ Authorization: `Bearer ${ADMIN_TOKEN}` });

        expect(attachment?.adminToken).toBeUndefined();
        expect(attachment?.adminUntil).toBeUndefined();
    });

    describe("on an open socket", () => {
        let database: ReturnType<typeof createSqliteExec>;
        let sockets: FakeWebSocket[];
        let state: ShardDOState;

        beforeEach(() => {
            database = createSqliteExec();
            database.raw(`CREATE TABLE "messages" ("__id__" TEXT PRIMARY KEY, "text" TEXT)`);
            sockets = [];
            state = {
                acceptWebSocket(ws) {
                    sockets.push(ws as unknown as FakeWebSocket);
                },
                getWebSockets() {
                    return sockets as unknown as WebSocket[];
                },
                id: { name: "shard-a" },
                storage: { sql: database.sql as unknown as ShardDOState["storage"]["sql"] },
            };
        });

        afterEach(() => {
            database.close();
        });

        const namedSocket = async (shard: AdminSubShard, until: number): Promise<FakeWebSocket> => {
            const ws = createFakeWebSocket();

            shard.registerSocket(ws, { admin: true, adminBinding: await adminSocketBinding(ADMIN_TOKEN), adminToken: "console", adminUntil: until, subs: {} });

            return ws;
        };

        const subscribe = (id: string, functionPath: string): SubscriptionEnvelope => {
            return { id, query: { args: {}, functionPath }, type: "subscribe" };
        };

        it("serves an admin read that is not root-only", async () => {
            expect.assertions(1);

            const shard = new AdminSubShard(state, ENV);
            const ws = await namedSocket(shard, Date.now() + 60_000);

            await shard.driveMessage(ws, subscribe("sub-1", ADMIN_FUNCTIONS.getMetrics));

            expect(JSON.parse(ws.sent[0]!)).toEqual({ id: "sub-1", type: "ack" });
        });

        it.each([
            ["a user query", { id: "s", query: { args: {}, functionPath: "messages:list" }, type: "subscribe" }],
            ["a table subscription", { id: "s", query: { args: {} }, type: "subscribe" }],
            ["a shape subscription", { id: "s", shape: { name: "roomMessages" }, type: "shape_subscribe" }],
            ["a stream", { id: "s", query: { args: {}, functionPath: ADMIN_FUNCTIONS.getMetrics }, type: "stream" }],
            ["a whisper", { id: "s", topic: "cursor:room", type: "whisper_subscribe" }],
            ["a root-only admin read", { id: "s", query: { args: {}, functionPath: ADMIN_FUNCTIONS.listAdminTokens }, type: "subscribe" }],
        ])("refuses %s, which the token's HTTP admin calls could not do", async (_label, envelope) => {
            expect.assertions(2);

            const shard = new AdminSubShard(state, ENV);
            const ws = await namedSocket(shard, Date.now() + 60_000);

            await shard.driveMessage(ws, envelope as SubscriptionEnvelope);

            expect(JSON.parse(ws.sent[0]!)).toMatchObject({ type: "error" });
            expect(ws.attachment?.subs).toStrictEqual({});
        });

        it("closes at the deadline instead of serving on, and refuses a new read", async () => {
            expect.assertions(2);

            const shard = new AdminSubShard(state, ENV);
            const closed: number[] = [];
            const ws = await namedSocket(shard, Date.now() - 1);

            (ws as unknown as { close: (code: number) => void }).close = (code) => closed.push(code);

            await shard.driveMessage(ws, subscribe("sub-1", ADMIN_FUNCTIONS.getMetrics));

            expect(dataEnvelopes(ws)).toHaveLength(0);
            expect(closed).toContain(4001);
        });

        it.each([
            ["on an ordinary shard", undefined],
            ["under delivery authorization", { deliveryAuthorization: () => Promise.resolve(undefined) }],
        ])("closes the socket that is due on the alarm and arms the next socket's deadline, %s", async (_label, options) => {
            expect.assertions(3);

            vi.useFakeTimers({ toFake: ["Date"] });
            vi.setSystemTime(1_000_000);

            try {
                const alarms: number[] = [];

                (state.storage as { setAlarm?: (at: number | Date) => Promise<void> }).setAlarm = async (at) => {
                    alarms.push(typeof at === "number" ? at : at.getTime());
                };

                const shard = new AdminSubShard(state, ENV, options);
                const closed: string[] = [];

                for (const [name, until] of [
                    ["first", 1_060_000],
                    ["second", 1_120_000],
                ] as const) {
                    // eslint-disable-next-line no-await-in-loop -- two sockets, opened in turn
                    const ws = await namedSocket(shard, until);

                    (ws as unknown as { close: () => void }).close = () => closed.push(name);
                }

                vi.setSystemTime(1_060_000);
                await shard.alarm();

                expect(closed).toStrictEqual(["first"]);
                expect(alarms).toStrictEqual([1_120_000]);

                vi.setSystemTime(1_120_000);
                await shard.alarm();

                // Nothing is left to close, so the shard goes idle.
                expect({ alarms: alarms.length, closed }).toStrictEqual({ alarms: 1, closed: ["first", "second"] });
            } finally {
                vi.useRealTimers();
            }
        });

        it("stops pushing at the deadline and closes on the next write flush, without a frame from the client", async () => {
            expect.assertions(4);

            vi.useFakeTimers({ toFake: ["Date"] });
            vi.setSystemTime(1_000_000);

            try {
                const shard = new AdminSubShard(state, ENV);
                const closed: number[] = [];
                const ws = await namedSocket(shard, 1_000_000 + 60_000);

                (ws as unknown as { close: (code: number) => void }).close = (code) => closed.push(code);

                await shard.driveMessage(ws, subscribe("sub-1", ADMIN_FUNCTIONS.getMetrics));

                expect(dataEnvelopes(ws)).toHaveLength(1);

                // Before the deadline a write still pushes.
                shard.changedTable = "documents";
                await shard.writeRpc();

                expect(dataEnvelopes(ws)).toHaveLength(2);

                // Past it, the flush drops the socket before it sends anything: a revoked token's socket learns nothing more.
                vi.setSystemTime(1_000_000 + 61_000);
                await shard.writeRpc();

                expect(dataEnvelopes(ws)).toHaveLength(2);
                expect(closed).toContain(4001);
            } finally {
                vi.useRealTimers();
            }
        });

        it("answers the connect handshake without running the app's connect hooks", async () => {
            expect.assertions(2);

            const shard = new AdminSubShard(state, ENV);
            const ws = await namedSocket(shard, Date.now() + 60_000);

            await shard.driveMessage(ws, { context: { room: "r1" }, id: "c1", type: "connect" });

            expect(JSON.parse(ws.sent[0]!)).toMatchObject({ type: "identity" });
            // `connected` is what makes close run `onDisconnect`, and `context` is what `onConnect` would have received.
            expect([ws.attachment?.connected, ws.attachment?.context]).toStrictEqual([undefined, undefined]);
        });

        it("does not hold a root socket to any deadline", async () => {
            expect.assertions(1);

            const shard = new AdminSubShard(state, ENV);
            const ws = createFakeWebSocket();

            shard.registerSocket(ws, { admin: true, adminBinding: await adminSocketBinding(ADMIN_TOKEN), subs: {} });
            await shard.driveMessage(ws, subscribe("sub-1", ADMIN_FUNCTIONS.getMetrics));

            expect(JSON.parse(ws.sent[0]!)).toEqual({ id: "sub-1", type: "ack" });
        });
    });
});
