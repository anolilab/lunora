import { serialize } from "node:v8";

import { LunoraError } from "@lunora/errors";
import type { IndexKeyEntry, KeyRange, MutationDelta, SocketAttachment, SubscriptionEnvelope, TransactionHeadroomTracker } from "@lunora/shard-engine";
import { ADMIN_WILDCARD, DELTA_PLACEHOLDER_TABLE, UNVOUCHABLE_DEP } from "@lunora/shard-engine";
import { encodeWire } from "@lunora/wire";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { encodeIdentityHeader, encodeUserIdHeader } from "../../../shared/identity-header";
import type { DispatchBookmark, QueryReadScope, ShardDOState, SubscriptionOutcome } from "../src/shard-do";
import { ROOT_DO_SIZE_WARN_BYTES, ROOT_SHARD_NAME, ShardDO, subscriptionListDeltas } from "../src/shard-do";

/**
 * The Workers runtime exposes `serializeAttachment` / `deserializeAttachment`
 * as **instance methods on the WebSocket** — not on the DO state. Our fake
 * mirrors that shape so the production code can be exercised without the
 * adapter shim the workerd integration tests used to need.
 */
interface FakeWebSocket {
    addEventListener?: never;
    attachment: SocketAttachment | undefined;
    close: (code?: number, reason?: string) => void;
    closed: boolean;
    deserializeAttachment: () => unknown;
    send: (data: string) => void;
    sent: string[];
    serializeAttachment: (value: unknown) => void;
}

/**
 * workerd's real `serializeAttachment` ceiling, measured rather than read off a
 * doc page — 16385 bytes throws, 8192 does not. Pinned against the live runtime
 * in `__tests__/workerd/shard-do.workerd.test.ts`.
 */
const ATTACHMENT_LIMIT_BYTES = 16_384;

const createFakeWebSocket = (): FakeWebSocket => {
    const ws: FakeWebSocket = {
        attachment: undefined,
        close() {
            this.closed = true;
        },
        closed: false,
        deserializeAttachment() {
            return this.attachment;
        },
        send(data: string) {
            this.sent.push(data);
        },
        sent: [],
        serializeAttachment(value: unknown) {
            // The runtime structured-clones the attachment and refuses anything
            // over its ceiling. Enforced here because the per-socket
            // subscription cap is only honest if the attachment it produces
            // actually fits — a fake that accepts any size lets the cap drift
            // above the budget with every test still green.
            if (serialize(value).byteLength > ATTACHMENT_LIMIT_BYTES) {
                throw new RangeError(`A WebSocket 'attachment' cannot be larger than ${String(ATTACHMENT_LIMIT_BYTES)} bytes.`);
            }

            this.attachment = value as SocketAttachment | undefined;
        },
    };

    return ws;
};

interface FakeStateOptions {
    databaseSize?: number;
    idName?: string;
}

const createFakeState = (options: FakeStateOptions = {}): ShardDOState & { sockets: FakeWebSocket[] } => {
    const sockets: FakeWebSocket[] = [];

    return {
        acceptWebSocket(ws) {
            sockets.push(ws as unknown as FakeWebSocket);
        },
        getWebSockets() {
            return sockets as unknown as WebSocket[];
        },
        id: { name: options.idName },
        sockets,
        storage: { sql: { databaseSize: options.databaseSize, exec: vi.fn<(query: string) => unknown>() } },
    };
};

class TestShard extends ShardDO {
    public rpcCalls: { args: Record<string, unknown>; functionPath: string }[] = [];

    public rpcResult: unknown = { ok: true };

    /** Bookmark observed by `handleRpc` on the most recent request. */
    public observedInboundBookmark: string | undefined;

    /** When set, `handleRpc` echoes this value through the dispatch's bookmark sink. */
    public bookmarkToEmit: string | undefined;

    /** UserId observed by `handleRpc` on the most recent request. */
    public observedUserId: string | undefined;

    /** Identity envelope observed by `handleRpc` on the most recent request. */
    public observedIdentity: Record<string, unknown> | undefined;

    public override async handleRpc(
        functionPath: string,
        args: Record<string, unknown>,
        _headroom?: TransactionHeadroomTracker,
        _scope?: QueryReadScope,
        bookmarks?: DispatchBookmark,
    ): Promise<unknown> {
        this.rpcCalls.push({ args, functionPath });
        this.observedInboundBookmark = this.getInboundBookmark();
        this.observedUserId = this.getCurrentUserId();
        this.observedIdentity = this.getCurrentIdentity();

        if (this.bookmarkToEmit !== undefined && bookmarks !== undefined) {
            // Through `Object.assign` rather than `bookmarks.value = …`: the sink
            // arrives as a parameter, and `no-param-reassign` forbids writing a
            // parameter's properties directly.
            Object.assign(bookmarks, { value: this.bookmarkToEmit });
        }

        return this.rpcResult;
    }

    public emit(delta: MutationDelta): void {
        this.broadcastDelta(delta);
    }

    public driveMessage(ws: FakeWebSocket, envelope: SubscriptionEnvelope): Promise<void> {
        return this.webSocketMessage(ws as unknown as WebSocket, JSON.stringify(envelope));
    }

    public registerSocket(ws: FakeWebSocket, attachment?: SocketAttachment): void {
        this.state.acceptWebSocket(ws as unknown as WebSocket);
        ws.serializeAttachment(attachment ?? { subs: {} });
    }
}

/**
 * Exercises the server-side re-execution path (`functionPath` subscriptions):
 * `executeSubscription` stands in for the codegen-generated override that
 * re-runs a query and reports which tables it read. Writes are simulated by
 * having `handleRpc` record a changed table, which `fetch` flushes.
 */
class ReexecShard extends ShardDO {
    /** The protected per-socket cap, surfaced so the suite asserts against the real number. */
    public static readonly cap = ShardDO.MAX_SUBSCRIPTIONS_PER_SOCKET;

    /** functionPath -> the outcome `executeSubscription` should return next. */
    public readonly outcomes = new Map<string, SubscriptionOutcome>();

    /** Number of times `executeSubscription` ran (initial push + refreshes). */
    public execCount = 0;

    /** userId visible inside the most recent `handleRpc` call. */
    public userIdDuringRpc: string | undefined;

    /** userId visible inside the most recent `executeSubscription` call. */
    public userIdDuringExec: string | undefined;

    /** args visible inside the most recent `executeSubscription` call. */
    public argsDuringExec: Record<string, unknown> | undefined;

    /** When set, `handleRpc` records this table as changed (simulates a write). */
    public changedTableOnRpc: string | undefined;

    /** When set alongside `changedTableOnRpc`, threaded through as the write's index position. */
    public changedIndexKeysOnRpc: ReadonlyArray<IndexKeyEntry> | undefined;

    /** functionPath -> the error `executeSubscription` throws, standing in for an auth refusal. */
    public readonly refusals = new Map<string, Error>();

    public emit(delta: MutationDelta): void {
        this.broadcastDelta(delta);
    }

    public override async handleRpc(): Promise<unknown> {
        this.userIdDuringRpc = this.getCurrentUserId();

        if (this.changedTableOnRpc !== undefined) {
            this.recordChangedTable(this.changedTableOnRpc, this.changedIndexKeysOnRpc);
        }

        return { ok: true };
    }

    public driveMessage(ws: FakeWebSocket, envelope: SubscriptionEnvelope): Promise<void> {
        return this.webSocketMessage(ws as unknown as WebSocket, JSON.stringify(envelope));
    }

    public registerSocket(ws: FakeWebSocket, attachment?: SocketAttachment): void {
        this.state.acceptWebSocket(ws as unknown as WebSocket);
        ws.serializeAttachment(attachment ?? { subs: {} });
    }

    public writeRpc(headers: Record<string, string> = {}): Promise<Response> {
        return this.fetch(
            new Request("https://shard.internal/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "cursors:updateCursor" }),
                headers: { "content-type": "application/json", ...headers },
                method: "POST",
            }),
        );
    }

    protected override executeSubscription(
        functionPath: string,
        args: Record<string, unknown>,
        identity?: { identity?: Record<string, unknown>; userId?: string },
    ): Promise<SubscriptionOutcome | null> {
        this.execCount += 1;
        this.argsDuringExec = args;
        // Identity is now threaded EXPLICITLY by the caller (mirrors the codegen
        // `buildCtx`, which reads `options.identity` for subscriptions instead of
        // the shared per-request field). The subscription bridge always passes an
        // anonymous identity, so a concurrent RPC's `currentRequestUserId` can
        // never leak in.
        this.userIdDuringExec = identity?.userId;

        const refusal = this.refusals.get(functionPath);

        if (refusal !== undefined) {
            return Promise.reject(refusal);
        }

        const outcome = this.outcomes.get(functionPath);

        // Clone the table set (and ranges, when the fixture supplies them) so
        // the production code can't mutate the fixture.
        return Promise.resolve(
            outcome
                ? { ranges: outcome.ranges === undefined ? undefined : new Map(outcome.ranges), result: outcome.result, tables: new Set(outcome.tables) }
                : null,
        );
    }
}

const SUBSCRIPTION_CAP = ReexecShard.cap;

describe("shardDO", () => {
    let state: ReturnType<typeof createFakeState>;
    let shard: TestShard;

    beforeEach(() => {
        state = createFakeState();
        shard = new TestShard(state, {});
    });

    it("dispatches RPC payloads via handleRpc and returns JSON", async () => {
        expect.assertions(3);

        const request = new Request("https://shard.internal/rpc", {
            body: JSON.stringify({ args: { limit: 10 }, functionPath: "messages:list" }),
            headers: { "content-type": "application/json" },
            method: "POST",
        });

        const response = await shard.fetch(request);

        expect(response.status).toBe(200);
        expect(shard.rpcCalls).toEqual([{ args: { limit: 10 }, functionPath: "messages:list" }]);
        await expect(response.json()).resolves.toEqual({ result: { ok: true } });
    });

    it("returns 400 on malformed JSON", async () => {
        expect.assertions(1);

        const request = new Request("https://shard.internal/rpc", {
            body: "{not json",
            headers: { "content-type": "application/json" },
            method: "POST",
        });

        const response = await shard.fetch(request);

        expect(response.status).toBe(400);
    });

    it("returns 500 with a redacted message when handleRpc throws", async () => {
        expect.assertions(4);

        shard.rpcResult = undefined;
        const failing = new TestShard(state, {});
        const sensitive = "table users column secret_token does not exist";

        failing.handleRpc = async () => {
            throw new Error(sensitive);
        };

        // The unhandled throw is logged server-side; the client must only see a
        // generic message. Silence + capture the diagnostic.
        const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

        const request = new Request("https://shard.internal/rpc", {
            body: JSON.stringify({ args: {}, functionPath: "fail" }),
            method: "POST",
        });

        const response = await failing.fetch(request);

        expect(response.status).toBe(500);

        const text = await response.text();

        // The raw thrown message must never reach the client.
        expect(text).not.toContain(sensitive);
        expect(JSON.parse(text)).toMatchObject({ error: { code: "RPC_FAILED", message: "internal error" } });
        // ...but it is logged server-side for diagnosis.
        expect(errorSpy).toHaveBeenCalledWith("[@lunora/do] internal error:", expect.anything());

        errorSpy.mockRestore();
    });

    it("hands the real error to a worker that asks for it, and to no one else", async () => {
        expect.assertions(3);

        const failing = new TestShard(state, {});

        failing.handleRpc = async () => {
            throw new TypeError("db down");
        };

        const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
        const rpc = (headers: Record<string, string>) =>
            failing.fetch(new Request("https://shard.internal/rpc", { body: JSON.stringify({ args: {}, functionPath: "fail" }), headers, method: "POST" }));

        const unasked = await rpc({});

        expect(unasked.headers.get("x-lunora-error-detail")).toBeNull();

        const asked = await rpc({ "x-lunora-want-error-detail": "1" });
        const detail = JSON.parse(decodeURIComponent(asked.headers.get("x-lunora-error-detail")!)) as Record<string, string>;

        expect(detail).toMatchObject({ message: "db down", name: "TypeError" });
        expect(detail.stack).toContain("TypeError: db down");

        errorSpy.mockRestore();
    });

    it("subscribe updates attachment registry and acks", async () => {
        expect.assertions(2);

        const ws = createFakeWebSocket();

        shard.registerSocket(ws);

        await shard.driveMessage(ws, { id: "sub-1", query: { table: "messages" }, type: "subscribe" });

        expect(ws.attachment).toEqual({ subs: { "sub-1": { table: "messages" } } });
        expect(ws.sent.at(-1)).toBe(JSON.stringify({ id: "sub-1", type: "ack" }));
    });

    it("unsubscribe clears registered subscription", async () => {
        expect.assertions(1);

        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { subs: { "sub-1": { table: "messages" } } });

        await shard.driveMessage(ws, { id: "sub-1", type: "unsubscribe" });

        expect(ws.attachment).toEqual({ subs: {} });
    });

    it("unsubscribe rolls back when serializeAttachment throws and does not propagate the error", async () => {
        expect.assertions(2);

        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { subs: { "sub-1": { table: "messages" } } });

        // Make serializeAttachment throw on the next call (simulates the
        // per-socket JSON size limit being exceeded on the shrunken payload).
        const original = ws.serializeAttachment.bind(ws);
        let callCount = 0;

        ws.serializeAttachment = (value: unknown) => {
            callCount += 1;

            if (callCount === 1) {
                throw new Error("serialize failed");
            }

            original(value);
        };

        // Must not throw.
        await shard.driveMessage(ws, { id: "sub-1", type: "unsubscribe" });

        // Subscription must still be present after the rollback.
        expect(ws.attachment).toEqual({ subs: { "sub-1": { table: "messages" } } });
        expect(callCount).toBe(1);
    });

    it("broadcastDelta sends to matching subscribers only", () => {
        expect.assertions(4);

        const matching = createFakeWebSocket();
        const other = createFakeWebSocket();
        const unrelated = createFakeWebSocket();

        shard.registerSocket(matching, { subs: { a: { table: "messages" } } });
        shard.registerSocket(other, { subs: { b: { table: "messages" } } });
        shard.registerSocket(unrelated, { subs: { c: { table: "documents" } } });

        shard.emit({ key: "m1", op: "insert", row: { id: "m1" }, table: "messages" });

        expect(matching.sent).toHaveLength(1);
        expect(other.sent).toHaveLength(1);
        expect(unrelated.sent).toHaveLength(0);
        expect(JSON.parse(matching.sent[0]!)).toMatchObject({ delta: { op: "insert", table: "messages" }, id: "a", type: "delta" });
    });

    it("broadcastDelta still reaches a table-only subscription on a shard that re-executes", () => {
        expect.assertions(2);

        const reexec = new ReexecShard(state, {});
        const ws = createFakeWebSocket();

        reexec.registerSocket(ws, { subs: { t: { table: "messages" } } });
        reexec.emit({
            key: "m1",
            op: "insert",
            row: { _id: "m1" },
            table: "messages",
        });

        expect(ws.sent).toHaveLength(1);
        expect(JSON.parse(ws.sent[0]!)).toMatchObject({ delta: { table: "messages" }, id: "t", type: "delta" });
    });

    describe("broadcastDelta on a shard that overrides executeSubscription", () => {
        const stray: MutationDelta = { key: "m1", op: "insert", row: { _id: "m1" }, table: "messages:list" };
        const subscribe = { id: "s", query: { args: {}, functionPath: "messages:list", table: "messages:list" }, type: "subscribe" } as const;
        const deltaFrames = (ws: FakeWebSocket): unknown[] =>
            ws.sent.map((frame) => JSON.parse(frame) as { type: string }).filter((frame) => frame.type === "delta");

        it("reaches a subscription whose seed resolved to null", async () => {
            expect.assertions(1);

            const reexec = new ReexecShard(state, {});
            const ws = createFakeWebSocket();

            reexec.registerSocket(ws);
            await reexec.driveMessage(ws, subscribe);
            reexec.emit(stray);

            expect(deltaFrames(ws)).toStrictEqual([{ delta: stray, id: "s", type: "delta" }]);
        });

        it("still reaches a null-seeded subscription after the shard wakes from hibernation", async () => {
            expect.assertions(1);

            const ws = createFakeWebSocket();
            const before = new ReexecShard(state, {});

            before.registerSocket(ws);
            await before.driveMessage(ws, subscribe);

            // A fresh instance over the same state keeps only what the attachment persisted.
            new ReexecShard(state, {}).emit(stray);

            expect(deltaFrames(ws)).toHaveLength(1);
        });

        it("does not reach a subscription whose seed was refused", async () => {
            expect.assertions(2);

            const reexec = new ReexecShard(state, {});
            const ws = createFakeWebSocket();

            reexec.refusals.set("messages:list", new LunoraError("UNAUTHORIZED", "sign in"));
            reexec.registerSocket(ws);
            await reexec.driveMessage(ws, subscribe);

            const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

            reexec.emit(stray);
            warn.mockRestore();

            expect(deltaFrames(ws)).toStrictEqual([]);
            expect(ws.sent.map((frame) => (JSON.parse(frame) as { type: string }).type)).toContain("error");
        });

        it("does not reach a function-path subscription that has not been seeded", () => {
            expect.assertions(1);

            const reexec = new ReexecShard(state, {});
            const ws = createFakeWebSocket();

            reexec.registerSocket(ws, { subs: { s: { args: {}, functionPath: "messages:list", table: "messages:list" } } });

            const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

            reexec.emit(stray);
            warn.mockRestore();

            expect(deltaFrames(ws)).toStrictEqual([]);
        });

        it("stops reaching a null-seeded subscription for good once a re-run returns a result", async () => {
            expect.assertions(1);

            const ws = createFakeWebSocket();
            const before = new ReexecShard(state, {});

            before.registerSocket(ws);
            await before.driveMessage(ws, subscribe);
            before.outcomes.set("messages:list", { result: [], tables: new Set(["messages"]) });
            before.changedTableOnRpc = "messages";
            await before.writeRpc();

            const start = ws.sent.length;
            const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

            // After a wake the diff baseline is gone; only the persisted attachment says the subscription switched.
            new ReexecShard(state, {}).emit(stray);
            warn.mockRestore();

            expect(ws.sent.slice(start)).toStrictEqual([]);
        });

        it("stops reaching a subscription once a resubscribe seeds it with a result", async () => {
            expect.assertions(1);

            const reexec = new ReexecShard(state, {});
            const ws = createFakeWebSocket();

            reexec.registerSocket(ws);
            await reexec.driveMessage(ws, subscribe);
            reexec.outcomes.set("messages:list", { result: [], tables: new Set(["messages"]) });
            await reexec.driveMessage(ws, subscribe);

            const start = ws.sent.length;
            const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

            reexec.emit(stray);
            warn.mockRestore();

            expect(ws.sent.slice(start)).toStrictEqual([]);
        });
    });

    it("broadcastDelta does not deliver to a socket whose credential expired", () => {
        expect.assertions(2);

        const live = createFakeWebSocket();
        const lapsed = createFakeWebSocket();

        shard.registerSocket(live, { subs: { a: { table: "messages" } } });
        shard.registerSocket(lapsed, { expiresAt: 1000, subs: { b: { table: "messages" } } });

        shard.emit({ key: "m1", op: "insert", row: { id: "m1" }, table: "messages" });

        expect(live.sent).toHaveLength(1);
        // The expired socket gets the TOKEN_EXPIRED drop, never the row.
        expect(lapsed.sent.map((raw) => (JSON.parse(raw) as { code?: string; type: string }).code)).toStrictEqual(["TOKEN_EXPIRED"]);
    });

    it("broadcastDelta visits own subscriptions only, never inherited ones", () => {
        expect.assertions(2);

        // Pins the iteration choice. The per-socket loop walks `Object.keys`,
        // which is own-only — the same set `Object.entries` gave before it. A
        // bare `for...in` measures marginally faster and would pass every other
        // test in this file, but it also walks the prototype chain, so a polluted
        // `Object.prototype` would turn into phantom subscriptions delivered to
        // every socket. Cheap to state, invisible otherwise.
        const socket = createFakeWebSocket();
        const subs = Object.create({ inherited: { table: "messages" } }) as Record<string, { table: string }>;

        subs["own"] = { table: "messages" };

        shard.registerSocket(socket, { subs });
        shard.emit({ key: "m1", op: "insert", row: { id: "m1" }, table: "messages" });

        expect(socket.sent).toHaveLength(1);
        expect(JSON.parse(socket.sent[0]!)).toMatchObject({ id: "own" });
    });

    it("broadcastDelta wire-encodes the row, so a bigint column does not throw", () => {
        expect.assertions(2);

        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { subs: { a: { table: "messages" } } });

        // A raw `JSON.stringify` throws on a bare `bigint` — this must not throw,
        // and the delivered frame must carry the `encodeWire`-tagged form (the
        // same shape `pushSubscriptionData` sends) rather than dropping/mangling it.
        expect(() => {
            shard.emit({ key: "m1", op: "insert", row: { count: 9_007_199_254_740_993n, id: "m1" }, table: "messages" });
        }).not.toThrow();

        expect(JSON.parse(ws.sent[0]!)).toMatchObject({
            delta: { op: "insert", row: { count: encodeWire(9_007_199_254_740_993n), id: "m1" }, table: "messages" },
            id: "a",
            type: "delta",
        });
    });

    it("broadcastDelta filters by query.args — same key matches, different value skips", () => {
        expect.assertions(3);

        const channelA = createFakeWebSocket();
        const channelB = createFakeWebSocket();
        const noFilter = createFakeWebSocket();

        shard.registerSocket(channelA, { subs: { "ch-a": { args: { channelId: "A" }, table: "messages" } } });
        shard.registerSocket(channelB, { subs: { "ch-b": { args: { channelId: "B" }, table: "messages" } } });
        shard.registerSocket(noFilter, { subs: { all: { table: "messages" } } });

        shard.emit({ key: "m1", op: "insert", row: { channelId: "A", id: "m1", text: "hi" }, table: "messages" });

        expect(channelA.sent).toHaveLength(1);
        expect(channelB.sent).toHaveLength(0);
        expect(noFilter.sent).toHaveLength(1);
    });

    it("broadcastDelta delivers to every subscriber when delta.row is missing (delete fallback)", () => {
        expect.assertions(2);

        const channelA = createFakeWebSocket();
        const channelB = createFakeWebSocket();

        shard.registerSocket(channelA, { subs: { "ch-a": { args: { channelId: "A" }, table: "messages" } } });
        shard.registerSocket(channelB, { subs: { "ch-b": { args: { channelId: "B" }, table: "messages" } } });

        shard.emit({ key: "m1", op: "delete", table: "messages" });

        expect(channelA.sent).toHaveLength(1);
        expect(channelB.sent).toHaveLength(1);
    });

    it("broadcastDelta skips when query.args requires a key absent from the row", () => {
        expect.assertions(1);

        const wsA = createFakeWebSocket();

        shard.registerSocket(wsA, { subs: { "ch-a": { args: { channelId: "A" }, table: "messages" } } });

        // `channelId` is missing from the row entirely — strict equality
        // against `undefined` rejects.
        shard.emit({ key: "m1", op: "insert", row: { id: "m1", text: "hi" }, table: "messages" });

        expect(wsA.sent).toHaveLength(0);
    });

    it("matchesSubscription is overridable — subclass can implement custom predicates", () => {
        expect.assertions(2);

        class PrefixShard extends TestShard {
            // Match only when `row.text` starts with `args.prefix`.
            // eslint-disable-next-line class-methods-use-this -- pure predicate override; the test only checks routing
            protected override matchesSubscription(
                query: { args?: Record<string, unknown>; table: string },
                delta: { row?: Record<string, unknown>; table: string },
            ): boolean {
                if (query.table !== delta.table) {
                    return false;
                }

                const prefix = query.args?.["prefix"];
                const text = delta.row?.["text"];

                if (typeof prefix !== "string" || typeof text !== "string") {
                    return false;
                }

                return text.startsWith(prefix);
            }
        }

        const custom = new PrefixShard(state, {});
        const ws = createFakeWebSocket();

        custom.registerSocket(ws, { subs: { p: { args: { prefix: "hi" }, table: "messages" } } });

        custom.emit({ key: "m1", op: "insert", row: { id: "m1", text: "hi there" }, table: "messages" });
        custom.emit({ key: "m2", op: "insert", row: { id: "m2", text: "bye" }, table: "messages" });

        expect(ws.sent).toHaveLength(1);
        expect(JSON.parse(ws.sent[0]!)).toMatchObject({ id: "p", type: "delta" });
    });

    it("exposes inbound x-d1-bookmark to handleRpc via getInboundBookmark()", async () => {
        expect.assertions(1);

        const request = new Request("https://shard.internal/rpc", {
            body: JSON.stringify({ args: { id: "u1" }, functionPath: "users:get" }),
            headers: { "content-type": "application/json", "x-d1-bookmark": "bm-123" },
            method: "POST",
        });

        await shard.fetch(request);

        expect(shard.observedInboundBookmark).toBe("bm-123");
    });

    it("echoes the dispatch bookmark sink on the response x-d1-bookmark header", async () => {
        expect.assertions(1);

        shard.bookmarkToEmit = "bm-after-write";
        const request = new Request("https://shard.internal/rpc", {
            body: JSON.stringify({ args: {}, functionPath: "users:create" }),
            headers: { "content-type": "application/json" },
            method: "POST",
        });

        const response = await shard.fetch(request);

        expect(response.headers.get("x-d1-bookmark")).toBe("bm-after-write");
    });

    it("omits x-d1-bookmark when the handler writes no bookmark", async () => {
        expect.assertions(1);

        const request = new Request("https://shard.internal/rpc", {
            body: JSON.stringify({ args: {}, functionPath: "users:read" }),
            headers: { "content-type": "application/json" },
            method: "POST",
        });

        const response = await shard.fetch(request);

        expect(response.headers.get("x-d1-bookmark")).toBeNull();
    });

    it("does not leak inbound bookmark from a previous request to the next", async () => {
        expect.assertions(2);

        // First request: bookmark present, handler observes it.
        await shard.fetch(
            new Request("https://shard.internal/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "users:read" }),
                headers: { "content-type": "application/json", "x-d1-bookmark": "bm-1" },
                method: "POST",
            }),
        );

        expect(shard.observedInboundBookmark).toBe("bm-1");

        // Second request: no bookmark on the wire — handler must see undefined,
        // not the stale value left by the first call.
        shard.observedInboundBookmark = "polluted";
        await shard.fetch(
            new Request("https://shard.internal/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "users:read" }),
                headers: { "content-type": "application/json" },
                method: "POST",
            }),
        );

        expect(shard.observedInboundBookmark).toBeUndefined();
    });

    it("clears outbound bookmark between requests so a stale value never re-emits", async () => {
        expect.assertions(2);

        shard.bookmarkToEmit = "bm-once";
        const first = await shard.fetch(
            new Request("https://shard.internal/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "users:create" }),
                headers: { "content-type": "application/json" },
                method: "POST",
            }),
        );

        expect(first.headers.get("x-d1-bookmark")).toBe("bm-once");

        // Second handler invocation does not set a bookmark — the response
        // must not carry the previous request's value.
        shard.bookmarkToEmit = undefined;
        const second = await shard.fetch(
            new Request("https://shard.internal/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "users:read" }),
                headers: { "content-type": "application/json" },
                method: "POST",
            }),
        );

        expect(second.headers.get("x-d1-bookmark")).toBeNull();
    });

    it("webSocketClose clears attachment without re-closing the socket", async () => {
        expect.assertions(2);

        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { subs: { x: { table: "messages" } } });

        await shard.webSocketClose(ws as unknown as WebSocket, 1000, "bye", true);

        expect(ws.attachment).toBeUndefined();
        // The runtime owns lifecycle here; calling ws.close() again would
        // throw "WebSocket has been closed" in the Workers runtime.
        expect(ws.closed).toBe(false);
    });
});

describe("shardDO __root__ 1 GB warning", () => {
    beforeEach(() => {
        // The "warned once" flag is process-global; reset between tests so
        // each case can observe the very first emission.
        ShardDO.resetRootSizeWarning();
    });

    // The fake state has no metrics tables, so the best-effort metric write also warns; only the root-size warning is under test here.
    const rootWarnings = (warn: { mock: { calls: unknown[][] } }): unknown[][] => warn.mock.calls.filter((call) => String(call[0]).includes("__root__"));

    const driveRpc = async (shard: TestShard): Promise<void> => {
        await shard.fetch(
            new Request("https://shard.internal/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "noop" }),
                headers: { "content-type": "application/json" },
                method: "POST",
            }),
        );
    };

    it("logs once when the __root__ DO crosses 1 GiB and stays quiet on subsequent writes", async () => {
        expect.assertions(3);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const state = createFakeState({ databaseSize: ROOT_DO_SIZE_WARN_BYTES, idName: ROOT_SHARD_NAME });
        const shard = new TestShard(state, {});

        await driveRpc(shard);
        await driveRpc(shard);
        await driveRpc(shard);

        expect(rootWarnings(warn)).toHaveLength(1);
        expect(rootWarnings(warn)[0]?.[0]).toContain("__root__");
        expect(rootWarnings(warn)[0]?.[0]).toContain("/concepts/sharding");

        warn.mockRestore();
    });

    it("stays quiet on non-root DOs even at the same size", async () => {
        expect.assertions(1);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const state = createFakeState({ databaseSize: ROOT_DO_SIZE_WARN_BYTES * 2, idName: "tenant-42" });
        const shard = new TestShard(state, {});

        await driveRpc(shard);

        expect(rootWarnings(warn)).toHaveLength(0);

        warn.mockRestore();
    });

    it("stays quiet on a __root__ DO below the threshold", async () => {
        expect.assertions(1);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const state = createFakeState({ databaseSize: ROOT_DO_SIZE_WARN_BYTES - 1, idName: ROOT_SHARD_NAME });
        const shard = new TestShard(state, {});

        await driveRpc(shard);

        expect(rootWarnings(warn)).toHaveLength(0);

        warn.mockRestore();
    });
});

describe("shardDO identity capture", () => {
    let state: ReturnType<typeof createFakeState>;
    let shard: TestShard;

    beforeEach(() => {
        state = createFakeState();
        shard = new TestShard(state, {});
    });

    it("exposes x-lunora-userid to handlers via getCurrentUserId()", async () => {
        expect.assertions(1);

        await shard.fetch(
            new Request("https://shard.internal/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "messages:list" }),
                headers: { "content-type": "application/json", "x-lunora-userid": "user_42" },
                method: "POST",
            }),
        );

        expect(shard.observedUserId).toBe("user_42");
    });

    it("decodes a base64url-encoded x-lunora-userid (non-Latin-1) back to the original id via getCurrentUserId()", async () => {
        expect.assertions(1);

        const userId = "田中太郎";

        await shard.fetch(
            new Request("https://shard.internal/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "messages:list" }),
                headers: { "content-type": "application/json", "x-lunora-userid": encodeUserIdHeader(userId) },
                method: "POST",
            }),
        );

        expect(shard.observedUserId).toBe(userId);
    });

    it("parses x-lunora-identity JSON envelope into a plain object", async () => {
        expect.assertions(1);

        await shard.fetch(
            new Request("https://shard.internal/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "messages:list" }),
                headers: {
                    "content-type": "application/json",
                    "x-lunora-identity": JSON.stringify({ email: "user@example.com", roles: ["admin"] }),
                    "x-lunora-userid": "user_42",
                },
                method: "POST",
            }),
        );

        expect(shard.observedIdentity).toEqual({ email: "user@example.com", roles: ["admin"] });
    });

    it("collapses malformed x-lunora-identity to undefined rather than throwing", async () => {
        expect.assertions(2);

        const response = await shard.fetch(
            new Request("https://shard.internal/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "messages:list" }),
                headers: { "content-type": "application/json", "x-lunora-identity": "{not json" },
                method: "POST",
            }),
        );

        expect(response.status).toBe(200);
        expect(shard.observedIdentity).toBeUndefined();
    });

    it("parses a base64url-encoded x-lunora-identity to the SAME object the legacy raw-JSON header produces (rollout order-independence)", async () => {
        expect.assertions(2);

        // Latin-1-only claims deliberately: a raw (unencoded) legacy header can
        // only ever carry Latin-1-safe content in the first place — that's the
        // bug this plan fixes — so the equivalence is only meaningful for content
        // both forms can actually transport.
        const claims = { email: "user@example.com", roles: ["admin"] };

        const legacyResponse = shard.fetch(
            new Request("https://shard.internal/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "messages:list" }),
                headers: {
                    "content-type": "application/json",
                    "x-lunora-identity": JSON.stringify(claims),
                    "x-lunora-userid": "user_42",
                },
                method: "POST",
            }),
        );

        await legacyResponse;

        const legacyObserved = shard.observedIdentity;

        const encodedResponse = await shard.fetch(
            new Request("https://shard.internal/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "messages:list" }),
                headers: {
                    "content-type": "application/json",
                    "x-lunora-identity": encodeIdentityHeader(claims),
                    "x-lunora-userid": encodeUserIdHeader("user_42"),
                },
                method: "POST",
            }),
        );

        expect(encodedResponse.status).toBe(200);
        expect(shard.observedIdentity).toEqual(legacyObserved);
    });

    it("clears identity headers between requests so they don't leak across clients", async () => {
        expect.assertions(2);

        await shard.fetch(
            new Request("https://shard.internal/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "messages:list" }),
                headers: { "content-type": "application/json", "x-lunora-userid": "user_42" },
                method: "POST",
            }),
        );

        expect(shard.observedUserId).toBe("user_42");

        shard.observedUserId = "polluted";
        await shard.fetch(
            new Request("https://shard.internal/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "messages:list" }),
                headers: { "content-type": "application/json" },
                method: "POST",
            }),
        );

        expect(shard.observedUserId).toBeUndefined();
    });
});

describe("shardDO upgrade gating", () => {
    /**
     * The Node-based test environment doesn't define `WebSocketPair`. A
     * successful gate-passing run reaches the `new WebSocketPair()` line and
     * throws; failure to pass the gate returns a 403 response. So the
     * predicate "gate passed" maps to "rejected with the WebSocketPair
     * error" — which is exactly what `expectPassedGate` asserts.
     */
    const expectPassedGate = async (shard: TestShard, request: Request): Promise<void> => {
        await expect(shard.fetch(request)).rejects.toThrow(/WebSocketPair/u);
    };

    const upgradeRequest = (url: string, init?: RequestInit): Request => {
        const headers = new Headers(init?.headers);

        headers.set("Upgrade", "websocket");

        return new Request(url, { ...init, headers });
    };

    it("allows upgrade when no origin allowlist and no bearer are configured", async () => {
        expect.hasAssertions();

        const shard = new TestShard(createFakeState(), {});

        await expectPassedGate(shard, upgradeRequest("https://shard.internal/"));
    });

    it("rejects upgrade with 403 when origin missing and allowlist configured", async () => {
        expect.assertions(1);

        const shard = new TestShard(createFakeState(), { LUNORA_ALLOWED_ORIGINS: "https://app.example" });
        const response = await shard.fetch(upgradeRequest("https://shard.internal/"));

        expect(response.status).toBe(403);
    });

    it("rejects upgrade with 403 when origin not in allowlist", async () => {
        expect.assertions(1);

        const shard = new TestShard(createFakeState(), { LUNORA_ALLOWED_ORIGINS: "https://app.example" });
        const response = await shard.fetch(upgradeRequest("https://shard.internal/", { headers: { Origin: "https://evil.example" } }));

        expect(response.status).toBe(403);
    });

    it("passes the gate for any origin when the allowlist is a wildcard", async () => {
        expect.hasAssertions();

        // `@lunora/runtime`'s CORS layer documents `*` as "permits any origin"
        // and honours it. Reading the same variable more strictly here meant a
        // project configured that way had every WebSocket upgrade rejected with
        // a bare 403 — a browser sends its real `Origin`, never `*`, so the
        // exact-match list never matched. Live queries, subscriptions and
        // presence all died with nothing naming the cause.
        const shard = new TestShard(createFakeState(), { LUNORA_ALLOWED_ORIGINS: "*" });

        await expectPassedGate(shard, upgradeRequest("https://shard.internal/", { headers: { Origin: "https://anything.example" } }));
    });

    it("still requires an origin header when the allowlist is a wildcard", async () => {
        expect.assertions(1);

        const shard = new TestShard(createFakeState(), { LUNORA_ALLOWED_ORIGINS: "*" });
        const response = await shard.fetch(upgradeRequest("https://shard.internal/"));

        expect(response.status).toBe(403);
    });

    it("names the refusing gate in the x-lunora-ws-refusal header", async () => {
        expect.assertions(3);

        const originShard = new TestShard(createFakeState(), { LUNORA_ALLOWED_ORIGINS: "https://app.example" });
        const urlTokenShard = new TestShard(createFakeState(), { LUNORA_WS_BEARER: "s3cret" });
        const originRefused = await originShard.fetch(upgradeRequest("https://shard.internal/", { headers: { Origin: "https://evil.example" } }));
        const urlTokenRefused = await urlTokenShard.fetch(upgradeRequest("https://shard.internal/?token=s3cret"));

        expect(originRefused.headers.get("x-lunora-ws-refusal")).toBe("WS_ORIGIN_REFUSED");
        expect(urlTokenRefused.headers.get("x-lunora-ws-refusal")).toBe("WS_TOKEN_IN_URL");
        // The reason never echoes the supplied credential.
        expect(JSON.stringify([...urlTokenRefused.headers])).not.toContain("s3cret");
    });

    it("passes the gate when origin matches the allowlist", async () => {
        expect.hasAssertions();

        const shard = new TestShard(createFakeState(), { LUNORA_ALLOWED_ORIGINS: "https://app.example,https://staging.example" });

        await expectPassedGate(shard, upgradeRequest("https://shard.internal/", { headers: { Origin: "https://staging.example" } }));
    });

    it("accepts an upgrade with no bearer as unauthenticated, to be decided by connect.token", async () => {
        expect.hasAssertions();

        const shard = new TestShard(createFakeState(), { LUNORA_WS_BEARER: "s3cret" });

        await expectPassedGate(shard, upgradeRequest("https://shard.internal/"));
    });

    it("accepts an upgrade with a wrong bearer as unauthenticated, to be decided by connect.token", async () => {
        expect.hasAssertions();

        const shard = new TestShard(createFakeState(), { LUNORA_WS_BEARER: "s3cret" });

        await expectPassedGate(shard, upgradeRequest("https://shard.internal/", { headers: { Authorization: "Bearer wrong" } }));
    });

    it("accepts bearer via Authorization header", async () => {
        expect.hasAssertions();

        const shard = new TestShard(createFakeState(), { LUNORA_WS_BEARER: "s3cret" });

        await expectPassedGate(shard, upgradeRequest("https://shard.internal/", { headers: { Authorization: "Bearer s3cret" } }));
    });

    it("refuses the bearer in ?token= with 403, so the session credential never rides the URL", async () => {
        expect.assertions(1);

        const shard = new TestShard(createFakeState(), { LUNORA_WS_BEARER: "s3cret" });
        const response = await shard.fetch(upgradeRequest("https://shard.internal/?token=s3cret"));

        expect(response.status).toBe(403);
    });
});

describe("shardDO subscription re-execution", () => {
    let state: ReturnType<typeof createFakeState>;

    beforeEach(() => {
        state = createFakeState();
    });

    /** Holds `cursors:listCursors`'s load open until the test calls `finishLoad`; every other function is warm. */
    class SlowLoadShard extends ReexecShard {
        public finishLoad: (() => void) | undefined;

        protected override prepareFunction(functionPath: string): Promise<void> | undefined {
            return functionPath === "cursors:listCursors"
                ? new Promise<void>((resolve) => {
                      this.finishLoad = resolve;
                  })
                : undefined;
        }
    }

    const subscribe = async (shard: ReexecShard, ws: FakeWebSocket): Promise<void> => {
        await shard.driveMessage(ws, {
            id: "sub-1",
            query: { args: { roomId: "lobby" }, functionPath: "cursors:listCursors", table: "cursors" },
            type: "subscribe",
        });
    };

    it("pushes the initial full result on subscribe, then the refreshed result on a write to a read table", async () => {
        expect.assertions(3);

        const shard = new ReexecShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("cursors:listCursors", { result: [{ sessionId: "a", x: 0, y: 0 }], tables: new Set(["cursors"]) });

        await subscribe(shard, ws);

        expect(JSON.parse(ws.sent[0]!)).toEqual({ id: "sub-1", type: "ack" });
        expect(JSON.parse(ws.sent[1]!)).toEqual({ data: [{ sessionId: "a", x: 0, y: 0 }], id: "sub-1", type: "data" });

        // A write moves the cursor: the next re-execution returns the new view.
        shard.outcomes.set("cursors:listCursors", { result: [{ sessionId: "a", x: 50, y: 80 }], tables: new Set(["cursors"]) });
        shard.changedTableOnRpc = "cursors";

        await shard.writeRpc();

        expect(JSON.parse(ws.sent.at(-1)!)).toEqual({ data: [{ sessionId: "a", x: 50, y: 80 }], id: "sub-1", type: "data" });
    });

    it("refuses to subscribe a paid (.x402) query instead of seeding it free", async () => {
        expect.assertions(4);

        // Stands in for the codegen override that consults `LUNORA_FUNCTIONS[path].x402`.
        class PaidShard extends ReexecShard {
            // eslint-disable-next-line class-methods-use-this -- override hook; the registry lookup needs no instance state
            protected override isPaidFunction(functionPath: string): boolean {
                return functionPath === "cursors:listCursors";
            }
        }

        const shard = new PaidShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("cursors:listCursors", { result: [{ sessionId: "a", x: 0, y: 0 }], tables: new Set(["cursors"]) });

        await subscribe(shard, ws);

        // The paywall lives at the origin worker, which a WebSocket never
        // crosses: the shard must answer with the batch gate's refusal, seed
        // nothing, and register nothing — so no later poke can leak it either.
        expect(JSON.parse(ws.sent[0]!)).toEqual({
            code: "BAD_REQUEST",
            error: {
                code: "BAD_REQUEST",
                docsUrl: "https://lunora.sh/docs/errors#bad_request",
                message: 'paid (`.x402`) function "cursors:listCursors" cannot be subscribed; call it individually over /_lunora/rpc',
            },
            id: "sub-1",
            type: "error",
        });
        expect(ws.sent).toHaveLength(1);
        expect(shard.execCount).toBe(0);
        expect(ws.attachment).toEqual({ subs: {} });
    });

    it("drops a subscription registered before the paywall on the next refresh", async () => {
        expect.assertions(4);

        // A socket that subscribed while the query was free, then the query was
        // paywalled by a later deploy. The registration gate in `subscribe` has
        // already run; only the refresh sweep can still see this one.
        class LatePaywallShard extends ReexecShard {
            public paywalled = false;

            protected override isPaidFunction(functionPath: string): boolean {
                return this.paywalled && functionPath === "cursors:listCursors";
            }
        }

        const shard = new LatePaywallShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("cursors:listCursors", { result: [{ sessionId: "a", x: 0, y: 0 }], tables: new Set(["cursors"]) });
        await subscribe(shard, ws);

        expect(Object.keys(ws.attachment?.subs ?? {})).toEqual(["sub-1"]);

        shard.paywalled = true;
        shard.changedTableOnRpc = "cursors";

        const execBefore = shard.execCount;

        await shard.writeRpc();

        // Never re-run, so no paid result is pushed...
        expect(shard.execCount).toBe(execBefore);
        // ...the client is told why...
        expect(JSON.parse(ws.sent.at(-1)!)).toEqual({
            code: "BAD_REQUEST",
            error: {
                code: "BAD_REQUEST",
                docsUrl: "https://lunora.sh/docs/errors#bad_request",
                message: 'paid (`.x402`) function "cursors:listCursors" cannot be subscribed; call it individually over /_lunora/rpc',
            },
            id: "sub-1",
            type: "error",
        });
        // ...and the registration is gone, so the next flush skips it too.
        expect(ws.attachment?.subs).toEqual({});
    });

    const perDispatchRefusal = {
        code: "BAD_REQUEST",
        error: {
            code: "BAD_REQUEST",
            docsUrl: "https://lunora.sh/docs/errors#bad_request",
            message:
                'query "cursors:listCursors" runs per-dispatch middleware (rate limit, Turnstile), so it cannot be subscribed to; call it as a one-off query, or move the check to a mutation',
        },
        id: "sub-1",
        type: "error",
    };

    it("refuses to subscribe a query with per-dispatch middleware, and still serves it as a one-off rpc", async () => {
        expect.assertions(6);

        // Stands in for the codegen override that reads the registered function's `perDispatch` flag.
        class PerDispatchShard extends ReexecShard {
            public rpcCount = 0;

            public override async handleRpc(): Promise<unknown> {
                this.rpcCount += 1;

                return super.handleRpc();
            }

            // eslint-disable-next-line class-methods-use-this -- override hook; the registry lookup needs no instance state
            protected override isPerDispatchFunction(functionPath: string): boolean {
                return functionPath === "cursors:listCursors";
            }
        }

        const shard = new PerDispatchShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("cursors:listCursors", { result: [{ sessionId: "a", x: 0, y: 0 }], tables: new Set(["cursors"]) });

        await subscribe(shard, ws);

        // Every refresh would re-run the `.use()` chain and charge the
        // subscriber's limiter (or replay a single-use token), so nothing is
        // seeded and nothing is registered for a later write to re-run.
        expect(JSON.parse(ws.sent[0]!)).toEqual(perDispatchRefusal);
        expect(ws.sent).toHaveLength(1);
        expect(shard.execCount).toBe(0);
        expect(ws.attachment).toEqual({ subs: {} });

        const response = await shard.fetch(
            new Request("https://shard.internal/rpc", {
                body: JSON.stringify({ args: { roomId: "lobby" }, functionPath: "cursors:listCursors" }),
                headers: { "content-type": "application/json" },
                method: "POST",
            }),
        );

        expect(response.status).toBe(200);
        expect(shard.rpcCount).toBe(1);
    });

    it("refuses a per-dispatch query whose module is not loaded yet, judging it once loaded", async () => {
        expect.assertions(3);

        // A lazy registry's stub carries no `perDispatch` until `prepareFunction` loads its module.
        class ColdShard extends ReexecShard {
            public loaded = false;

            protected override isPerDispatchFunction(functionPath: string): boolean {
                return this.loaded && functionPath === "cursors:listCursors";
            }

            protected override async prepareFunction(): Promise<void> {
                this.loaded = true;
            }
        }

        const shard = new ColdShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("cursors:listCursors", { result: [{ sessionId: "a", x: 0, y: 0 }], tables: new Set(["cursors"]) });

        await subscribe(shard, ws);

        expect(JSON.parse(ws.sent[0]!)).toEqual(perDispatchRefusal);
        expect(shard.execCount).toBe(0);
        expect(ws.attachment).toEqual({ subs: {} });
    });

    it("still subscribes a query without per-dispatch middleware", async () => {
        expect.assertions(2);

        class PerDispatchShard extends ReexecShard {
            // eslint-disable-next-line class-methods-use-this -- override hook; the registry lookup needs no instance state
            protected override isPerDispatchFunction(functionPath: string): boolean {
                return functionPath === "cursors:limited";
            }
        }

        const shard = new PerDispatchShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("cursors:listCursors", { result: [{ sessionId: "a", x: 0, y: 0 }], tables: new Set(["cursors"]) });

        await subscribe(shard, ws);

        expect(JSON.parse(ws.sent[0]!)).toEqual({ id: "sub-1", type: "ack" });
        expect(JSON.parse(ws.sent[1]!)).toEqual({ data: [{ sessionId: "a", x: 0, y: 0 }], id: "sub-1", type: "data" });
    });

    it("leaves the request scope of a dispatch that ran while a cold query loaded", async () => {
        expect.assertions(1);

        // Another dispatch takes the shard's per-request fields while this subscribe waits on the load.
        class InterleavedShard extends ReexecShard {
            protected override async prepareFunction(functionPath: string): Promise<void> {
                if (functionPath === "cursors:listCursors") {
                    Reflect.set(this, "currentRequestUserId", "user-b");
                }
            }
        }

        const shard = new InterleavedShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("cursors:listCursors", { result: [{ sessionId: "a", x: 0, y: 0 }], tables: new Set(["cursors"]) });
        await subscribe(shard, ws);

        // The subscribe set no scope of its own, so it has nothing to put back over that dispatch's.
        expect(Reflect.get(shard, "currentRequestUserId")).toBe("user-b");
    });

    it("does not register a cold subscription whose unsubscribe arrived while its function loaded", async () => {
        expect.assertions(2);

        const shard = new SlowLoadShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("cursors:listCursors", { result: [{ sessionId: "a", x: 0, y: 0 }], tables: new Set(["cursors"]) });

        const subscribing = subscribe(shard, ws);

        await shard.driveMessage(ws, { id: "sub-1", type: "unsubscribe" });
        shard.finishLoad?.();
        await subscribing;

        expect(ws.attachment?.subs ?? {}).toEqual({});
        expect(shard.execCount).toBe(0);
    });

    it("keeps a warm subscribe that replaced a cold one for the same id while its function loaded", async () => {
        expect.assertions(1);

        const shard = new SlowLoadShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("cursors:listCursors", { result: [{ sessionId: "a", x: 0, y: 0 }], tables: new Set(["cursors"]) });
        shard.outcomes.set("cursors:count", { result: 1, tables: new Set(["cursors"]) });

        const subscribing = subscribe(shard, ws);

        await shard.driveMessage(ws, { id: "sub-1", query: { args: {}, functionPath: "cursors:count", table: "cursors" }, type: "subscribe" });
        shard.finishLoad?.();
        await subscribing;

        expect(ws.attachment?.subs["sub-1"]?.functionPath).toBe("cursors:count");
    });

    it("drops a hibernated per-dispatch subscription on a cold isolate without running it once", async () => {
        expect.assertions(3);

        // The lazy registry's stub carries no `perDispatch` until `prepareFunction` loads the module.
        class ColdSweepShard extends ReexecShard {
            public limited = false;

            public loaded = false;

            protected override isPerDispatchFunction(functionPath: string): boolean {
                return this.limited && this.loaded && functionPath === "cursors:listCursors";
            }

            protected override async prepareFunction(functionPath: string): Promise<void> {
                if (functionPath === "cursors:listCursors") {
                    this.loaded = true;
                }
            }
        }

        const shard = new ColdSweepShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("cursors:listCursors", { result: [{ sessionId: "a", x: 0, y: 0 }], tables: new Set(["cursors"]) });
        await subscribe(shard, ws);

        // A deploy added a `rateLimit(...)` step, and the socket woke in a fresh isolate.
        shard.limited = true;
        shard.loaded = false;
        shard.changedTableOnRpc = "cursors";

        const execBefore = shard.execCount;

        await shard.writeRpc();

        expect(shard.execCount).toBe(execBefore);
        expect(JSON.parse(ws.sent.at(-1)!)).toEqual(perDispatchRefusal);
        expect(ws.attachment?.subs).toEqual({});
    });

    it("drops a subscription whose query gained per-dispatch middleware on the next refresh", async () => {
        expect.assertions(4);

        // Subscribed while the query was plain; a later deploy added a
        // `rateLimit(...)` step. Only the refresh sweep can still see this one.
        class LateLimitShard extends ReexecShard {
            public limited = false;

            protected override isPerDispatchFunction(functionPath: string): boolean {
                return this.limited && functionPath === "cursors:listCursors";
            }
        }

        const shard = new LateLimitShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("cursors:listCursors", { result: [{ sessionId: "a", x: 0, y: 0 }], tables: new Set(["cursors"]) });
        await subscribe(shard, ws);

        expect(Object.keys(ws.attachment?.subs ?? {})).toEqual(["sub-1"]);

        shard.limited = true;
        shard.changedTableOnRpc = "cursors";

        const execBefore = shard.execCount;

        await shard.writeRpc();

        expect(shard.execCount).toBe(execBefore);
        expect(JSON.parse(ws.sent.at(-1)!)).toEqual(perDispatchRefusal);
        expect(ws.attachment?.subs).toEqual({});
    });

    describe("a sub id re-subscribed while the refresh sweep loads its old query", () => {
        /** Holds the sweep's load of `cursors:listCursors` open once `hold` is set; every other load is warm. */
        class HeldLoadShard extends ReexecShard {
            public finishLoad: (() => void) | undefined;

            public hold = false;

            public limited = false;

            public readonly loadStarted = Promise.withResolvers<undefined>();

            protected override isPerDispatchFunction(functionPath: string): boolean {
                return this.limited && functionPath === "cursors:listCursors";
            }

            protected override prepareFunction(functionPath: string): Promise<void> | undefined {
                if (!this.hold || functionPath !== "cursors:listCursors") {
                    return undefined;
                }

                return new Promise<void>((resolve) => {
                    this.finishLoad = resolve;
                    this.loadStarted.resolve(undefined);
                });
            }
        }

        const replacement = { args: {}, functionPath: "cursors:countCursors", table: "cursors" };

        /**
         * Subscribes `sub-1` to the old query, then re-subscribes it to `replacement` inside the sweep's
         * load; `limited` makes the old query per-dispatch from that sweep on. Answers the frames sent
         * from the re-subscribe on.
         */
        const replaceDuringLoad = async (limited: boolean): Promise<{ frames: string[]; ws: FakeWebSocket }> => {
            const shard = new HeldLoadShard(state, {});
            const ws = createFakeWebSocket();

            shard.registerSocket(ws);
            shard.outcomes.set("cursors:listCursors", { result: [{ sessionId: "old", x: 0, y: 0 }], tables: new Set(["cursors"]) });
            shard.outcomes.set("cursors:countCursors", { result: 7, tables: new Set(["cursors"]) });
            await subscribe(shard, ws);

            shard.hold = true;
            shard.limited = limited;
            shard.changedTableOnRpc = "cursors";

            const writing = shard.writeRpc();

            await shard.loadStarted.promise;

            const sentBefore = ws.sent.length;

            await shard.driveMessage(ws, { id: "sub-1", query: replacement, type: "subscribe" });
            shard.finishLoad?.();
            await writing;

            return { frames: ws.sent.slice(sentBefore), ws };
        };

        it("keeps the replacement when the old query turns out not to be live", async () => {
            expect.assertions(2);

            const { frames, ws } = await replaceDuringLoad(true);

            expect(ws.attachment?.subs["sub-1"]).toEqual(replacement);
            expect(frames.map((frame) => JSON.parse(frame) as unknown)).not.toContainEqual(perDispatchRefusal);
        });

        it("never pushes the old query's result under the replacement's id", async () => {
            expect.assertions(2);

            const { frames, ws } = await replaceDuringLoad(false);

            expect(ws.attachment?.subs["sub-1"]).toEqual(replacement);
            expect(frames.filter((frame) => frame.includes('"old"'))).toEqual([]);
        });
    });

    it("shares the per-socket cap between subscriptions and shapes", async () => {
        expect.assertions(1);

        const shard = new ReexecShard(state, {});
        const ws = createFakeWebSocket();

        // The cap bounds what ONE attachment holds, and both registries live in
        // it — a socket that registered its shapes first must not then get a
        // second full allowance of subscriptions.
        shard.registerSocket(ws, {
            shapes: Object.fromEntries(Array.from({ length: SUBSCRIPTION_CAP }, (_, index) => [`shape-${String(index)}`, { args: {}, name: "board" }])),
            subs: {},
        });

        await subscribe(shard, ws);

        expect(JSON.parse(ws.sent[0]!)).toEqual({
            code: "TOO_MANY_SUBSCRIPTIONS",
            error: {
                code: "TOO_MANY_SUBSCRIPTIONS",
                docsUrl: "https://lunora.sh/docs/errors#too_many_subscriptions",
                message: `subscription cap of ${String(SUBSCRIPTION_CAP)} reached on this socket (live queries and shapes share it); unsubscribe an idle one, or open a second socket`,
            },
            id: "sub-1",
            type: "error",
        });
    });

    it("keeps a socket filled to the cap inside the runtime's attachment budget", async () => {
        expect.assertions(3);

        const shard = new ReexecShard(state, {});
        const ws = createFakeWebSocket();

        // A realistic signed-in socket: every fixed field the upgrade stamps.
        shard.registerSocket(ws, {
            clientId: "9f8c0e1a-3b7d-4f52-9a11-6c2d8e4b0f37",
            connectionId: "1b3d5f70-2a4c-4e68-8d90-ab12cd34ef56",
            expiresAt: 1_900_000_000_000,
            identity: { roles: ["member"] },
            subs: {},
            userId: "user".padEnd(32, "0"),
        });

        // ...and realistic subscriptions: a namespaced path, one id argument, a
        // page size, and the resume cursor + epoch the client sends back.
        const register = (index: number): Promise<void> =>
            shard.driveMessage(ws, {
                id: `sub-${String(index)}`,
                query: {
                    args: { channelId: "channel".padEnd(32, "0"), limit: 50 },
                    functionPath: "messages:listByChannel",
                    sinceEpoch: "6f1c2d38-9b40-4a7e-8c15-2d3e4f506172",
                    sinceSeq: 12_345 + index,
                    table: "messages",
                },
                type: "subscribe",
            });

        for (let index = 0; index < SUBSCRIPTION_CAP; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- registrations must land one at a time; each re-serializes the attachment
            await register(index);
        }

        // Every registration up to the cap persisted — none of them was refused
        // by the fake's serialize gate.
        expect(Object.keys(ws.attachment?.subs ?? {})).toHaveLength(SUBSCRIPTION_CAP);
        expect(serialize(ws.attachment).byteLength).toBeLessThanOrEqual(ATTACHMENT_LIMIT_BYTES);

        // Past the cap the answer is the CAP, not a persist failure — which is
        // what a ceiling above the byte budget produced instead.
        await register(SUBSCRIPTION_CAP);

        expect(JSON.parse(ws.sent.at(-1)!)).toEqual({
            code: "TOO_MANY_SUBSCRIPTIONS",
            error: {
                code: "TOO_MANY_SUBSCRIPTIONS",
                docsUrl: "https://lunora.sh/docs/errors#too_many_subscriptions",
                message: `subscription cap of ${String(SUBSCRIPTION_CAP)} reached on this socket (live queries and shapes share it); unsubscribe an idle one, or open a second socket`,
            },
            id: `sub-${String(SUBSCRIPTION_CAP)}`,
            type: "error",
        });
    });

    it("refuses an attachment over the byte budget with the limit and a way out", async () => {
        expect.assertions(2);

        const shard = new ReexecShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws, { subs: {} });

        // One registration, well under the count cap, whose args alone blow the
        // attachment budget. The count cap cannot see this — args are the
        // client's to choose — so the byte budget is the only thing between it
        // and a socket that can never be persisted again.
        await shard.driveMessage(ws, {
            id: "sub-huge",
            query: { args: { blob: "x".repeat(ATTACHMENT_LIMIT_BYTES * 2) }, functionPath: "messages:listByChannel", table: "messages" },
            type: "subscribe",
        });

        expect(JSON.parse(ws.sent.at(-1)!)).toEqual({
            code: "SUBSCRIPTION_PERSIST_FAILED",
            error: {
                code: "SUBSCRIPTION_PERSIST_FAILED",
                docsUrl: "https://lunora.sh/docs/errors#subscription_persist_failed",
                message:
                    `failed to persist the socket attachment, which must stay under the ${String(ATTACHMENT_LIMIT_BYTES)}-byte hibernation limit ` +
                    `(live queries and shapes share it); shrink the subscription's arguments, unsubscribe an idle one, or open a second socket`,
            },
            id: "sub-huge",
            type: "error",
        });

        // Rolled back, not half-registered: the socket is still usable.
        expect(ws.attachment?.subs).toEqual({});
    });

    it("re-executes but does not re-send when the result is byte-identical", async () => {
        expect.assertions(2);

        const shard = new ReexecShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("cursors:listCursors", { result: [{ sessionId: "a", x: 0, y: 0 }], tables: new Set(["cursors"]) });

        await subscribe(shard, ws);

        const sentBefore = ws.sent.length;
        const execBefore = shard.execCount;

        // Same table changed, but the query result is unchanged.
        shard.changedTableOnRpc = "cursors";
        await shard.writeRpc();

        expect(shard.execCount).toBe(execBefore + 1); // re-ran the query

        // Byte-identical result → no `data`/`delta` re-push; the only new frame is a
        // lightweight `settled` (carrying the cursor) so a pending optimistic overlay
        // can drop without a visible change.
        const pushed = ws.sent.slice(sentBefore).map((raw) => JSON.parse(raw));

        expect(pushed.filter((frame) => frame.type === "data" || frame.type === "delta")).toHaveLength(0);
    });

    it("skips re-execution entirely when the write touches a table the subscription never read", async () => {
        expect.assertions(1);

        const shard = new ReexecShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("cursors:listCursors", { result: [{ sessionId: "a", x: 0, y: 0 }], tables: new Set(["cursors"]) });

        await subscribe(shard, ws);

        const execBefore = shard.execCount;

        shard.changedTableOnRpc = "documents";
        await shard.writeRpc();

        expect(shard.execCount).toBe(execBefore); // memo tables don't intersect → not re-run
    });

    it("re-executes anonymously — the writer's identity never leaks into the pushed view", async () => {
        expect.assertions(2);

        const shard = new ReexecShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("cursors:listCursors", { result: [{ sessionId: "a", x: 0, y: 0 }], tables: new Set(["cursors"]) });

        await subscribe(shard, ws);

        shard.outcomes.set("cursors:listCursors", { result: [{ sessionId: "a", x: 1, y: 1 }], tables: new Set(["cursors"]) });
        shard.changedTableOnRpc = "cursors";

        await shard.writeRpc({ "x-lunora-userid": "user_42" });

        expect(shard.userIdDuringRpc).toBe("user_42"); // the write saw the caller's identity
        expect(shard.userIdDuringExec).toBeUndefined(); // the re-execution did not
    });

    it("legacy subscriptions without functionPath get no initial push and never re-execute", async () => {
        expect.assertions(3);

        const shard = new ReexecShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);

        await shard.driveMessage(ws, { id: "legacy", query: { table: "messages" }, type: "subscribe" });

        expect(ws.sent).toHaveLength(1);
        expect(JSON.parse(ws.sent[0]!)).toEqual({ id: "legacy", type: "ack" });

        shard.changedTableOnRpc = "messages";
        await shard.writeRpc();

        expect(shard.execCount).toBe(0);
    });

    it("drops the subscription memo on unsubscribe so a later re-subscribe re-pushes", async () => {
        expect.assertions(2);

        const shard = new ReexecShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("cursors:listCursors", { result: [{ sessionId: "a", x: 0, y: 0 }], tables: new Set(["cursors"]) });

        await subscribe(shard, ws);
        await shard.driveMessage(ws, { id: "sub-1", type: "unsubscribe" });

        const sentBefore = ws.sent.length;

        // Re-subscribe with the same id: a fresh memo means the initial result
        // is pushed again rather than deduped against the dropped one.
        await subscribe(shard, ws);

        expect(JSON.parse(ws.sent.at(-1)!)).toEqual({ data: [{ sessionId: "a", x: 0, y: 0 }], id: "sub-1", type: "data" });
        expect(ws.sent.length).toBeGreaterThan(sentBefore);
    });

    it("refreshes a suppressed (byte-identical) memo's `ranges`, not just its `tables`", async () => {
        expect.assertions(3);

        // Two disjoint half-open slices of the same index: a write landing in
        // `rangeB` never touches `rangeA` and vice versa.
        const rangeA: KeyRange = { hi: "m", index: "byRoom", lo: "a", table: "cursors" };
        const rangeB: KeyRange = { hi: "z", index: "byRoom", lo: "n", table: "cursors" };

        const shard = new ReexecShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("cursors:listCursors", {
            ranges: new Map([["cursors", [rangeA]]]),
            result: [{ sessionId: "a", x: 0, y: 0 }],
            tables: new Set(["cursors"]),
        });

        await subscribe(shard, ws);

        expect(shard.execCount).toBe(1);

        // Write #1: key "c" falls inside `rangeA` (the memo's CURRENT ranges, as
        // of subscribe), so the range gate re-runs the query regardless of the
        // bug under test. The outcome swapped in for this re-run is
        // byte-identical on `result` but carries a DIFFERENT range (`rangeB`) —
        // the shape a recency-windowed query legitimately produces run-to-run.
        // Suppressed: no new data frame, but (with the fix) the memo's `ranges`
        // advance to `rangeB`.
        shard.outcomes.set("cursors:listCursors", {
            ranges: new Map([["cursors", [rangeB]]]),
            result: [{ sessionId: "a", x: 0, y: 0 }],
            tables: new Set(["cursors"]),
        });
        shard.changedIndexKeysOnRpc = [{ index: "byRoom", key: "c" }];
        shard.changedTableOnRpc = "cursors";
        await shard.writeRpc();

        expect(shard.execCount).toBe(2); // re-ran (rangeA gated it in), but suppressed on the wire

        // Write #2: key "p" falls inside `rangeB` but OUTSIDE `rangeA`. If the
        // suppressed refresh left the memo's `ranges` stale at `rangeA` (the
        // bug), the range gate wrongly concludes this write can't have changed
        // the result and skips the re-run entirely — `execCount` stays at 2 and
        // no frame goes out, even though the query result actually changes below.
        shard.outcomes.set("cursors:listCursors", {
            ranges: new Map([["cursors", [rangeB]]]),
            result: [{ sessionId: "a", x: 99, y: 99 }],
            tables: new Set(["cursors"]),
        });
        shard.changedIndexKeysOnRpc = [{ index: "byRoom", key: "p" }];
        await shard.writeRpc();

        expect(shard.execCount).toBe(3); // the refreshed `rangeB` gated write #2 in
    });
});

describe("shardDO connect: serializeAttachment failure retry", () => {
    let state: ReturnType<typeof createFakeState>;

    beforeEach(() => {
        state = createFakeState();
    });

    /**
     * Counts `onConnect` dispatches directly via the protected `dispatchLifecycle`
     * seam, rather than wiring `lifecycleHookPaths` + a recording `handleRpc` —
     * the connect-persistence retry under test doesn't touch hook resolution.
     */
    class ConnectShard extends ShardDO {
        public connectDispatches = 0;

        // eslint-disable-next-line class-methods-use-this -- override stub; connect-persistence retry never dispatches through it
        public override async handleRpc(): Promise<unknown> {
            return { ok: true };
        }

        public driveMessage(ws: FakeWebSocket, envelope: SubscriptionEnvelope): Promise<void> {
            return this.webSocketMessage(ws as unknown as WebSocket, JSON.stringify(envelope));
        }

        public registerSocket(ws: FakeWebSocket, attachment?: SocketAttachment): void {
            this.state.acceptWebSocket(ws as unknown as WebSocket);
            ws.serializeAttachment(attachment ?? { subs: {} });
        }

        protected override async dispatchLifecycle(event: "connect" | "disconnect"): Promise<void> {
            if (event === "connect") {
                this.connectDispatches += 1;
            }
        }
    }

    const bigConnectEnvelope: SubscriptionEnvelope = { context: { blob: "x".repeat(64) }, id: "connect", type: "connect" };

    /** `serializeAttachment` double that throws only when the value still carries `context`. */
    const throwsOnContext =
        (ws: FakeWebSocket) =>
        (value: unknown): void => {
            if ((value as SocketAttachment).context !== undefined) {
                throw new Error("attachment too large to persist");
            }

            // eslint-disable-next-line no-param-reassign -- the double's purpose is to install the persisted value on the caller's fake socket
            ws.attachment = value as SocketAttachment | undefined;
        };

    it("retries without context on a serializeAttachment failure, so onConnect still fires and connected persists", async () => {
        expect.assertions(4);

        const shard = new ConnectShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        ws.serializeAttachment = throwsOnContext(ws);

        await shard.driveMessage(ws, bigConnectEnvelope);

        // The hook still fired this turn (the in-memory attachment passed to it
        // still carries context — only the PERSISTED copy dropped it).
        expect(shard.connectDispatches).toBe(1);
        // The retry (without `context`) is what actually reached the socket.
        expect(ws.attachment).toMatchObject({ connected: true });
        expect(ws.attachment?.context).toBeUndefined();

        // A second connect frame: `readAttachment` deserializes the PERSISTED
        // copy, sees `connected: true` (the retry survived), and treats this as
        // a duplicate — `onConnect` must not fire again.
        await shard.driveMessage(ws, bigConnectEnvelope);

        expect(shard.connectDispatches).toBe(1);
    });

    it.each([
        ["a string context", { context: "x" }],
        ["an array context", { context: ["x"] }],
        ["a null context", { context: null }],
        ["a numeric clientId", { clientId: 7 }],
        ["an empty clientId", { clientId: "" }],
        ["an over-long clientId", { clientId: "c".repeat(257) }],
    ])("refuses a connect frame with %s: no onConnect, nothing stored, an error frame back", async (_name, extra) => {
        expect.assertions(4);

        const shard = new ConnectShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);

        await shard.driveMessage(ws, { id: "connect", type: "connect", ...extra } as unknown as SubscriptionEnvelope);

        expect(shard.connectDispatches).toBe(0);
        expect(ws.attachment?.connected).not.toBe(true);
        expect(ws.attachment?.context).toBeUndefined();
        expect(ws.sent.map((line) => JSON.parse(line) as { message?: string; type: string })).toStrictEqual([
            { message: "invalid connect frame", type: "error" },
        ]);
    });

    it("still accepts a connect frame with a plain-object context and a string clientId", async () => {
        expect.assertions(3);

        const shard = new ConnectShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);

        await shard.driveMessage(ws, { clientId: "client-a", context: { room: "r1" }, id: "connect", type: "connect" });

        expect(shard.connectDispatches).toBe(1);
        expect(ws.attachment?.clientId).toBe("client-a");
        expect(ws.attachment?.context).toStrictEqual({ room: "r1" });
    });

    it("fires no onConnect when even the context-less retry fails to persist", async () => {
        expect.assertions(2);

        const shard = new ConnectShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        // Every call throws — not even the retry can persist.
        ws.serializeAttachment = () => {
            throw new Error("attachment too large to persist");
        };

        await shard.driveMessage(ws, bigConnectEnvelope);

        // Nothing persisted, so `connected` never became `true` — the hook must
        // not fire, or a client that legitimately retries the (unacked, no-ack
        // frame exists for `connect`) frame would never get another chance to
        // announce itself once persistence starts working again.
        expect(shard.connectDispatches).toBe(0);
        expect(ws.attachment?.connected).not.toBe(true);
    });
});

describe("shardDO wire-typed subscription args (decode-at-entry)", () => {
    let state: ReturnType<typeof createFakeState>;

    beforeEach(() => {
        state = createFakeState();
    });

    it("decodes wire-encoded args ONCE at the subscribe entry point: attachment, seed, and re-execution all see real values", async () => {
        expect.assertions(5);

        const shard = new ReexecShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("messages:since", { result: [], tables: new Set(["messages"]) });

        // The frame carries the client's `encodeWire` form of `{ at: Date(5000), since: 123n }`.
        await shard.driveMessage(ws, {
            id: "sub-1",
            query: {
                args: encodeWire({ at: new Date(5000), since: 123n }) as Record<string, unknown>,
                functionPath: "messages:since",
                table: "messages",
            },
            type: "subscribe",
        });

        expect(JSON.parse(ws.sent[0]!)).toEqual({ id: "sub-1", type: "ack" });
        // The seed executed with the DECODED args, not the tagged arrays.
        expect(shard.argsDuringExec).toStrictEqual({ at: new Date(5000), since: 123n });
        // The attachment stores decoded args, so hibernation (structured clone)
        // and every later consumer (re-execution, reactiveCacheKey, RLS) see them.
        expect(ws.attachment?.subs["sub-1"]?.args).toStrictEqual({ at: new Date(5000), since: 123n });

        // A write to a read table re-executes from the ATTACHMENT's stored args.
        shard.argsDuringExec = undefined;
        shard.changedTableOnRpc = "messages";
        await shard.writeRpc();

        expect(shard.execCount).toBe(2);
        expect(shard.argsDuringExec).toStrictEqual({ at: new Date(5000), since: 123n });
    });

    it("keeps pure-JSON subscribe envelopes byte-compatible (identity decode)", async () => {
        expect.assertions(2);

        const shard = new ReexecShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("messages:list", { result: [], tables: new Set(["messages"]) });

        await shard.driveMessage(ws, {
            id: "sub-1",
            query: { args: { channel: "general", limit: 10 }, functionPath: "messages:list", table: "messages" },
            type: "subscribe",
        });

        expect(shard.argsDuringExec).toStrictEqual({ channel: "general", limit: 10 });
        expect(ws.attachment?.subs["sub-1"]?.args).toStrictEqual({ channel: "general", limit: 10 });
    });

    it("answers a malformed tagged payload with a structured error frame instead of throwing out of webSocketMessage", async () => {
        expect.assertions(3);

        const shard = new ReexecShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);

        // An over-long bigint digit string fails `decodeWire`'s DoS bound.
        await expect(
            shard.driveMessage(ws, {
                id: "sub-1",
                query: { args: { since: ["$lunora.wire$", "bigint", "9".repeat(2000)] }, functionPath: "messages:since", table: "messages" },
                type: "subscribe",
            }),
        ).resolves.toBeUndefined();

        expect(JSON.parse(ws.sent[0]!)).toEqual({
            code: "BAD_SUBSCRIPTION_ARGS",
            error: {
                code: "BAD_SUBSCRIPTION_ARGS",
                docsUrl: "https://lunora.sh/docs/errors#bad_subscription_args",
                message: "subscription args failed wire decoding",
            },
            id: "sub-1",
            type: "error",
        });
        // Nothing was registered on the socket.
        expect(ws.attachment?.subs["sub-1"]).toBeUndefined();
    });
});

describe("subscriptionListDeltas", () => {
    const row = (id: string, rest: Record<string, unknown> = {}): Record<string, unknown> => {
        return { _creationTime: 1, _id: id, ...rest };
    };

    it("emits an insert delta for a row present only in the new result", () => {
        expect.assertions(1);

        const prev = JSON.stringify([row("a")]);
        const next = [row("a"), row("b", { text: "hi" })];

        expect(subscriptionListDeltas(prev, next, "messages")).toEqual([
            { key: "b", op: "insert", row: { _creationTime: 1, _id: "b", text: "hi" }, table: "messages" },
        ]);
    });

    it("emits an update delta for a surviving row whose body changed", () => {
        expect.assertions(1);

        const prev = JSON.stringify([row("a", { text: "old" })]);
        const next = [row("a", { text: "new" })];

        expect(subscriptionListDeltas(prev, next, "messages")).toEqual([
            { key: "a", op: "update", row: { _creationTime: 1, _id: "a", text: "new" }, table: "messages" },
        ]);
    });

    it("emits a delete delta (no row) for a row dropped from the new result", () => {
        expect.assertions(1);

        const prev = JSON.stringify([row("a"), row("b")]);
        const next = [row("a")];

        expect(subscriptionListDeltas(prev, next, "messages")).toEqual([{ key: "b", op: "delete", table: "messages" }]);
    });

    it("emits nothing for an unchanged list (no row bodies differ)", () => {
        expect.assertions(1);

        const prev = JSON.stringify([row("a"), row("b")]);
        const next = [row("a"), row("b")];

        expect(subscriptionListDeltas(prev, next, "messages")).toEqual([]);
    });

    it("returns the snapshot sentinel when the new result is not an array", () => {
        expect.assertions(1);

        expect(subscriptionListDeltas(JSON.stringify([row("a")]), { count: 1 }, "messages")).toBeUndefined();
    });

    it("returns the snapshot sentinel when the previous snapshot is not an array", () => {
        expect.assertions(1);

        expect(subscriptionListDeltas(JSON.stringify({ count: 0 }), [row("a")], "messages")).toBeUndefined();
    });

    it("returns the snapshot sentinel when any row lacks a string _id", () => {
        expect.assertions(2);

        expect(subscriptionListDeltas(JSON.stringify([{ x: 1 }]), [{ x: 2 }], "messages")).toBeUndefined();
        expect(subscriptionListDeltas(JSON.stringify([row("a")]), [row("a"), { x: 2 }], "messages")).toBeUndefined();
    });

    it("returns the snapshot sentinel when a list carries a duplicate _id (delta keying would lose rows)", () => {
        expect.assertions(2);

        // A relational join can fan one parent out across N children, producing
        // the same `_id` twice. The delta protocol keys by `_id`, so the client
        // would collapse the collisions and end up shorter than the snapshot —
        // both the new and the previous side must force the full-snapshot path.
        expect(subscriptionListDeltas(JSON.stringify([row("a")]), [row("a"), row("a", { text: "dup" })], "messages")).toBeUndefined();
        expect(subscriptionListDeltas(JSON.stringify([row("a"), row("a")]), [row("a")], "messages")).toBeUndefined();
    });

    it("returns the snapshot sentinel when surviving rows were reordered (client can't reorder in place)", () => {
        expect.assertions(1);

        const prev = JSON.stringify([row("a"), row("b")]);
        const next = [row("b"), row("a")];

        expect(subscriptionListDeltas(prev, next, "messages")).toBeUndefined();
    });

    it("still decomposes a near-total change — cost is not this function's call", () => {
        expect.assertions(1);

        // 2 deletes + 1 insert against a new array of length 1. This used to
        // return the snapshot sentinel via a row-count cap, which was a cost
        // heuristic living in a function that cannot see the wire. The diff is
        // expressible, so it is returned; `subscriptionFrames` decides whether
        // sending it is cheaper than the snapshot, by measuring the real frames.
        const prev = JSON.stringify([row("a"), row("b")]);
        const next = [row("c")];

        expect(subscriptionListDeltas(prev, next, "messages")).toHaveLength(3);
    });

    it("falls back to a non-empty table name when the read-table set is empty", () => {
        expect.assertions(1);

        const prev = JSON.stringify([row("a")]);
        const next = [row("a"), row("b")];
        const deltas = subscriptionListDeltas(prev, next, "");

        expect(deltas?.[0]?.table).not.toBe("");
    });

    // -------------------------------------------------------------------------
    // Finding #6 — the optional `frames` sink must produce frame bodies that are
    // byte-identical to `JSON.stringify(delta)` (so the production caller can
    // splice them straight into the wire frame without re-serializing the row),
    // and each row must be stringified exactly once per refresh (no double
    // serialization across the change-detection compare and the frame payload).
    // -------------------------------------------------------------------------
    it("the frames sink yields bodies byte-identical to JSON.stringify(delta) across insert/update/delete", () => {
        expect.assertions(2);

        // One delete (c), one update (a), one insert (d) — exercises all three branches.
        const prev = JSON.stringify([row("a", { text: "old" }), row("b"), row("c")]);
        const next = [row("a", { text: "new" }), row("b"), row("d", { text: "fresh" })];

        const frames: string[] = [];
        const deltas = subscriptionListDeltas(prev, next, "messages", frames);

        expect(deltas).toBeDefined();
        // Each collected frame body must equal exactly what the old code produced
        // via `JSON.stringify(delta)` — same key order, same row serialization.
        expect(frames).toEqual((deltas ?? []).map((delta) => JSON.stringify(delta)));
    });

    it("serializes each next row exactly once per refresh (no double JSON.stringify per row)", () => {
        expect.assertions(2);

        // Spy on each next row's serialization via a counting getter: every
        // serialization reads `text` once. (Not a `toJSON`: the wire codec drops
        // function-valued fields, so one would never be called.) Both the
        // change-detection compare and the frame body must reuse a single
        // fingerprint, so each row's getter fires exactly once.
        const counts: Record<string, number> = { a: 0, c: 0 };
        const countingRow = (id: string, text: string): Record<string, unknown> => {
            return {
                _creationTime: 1,
                _id: id,
                get text() {
                    counts[id] = (counts[id] ?? 0) + 1;

                    return text;
                },
            };
        };

        // `a` survives with a body change (update path, runs the compare);
        // `c` is brand new (insert path, no compare). Both must be stringified once.
        const prev = JSON.stringify([row("a", { text: "old" })]);
        const next = [countingRow("a", "new"), countingRow("c", "fresh")];

        const frames: string[] = [];

        subscriptionListDeltas(prev, next, "messages", frames);

        expect(counts["a"]).toBe(1);
        expect(counts["c"]).toBe(1);
    });
});

describe("shardDO subscription delta push", () => {
    let state: ReturnType<typeof createFakeState>;

    beforeEach(() => {
        state = createFakeState();
    });

    const idRow = (id: string, rest: Record<string, unknown> = {}): Record<string, unknown> => {
        return { _creationTime: 1, _id: id, ...rest };
    };

    /**
     * `count` rows that never change, prepended to a fixture so the list is long
     * enough for a handful of deltas to be the cheaper encoding.
     *
     * These cases assert WHICH frame type goes out, and `subscriptionFrames`
     * decides that by measuring the rendered frames — a few deltas against a
     * two-row list genuinely cost more than re-sending it, so without a
     * list-sized baseline the snapshot branch wins and the delta assertions have
     * nothing to look at. Length is the only lever used (never row width), so
     * these stay in the delta regime by a wide margin under any change to the
     * frame envelope. The threshold itself is pinned directly, without a DO or a
     * socket, by the `subscriptionFrames` unit tests in `@lunora/shard-engine`.
     */
    const filler = (count: number): Record<string, unknown>[] => Array.from({ length: count }, (_, index) => idRow(`fill-${String(index)}`));

    const subscribeMessages = (shard: ReexecShard, ws: FakeWebSocket): Promise<void> =>
        shard.driveMessage(ws, { id: "sub-1", query: { args: {}, functionPath: "messages:list" }, type: "subscribe" });

    /** A `.paginate()` result: the shape every `usePaginatedQuery` page subscribes to. */
    const paginated = (rows: Record<string, unknown>[]): Record<string, unknown> => {
        return { continueCursor: "cursor-16", isDone: false, page: rows };
    };

    /** Drive the one-shot `connect` frame, optionally announcing capabilities. */
    const connect = (shard: ReexecShard, ws: FakeWebSocket, caps?: string[]): Promise<void> =>
        shard.driveMessage(ws, { id: "connect", type: "connect", ...(caps === undefined ? {} : { caps }) });

    it("re-sends a whole page to a socket that announced no capabilities", async () => {
        expect.assertions(2);

        // The behaviour every client had before `pageDelta`, and the one all
        // eight non-JS SDKs still get — they send `connect` with no `caps`.
        const shard = new ReexecShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        await connect(shard, ws);
        shard.outcomes.set("messages:list", { result: paginated(filler(16)), tables: new Set(["messages"]) });
        await subscribeMessages(shard, ws);

        const sentBefore = ws.sent.length;
        const next = paginated([...filler(16), idRow("new")]);

        shard.outcomes.set("messages:list", { result: next, tables: new Set(["messages"]) });
        shard.changedTableOnRpc = "messages";
        await shard.writeRpc();

        const frames = ws.sent.slice(sentBefore).map((line) => JSON.parse(line) as { data?: unknown; type: string });

        expect(frames.filter((frame) => frame.type === "delta")).toHaveLength(0);
        expect(frames.find((frame) => frame.type === "data")?.data).toStrictEqual(next);
    });

    it("sends one page delta to a socket that announced pageDelta", async () => {
        expect.assertions(3);

        const shard = new ReexecShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        await connect(shard, ws, ["pageDelta"]);
        shard.outcomes.set("messages:list", { result: paginated(filler(16)), tables: new Set(["messages"]) });
        await subscribeMessages(shard, ws);

        const sentBefore = ws.sent.length;

        shard.outcomes.set("messages:list", { result: paginated([...filler(16), idRow("new")]), tables: new Set(["messages"]) });
        shard.changedTableOnRpc = "messages";
        await shard.writeRpc();

        const frames = ws.sent.slice(sentBefore).map((line) => JSON.parse(line) as { delta?: unknown; type: string });

        expect(frames.filter((frame) => frame.type === "data")).toHaveLength(0);
        expect(frames.filter((frame) => frame.type === "delta")).toHaveLength(1);
        expect(frames[0]?.delta).toStrictEqual({ key: "new", op: "insert", row: idRow("new"), table: "messages" });
    });

    it("first push is a data snapshot; an additive change pushes a delta frame", async () => {
        expect.assertions(3);

        const shard = new ReexecShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("messages:list", { result: [...filler(16), idRow("a")], tables: new Set(["messages"]) });

        await subscribeMessages(shard, ws);

        expect(JSON.parse(ws.sent.at(-1)!)).toEqual({ data: [...filler(16), idRow("a")], id: "sub-1", type: "data" });

        shard.outcomes.set("messages:list", { result: [...filler(16), idRow("a"), idRow("b", { text: "hi" })], tables: new Set(["messages"]) });
        shard.changedTableOnRpc = "messages";
        await shard.writeRpc();

        const last = JSON.parse(ws.sent.at(-1)!);

        expect(last).toMatchObject({ id: "sub-1", type: "delta" });
        expect(last.delta).toEqual({ key: "b", op: "insert", row: idRow("b", { text: "hi" }), table: "messages" });
    });

    it("a query that read two tables stamps the placeholder, not the first table, on a row delta", async () => {
        expect.assertions(2);

        const shard = new ReexecShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("messages:list", { result: [...filler(16), idRow("a")], tables: new Set(["members", "messages"]) });

        await subscribeMessages(shard, ws);

        shard.outcomes.set("messages:list", {
            result: [...filler(16), idRow("a"), idRow("b", { text: "hi" })],
            tables: new Set(["members", "messages"]),
        });
        shard.changedTableOnRpc = "messages";
        await shard.writeRpc();

        const last = JSON.parse(ws.sent.at(-1)!);

        expect(last).toMatchObject({ id: "sub-1", type: "delta" });
        expect(last.delta).toStrictEqual({ key: "b", op: "insert", row: idRow("b", { text: "hi" }), table: DELTA_PLACEHOLDER_TABLE });
    });

    it("a subscription served by re-execution never receives a broadcast delta", async () => {
        expect.assertions(2);

        const shard = new ReexecShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        const tables = new Set(["members", "messages"]);
        shard.outcomes.set("messages:list", { result: [...filler(16), idRow("a")], tables });

        await shard.driveMessage(ws, { id: "sub-1", query: { args: {}, functionPath: "messages:list", table: "messages:list" }, type: "subscribe" });

        const start = ws.sent.length;

        shard.outcomes.set("messages:list", { result: [...filler(16), idRow("a"), idRow("b", { text: "hi" })], tables });
        shard.changedTableOnRpc = "messages";
        await shard.writeRpc();

        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

        shard.emit({
            key: "x",
            op: "insert",
            row: idRow("x", { text: "stray" }),
            table: "messages:list",
        });

        shard.outcomes.set("messages:list", {
            result: [...filler(16), idRow("a"), idRow("b", { text: "hi" }), idRow("c")],
            tables,
        });
        await shard.writeRpc();

        const keys = ws.sent
            .slice(start)
            .map((frame) => JSON.parse(frame) as { delta?: { key: string }; type: string })
            .filter((frame) => frame.type === "delta")
            .map((frame) => frame.delta?.key);

        expect(keys).toStrictEqual(["b", "c"]);
        expect(warn).toHaveBeenCalledTimes(1);

        warn.mockRestore();
    });

    it("a single-table query still names its table alongside an unvouchable read", async () => {
        expect.assertions(2);

        const shard = new ReexecShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("messages:list", { result: [...filler(16), idRow("a")], tables: new Set(["messages", UNVOUCHABLE_DEP]) });

        await subscribeMessages(shard, ws);

        shard.outcomes.set("messages:list", {
            result: [...filler(16), idRow("a"), idRow("b", { text: "hi" })],
            tables: new Set(["messages", UNVOUCHABLE_DEP]),
        });
        shard.changedTableOnRpc = "messages";
        await shard.writeRpc();

        const last = JSON.parse(ws.sent.at(-1)!);

        expect(last).toMatchObject({ id: "sub-1", type: "delta" });
        expect(last.delta).toStrictEqual({ key: "b", op: "insert", row: idRow("b", { text: "hi" }), table: "messages" });
    });

    it("an admin read that depends on every table stamps the placeholder, not the wildcard", async () => {
        expect.assertions(2);

        const shard = new ReexecShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("messages:list", { result: [...filler(16), idRow("a")], tables: new Set([ADMIN_WILDCARD]) });

        await subscribeMessages(shard, ws);

        shard.outcomes.set("messages:list", {
            result: [...filler(16), idRow("a"), idRow("b", { text: "hi" })],
            tables: new Set([ADMIN_WILDCARD]),
        });
        shard.changedTableOnRpc = "messages";
        await shard.writeRpc();

        const last = JSON.parse(ws.sent.at(-1)!);

        expect(last).toMatchObject({ id: "sub-1", type: "delta" });
        expect(last.delta).toStrictEqual({ key: "b", op: "insert", row: idRow("b", { text: "hi" }), table: DELTA_PLACEHOLDER_TABLE });
    });

    it("a non-list result still pushes a data snapshot on a subsequent change", async () => {
        expect.assertions(2);

        const shard = new ReexecShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("messages:list", { result: { count: 1 }, tables: new Set(["messages"]) });

        await subscribeMessages(shard, ws);

        expect(JSON.parse(ws.sent.at(-1)!)).toEqual({ data: { count: 1 }, id: "sub-1", type: "data" });

        shard.outcomes.set("messages:list", { result: { count: 2 }, tables: new Set(["messages"]) });
        shard.changedTableOnRpc = "messages";
        await shard.writeRpc();

        expect(JSON.parse(ws.sent.at(-1)!)).toEqual({ data: { count: 2 }, id: "sub-1", type: "data" });
    });

    it("takes the snapshot when the delta frames would out-weigh it on the wire", async () => {
        expect.assertions(3);

        const shard = new ReexecShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);

        const before = filler(20);

        shard.outcomes.set("messages:list", { result: before, tables: new Set(["messages"]) });
        await subscribeMessages(shard, ws);

        const sentBefore = ws.sent.length;

        // Every row changes. `subscriptionListDeltas` accepts this — 20 deltas
        // for a 20-row result is within its own row-count cap — but each frame
        // re-pays the `{"type":"delta","id":…,"table":…}` envelope that one
        // snapshot pays once, so 20 frames carry MORE bytes than the single
        // `{type:"data"}` frame holding the same rows. Row count cannot see
        // that; the byte comparison in `pushSubscriptionData` can.
        const after = before.map((row) => {
            return { ...row, text: "edited" };
        });

        shard.outcomes.set("messages:list", { result: after, tables: new Set(["messages"]) });
        shard.changedTableOnRpc = "messages";
        await shard.writeRpc();

        const frames = ws.sent.slice(sentBefore).map((line) => JSON.parse(line) as { data?: unknown; type: string });

        expect(frames.filter((frame) => frame.type === "delta")).toHaveLength(0);
        expect(frames.filter((frame) => frame.type === "data")).toHaveLength(1);
        expect(frames.find((frame) => frame.type === "data")?.data).toEqual(after);
    });

    it("applying the pushed delta frames to the prior snapshot yields the new result", async () => {
        expect.assertions(1);

        const shard = new ReexecShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("messages:list", { result: [...filler(16), idRow("a"), idRow("b"), idRow("c")], tables: new Set(["messages"]) });

        await subscribeMessages(shard, ws);

        const baseline = (JSON.parse(ws.sent.at(-1)!) as { data: Record<string, unknown>[] }).data;
        const sentBefore = ws.sent.length;

        // Delete c, update a, insert d — 3 deltas against a 19-row list, so the
        // three frames stay well under the snapshot they are weighed against.
        const nextResult = [...filler(16), idRow("a", { text: "edited" }), idRow("b"), idRow("d")];

        shard.outcomes.set("messages:list", { result: nextResult, tables: new Set(["messages"]) });
        shard.changedTableOnRpc = "messages";
        await shard.writeRpc();

        const deltas = ws.sent
            .slice(sentBefore)
            .map((line) => JSON.parse(line) as { delta: MutationDelta; type: string })
            .filter((frame) => frame.type === "delta")
            .map((frame) => frame.delta);

        // Apply each delta the same way the client's applyDelta does.
        let merged = baseline;

        for (const delta of deltas) {
            if (delta.op === "delete") {
                merged = merged.filter((entry) => entry["_id"] !== delta.key);
            } else {
                const index = merged.findIndex((entry) => entry["_id"] === delta.key);

                merged = index === -1 ? [...merged, delta.row!] : merged.map((entry, position) => (position === index ? delta.row! : entry));
            }
        }

        expect(merged).toEqual(nextResult);
    });

    // -------------------------------------------------------------------------
    // Finding #6 — the pushed `{type:"delta"}` frame strings must be byte-for-byte
    // identical to the legacy `JSON.stringify(delta)`-based encoding, even though
    // the production path now reuses the diff's per-row fingerprint instead of
    // re-serializing the delta. Reconstruct the expected wire strings from the
    // returned deltas and assert exact string equality (not just structural).
    // -------------------------------------------------------------------------
    it("pushed delta frame strings are byte-identical to the JSON.stringify(delta) encoding", async () => {
        expect.assertions(2);

        const shard = new ReexecShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);

        const prevResult = [...filler(16), idRow("a", { text: "old" }), idRow("b"), idRow("c")];

        shard.outcomes.set("messages:list", { result: prevResult, tables: new Set(["messages"]) });
        await subscribeMessages(shard, ws);

        const sentBefore = ws.sent.length;

        // delete c, update a, insert d — all three delta branches in one refresh,
        // 3 deltas against a 19-row list, so the delta path stays cheaper.
        const nextResult = [...filler(16), idRow("a", { text: "new" }), idRow("b"), idRow("d", { text: "hi" })];

        shard.outcomes.set("messages:list", { result: nextResult, tables: new Set(["messages"]) });
        shard.changedTableOnRpc = "messages";
        await shard.writeRpc();

        const sentDeltaLines = ws.sent.slice(sentBefore).filter((line) => (JSON.parse(line) as { type: string }).type === "delta");

        // Derive the expected wire strings directly from subscriptionListDeltas,
        // encoding each delta the legacy way (JSON.stringify(delta)).
        const expectedDeltas = subscriptionListDeltas(JSON.stringify(prevResult), nextResult, "messages");
        // Every frame but the last of a run is marked `more`, which is how the client holds the run.
        const expectedLines = (expectedDeltas ?? []).map(
            (delta, index, all) => `{"type":"delta","id":"sub-1","delta":${JSON.stringify(delta)}${index === all.length - 1 ? "" : ',"more":true'}}`,
        );

        expect(sentDeltaLines).toHaveLength(expectedLines.length);
        expect(sentDeltaLines).toEqual(expectedLines);
    });
});

describe("shardDO operator-only error.internal never reaches a client", () => {
    // Distinctive sentinel: a client must never see it, in any transport's bytes.
    const SENTINEL = "INTERNAL_CONTEXT_SENTINEL_7f3a";
    const failure = (): LunoraError => new LunoraError("CONFLICT", "stale", { internal: { query: SENTINEL }, why: "row moved" });

    it("keeps internal out of the HTTP RPC body and headers, and hands it only to a worker that asked", async () => {
        expect.assertions(4);

        const shard = new TestShard(createFakeState(), {});

        shard.handleRpc = async () => {
            throw failure();
        };

        const rpc = (headers: Record<string, string>) =>
            shard.fetch(
                new Request("https://shard.internal/rpc", { body: JSON.stringify({ args: {}, functionPath: "orders:place" }), headers, method: "POST" }),
            );

        const unasked = await rpc({});
        const asked = await rpc({ "x-lunora-want-error-detail": "1" });

        await expect(unasked.text()).resolves.not.toContain(SENTINEL);
        // The header is worker-only plumbing: it may carry the context, but only to the asking worker.
        expect(unasked.headers.get("x-lunora-error-detail")).toBeNull();
        expect(asked.headers.get("x-lunora-error-detail")).toContain(encodeURIComponent(SENTINEL));
        await expect(asked.text()).resolves.not.toContain(SENTINEL);
    });

    it("keeps internal out of the admin RPC response (reserved `__lunora_admin__:*` path)", async () => {
        expect.assertions(2);

        const shard = new TestShard(createFakeState(), { LUNORA_ADMIN_TOKEN: "metrics-fixture-admin" });

        // Admin reads are served by a private dispatcher ahead of `handleRpc`; make the
        // wildcard admin read throw so the failure travels the real admin response path.
        (shard as unknown as { readAdminWildcardOp: () => never }).readAdminWildcardOp = () => {
            throw failure();
        };

        const response = await shard.fetch(
            new Request("https://shard.internal/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "__lunora_admin__:getLogs" }),
                headers: { authorization: "Bearer metrics-fixture-admin", "content-type": "application/json" }, // gitleaks:allow -- test fixture, not a credential
                method: "POST",
            }),
        );

        expect(response.status).toBe(409);
        await expect(response.text()).resolves.not.toContain(SENTINEL);
    });

    it("keeps internal out of the WebSocket error frame of a failed subscription", async () => {
        expect.assertions(3);

        class ThrowingSubShard extends ReexecShard {
            protected override async executeSubscription(): Promise<SubscriptionOutcome | null> {
                // Count the attempt as the base class does, so the stub reads instance state.
                this.execCount += 1;
                await Promise.resolve();

                throw failure();
            }
        }

        const shard = new ThrowingSubShard(createFakeState(), {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        await shard.driveMessage(ws, {
            id: "sub-1",
            query: { args: { roomId: "lobby" }, functionPath: "cursors:listCursors", table: "cursors" },
            type: "subscribe",
        });

        const frames = ws.sent.join("\n");

        expect(ws.sent.some((line) => (JSON.parse(line) as { type: string }).type === "error")).toBe(true);
        expect(frames).toContain("stale");
        expect(frames).not.toContain(SENTINEL);
    });

    it("redacts an unhandled seed failure for the client and logs the real error server-side", async () => {
        expect.assertions(3);

        const sensitive = "column secret_token does not exist";
        const thrown = new Error(sensitive);

        class SeedFailShard extends ReexecShard {
            protected override async executeSubscription(): Promise<SubscriptionOutcome | null> {
                this.execCount += 1;
                await Promise.resolve();

                throw thrown;
            }
        }

        const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
        const shard = new SeedFailShard(createFakeState(), {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        await shard.driveMessage(ws, {
            id: "sub-1",
            query: { args: { roomId: "lobby" }, functionPath: "cursors:listCursors", table: "cursors" },
            type: "subscribe",
        });

        const frames = ws.sent.join("\n");

        expect(frames).toContain("SUBSCRIPTION_SEED_FAILED");
        expect(frames).not.toContain(sensitive);
        expect(errorSpy).toHaveBeenCalledWith("[@lunora/do] subscription seed failed for cursors:listCursors:", thrown);

        errorSpy.mockRestore();
    });
});
