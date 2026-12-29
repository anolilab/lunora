/**
 * A Durable Object drops its in-memory subscription memos when it hibernates. These cases rebuild
 * the shard over the same socket objects, so only what the first instance persisted in each
 * socket's attachment carries over, and count the runs and frames the first write after the wake
 * costs.
 */
import type { SocketAttachment, SubscriptionEnvelope } from "@lunora/shard-engine";
import { afterEach, describe, expect, it, vi } from "vitest";

import { contentDigest } from "../../../shared/content-digest";
import { ADMIN_WILDCARD } from "../src/admin-readers";
import type { ShardDOState, SubscriptionOutcome } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";

interface FakeWebSocket {
    attachment: SocketAttachment | undefined;
    close: (code?: number, reason?: string) => void;
    closed: boolean;
    deserializeAttachment: () => unknown;
    /** The runtime refuses an attachment whose JSON is longer than this many characters. */
    limit: number;
    /** Writes the runtime refused. */
    refused: number;
    /** How many of the next writes the runtime refuses whatever their size. */
    refuseNext: number;
    send: (data: string) => void;
    sent: string[];
    serializeAttachment: (value: unknown) => void;
    /** Every `serializeAttachment` call, refused or not. */
    writes: number;
}

const createFakeWebSocket = (): FakeWebSocket => {
    return {
        attachment: undefined,
        close() {
            this.closed = true;
        },
        closed: false,
        deserializeAttachment() {
            return this.attachment;
        },
        limit: Number.POSITIVE_INFINITY,
        refused: 0,
        refuseNext: 0,
        send(data: string) {
            this.sent.push(data);
        },
        sent: [],
        serializeAttachment(value: unknown) {
            this.writes += 1;

            if (this.refuseNext > 0) {
                this.refuseNext -= 1;
                this.refused += 1;

                throw new RangeError("attachment refused");
            }

            if (value !== undefined && JSON.stringify(value).length > this.limit) {
                this.refused += 1;

                throw new RangeError("attachment too large");
            }

            this.attachment = structuredClone(value) as SocketAttachment | undefined;
        },
        writes: 0,
    };
};

/**
 * Drop the socket's result digests, then let the runtime take its attachment plus 8 characters: these cases
 * are about table sets alone, and digests would otherwise be what a refused widening gives up first.
 */
const pinLimitWithoutDigests = (ws: FakeWebSocket): void => {
    const socket = ws;

    socket.serializeAttachment({ ...socket.attachment, subResults: undefined, subResultsSalt: undefined });
    socket.limit = JSON.stringify(socket.attachment).length + 8;
};

const createFakeState = (): ShardDOState & { sockets: FakeWebSocket[] } => {
    const sockets: FakeWebSocket[] = [];

    return {
        acceptWebSocket(ws) {
            sockets.push(ws as unknown as FakeWebSocket);
        },
        getWebSockets() {
            return sockets as unknown as WebSocket[];
        },
        sockets,
        storage: {
            sql: {
                exec() {
                    return { one: () => undefined, toArray: () => [], [Symbol.iterator]: Array.prototype[Symbol.iterator].bind([]) };
                },
            },
        },
    };
};

class WakeShard extends ShardDO {
    public readonly outcomes = new Map<string, SubscriptionOutcome>();

    public readonly execCounts = new Map<string, number>();

    public changedTableOnRpc: string | undefined;

    /** Functions turned paid after they were subscribed, which may no longer be held live. */
    public readonly paid = new Set<string>();

    /** Called inside every subscription run, before it resolves. */
    public onRun: (() => void) | undefined;

    public override async handleRpc(_functionPath: string, _args: Record<string, unknown>): Promise<unknown> {
        if (this.changedTableOnRpc !== undefined) {
            this.recordChangedTable(this.changedTableOnRpc);
        }

        return { ok: true };
    }

    public registerSocket(ws: FakeWebSocket, attachment?: SocketAttachment): void {
        this.state.acceptWebSocket(ws as unknown as WebSocket);
        ws.serializeAttachment(attachment ?? { subs: {} });
    }

    public driveMessage(ws: FakeWebSocket, envelope: SubscriptionEnvelope | Record<string, unknown>): Promise<void> {
        return this.webSocketMessage(ws as unknown as WebSocket, JSON.stringify(envelope));
    }

    public async write(table: string): Promise<void> {
        this.changedTableOnRpc = table;

        const response = await this.fetch(
            new Request("https://shard.internal/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "mutation:write" }),
                headers: { "content-type": "application/json" },
                method: "POST",
            }),
        );

        if (response.status !== 200) {
            throw new Error(`write failed with ${String(response.status)}`);
        }
    }

    public runs(functionPath?: string): number {
        return functionPath === undefined ? [...this.execCounts.values()].reduce((sum, count) => sum + count, 0) : (this.execCounts.get(functionPath) ?? 0);
    }

    protected override isPaidFunction(functionPath: string): boolean {
        return this.paid.has(functionPath);
    }

    protected override executeSubscription(functionPath: string, _args: Record<string, unknown>): Promise<SubscriptionOutcome | null> {
        this.execCounts.set(functionPath, (this.execCounts.get(functionPath) ?? 0) + 1);
        this.onRun?.();

        const outcome = this.outcomes.get(functionPath);

        if (!outcome) {
            return Promise.resolve(null);
        }

        return Promise.resolve({ result: outcome.result, tables: new Set(outcome.tables) });
    }
}

/** A second instance over the same state and sockets: what a Durable Object is after a hibernation wake. */
const wake = (state: ReturnType<typeof createFakeState>, outcomes: Map<string, SubscriptionOutcome>, env: Record<string, unknown> = {}): WakeShard => {
    const woken = new WakeShard(state, env);

    for (const [path, outcome] of outcomes) {
        woken.outcomes.set(path, outcome);
    }

    return woken;
};

const subFrames = (ws: FakeWebSocket, subId: string): { id: string; type: string }[] =>
    ws.sent
        .map((line) => JSON.parse(line) as { id: string; type: string })
        .filter((frame) => (frame.type === "data" || frame.type === "delta") && frame.id === subId);

const subscribe = (shard: WakeShard, ws: FakeWebSocket, subId: string, functionPath: string): Promise<void> =>
    shard.driveMessage(ws, { id: subId, query: { args: {}, functionPath }, type: "subscribe" });

const outcome = (result: unknown, ...tables: string[]): SubscriptionOutcome => {
    return { result, tables: new Set(tables) };
};

describe("subscription refresh after a hibernation wake", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("re-runs only the subscription whose table the first write after a wake touched", async () => {
        expect.assertions(6);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();
        const tables = ["a", "b", "c", "d", "e"];

        shard.registerSocket(ws);

        for (const table of tables) {
            shard.outcomes.set(`${table}:get`, outcome({ table, version: 1 }, table));
            // eslint-disable-next-line no-await-in-loop -- subscriptions are seeded in order on one socket
            await subscribe(shard, ws, `sub-${table}`, `${table}:get`);
        }

        const woken = wake(state, shard.outcomes);

        woken.outcomes.set("a:get", outcome({ table: "a", version: 2 }, "a"));
        await woken.write("a");

        expect(woken.runs()).toBe(1);
        expect(woken.runs("a:get")).toBe(1);
        expect(subFrames(ws, "sub-a")).toHaveLength(2);
        expect(tables.slice(1).map((table) => subFrames(ws, `sub-${table}`).length)).toEqual([1, 1, 1, 1]);
        expect(ws.attachment?.subTables).toEqual({ "sub-a": ["a"], "sub-b": ["b"], "sub-c": ["c"], "sub-d": ["d"], "sub-e": ["e"] });
        expect(Object.keys(ws.attachment?.subs ?? {})).toHaveLength(5);
    });

    it("re-runs a subscription after a wake on a write to a table only a later run read", async () => {
        expect.assertions(3);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("feed:list", outcome({ version: 1 }, "a"));
        await subscribe(shard, ws, "sub-feed", "feed:list");
        shard.outcomes.set("feed:list", outcome({ version: 2 }, "a", "b"));
        await shard.write("a");

        expect(ws.attachment?.subTables).toEqual({ "sub-feed": ["a", "b"] });

        const woken = wake(state, shard.outcomes);

        woken.outcomes.set("feed:list", outcome({ version: 3 }, "a", "b"));
        await woken.write("b");

        expect(woken.runs("feed:list")).toBe(1);
        expect(subFrames(ws, "sub-feed")).toHaveLength(3);
    });

    it("drops the persisted set, not keeps the smaller one, when the runtime refuses the widened set", async () => {
        expect.assertions(4);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();
        const wideTable = "t".repeat(64);

        shard.registerSocket(ws);
        shard.outcomes.set("feed:list", outcome({ version: 1 }, "a"));
        await subscribe(shard, ws, "sub-feed", "feed:list");

        expect(ws.attachment?.subTables).toEqual({ "sub-feed": ["a"] });

        // Room for the accepted attachment, not for one that also names the wide table.
        pinLimitWithoutDigests(ws);
        shard.outcomes.set("feed:list", outcome({ version: 2 }, "a", wideTable));
        await shard.write("a");

        expect(ws.attachment?.subTables).toEqual({});

        const woken = wake(state, shard.outcomes);

        await woken.write(wideTable);

        expect(woken.runs("feed:list")).toBe(1);
        expect(Object.keys(ws.attachment?.subs ?? {})).toEqual(["sub-feed"]);
    });

    it("never takes a table set from a subscribe envelope", async () => {
        expect.assertions(3);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        // No seed result: the shard records no table set of its own, so only a forged one could stand.
        await shard.driveMessage(ws, {
            id: "sub-feed",
            query: { args: {}, functionPath: "feed:list", subTables: { "sub-feed": [] } },
            subTables: { "sub-feed": [] },
            type: "subscribe",
        });

        expect(ws.attachment?.subTables).toBeUndefined();

        const woken = wake(state, new Map([["feed:list", outcome({ version: 1 }, "a")]]));

        await woken.write("a");

        expect(woken.runs("feed:list")).toBe(1);
        expect(subFrames(ws, "sub-feed")).toHaveLength(1);
    });

    it("forgets the replaced query's tables when a subscription id is re-subscribed", async () => {
        expect.assertions(4);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("old:list", outcome({ version: 1 }, "a"));
        await subscribe(shard, ws, "sub-x", "old:list");

        expect(ws.attachment?.subTables).toEqual({ "sub-x": ["a"] });

        // The new query's seed records nothing, so whatever the entry still says came from the old query.
        await subscribe(shard, ws, "sub-x", "new:list");

        expect(ws.attachment?.subTables).toEqual({});

        const woken = wake(state, new Map([["new:list", outcome({ version: 1 }, "b")]]));

        await woken.write("b");

        expect(woken.runs("new:list")).toBe(1);
        expect(subFrames(ws, "sub-x")).toHaveLength(2);
    });

    it("removes the persisted set on unsubscribe", async () => {
        expect.assertions(2);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("feed:list", outcome({ version: 1 }, "a"));
        await subscribe(shard, ws, "sub-feed", "feed:list");

        expect(ws.attachment?.subTables).toEqual({ "sub-feed": ["a"] });

        await shard.driveMessage(ws, { id: "sub-feed", type: "unsubscribe" });

        expect(ws.attachment?.subTables).toEqual({});
    });

    it("keeps no set for a run that read the admin wildcard, so any write after a wake re-runs it", async () => {
        expect.assertions(2);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("feed:list", outcome({ version: 1 }, "a"));
        await subscribe(shard, ws, "sub-feed", "feed:list");
        shard.outcomes.set("feed:list", outcome({ version: 2 }, ADMIN_WILDCARD));
        await shard.write("a");

        expect(ws.attachment?.subTables).toEqual({});

        const woken = wake(state, shard.outcomes);

        await woken.write("unrelated");

        expect(woken.runs("feed:list")).toBe(1);
    });

    it("skips a subscription that read no table after a wake, and re-runs one whose tables are unknown", async () => {
        expect.assertions(3);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("constant:get", outcome({ answer: 42 }));
        await subscribe(shard, ws, "sub-empty", "constant:get");
        // Seeds to nothing, so no run recorded which tables it reads.
        await subscribe(shard, ws, "sub-unknown", "unknown:get");

        expect(ws.attachment?.subTables).toEqual({ "sub-empty": [] });

        const woken = wake(state, shard.outcomes);

        await woken.write("a");

        expect(woken.runs("constant:get")).toBe(0);
        expect(woken.runs("unknown:get")).toBe(1);
    });

    it("still drops a lapsed socket after a wake rather than skipping its subscriptions", async () => {
        expect.assertions(3);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();
        const now = Date.now();

        shard.registerSocket(ws, { expiresAt: now + 60_000, subs: {} });
        shard.outcomes.set("feed:list", outcome({ version: 1 }, "a"));
        await subscribe(shard, ws, "sub-feed", "feed:list");

        const woken = wake(state, shard.outcomes);
        const lapsed = vi.spyOn(Date, "now").mockReturnValue(now + 120_000);

        try {
            await woken.write("a");
        } finally {
            lapsed.mockRestore();
        }

        expect(ws.closed).toBe(true);
        expect(woken.runs("feed:list")).toBe(0);
        expect(subFrames(ws, "sub-feed")).toHaveLength(1);
    });

    it("still drops a subscription that may no longer be held live after a wake, even on an unrelated write", async () => {
        expect.assertions(4);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("feed:list", outcome({ version: 1 }, "a"));
        await subscribe(shard, ws, "sub-feed", "feed:list");

        const woken = wake(state, shard.outcomes);

        woken.paid.add("feed:list");
        await woken.write("unrelated");

        const errors = ws.sent
            .map((line) => JSON.parse(line) as { id: string; type: string })
            .filter((frame) => frame.type === "error" && frame.id === "sub-feed");

        expect(errors).toHaveLength(1);
        expect(ws.attachment?.subs).toEqual({});
        expect(ws.attachment?.subTables).toEqual({});
        expect(woken.runs("feed:list")).toBe(0);
    });

    it("delivers the snapshot of a subscription seeded after a wake on a socket whose memos went cold", async () => {
        expect.assertions(4);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("feed:list", outcome({ version: 1 }, "a"));
        await subscribe(shard, ws, "sub-feed", "feed:list");

        const woken = wake(state, shard.outcomes);

        // Restores the cold memo from the persisted set and skips the run.
        await woken.write("unrelated");

        expect(woken.runs("feed:list")).toBe(0);

        woken.outcomes.set("other:list", outcome({ version: 1 }, "b"));
        await subscribe(woken, ws, "sub-other", "other:list");
        // A re-subscribe asks for the current value even though it equals the one delivered before the wake.
        await subscribe(woken, ws, "sub-feed", "feed:list");

        expect(subFrames(ws, "sub-other")).toHaveLength(1);
        expect(subFrames(ws, "sub-feed")).toHaveLength(2);
        expect(ws.attachment?.subTables).toEqual({ "sub-feed": ["a"], "sub-other": ["b"] });
    });

    it.each(["constructor", "toString", "__proto__"])("seeds and persists a subscription with the id %s like any other", async (subId) => {
        expect.assertions(4);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("a:get", outcome({ version: 1 }, "a"));
        shard.outcomes.set("b:get", outcome({ version: 1 }, "b"));
        await subscribe(shard, ws, "sub-a", "a:get");
        await subscribe(shard, ws, subId, "b:get");

        expect(Object.hasOwn(ws.attachment?.subs ?? {}, subId)).toBe(true);
        expect(subFrames(ws, subId)).toHaveLength(1);
        expect(ws.attachment?.subTables?.[subId]).toEqual(["b"]);
        expect(Object.getPrototypeOf(ws.attachment?.subTables)).toBe(Object.prototype);
    });

    it.each(["constructor", "toString", "__proto__"])(
        "re-runs a subscription with the id %s and no own entry after a wake, and still refreshes its siblings",
        async (subId) => {
            expect.assertions(4);

            const state = createFakeState();
            const shard = new WakeShard(state, {});
            const ws = createFakeWebSocket();

            shard.registerSocket(ws);
            shard.outcomes.set("a:get", outcome({ version: 1 }, "a"));
            await subscribe(shard, ws, "sub-a", "a:get");
            // Seeds to nothing, so it has no entry of its own while `subTables` exists for `sub-a`.
            await subscribe(shard, ws, subId, "unknown:get");
            await subscribe(shard, ws, "sub-z", "z:get");

            expect(ws.attachment?.subTables).toEqual({ "sub-a": ["a"] });

            const woken = wake(state, new Map([["a:get", outcome({ version: 2 }, "a")]]));

            await woken.write("a");

            expect(woken.runs("unknown:get")).toBe(1);
            expect(woken.runs("z:get")).toBe(1);
            expect(subFrames(ws, "sub-a")).toHaveLength(2);
        },
    );

    it("sheds every table set rather than refuse a registration that only they push past the limit", async () => {
        expect.assertions(6);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();
        const wideTable = "t".repeat(200);

        shard.registerSocket(ws);
        shard.outcomes.set("a:get", outcome({ version: 1 }, wideTable));
        await subscribe(shard, ws, "sub-a", "a:get");

        expect(ws.attachment?.subTables).toEqual({ "sub-a": [wideTable] });

        const withB = { ...ws.attachment, subs: { ...ws.attachment?.subs, "sub-b": { args: {}, functionPath: "b:get" } } };

        // Fits once the wide table set is gone, not with it.
        ws.limit = JSON.stringify(withB).length - 50;
        // Seeds to nothing, so nothing records a set for it afterwards.
        await subscribe(shard, ws, "sub-b", "b:get");

        expect(ws.sent.map((line) => JSON.parse(line) as { type: string }).filter((frame) => frame.type === "error")).toHaveLength(0);
        expect(Object.keys(ws.attachment?.subs ?? {})).toEqual(["sub-a", "sub-b"]);
        expect(ws.attachment?.subTables).toBeUndefined();

        const woken = wake(state, new Map([["a:get", outcome({ version: 1 }, wideTable)]]));

        await woken.write("unrelated");

        expect(woken.runs("a:get")).toBe(1);
        expect(woken.runs("b:get")).toBe(1);
    });

    it("drops only its own entry when a widened set does not fit", async () => {
        expect.assertions(2);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("a:get", outcome({ version: 1 }, "a"));
        shard.outcomes.set("b:get", outcome({ version: 1 }, "b"));
        await subscribe(shard, ws, "sub-a", "a:get");
        await subscribe(shard, ws, "sub-b", "b:get");

        expect(ws.attachment?.subTables).toEqual({ "sub-a": ["a"], "sub-b": ["b"] });

        pinLimitWithoutDigests(ws);
        shard.outcomes.set("b:get", outcome({ version: 2 }, "b", "t".repeat(64)));
        await shard.write("b");

        expect(ws.attachment?.subTables).toEqual({ "sub-a": ["a"] });
    });

    it("keeps a stale seed that settles after its id was replaced from recording the old query's tables", async () => {
        expect.assertions(4);

        const started = Promise.withResolvers<undefined>();
        const release = Promise.withResolvers<undefined>();

        class GatedShard extends WakeShard {
            protected override async executeSubscription(functionPath: string, args: Record<string, unknown>): Promise<SubscriptionOutcome | null> {
                if (functionPath === "old:list") {
                    started.resolve(undefined);
                    await release.promise;
                }

                return super.executeSubscription(functionPath, args);
            }
        }

        const state = createFakeState();
        const shard = new GatedShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("old:list", outcome({ version: 1 }, "a"));

        const staleSeed = subscribe(shard, ws, "sub-x", "old:list");

        await started.promise;
        // The replacement's seed resolves to nothing, so no run records which tables it reads.
        await subscribe(shard, ws, "sub-x", "new:list");
        release.resolve(undefined);
        await staleSeed;

        expect(subFrames(ws, "sub-x")).toHaveLength(0);
        expect(ws.attachment?.subTables?.["sub-x"]).toBeUndefined();

        const woken = wake(state, new Map([["new:list", outcome({ version: 1 }, "b")]]));

        await woken.write("b");

        expect(woken.runs("new:list")).toBe(1);
        expect(subFrames(ws, "sub-x")).toHaveLength(1);
    });

    it("keeps the replacement registered when the replaced query's seed fails afterwards", async () => {
        expect.assertions(4);

        const started = Promise.withResolvers<undefined>();
        const release = Promise.withResolvers<undefined>();

        class GatedShard extends WakeShard {
            protected override async executeSubscription(functionPath: string, args: Record<string, unknown>): Promise<SubscriptionOutcome | null> {
                if (functionPath === "old:list") {
                    started.resolve(undefined);
                    await release.promise;

                    throw new Error("old query failed");
                }

                return super.executeSubscription(functionPath, args);
            }
        }

        const state = createFakeState();
        const shard = new GatedShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("new:list", outcome({ version: 1 }, "b"));

        const staleSeed = subscribe(shard, ws, "sub-x", "old:list");

        await started.promise;
        await subscribe(shard, ws, "sub-x", "new:list");
        release.resolve(undefined);
        await staleSeed;

        expect(ws.attachment?.subs["sub-x"]?.functionPath).toBe("new:list");
        expect(
            ws.sent.map((line) => JSON.parse(line) as { id: string; type: string }).filter((frame) => frame.type === "error" && frame.id === "sub-x"),
        ).toHaveLength(0);

        shard.outcomes.set("new:list", outcome({ version: 2 }, "b"));
        await shard.write("b");

        expect(shard.runs("new:list")).toBe(2);
        expect(subFrames(ws, "sub-x")).toHaveLength(2);
    });

    it("stops retrying a table-set write the runtime refused on that socket", async () => {
        expect.assertions(4);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();
        const wideTable = "t".repeat(64);

        shard.registerSocket(ws);
        shard.outcomes.set("feed:list", outcome({ version: 1 }, "a"));
        await subscribe(shard, ws, "sub-feed", "feed:list");
        pinLimitWithoutDigests(ws);
        shard.outcomes.set("feed:list", outcome({ version: 2 }, "a", wideTable));
        await shard.write("a");

        expect(ws.refused).toBe(1);
        expect(ws.attachment?.subTables).toEqual({});

        shard.outcomes.set("feed:list", outcome({ version: 3 }, "a", wideTable));
        await shard.write("a");
        shard.outcomes.set("feed:list", outcome({ version: 4 }, "a", wideTable));
        await shard.write(wideTable);

        expect(ws.refused).toBe(1);
        expect(subFrames(ws, "sub-feed")).toHaveLength(4);
    });

    it("tries a refused table-set write again once an unsubscribe has made room", async () => {
        expect.assertions(3);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();
        const wideTable = "t".repeat(30);

        shard.registerSocket(ws);
        shard.outcomes.set("a:get", outcome({ version: 1 }, "a"));
        shard.outcomes.set("b:get", outcome({ version: 1 }, "b"));
        await subscribe(shard, ws, "sub-a", "a:get");
        await subscribe(shard, ws, "sub-b", "b:get");
        pinLimitWithoutDigests(ws);
        shard.outcomes.set("a:get", outcome({ version: 2 }, "a", wideTable));
        await shard.write("a");

        expect(ws.attachment?.subTables).toEqual({ "sub-b": ["b"] });

        await shard.driveMessage(ws, { id: "sub-b", type: "unsubscribe" });
        shard.outcomes.set("a:get", outcome({ version: 3 }, "a", wideTable));
        await shard.write("a");

        // The second refusal is the result digest, which gives the freed room up to the table set.
        expect(ws.refused).toBe(2);
        expect(ws.attachment?.subTables).toEqual({ "sub-a": ["a", wideTable] });
    });

    it("removes an outgrown entry on a socket whose table-set write was refused", async () => {
        expect.assertions(2);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("a:get", outcome({ version: 1 }, "a"));
        shard.outcomes.set("b:get", outcome({ version: 1 }, "b"));
        await subscribe(shard, ws, "sub-a", "a:get");
        await subscribe(shard, ws, "sub-b", "b:get");
        pinLimitWithoutDigests(ws);
        shard.outcomes.set("b:get", outcome({ version: 2 }, "b", "t".repeat(64)));
        await shard.write("b");

        expect(ws.attachment?.subTables).toEqual({ "sub-a": ["a"] });

        // Would fit, but the socket is marked: the stale ["a"] must go rather than under-cover the new read.
        shard.outcomes.set("a:get", outcome({ version: 2 }, "a", "c"));
        await shard.write("a");

        expect(ws.attachment?.subTables).toEqual({});
    });

    it("stops widening on a socket whose table sets were shed for a registration", async () => {
        expect.assertions(2);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();
        const wideTable = "t".repeat(200);

        shard.registerSocket(ws);
        shard.outcomes.set("a:get", outcome({ version: 1 }, wideTable));
        await subscribe(shard, ws, "sub-a", "a:get");

        const withB = { ...ws.attachment, subs: { ...ws.attachment?.subs, "sub-b": { args: {}, functionPath: "b:get" } } };

        ws.limit = JSON.stringify(withB).length - 50;
        await subscribe(shard, ws, "sub-b", "b:get");

        expect(ws.refused).toBe(1);

        shard.outcomes.set("a:get", outcome({ version: 2 }, wideTable));
        await shard.write(wideTable);

        expect(ws.refused).toBe(1);
    });

    it("retries a restored subscription on any write once its first run after a wake failed", async () => {
        expect.assertions(4);

        class FlakyShard extends WakeShard {
            public failing = false;

            protected override executeSubscription(functionPath: string, args: Record<string, unknown>): Promise<SubscriptionOutcome | null> {
                if (this.failing) {
                    this.execCounts.set(functionPath, (this.execCounts.get(functionPath) ?? 0) + 1);

                    return Promise.reject(new Error("transient failure"));
                }

                return super.executeSubscription(functionPath, args);
            }
        }

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("feed:list", outcome({ version: 1 }, "a"));
        await subscribe(shard, ws, "sub-feed", "feed:list");

        const woken = new FlakyShard(state, {});

        woken.outcomes.set("feed:list", outcome({ version: 2 }, "a"));
        woken.failing = true;
        vi.useFakeTimers({ toFake: ["Date"] });

        try {
            await woken.write("a");

            expect(ws.attachment?.subTables).toEqual({});

            woken.failing = false;
            vi.setSystemTime(Date.now() + 120_000);
            await woken.write("unrelated");
        } finally {
            vi.useRealTimers();
        }

        expect(woken.runs("feed:list")).toBe(2);
        expect(subFrames(ws, "sub-feed")).toHaveLength(2);
        expect(ws.attachment?.subTables).toEqual({ "sub-feed": ["a"] });
    });

    it("tries table sets again once a replacement has made a refused socket's attachment smaller", async () => {
        expect.assertions(2);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("a:get", outcome({ version: 1 }, "a"));
        shard.outcomes.set("big:get", outcome({ version: 1 }, "b"));
        await subscribe(shard, ws, "sub-a", "a:get");
        await shard.driveMessage(ws, { id: "sub-big", query: { args: { pad: "x".repeat(200) }, functionPath: "big:get" }, type: "subscribe" });
        pinLimitWithoutDigests(ws);
        shard.outcomes.set("a:get", outcome({ version: 2 }, "a", "t".repeat(30)));
        await shard.write("a");

        expect(ws.attachment?.subTables).toEqual({ "sub-big": ["b"] });

        await shard.driveMessage(ws, { id: "sub-big", query: { args: {}, functionPath: "big:get" }, type: "subscribe" });

        expect(ws.attachment?.subTables).toEqual({ "sub-big": ["b"] });
    });

    it("leaves a socket marked when a replacement on it only fits by shedding the table sets", async () => {
        expect.assertions(4);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("a:get", outcome({ version: 1 }, "t".repeat(200)));
        shard.outcomes.set("x:get", outcome({ version: 1 }, "b"));
        await subscribe(shard, ws, "sub-a", "a:get");
        await subscribe(shard, ws, "sub-x", "x:get");
        pinLimitWithoutDigests(ws);
        shard.outcomes.set("x:get", outcome({ version: 2 }, "b", "u".repeat(30)));
        await shard.write("b");

        expect(ws.attachment?.subTables).toEqual({ "sub-a": ["t".repeat(200)] });

        // Larger than before: it fits only once the sets are shed, which must leave the socket marked.
        await shard.driveMessage(ws, { id: "sub-x", query: { args: { pad: "p".repeat(100) }, functionPath: "x:get" }, type: "subscribe" });

        expect(ws.attachment?.subs["sub-x"]?.args).toEqual({ pad: "p".repeat(100) });
        expect(ws.refused).toBe(2);
        expect(ws.attachment?.subTables).toBeUndefined();
    });

    it("forgets a stored table set once a run resolves to no result, so a write after a wake re-runs it", async () => {
        expect.assertions(3);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("feed:list", outcome({ version: 1 }, "a"));
        await subscribe(shard, ws, "sub-feed", "feed:list");
        shard.outcomes.delete("feed:list");
        await shard.write("a");

        expect(ws.attachment?.subTables).toEqual({});

        const woken = wake(state, new Map([["feed:list", outcome({ version: 2 }, "z")]]));

        await woken.write("z");

        expect(woken.runs("feed:list")).toBe(1);
        expect(ws.attachment?.subTables).toEqual({ "sub-feed": ["z"] });
    });

    it("re-runs a restored subscription on the next unrelated write once its first run after a wake had no result", async () => {
        expect.assertions(2);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("feed:list", outcome({ version: 1 }, "a"));
        await subscribe(shard, ws, "sub-feed", "feed:list");

        // No outcome on the woken instance: its first run resolves to nothing.
        const woken = wake(state, new Map());

        await woken.write("a");

        expect(ws.attachment?.subTables).toEqual({});

        await woken.write("unrelated");

        expect(woken.runs("feed:list")).toBe(2);
    });

    it("warns once per shard when sockets cannot hold their table sets", async () => {
        expect.assertions(4);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const refusing = createFakeWebSocket();
        const shedding = createFakeWebSocket();
        const wideTable = "t".repeat(200);

        // A refused widening, twice over on one socket.
        shard.registerSocket(refusing);
        shard.outcomes.set("feed:list", outcome({ version: 1 }, "a"));
        await subscribe(shard, refusing, "sub-feed", "feed:list");
        pinLimitWithoutDigests(refusing);
        shard.outcomes.set("feed:list", outcome({ version: 2 }, "a", "u".repeat(64)));
        await shard.write("a");
        await shard.driveMessage(refusing, { id: "sub-other", type: "unsubscribe" });
        shard.outcomes.set("feed:list", outcome({ version: 3 }, "a", "v".repeat(64)));
        await shard.write("a");

        // Sets shed for a registration on another socket.
        shard.registerSocket(shedding);
        shard.outcomes.set("a:get", outcome({ version: 1 }, wideTable));
        await subscribe(shard, shedding, "sub-a", "a:get");

        const withB = { ...shedding.attachment, subs: { ...shedding.attachment?.subs, "sub-b": { args: {}, functionPath: "b:get" } } };

        shedding.limit = JSON.stringify(withB).length - 50;
        await subscribe(shard, shedding, "sub-b", "b:get");

        expect(refusing.refused + shedding.refused).toBe(3);
        expect(warn).toHaveBeenCalledTimes(1);
        expect(String(warn.mock.calls[0]?.[0])).toContain("16384");
        expect(String(warn.mock.calls[0]?.[0])).not.toMatch(/sub-|feed|a:get/u);
    });
});

const framesOf = (ws: FakeWebSocket, subId: string, type: string): unknown[] =>
    ws.sent.map((line) => JSON.parse(line) as { id: string; type: string }).filter((frame) => frame.type === type && frame.id === subId);

/** Three subscriptions on one socket, all reading table `t`, so any write to it re-runs each of them after a wake. */
const threeOnOneTable = async (): Promise<{ shard: WakeShard; state: ReturnType<typeof createFakeState>; ws: FakeWebSocket }> => {
    const state = createFakeState();
    const shard = new WakeShard(state, {});
    const ws = createFakeWebSocket();

    shard.registerSocket(ws);

    for (const name of ["a", "b", "c"]) {
        shard.outcomes.set(`${name}:get`, outcome({ name, version: 1 }, "t"));
        // eslint-disable-next-line no-await-in-loop -- subscriptions are seeded in order on one socket
        await subscribe(shard, ws, `sub-${name}`, `${name}:get`);
    }

    return { shard, state, ws };
};

describe("result digests after a hibernation wake", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("answers an unchanged re-run after a wake with settled, not a snapshot", async () => {
        expect.assertions(4);

        const { shard, state, ws } = await threeOnOneTable();
        const woken = wake(state, shard.outcomes);

        await woken.write("t");

        expect(woken.runs()).toBe(3);
        expect(["a", "b", "c"].map((name) => subFrames(ws, `sub-${name}`).length)).toEqual([1, 1, 1]);
        expect(["a", "b", "c"].map((name) => framesOf(ws, `sub-${name}`, "settled").length)).toEqual([1, 1, 1]);

        // The settle adopted the result as the baseline, so a later change diffs against it like on a warm shard.
        woken.outcomes.set("b:get", outcome({ name: "b", version: 2 }, "t"));
        await woken.write("t");

        expect(["a", "b", "c"].map((name) => subFrames(ws, `sub-${name}`).length)).toEqual([1, 2, 1]);
    });

    it("sends the snapshot after a wake when the result changed", async () => {
        expect.assertions(2);

        const { shard, state, ws } = await threeOnOneTable();
        const woken = wake(state, shard.outcomes);

        woken.outcomes.set("a:get", outcome({ name: "a", version: 2 }, "t"));
        await woken.write("t");

        expect(subFrames(ws, "sub-a")).toEqual([
            expect.objectContaining({ type: "data" }),
            expect.objectContaining({ data: { name: "a", version: 2 }, type: "data" }),
        ]);
        expect(["b", "c"].map((name) => framesOf(ws, `sub-${name}`, "settled").length)).toEqual([1, 1]);
    });

    it("re-sends in full after a wake for an attachment that holds no digests", async () => {
        expect.assertions(2);

        const { shard, state, ws } = await threeOnOneTable();

        // An attachment written before digests existed.
        ws.serializeAttachment({ ...ws.attachment, subResults: undefined });

        const woken = wake(state, shard.outcomes);

        await woken.write("t");

        expect(["a", "b", "c"].map((name) => subFrames(ws, `sub-${name}`).length)).toEqual([2, 2, 2]);
        expect(framesOf(ws, "sub-a", "settled")).toHaveLength(0);
    });

    it("writes the attachment twice per socket for a flush that changes several of its subscriptions: digests out before the sends, in after", async () => {
        expect.assertions(4);

        const { shard, state, ws } = await threeOnOneTable();

        for (const name of ["a", "b", "c"]) {
            shard.outcomes.set(`${name}:get`, outcome({ name, version: 2 }, "t"));
        }

        ws.writes = 0;
        await shard.write("t");

        expect(ws.writes).toBe(2);
        expect(["a", "b", "c"].map((name) => subFrames(ws, `sub-${name}`).length)).toEqual([2, 2, 2]);

        const woken = wake(state, shard.outcomes);

        for (const name of ["a", "b", "c"]) {
            woken.outcomes.set(`${name}:get`, outcome({ name, version: 3 }, "t"));
        }

        ws.writes = 0;
        await woken.write("t");

        expect(ws.writes).toBe(2);
        expect(["a", "b", "c"].map((name) => subFrames(ws, `sub-${name}`).length)).toEqual([3, 3, 3]);
    });

    it("keeps no digest of a frame the socket failed to send", async () => {
        expect.assertions(2);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("feed:list", outcome({ version: 1 }, "a"));
        await subscribe(shard, ws, "sub-feed", "feed:list");

        const send = vi.spyOn(ws, "send").mockImplementation(() => {
            throw new Error("socket closed");
        });

        shard.outcomes.set("feed:list", outcome({ version: 2 }, "a"));
        await shard.write("a");
        send.mockRestore();

        expect(subFrames(ws, "sub-feed")).toHaveLength(1);

        // The client still holds version 1, so version 2 must reach it in full.
        const woken = wake(state, shard.outcomes);

        await woken.write("a");

        expect(subFrames(ws, "sub-feed")).toEqual([expect.anything(), expect.objectContaining({ data: { version: 2 }, type: "data" })]);
    });

    it("records no digest of a frame an expired identity withholds", async () => {
        expect.assertions(4);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();
        const now = Date.now();

        shard.registerSocket(ws, { expiresAt: now + 60_000, subs: {} });
        shard.outcomes.set("feed:list", outcome({ version: 1 }, "a"));
        await subscribe(shard, ws, "sub-feed", "feed:list");

        const before = ws.attachment?.subResults;

        expect(before?.["sub-feed"]).toMatch(/^[\da-f]{16}$/u);

        const writes = vi.spyOn(ws, "serializeAttachment");

        // The identity lapses while the re-run is in flight, so the push finds the socket expired.
        shard.onRun = () => {
            vi.spyOn(Date, "now").mockReturnValue(now + 120_000);
        };
        shard.outcomes.set("feed:list", outcome({ version: 2 }, "a"));
        await shard.write("a");

        expect(ws.closed).toBe(true);
        expect(subFrames(ws, "sub-feed")).toHaveLength(1);
        // The lapsed socket is closed and its attachment cleared; no write on the way recorded the withheld value.
        expect(writes.mock.calls.map(([value]) => (value as SocketAttachment | undefined)?.subResults?.["sub-feed"] ?? before?.["sub-feed"])).toEqual(
            writes.mock.calls.map(() => before?.["sub-feed"]),
        );
    });

    it("resends in full after a wake when the digest write was lost after its frame was sent", async () => {
        expect.assertions(1);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("feed:list", outcome({ version: 1 }, "a"));
        await subscribe(shard, ws, "sub-feed", "feed:list");

        // A restart between the send and the attachment write: the frame left, the digest did not land.
        const persist = ws.serializeAttachment;

        ws.serializeAttachment = () => undefined;
        shard.outcomes.set("feed:list", outcome({ version: 2 }, "a"));
        await shard.write("a");
        ws.serializeAttachment = persist;

        const woken = wake(state, shard.outcomes);

        await woken.write("a");

        expect(subFrames(ws, "sub-feed").map((frame) => (frame as { data?: unknown }).data)).toEqual([{ version: 1 }, { version: 2 }, { version: 2 }]);
    });

    it("never settles a return to the value before a send whose digest write a crash lost", async () => {
        expect.assertions(2);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("feed:list", outcome({ version: 1 }, "a"));
        await subscribe(shard, ws, "sub-feed", "feed:list");

        // A crash after the frame left: every attachment write from the first send on never lands.
        const persist = ws.serializeAttachment;
        const sentBefore = ws.sent.length;

        ws.serializeAttachment = (value: unknown) => {
            if (ws.sent.length === sentBefore) {
                persist.call(ws, value);
            }
        };
        shard.outcomes.set("feed:list", outcome({ version: 2 }, "a"));
        await shard.write("a");
        ws.serializeAttachment = persist;

        expect(subFrames(ws, "sub-feed")).toHaveLength(2);

        // The client holds version 2; the value going back to version 1 must reach it in full.
        const woken = wake(state, new Map([["feed:list", outcome({ version: 1 }, "a")]]));

        await woken.write("a");

        expect(ws.sent.slice(sentBefore + 1).map((line) => (JSON.parse(line) as { type: string }).type)).toEqual(["data"]);
    });

    it("drops the replaced digest when the runtime refuses the new one", async () => {
        expect.assertions(3);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("feed:list", outcome({ version: 1 }, "a"));
        await subscribe(shard, ws, "sub-feed", "feed:list");
        ws.refuseNext = 1;
        shard.outcomes.set("feed:list", outcome({ version: 2 }, "a"));
        await shard.write("a");

        expect(ws.refused).toBe(1);
        expect(ws.attachment?.subResults).toEqual({});

        // The client holds version 2; the version-1 digest must not have survived to settle a return to version 1.
        const woken = wake(state, new Map([["feed:list", outcome({ version: 1 }, "a")]]));

        await woken.write("a");

        expect(subFrames(ws, "sub-feed")).toHaveLength(3);
    });

    it("sheds the digests rather than refuse a registration that needs their room", async () => {
        expect.assertions(3);

        const { shard, ws } = await threeOnOneTable();
        const withD = {
            ...ws.attachment,
            subResults: undefined,
            subTables: undefined,
            subs: { ...ws.attachment?.subs, "sub-d": { args: {}, functionPath: "d:get" } },
        };

        ws.limit = JSON.stringify(withD).length + 8;
        shard.outcomes.set("d:get", outcome({ version: 1 }, "t"));
        await subscribe(shard, ws, "sub-d", "d:get");

        expect(Object.keys(ws.attachment?.subs ?? {})).toEqual(["sub-a", "sub-b", "sub-c", "sub-d"]);
        expect(ws.attachment?.subResults).toBeUndefined();
        expect(subFrames(ws, "sub-d")).toHaveLength(1);
    });

    it("keys each socket's digests with its own salt, stable across the socket's pushes", async () => {
        expect.assertions(4);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const first = createFakeWebSocket();
        const second = createFakeWebSocket();

        shard.registerSocket(first);
        shard.registerSocket(second);
        shard.outcomes.set("feed:list", outcome({ version: 1 }, "a"));
        await subscribe(shard, first, "sub-feed", "feed:list");
        await subscribe(shard, second, "sub-feed", "feed:list");

        const digest = first.attachment?.subResults?.["sub-feed"];
        const salt = first.attachment?.subResultsSalt;

        // The same result on two sockets: a writer who can shape a shared result cannot predict either digest.
        expect(second.attachment?.subResults?.["sub-feed"]).not.toBe(digest);

        shard.outcomes.set("feed:list", outcome({ version: 2 }, "a"));
        await shard.write("a");
        shard.outcomes.set("feed:list", outcome({ version: 1 }, "a"));
        await shard.write("a");

        expect(subFrames(first, "sub-feed")).toHaveLength(3);
        expect(first.attachment?.subResultsSalt).toBe(salt);
        expect(first.attachment?.subResults?.["sub-feed"]).toBe(digest);
    });

    it("drops the digests rather than the table sets when a widening only fits without them", async () => {
        expect.assertions(3);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();
        const wideTable = "t".repeat(40);

        shard.registerSocket(ws);
        shard.outcomes.set("a:get", outcome({ version: 1 }, "a"));
        shard.outcomes.set("b:get", outcome({ version: 1 }, "b"));
        await subscribe(shard, ws, "sub-a", "a:get");
        await subscribe(shard, ws, "sub-b", "b:get");
        // Room for the widened set only once `sub-b`'s digest and the salt are gone.
        ws.limit = JSON.stringify(ws.attachment).length + 8;
        shard.outcomes.set("a:get", outcome({ version: 2 }, "a", wideTable));
        await shard.write("a");

        expect(ws.attachment?.subTables).toEqual({ "sub-a": ["a", wideTable], "sub-b": ["b"] });
        expect(ws.attachment?.subResults?.["sub-b"]).toBeUndefined();
        expect(warn).not.toHaveBeenCalled();
    });

    it("records no new digest on a socket whose table sets the runtime refused", async () => {
        expect.assertions(2);

        vi.spyOn(console, "warn").mockImplementation(() => undefined);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();

        shard.registerSocket(ws);
        shard.outcomes.set("a:get", outcome({ version: 1 }, "a"));
        shard.outcomes.set("b:get", outcome({ version: 1 }, "b"));
        await subscribe(shard, ws, "sub-a", "a:get");
        await subscribe(shard, ws, "sub-b", "b:get");
        // Too wide to fit even without the digests, so the socket is marked.
        ws.limit = JSON.stringify(ws.attachment).length + 8;
        shard.outcomes.set("a:get", outcome({ version: 2 }, "a", "t".repeat(200)));
        await shard.write("a");

        expect(ws.attachment?.subTables).toEqual({ "sub-b": ["b"] });
        // The room a digest would take is left for the table sets the socket could not hold.
        expect(ws.attachment?.subResults?.["sub-a"]).toBeUndefined();
    });

    it("keeps no digest taken under a salt a widening shed earlier in the same visit", async () => {
        expect.assertions(3);

        const state = createFakeState();
        const shard = new WakeShard(state, {});
        const ws = createFakeWebSocket();
        const wideTable = "w".repeat(110);

        shard.registerSocket(ws);

        for (const name of ["a", "b", "c"]) {
            shard.outcomes.set(`${name}:get`, outcome({ name, version: 1 }, "t"));
            // eslint-disable-next-line no-await-in-loop -- subscriptions are seeded in order on one socket
            await subscribe(shard, ws, `sub-${name}`, `${name}:get`);
        }

        // `sub-b`'s widened set fits only once the salt is shed; `sub-c`, run after it, then mints a new salt.
        ws.limit = JSON.stringify(ws.attachment).length + 8;
        shard.onRun = () => {
            // Once for the seed, once in this flush.
            if (shard.runs("c:get") === 2) {
                ws.limit = Number.POSITIVE_INFINITY;
            }
        };
        shard.outcomes.set("a:get", outcome({ name: "a", version: 2 }, "t"));
        shard.outcomes.set("b:get", outcome({ name: "b", version: 2 }, "t", wideTable));
        shard.outcomes.set("c:get", outcome({ name: "c", version: 2 }, "t"));
        await shard.write("t");

        expect(ws.attachment?.subTables?.["sub-b"]).toEqual(["t", wideTable]);

        const salt = ws.attachment?.subResultsSalt ?? "";
        const results = new Map([...shard.outcomes].map(([path, held]) => [`sub-${path.split(":")[0] ?? ""}`, JSON.stringify(held.result)]));

        // Every stored digest verifies against the stored salt.
        expect(
            Object.entries(ws.attachment?.subResults ?? {}).filter(([subId, digest]) => digest !== contentDigest(salt + (results.get(subId) ?? ""))),
        ).toEqual([]);

        const sentBefore = ws.sent.length;
        const woken = wake(state, shard.outcomes);

        await woken.write("t");

        const after = ws.sent.slice(sentBefore).map((line) => JSON.parse(line) as { id: string; type: string });

        // A digest taken under the shed salt is gone, so its subscription resends in full; the rest settle.
        expect(Object.fromEntries(after.map((frame) => [frame.id, frame.type]))).toEqual({ "sub-a": "data", "sub-b": "data", "sub-c": "settled" });
    });

    it("removes the digest on unsubscribe and on a re-subscribe of the id", async () => {
        expect.assertions(4);

        const { shard, ws } = await threeOnOneTable();

        expect(Object.keys(ws.attachment?.subResults ?? {})).toEqual(["sub-a", "sub-b", "sub-c"]);

        await shard.driveMessage(ws, { id: "sub-a", type: "unsubscribe" });

        expect(Object.keys(ws.attachment?.subResults ?? {})).toEqual(["sub-b", "sub-c"]);

        // A replacing subscribe whose seed resolves to nothing records no digest of its own.
        await subscribe(shard, ws, "sub-b", "unknown:get");

        expect(Object.keys(ws.attachment?.subResults ?? {})).toEqual(["sub-c"]);

        await shard.driveMessage(ws, { id: "sub-c", type: "unsubscribe" });

        expect(ws.attachment?.subResults).toEqual({});
    });
});

describe("a host whose sockets end with its process", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    const open = async (env: Record<string, unknown> = {}): Promise<{ shard: WakeShard; ws: FakeWebSocket }> => {
        const shard = new WakeShard({ ...createFakeState(), socketsHibernate: false }, env);
        const ws = createFakeWebSocket();

        shard.outcomes.set("feed:list", { result: [{ _id: "a", n: 1 }], tables: new Set(["feed"]) });
        shard.registerSocket(ws);
        await shard.driveMessage(ws, { id: "sub-feed", query: { functionPath: "feed:list", table: "feed" }, type: "subscribe" });

        return { shard, ws };
    };

    it("writes nothing to a socket's attachment for the updates it is sent", async () => {
        expect.assertions(3);

        const { shard, ws } = await open();
        const { writes } = ws;

        ws.sent.length = 0;

        for (const n of [2, 3]) {
            shard.outcomes.set("feed:list", { result: [{ _id: "a", n }], tables: new Set(["feed"]) });
            // eslint-disable-next-line no-await-in-loop -- one update after the other
            await shard.write("feed");
        }

        expect(ws.sent).toHaveLength(2);
        expect(ws.writes).toBe(writes);
        expect(ws.attachment?.subResults).toBeUndefined();
    });

    it("still answers an unchanged result it has no room to remember with settled", async () => {
        expect.assertions(2);

        const { shard, ws } = await open({ LUNORA_SUBSCRIPTION_MEMO_MAX_CHARS: "5" });

        ws.sent.length = 0;
        await shard.write("feed");

        expect(ws.sent.map((frame) => (JSON.parse(frame) as { type: string }).type)).toStrictEqual(["settled"]);

        shard.outcomes.set("feed:list", { result: [{ _id: "a", n: 2 }], tables: new Set(["feed"]) });
        await shard.write("feed");

        expect((JSON.parse(ws.sent[1] ?? "{}") as { type?: string }).type).toBe("data");
    });
});
