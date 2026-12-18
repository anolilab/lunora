import type { SocketAttachment } from "@lunora/shard-engine";
import { migrateGlobalShapeSnapshot } from "@lunora/shard-engine";
import { beforeEach, describe, expect, it } from "vitest";

import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * The `.global()`-table shape tier. A `.global()` table lives in D1, which has
 * no per-DO op-log, so a global shape can't be poke-live: the DO seeds its
 * membership from the global backend once on subscribe, then on each alarm tick
 * re-reads the full membership and pokes only the diff against a per-socket
 * snapshot.
 *
 * The base `ShardDO` has no global backend (`readGlobalShapeRows` → `[]`), so the
 * test subclass overrides it with an in-memory reader (standing in for D1) and
 * `resolveShape` to mark the shape `global`. Driving `alarm()` directly exercises
 * the poll/diff loop the real runtime invokes when the poll alarm fires.
 */

interface ShapeRow {
    doc: Record<string, unknown>;
    id: string;
}

interface FakeWebSocket {
    attachment: SocketAttachment | undefined;
    close: () => void;
    deserializeAttachment: () => unknown;
    send: (data: string) => void;
    sent: string[];
    serializeAttachment: (value: unknown) => void;
}

const createFakeWebSocket = (): FakeWebSocket => {
    return {
        attachment: { subs: {} },
        close() {
            /* no-op */
        },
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

/** A shard whose only shape is a `.global()`-table shape served from an in-memory reader. */
class GlobalShapeShard extends ShardDO {
    /** The stand-in for the D1 membership; mutate it then drive `alarm()`. */
    public rows: ShapeRow[] = [];

    // eslint-disable-next-line class-methods-use-this -- this shard exercises only the shape/alarm path; RPC is unused.
    public override handleRpc(): Promise<unknown> {
        return Promise.resolve({ ok: true });
    }

    // eslint-disable-next-line class-methods-use-this -- test stub override: resolves by `name` alone.
    protected override resolveShape(name: string): { effectiveWhere?: Record<string, unknown>; global?: boolean; table: string } | undefined {
        if (name !== "globalThings") {
            return undefined;
        }

        return { effectiveWhere: {}, global: true, table: "things" };
    }

    protected override readGlobalShapeRows(): Promise<ShapeRow[]> {
        return Promise.resolve(
            this.rows.map((row) => {
                return { doc: { ...row.doc }, id: row.id };
            }),
        );
    }
}

/**
 * A {@link GlobalShapeShard} that can be made to fail on demand — `failResolve`
 * makes `resolveShape` throw, and `failUserId` makes the global-backend read
 * reject for one socket's identity. Used to prove the poll path contains a
 * per-socket / per-shape failure instead of aborting the whole tick (and its
 * re-arm).
 */
class FlakyGlobalShard extends GlobalShapeShard {
    public failResolve = false;

    public failUserId: string | undefined = undefined;

    protected override readGlobalShapeRows(_resolved?: unknown, identity?: { userId?: string }): Promise<ShapeRow[]> {
        if (this.failUserId !== undefined && identity?.userId === this.failUserId) {
            return Promise.reject(new Error("global backend unavailable"));
        }

        return super.readGlobalShapeRows();
    }

    protected override resolveShape(name: string): { effectiveWhere?: Record<string, unknown>; global?: boolean; table: string } | undefined {
        if (this.failResolve) {
            throw new Error("policy lookup failed");
        }

        return super.resolveShape(name);
    }
}

/**
 * A {@link GlobalShapeShard} that also reports a global changelog, so a test can
 * drive the fast path: `changedTables` is what the next tick will see, and it is
 * consumed (emptied) on read exactly as a real cursor advance would consume it.
 */
class ChangeFeedGlobalShard extends GlobalShapeShard {
    /** Tables the NEXT tick will be told changed. Emptied when a tick reads it, mirroring a cursor that advances once per pass. */
    public changedTables: string[] = ["things"];

    /** Membership reads that actually reached the backend — the skip path's whole purpose is to keep this from growing. */
    public reads = 0;

    public failNextRead = false;

    private cursor = 0;

    protected override readGlobalChangedTables(): Promise<{ cursor: number; tables: string[] } | undefined> {
        const tables = [...this.changedTables];

        this.changedTables = [];
        this.cursor += 1;

        return Promise.resolve({ cursor: this.cursor, tables });
    }

    protected override readGlobalShapeRows(): Promise<ShapeRow[]> {
        this.reads += 1;

        if (this.failNextRead) {
            this.failNextRead = false;

            return Promise.reject(new Error("global backend unavailable"));
        }

        return super.readGlobalShapeRows();
    }
}

/**
 * A {@link GlobalShapeShard} that also reports an external-source next-due time,
 * so a tick can leave the SHARED poll alarm armed far out (a `.source()` with a
 * long `refresh.everyMs`) while no global shape is subscribed.
 */
class SourcedGlobalShapeShard extends GlobalShapeShard {
    /** What `pollExternalSources` reports as its next-due timestamp. */
    public sourceDueAt: number | undefined = undefined;

    protected override pollExternalSources(): Promise<number | undefined> {
        return Promise.resolve(this.sourceDueAt);
    }
}

let harness: ReturnType<typeof createSqliteExec>;

/**
 * `scheduled` is the last target the host accepted. `failAt` makes the arm for
 * exactly that target HANG until `releaseFailure()` rejects it — the window in
 * which another `scheduleGlobalPoll` interleaves (DO fetches and alarm handlers
 * both reach it across the same `await`).
 */
const alarmBox: { failAt: null | number; releaseFailure: (() => void) | null; scheduled: null | number } = {
    failAt: null,
    releaseFailure: null,
    scheduled: null,
};

const makeState = (sockets: FakeWebSocket[]): ShardDOState => {
    return {
        acceptWebSocket(ws) {
            sockets.push(ws as unknown as FakeWebSocket);
        },
        getWebSockets() {
            return sockets as unknown as WebSocket[];
        },
        storage: {
            setAlarm(scheduledTime) {
                const at = typeof scheduledTime === "number" ? scheduledTime : scheduledTime.getTime();

                if (at === alarmBox.failAt) {
                    return new Promise<void>((_resolve, reject) => {
                        alarmBox.releaseFailure = () => {
                            reject(new Error("alarm host unavailable"));
                        };
                    });
                }

                alarmBox.scheduled = at;

                return Promise.resolve();
            },
            sql: harness.sql as unknown as ShardDOState["storage"]["sql"],
        },
    };
};

const subscribeShape = async (shard: ShardDO, ws: FakeWebSocket): Promise<void> => {
    await shard.webSocketMessage(ws as unknown as WebSocket, JSON.stringify({ id: "g1", shape: { name: "globalThings" }, type: "shape_subscribe" }));
};

/** Collect the row-ops across every `pokePart` frame the socket received. */
const pokeOps = (ws: FakeWebSocket): { key: string; op: string; value?: Record<string, unknown> }[] =>
    ws.sent
        .map((raw) => JSON.parse(raw) as { rowsPatch?: { key: string; op: string; value?: Record<string, unknown> }[]; type: string })
        .filter((frame) => frame.type === "pokePart")
        .flatMap((frame) => frame.rowsPatch ?? []);

const frameTypes = (ws: FakeWebSocket): string[] => ws.sent.map((raw) => (JSON.parse(raw) as { type: string }).type);

/** The `reset` flag on every `pokePart` the socket received, in order. */
const partResets = (ws: FakeWebSocket): (boolean | undefined)[] =>
    ws.sent
        .map((raw) => JSON.parse(raw) as { reset?: boolean; type: string })
        .filter((frame) => frame.type === "pokePart")
        .map((frame) => frame.reset);

describe("shardDO global-shape poll tier", () => {
    beforeEach(() => {
        harness = createSqliteExec();
        alarmBox.scheduled = null;
        alarmBox.failAt = null;
        alarmBox.releaseFailure = null;
    });

    it("seeds the current global membership as an insert-poke and arms the alarm", async () => {
        expect.assertions(4);

        const sockets: FakeWebSocket[] = [];
        const shard = new GlobalShapeShard(makeState(sockets), {});
        const ws = createFakeWebSocket();
        sockets.push(ws);

        shard.rows = [
            { doc: { _id: "t1", label: "a" }, id: "t1" },
            { doc: { _id: "t2", label: "b" }, id: "t2" },
        ];

        await subscribeShape(shard, ws);

        // The seed poke (start/part/end), then the ack last — the ack is sent only
        // after the shape resolves and seeds.
        expect(frameTypes(ws)).toStrictEqual(["pokeStart", "pokePart", "pokeEnd", "ack"]);

        const ops = pokeOps(ws);

        expect(ops).toHaveLength(2);
        expect(ops).toStrictEqual([
            { key: "t1", op: "insert", table: "things", value: expect.objectContaining({ _id: "t1", label: "a" }) },
            { key: "t2", op: "insert", table: "things", value: expect.objectContaining({ _id: "t2", label: "b" }) },
        ]);
        // The poll alarm is armed so the runtime will call `alarm()` to refresh.
        expect(alarmBox.scheduled).not.toBeNull();
    });

    /**
     * Defect #1 — a `.global()` shape re-seeds in FULL on every (re)subscribe, at
     * the same epoch and with no `baseCheckpoint`, so neither client-side guard
     * fires. The seed is inserts-only, so unless it says `reset` on the wire a
     * reconnecting tab merges it into what it still holds and keeps rendering
     * rows that were deleted while it was away — for the life of the tab.
     */
    it("flags the seed as a reset but never the poll-tick diff", async () => {
        expect.assertions(2);

        const sockets: FakeWebSocket[] = [];
        const shard = new GlobalShapeShard(makeState(sockets), {});
        const ws = createFakeWebSocket();

        sockets.push(ws);

        shard.rows = [{ doc: { _id: "t1", label: "a" }, id: "t1" }];
        await subscribeShape(shard, ws);

        expect(partResets(ws)).toStrictEqual([true]);

        ws.sent.length = 0;
        shard.rows = [{ doc: { _id: "t1", label: "b" }, id: "t1" }];
        await shard.alarm();

        // A poll-tick diff IS incremental — flagging it would make the client
        // throw away rows the diff never mentions.
        expect(partResets(ws)).toStrictEqual([undefined]);
    });

    it("fails an over-cap global shape closed: error frame, no poke, no armed alarm", async () => {
        expect.assertions(4);

        const sockets: FakeWebSocket[] = [];
        const shard = new GlobalShapeShard(makeState(sockets), {});
        const ws = createFakeWebSocket();
        sockets.push(ws);

        // One row past the membership cap — materializing it into a per-socket
        // snapshot is refused, so the subscription is rolled back and the client
        // gets a structured error (never an `ack` without data), and the poll alarm
        // is never armed for it.
        const cap = (ShardDO as unknown as { GLOBAL_SHAPE_MAX_ROWS: number }).GLOBAL_SHAPE_MAX_ROWS;

        shard.rows = Array.from({ length: cap + 1 }, (_, index) => {
            return { doc: { _id: `t${String(index)}` }, id: `t${String(index)}` };
        });

        await subscribeShape(shard, ws);

        // The refused shape errors instead of acking, and carries no seed poke.
        expect(frameTypes(ws)).toStrictEqual(["error"]);

        const errorFrame = ws.sent
            .map((raw) => JSON.parse(raw) as { code?: string; error?: { docsUrl?: string }; type?: string })
            .find((frame) => frame.type === "error");

        expect(errorFrame?.code).toBe("SHAPE_GLOBAL_TOO_LARGE");
        // A bare refusal never passes through `toErrorBody`, so the frame resolves the catalog link itself.
        expect(errorFrame?.error?.docsUrl).toBe("https://lunora.sh/docs/errors#shape_global_too_large");
        expect(alarmBox.scheduled).toBeNull();
    });

    it("reports an over-cap durable snapshot even though it is the first durable write", async () => {
        expect.assertions(3);

        const sockets: FakeWebSocket[] = [];
        const shard = new GlobalShapeShard(makeState(sockets), {});
        const ws = createFakeWebSocket();
        sockets.push(ws);

        // Under the ROW cap but past the CHARACTER cap: few rows, very wide ones.
        // That is the shape whose report was swallowed — `writeGlobalShapeSnapshot`
        // refuses it on its very FIRST durable write, so the availability flag the
        // log used to be gated on had never been set true, and the message naming
        // the subscription surfaced only if a later hibernation eviction happened
        // to flip it.
        shard.rows = Array.from({ length: 12 }, (_, index) => {
            return { doc: { _id: `w${String(index)}`, blob: "x".repeat(100_000) }, id: `w${String(index)}` };
        });

        // A durable connection id is what makes the persist attempt happen at all
        // — `saveGlobalSnapshot` no-ops without one, which is the in-memory-only
        // harness mode.
        ws.attachment = { connectionId: "conn-1", subs: {} };

        await subscribeShape(shard, ws);

        // The subscription itself still succeeds — the in-memory baseline carries
        // it, which is exactly why the failed persist was invisible.
        expect(frameTypes(ws)).toContain("pokeStart");

        // `logs` is private and there is no public drain on this surface — the
        // recorded diagnostic IS the observable behaviour being asserted.
        const recorded = (shard as unknown as { logs: { entries: () => { functionPath?: string; message: string }[] } }).logs.entries();
        const snapshotErrors = recorded.filter((entry) => (entry.functionPath ?? "").startsWith("shape:snapshot:"));

        expect(snapshotErrors).toHaveLength(1);
        expect(snapshotErrors[0]?.message).toContain("past the");
    });

    it("pokes only the diff (insert / update / delete) on an alarm tick", async () => {
        expect.assertions(2);

        const sockets: FakeWebSocket[] = [];
        const shard = new GlobalShapeShard(makeState(sockets), {});
        const ws = createFakeWebSocket();
        sockets.push(ws);

        shard.rows = [
            { doc: { _id: "t1", label: "a" }, id: "t1" },
            { doc: { _id: "t2", label: "b" }, id: "t2" },
        ];
        await subscribeShape(shard, ws);
        ws.sent.length = 0;

        // t1 changes, t2 vanishes, t3 joins.
        shard.rows = [
            { doc: { _id: "t1", label: "a2" }, id: "t1" },
            { doc: { _id: "t3", label: "c" }, id: "t3" },
        ];

        await shard.alarm();

        expect(frameTypes(ws)).toStrictEqual(["pokeStart", "pokePart", "pokeEnd"]);
        expect(pokeOps(ws)).toStrictEqual([
            { key: "t1", op: "update", table: "things", value: expect.objectContaining({ label: "a2" }) },
            { key: "t3", op: "insert", table: "things", value: expect.objectContaining({ _id: "t3", label: "c" }) },
            { key: "t2", op: "delete", table: "things" },
        ]);
    });

    it("sends no poke on an alarm tick when membership is unchanged", async () => {
        expect.assertions(1);

        const sockets: FakeWebSocket[] = [];
        const shard = new GlobalShapeShard(makeState(sockets), {});
        const ws = createFakeWebSocket();
        sockets.push(ws);

        shard.rows = [{ doc: { _id: "t1", label: "a" }, id: "t1" }];
        await subscribeShape(shard, ws);
        ws.sent.length = 0;

        await shard.alarm();

        expect(ws.sent).toStrictEqual([]);
    });

    it("re-arms the alarm while a global shape stays subscribed", async () => {
        expect.assertions(1);

        const sockets: FakeWebSocket[] = [];
        const shard = new GlobalShapeShard(makeState(sockets), {});
        const ws = createFakeWebSocket();
        sockets.push(ws);

        shard.rows = [{ doc: { _id: "t1" }, id: "t1" }];
        await subscribeShape(shard, ws);
        alarmBox.scheduled = null; // clear the seed-time arm

        await shard.alarm();

        // Still one global subscriber ⇒ the alarm is re-armed for the next tick.
        expect(alarmBox.scheduled).not.toBeNull();
    });

    it("survives hibernation: a fresh instance pokes a delete from the durable baseline", async () => {
        expect.assertions(2);

        // Production shards run `runShardMigrations` (which creates this table) via
        // the codegen subclass; the base test shard's `ensureMigrated` is a no-op,
        // so create the durable snapshot table by hand to exercise the durable path.
        migrateGlobalShapeSnapshot(harness.sql);

        const sockets: FakeWebSocket[] = [];
        const shard = new GlobalShapeShard(makeState(sockets), {});
        const ws = createFakeWebSocket();
        // A connection id (minted at upgrade in production) keys the durable
        // baseline; without it the snapshot stays in-memory only.
        ws.attachment = { connectionId: "conn-1", subs: {} };
        sockets.push(ws);

        shard.rows = [
            { doc: { _id: "t1", label: "a" }, id: "t1" },
            { doc: { _id: "t2", label: "b" }, id: "t2" },
        ];
        await subscribeShape(shard, ws);

        // Simulate a hibernation eviction: the in-memory snapshot cache is gone,
        // but the durable table + the socket's serialized attachment survive. A
        // brand-new DO instance over the same state + sql is what the runtime wakes.
        const wokenSockets: FakeWebSocket[] = [ws];
        const woken = new GlobalShapeShard(makeState(wokenSockets), {});

        // t2 was deleted from the global backend while the DO slept.
        woken.rows = [{ doc: { _id: "t1", label: "a" }, id: "t1" }];
        ws.sent.length = 0;

        await woken.alarm();

        // The durable baseline still carried t2, so the diff emits its delete —
        // without persistence the empty cold cache would miss it (phantom row).
        expect(frameTypes(ws)).toStrictEqual(["pokeStart", "pokePart", "pokeEnd"]);
        expect(pokeOps(ws)).toStrictEqual([{ key: "t2", op: "delete", table: "things" }]);
    });

    it("a lost durable baseline re-seeds with `reset` instead of diffing against an empty one", async () => {
        expect.assertions(3);

        migrateGlobalShapeSnapshot(harness.sql);

        const sockets: FakeWebSocket[] = [];
        const shard = new GlobalShapeShard(makeState(sockets), {});
        const ws = createFakeWebSocket();

        ws.attachment = { connectionId: "conn-1", subs: {} };
        sockets.push(ws);

        shard.rows = [
            { doc: { _id: "t1", label: "a" }, id: "t1" },
            { doc: { _id: "t2", label: "b" }, id: "t2" },
        ];
        await subscribeShape(shard, ws);

        // The baseline row is GONE while the subscription is still live — what a
        // swallowed persist failure leaves behind (the snapshot write threw, the
        // in-memory cache advanced past it anyway, and the eviction took that copy
        // with it). Deleting the row reproduces that state exactly.
        harness.sql.exec(`DELETE FROM "__global_shape_snapshot"`);

        const woken = new GlobalShapeShard(makeState([ws]), {});

        // t2 left the global backend while the DO slept.
        woken.rows = [{ doc: { _id: "t1", label: "a" }, id: "t1" }];
        ws.sent.length = 0;

        await woken.alarm();

        // Diffing against a fabricated empty baseline can emit an `insert` for
        // every surviving row and a `delete` for none, so t2 would have stayed on
        // the client for the life of the tab. `reset` is the one frame that drops
        // what the client still holds.
        expect(partResets(ws)).toStrictEqual([true]);
        expect(pokeOps(ws)).toStrictEqual([{ key: "t1", op: "insert", table: "things", value: expect.objectContaining({ _id: "t1", label: "a" }) }]);

        // And the recovered baseline persists, so the next tick is an ordinary diff again.
        ws.sent.length = 0;
        woken.rows = [];
        await woken.alarm();

        expect(pokeOps(ws)).toStrictEqual([{ key: "t1", op: "delete", table: "things" }]);
    });

    it("does not re-arm the alarm once the global shape is unsubscribed", async () => {
        expect.assertions(2);

        const sockets: FakeWebSocket[] = [];
        const shard = new GlobalShapeShard(makeState(sockets), {});
        const ws = createFakeWebSocket();
        sockets.push(ws);

        shard.rows = [{ doc: { _id: "t1" }, id: "t1" }];
        await subscribeShape(shard, ws);
        ws.sent.length = 0;

        await shard.webSocketMessage(ws as unknown as WebSocket, JSON.stringify({ id: "g1", type: "shape_unsubscribe" }));
        alarmBox.scheduled = null;

        await shard.alarm();

        // No global subscribers remain ⇒ the alarm is not re-armed and the DO idles.
        expect(alarmBox.scheduled).toBeNull();
        expect(pokeOps(ws)).toStrictEqual([]);
    });

    it("contains one socket's poll failure: pokes the healthy socket and still re-arms", async () => {
        expect.assertions(3);

        const sockets: FakeWebSocket[] = [];
        const shard = new FlakyGlobalShard(makeState(sockets), {});
        const ok = createFakeWebSocket();

        ok.attachment = { subs: {}, userId: "ok" };

        const boom = createFakeWebSocket();

        boom.attachment = { subs: {}, userId: "boom" };
        sockets.push(ok, boom);

        shard.rows = [{ doc: { _id: "t1", label: "a" }, id: "t1" }];
        await subscribeShape(shard, ok);
        await subscribeShape(shard, boom);
        ok.sent.length = 0;
        boom.sent.length = 0;

        // The global backend starts rejecting reads for `boom` only, and t1 changes.
        shard.failUserId = "boom";
        shard.rows = [{ doc: { _id: "t1", label: "a2" }, id: "t1" }];
        alarmBox.scheduled = null;

        await shard.alarm();

        // The healthy socket still receives the update...
        expect(pokeOps(ok)).toStrictEqual([{ key: "t1", op: "update", table: "things", value: expect.objectContaining({ label: "a2" }) }]);
        // ...the failing socket's read is contained (no frames leak)...
        expect(boom.sent).toStrictEqual([]);
        // ...and the alarm re-arms despite the failure, so polling survives.
        expect(alarmBox.scheduled).not.toBeNull();
    });

    it("skips a tick whose changelog reports no change to the shape's table", async () => {
        expect.assertions(2);

        const sockets: FakeWebSocket[] = [];
        const shard = new ChangeFeedGlobalShard(makeState(sockets), {});
        const ws = createFakeWebSocket();

        sockets.push(ws);
        shard.rows = [{ doc: { _id: "t1", label: "a" }, id: "t1" }];
        await subscribeShape(shard, ws);

        ws.sent.length = 0;

        // First tick adopts the cursor (nothing to compare against yet).
        await shard.alarm();

        const afterFirst = shard.reads;

        // `changedTables` is now empty, so the next tick can prove `things` did not
        // move — and must not drain its membership to establish that.
        await shard.alarm();

        expect(shard.reads).toBe(afterFirst);
        expect(pokeOps(ws)).toStrictEqual([]);
    });

    it("re-reads unconditionally on the tick after a contained failure", async () => {
        expect.assertions(2);

        const sockets: FakeWebSocket[] = [];
        const shard = new ChangeFeedGlobalShard(makeState(sockets), {});
        const ws = createFakeWebSocket();

        sockets.push(ws);
        shard.rows = [{ doc: { _id: "t1", label: "a" }, id: "t1" }];
        await subscribeShape(shard, ws);
        await shard.alarm();
        ws.sent.length = 0;

        // A change lands, and the read for it fails. The tick's cursor has already
        // consumed the changelog rows that reported it, so nothing will ever mark
        // `things` changed again — without a forced resync this socket would hold a
        // stale membership until GLOBAL_SHAPE_RESYNC_MS elapsed.
        shard.rows = [{ doc: { _id: "t1", label: "a2" }, id: "t1" }];
        shard.changedTables = ["things"];
        shard.failNextRead = true;
        await shard.alarm();

        expect(pokeOps(ws)).toStrictEqual([]);

        // The next tick reports NO changed tables, and the update still lands.
        await shard.alarm();

        expect(pokeOps(ws)).toStrictEqual([{ key: "t1", op: "update", table: "things", value: expect.objectContaining({ label: "a2" }) }]);
    });

    it("never shares one tick's global read between two identities", async () => {
        expect.assertions(2);

        const sockets: FakeWebSocket[] = [];
        const shard = new FlakyGlobalShard(makeState(sockets), {});
        const alice = createFakeWebSocket();

        alice.attachment = { subs: {}, userId: "alice" };

        const bob = createFakeWebSocket();

        bob.attachment = { subs: {}, userId: "bob" };
        sockets.push(alice, bob);

        shard.rows = [{ doc: { _id: "t1", label: "a" }, id: "t1" }];
        await subscribeShape(shard, alice);
        await subscribeShape(shard, bob);
        alice.sent.length = 0;
        bob.sent.length = 0;

        // The per-tick read cache exists to collapse duplicate reads, but the
        // `.global()` writer is built per caller — an app's own `d1` factory may
        // scope rows by identity — so two identities are never the same read.
        // `bob`'s read fails; if the cache had keyed on the predicate alone,
        // `alice`'s rows would have been handed to him.
        shard.failUserId = "bob";
        shard.rows = [{ doc: { _id: "t1", label: "a2" }, id: "t1" }];
        alarmBox.scheduled = null;

        await shard.alarm();

        expect(pokeOps(alice)).toStrictEqual([{ key: "t1", op: "update", table: "things", value: expect.objectContaining({ label: "a2" }) }]);
        expect(bob.sent).toStrictEqual([]);
    });

    it("contains a throwing resolveShape on an alarm tick and still re-arms", async () => {
        expect.assertions(2);

        const sockets: FakeWebSocket[] = [];
        const shard = new FlakyGlobalShard(makeState(sockets), {});
        const ws = createFakeWebSocket();

        sockets.push(ws);

        shard.rows = [{ doc: { _id: "t1", label: "a" }, id: "t1" }];
        await subscribeShape(shard, ws);
        ws.sent.length = 0;

        // resolveShape now throws (e.g. a revoked-policy lookup blowing up).
        shard.failResolve = true;
        alarmBox.scheduled = null;

        await shard.alarm();

        // No poke leaks from the throwing resolve...
        expect(ws.sent).toStrictEqual([]);
        // ...but the shape stays counted, so the alarm re-arms and retries next tick.
        expect(alarmBox.scheduled).not.toBeNull();
    });

    it("pulls a far-off pending alarm in when a fresh global-shape seed needs the poll floor", async () => {
        expect.assertions(2);

        const sockets: FakeWebSocket[] = [];
        const shard = new SourcedGlobalShapeShard(makeState(sockets), {});
        const startedAt = Date.now();

        // A tick with no global subscribers: only the external-source tier has
        // pending work, and it is not due for an hour, so the shared alarm is
        // re-armed way out there.
        shard.sourceDueAt = startedAt + 3_600_000;
        await shard.alarm();

        expect(alarmBox.scheduled).toBeGreaterThan(startedAt + 3_500_000);

        // A client now subscribes a global shape. Its membership can only be
        // polled, so the seed must pull the shared alarm back to the 2 s floor —
        // a pending-but-distant alarm is not "already scheduled" for this caller.
        const ws = createFakeWebSocket();

        sockets.push(ws);
        shard.rows = [{ doc: { _id: "t1", label: "a" }, id: "t1" }];

        await subscribeShape(shard, ws);

        expect(alarmBox.scheduled).toBeLessThanOrEqual(Date.now() + 2000);
    });

    it("leaves a concurrently armed earlier target alone when its own arm fails", async () => {
        expect.assertions(2);

        const sockets: FakeWebSocket[] = [];
        const shard = new GlobalShapeShard(makeState(sockets), {});
        const poll = (shard as unknown as { scheduleGlobalPoll: (atMs?: number) => Promise<void> }).scheduleGlobalPoll.bind(shard);
        const startedAt = Date.now();

        await poll(startedAt + 60_000);

        expect(alarmBox.scheduled).toBe(startedAt + 60_000);

        // This arm hangs mid-`await`. While it does, a global-shape seed arms an
        // EARLIER wake, which succeeds — the host now really is set to +2 s.
        alarmBox.failAt = startedAt + 30_000;

        const failing = poll(startedAt + 30_000);

        await poll(startedAt + 2000);
        alarmBox.releaseFailure?.();
        await failing;
        alarmBox.failAt = null;

        // The failed arm must not restore its own pending time over that: doing
        // so leaves the bookkeeping claiming +60 s, so this request looks like an
        // improvement and pushes the real wake out by 28 seconds.
        await poll(startedAt + 30_000);

        expect(alarmBox.scheduled).toBe(startedAt + 2000);
    });
});
