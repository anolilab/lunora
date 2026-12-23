import { LunoraError } from "@lunora/errors";
import type { DatabaseWriterLike, SocketAttachment, SubscriptionIdentity } from "@lunora/shard-engine";
import { ADMIN_FUNCTIONS, advanceClientWatermark, createShardCtxDb, runShardMigrations } from "@lunora/shard-engine";
import { encodeWire } from "@lunora/wire";
import { afterEach, describe, expect, it, vi } from "vitest";

import { claimsFingerprint } from "../../../shared/claims-fingerprint";
import type { ShardDOState, SubscriptionOutcome } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import messagesSchema from "./_helpers/messages-schema";
import type { Frame } from "./_helpers/relay-rig";
import { isValue, makeRelayRig, OWNER } from "./_helpers/relay-rig";

/**
 * Live queries, connection hooks and whisper authorizers on a relay-held socket. The relay holds the socket and its
 * subscriptions; every row lives on the owner, so the owner runs the app's code. Both DOs run for real against their own
 * SQLite, and the namespace binding routes each to the other in-process.
 */

/** A `.global()` table: outside both DOs' storage, and moved by a writer neither of them sees. */
const globalStore = { count: 0, seq: 1 };

class QueryShard extends ShardDO {
    public readonly rawSql: Parameters<typeof runShardMigrations>[0];

    /** The user each query run was given, in order. */
    public readonly runs: (string | undefined)[] = [];

    public readonly hookCalls: { args: Record<string, unknown>; functionPath: string }[] = [];

    public whisperVerdict = true;

    /** Awaited by a run after it has read its rows, so a test can act while the result is on its way. */
    public beforeAnswer: ((userId: string | undefined) => Promise<void>) | undefined;

    /** The D1 bookmark each run was told to read at. */
    public readonly bookmarks: (string | undefined)[] = [];

    /** External-source polls this DO ran. */
    public sourcePolls = 0;

    /** `onQueryChange` reactors this DO ran. */
    public reactorRuns = 0;

    private writer: DatabaseWriterLike | undefined;

    public constructor(state: ShardDOState, env: unknown) {
        super(state, env);
        this.rawSql = state.storage.sql as unknown as Parameters<typeof runShardMigrations>[0];
        runShardMigrations(this.rawSql, messagesSchema, { cdc: true });
    }

    public override async handleRpc(functionPath: string, args: Record<string, unknown>): Promise<unknown> {
        if (functionPath.startsWith("hooks:")) {
            this.hookCalls.push({ args, functionPath });

            return functionPath === "hooks:whisper" ? this.whisperVerdict : undefined;
        }

        this.writer ??= createShardCtxDb({
            broadcast: () => undefined,
            cdc: true,
            clock: () => 1_700_000_000_000,
            schema: messagesSchema,
            sql: this.rawSql,
        });
        await this.writer.insert("messages", { _id: args["id"], authorId: args["owner"], channelId: "c1", text: args["id"] }, { allowExplicitId: true });
        this.recordChangedTable("messages");

        return undefined;
    }

    /** `broadcastDelta` is a subclass hook; a test plays the subclass that calls it. */
    public publishDelta(delta: Parameters<ShardDO["broadcastDelta"]>[0]): void {
        this.broadcastDelta(delta);
    }

    protected override async executeSubscription(
        functionPath: string,
        args: Record<string, unknown>,
        identity?: SubscriptionIdentity,
        refreshBookmark?: string,
    ): Promise<SubscriptionOutcome | null> {
        if (functionPath === "profiles:count") {
            this.runs.push(identity?.userId);
            this.bookmarks.push(refreshBookmark);

            return { result: { count: globalStore.count }, tables: new Set(["profiles"]) };
        }

        if (functionPath === "items:unknown") {
            return null;
        }

        this.runs.push(identity?.userId);

        if (functionPath === "items:denied") {
            throw new LunoraError("FORBIDDEN", "members only");
        }

        if (functionPath === "items:broken") {
            throw new Error("secret internals");
        }

        const rows = this.rawSql.exec<{ __doc__: string }>(`SELECT "__doc__" FROM "messages" ORDER BY "id"`).toArray();
        const items = rows.map((row) => JSON.parse(row.__doc__) as { authorId: string; text: string });
        const limit = typeof args["limit"] === "bigint" ? Number(args["limit"]) : items.length;

        if (functionPath === "items:mine") {
            this.noteIdentityRead(functionPath);
        }

        await this.beforeAnswer?.(identity?.userId);

        const visible = functionPath === "items:mine" ? items.filter((item) => item.authorId === identity?.userId) : items;

        return { identityTracked: true, result: { texts: visible.slice(0, limit).map((item) => item.text) }, tables: new Set(["messages"]) };
    }

    protected override runReactor(): Promise<undefined> {
        this.reactorRuns += 1;

        return Promise.resolve(undefined);
    }

    protected override pollExternalSources(): Promise<number | undefined> {
        this.sourcePolls += 1;

        return Promise.resolve(undefined);
    }

    // eslint-disable-next-line class-methods-use-this -- test fixture: one fixed global table
    protected override polledGlobalTables(): ReadonlySet<string> {
        return new Set(["profiles"]);
    }

    // eslint-disable-next-line class-methods-use-this -- test fixture: the changelog of the shared store
    protected override readGlobalChangedTables(sinceSeq: number): Promise<{ bookmark?: string; cursor: number; tables: string[] }> {
        return Promise.resolve({
            bookmark: `bookmark-${String(globalStore.seq)}`,
            cursor: globalStore.seq,
            tables: globalStore.seq > sinceSeq ? ["profiles"] : [],
        });
    }

    // eslint-disable-next-line class-methods-use-this -- test fixture: a fixed manifest
    protected override lifecycleHookPaths(event: string): ReadonlyArray<string> {
        return ["connect", "disconnect", "reactor", "whisper"].includes(event) ? [`hooks:${event}`] : [];
    }
}

describe("shardDO live queries on a relay", () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    const makeRig = (env: Record<string, unknown> = {}) => {
        const rig = makeRelayRig((_role, state, shardEnv) => new QueryShard(state, shardEnv), env);
        const add = async (id: string, owner = "user-a"): Promise<void> => {
            const response = await rig.peers.owner.fetch(
                new Request("https://owner.internal/rpc", {
                    body: JSON.stringify({ args: { id, owner }, functionPath: "items:add" }),
                    headers: { "content-type": "application/json" },
                    method: "POST",
                }),
            );

            if (!response.ok) {
                throw new Error(`write failed: ${await response.text()}`);
            }
        };

        return { ...rig, add };
    };

    const subscribe = (functionPath: string, extra: Record<string, unknown> = {}, id = "s1"): Record<string, unknown> => {
        return { id, query: { args: {}, functionPath, ...extra }, type: "subscribe" };
    };

    it("answers a subscribe with the owner's rows, then with every later write", async () => {
        expect.assertions(5);

        const rig = makeRig();

        await rig.add("a1");

        const { send, socket } = rig.open({ userId: "user-a" });

        await send(subscribe("items:all"));

        const [seed] = await socket.until("s1", isValue);

        expect(socket.frames[0]).toStrictEqual({ id: "s1", type: "ack" });
        expect(seed?.data).toStrictEqual({ texts: ["a1"] });

        await rig.add("a2");

        const values = await socket.until("s1", isValue, 2);

        expect(values[1]?.data).toStrictEqual({ texts: ["a1", "a2"] });
        // The position is the owner's: a cursor from the relay's own empty log could never be resumed from.
        expect(values[1]?.cursor).toBeGreaterThan(seed?.cursor ?? Number.POSITIVE_INFINITY);
        expect(rig.peers.relay.runs).toStrictEqual([]);
    });

    it("leaves the reactors watching a written table to the owner", async () => {
        expect.assertions(1);

        const rig = makeRig();
        const { send, socket } = rig.open({});

        await send(subscribe("items:all"));
        await rig.add("a1");
        await socket.value("s1", 2);
        // A DO runs its reactors after its live queries, so the first write's are done once the second one's value is out.
        await rig.add("a2");
        await socket.value("s1", 3);

        expect([rig.peers.owner.reactorRuns, rig.peers.relay.reactorRuns]).toStrictEqual([2, 0]);
    });

    it("runs each socket's query under its own identity, and never shares a caller-scoped result", async () => {
        expect.assertions(6);

        const rig = makeRig();

        await rig.add("a1", "user-a");
        await rig.add("b1", "user-b");

        const alice = rig.open({ userId: "user-a" });
        const bob = rig.open({ userId: "user-b" });
        const anonymous = rig.open({});

        await Promise.all([alice, bob, anonymous].map(async ({ send }) => send(subscribe("items:mine"))));

        await expect(alice.socket.value("s1")).resolves.toStrictEqual({ texts: ["a1"] });
        await expect(bob.socket.value("s1")).resolves.toStrictEqual({ texts: ["b1"] });
        await expect(anonymous.socket.value("s1")).resolves.toStrictEqual({ texts: [] });

        await rig.add("b2", "user-b");

        await expect(bob.socket.value("s1", 2)).resolves.toStrictEqual({ texts: ["b1", "b2"] });
        expect(alice.socket.frames.filter((frame) => isValue(frame))).toHaveLength(1);
        expect(anonymous.socket.frames.filter((frame) => isValue(frame))).toHaveLength(1);
    });

    it("runs a query that reads no caller once for all the relay's sockets", async () => {
        expect.assertions(2);

        const rig = makeRig();
        const sockets = Array.from({ length: 20 }, (_, index) => rig.open({ userId: `user-${String(index)}` }));

        await sockets[0]?.send(subscribe("items:all"));
        await Promise.all(sockets.slice(1).map(async ({ send }) => send(subscribe("items:all"))));
        rig.peers.owner.runs.length = 0;
        rig.posts.length = 0;

        await rig.add("a1");
        await Promise.all(sockets.map(async ({ socket }) => socket.until("s1", isValue, 2)));

        expect(rig.peers.owner.runs).toHaveLength(1);
        expect(rig.posts.filter((type) => type === "relay_query_run")).toHaveLength(1);
    });

    it("decodes wire-typed arguments on the owner", async () => {
        expect.assertions(1);

        const rig = makeRig();

        await rig.add("a1");
        await rig.add("a2");

        const { send, socket } = rig.open({});

        await send(subscribe("items:all", { args: encodeWire({ limit: 1n }) }));

        await expect(socket.value("s1")).resolves.toStrictEqual({ texts: ["a1"] });
    });

    it("stops after an unsubscribe, also one that arrives while the owner is still running the query", async () => {
        expect.assertions(2);

        const rig = makeRig();
        const { send, socket } = rig.open({});

        await send(subscribe("items:all"));
        await socket.until("s1", isValue);
        await send({ id: "s1", type: "unsubscribe" });

        rig.peers.owner.beforeAnswer = async () => {
            rig.peers.owner.beforeAnswer = undefined;
            await send({ id: "s2", type: "unsubscribe" });
        };
        await send(subscribe("items:all", {}, "s2"));
        await rig.add("a1");

        // A third subscription is the milestone: it has seen the write the other two must not have been sent.
        await send(subscribe("items:all", {}, "s3"));
        await socket.until("s3", isValue);

        expect(socket.frames.filter((frame) => frame.id === "s1" && isValue(frame))).toHaveLength(1);
        expect(socket.frames.filter((frame) => frame.id === "s2" && isValue(frame))).toHaveLength(0);
    });

    it("keeps nothing of a socket that closed while the owner was running its query, and leaves the owner's relay set", async () => {
        expect.assertions(2);

        const rig = makeRig();
        const { close, send, socket } = rig.open({});

        rig.peers.owner.beforeAnswer = async () => {
            rig.peers.owner.beforeAnswer = undefined;
            await close();
        };
        await send(subscribe("items:all"));

        expect(socket.deserializeAttachment()).toBeUndefined();

        rig.posts.length = 0;
        await rig.add("a1");

        expect(rig.posts).toStrictEqual([]);
    });

    it("resumes from the owner's changelog, and re-sends the value once a read table moved", async () => {
        expect.assertions(4);

        const rig = makeRig();

        await rig.add("a1");

        // The cursor is read on the owner, then presented to a relay: a promotion between a disconnect and its reconnect.
        const before = rig.open({ userId: "user-a" }, "owner");

        await before.send(subscribe("items:all"));

        const [held] = await before.socket.until("s1", isValue);
        const since = { sinceClaims: claimsFingerprint("user-a", undefined), sinceEpoch: held?.epoch, sinceSeq: held?.cursor };
        const current = rig.open({ userId: "user-a" });

        await current.send(subscribe("items:all", since));

        expect(current.socket.frames.map((frame) => frame.type)).toStrictEqual(["ack", "resume"]);
        expect(current.socket.frames[1]).toMatchObject({ cursor: held?.cursor, epoch: held?.epoch });

        await rig.add("a2");

        const stale = rig.open({ userId: "user-a" });

        await stale.send(subscribe("items:all", since));

        await expect(stale.socket.value("s1")).resolves.toStrictEqual({ texts: ["a1", "a2"] });
        // The resumed socket is live too, not only acknowledged.
        await expect(current.socket.value("s1")).resolves.toStrictEqual({ texts: ["a1", "a2"] });
    });

    it("keeps delivering after the relay and the owner each lost their memory", async () => {
        expect.assertions(2);

        const rig = makeRig();
        const { send, socket } = rig.open({ userId: "user-a" });

        await send(subscribe("items:mine"));
        await socket.until("s1", isValue);

        rig.hibernateRelay();
        await rig.add("a1");

        await expect(socket.value("s1", 2)).resolves.toStrictEqual({ texts: ["a1"] });

        // Both at once: neither DO has been told its binding by a request, so each reads back the one it recorded.
        rig.hibernateOwner();
        rig.hibernateRelay();
        await rig.add("a2");

        await expect(socket.value("s1", 3)).resolves.toStrictEqual({ texts: ["a1", "a2"] });
    });

    it("serves owner-held and relay-held sockets side by side, whatever the shard would tell a new connection", async () => {
        expect.assertions(3);

        const rig = makeRig({ LUNORA_RELAY_COLLAPSE_THRESHOLD: "1", LUNORA_RELAY_THRESHOLD: "2" });
        const relayCount = async (): Promise<number> => {
            const response = await rig.peers.owner.fetch(new Request("https://owner.internal/_lunora/route"));

            const body: { relayCount: number } = await response.json();

            return body.relayCount;
        };
        const local = rig.open({}, "owner");
        const held = rig.open({});

        await local.send(subscribe("items:all"));
        await held.send(subscribe("items:all"));

        // Never promoted, or collapsed again: a relay that still holds sockets goes on serving them.
        await expect(relayCount()).resolves.toBe(0);

        await rig.add("a1");

        await expect(local.socket.value("s1", 2)).resolves.toStrictEqual({ texts: ["a1"] });
        await expect(held.socket.value("s1", 2)).resolves.toStrictEqual({ texts: ["a1"] });
    });

    it("carries the subscriber's own mutation watermark from the owner", async () => {
        expect.assertions(1);

        const rig = makeRig();

        advanceClientWatermark(rig.peers.owner.rawSql, "user-a", "client-1", 7);

        const { send, socket } = rig.open({ clientId: "client-1", userId: "user-a" });

        await send(subscribe("items:all"));

        const [seed] = await socket.until("s1", isValue);

        expect(seed?.lastMutationId).toBe(7);
    });

    it("refuses with the owner's error, and hides one the owner redacted", async () => {
        expect.assertions(4);

        const report = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const rig = makeRig();
        const { send, socket } = rig.open({});

        await send(subscribe("items:denied"));
        await send(subscribe("items:broken", {}, "s2"));

        const isError = (frame: Frame): boolean => frame.type === "error";

        const [denied] = await socket.until("s1", isError);
        const [broken] = await socket.until("s2", isError);

        expect(denied?.error).toMatchObject({ code: "FORBIDDEN", message: "members only" });
        expect(broken?.error).toMatchObject({ code: "SUBSCRIPTION_SEED_FAILED", message: "subscription seed failed" });
        expect(JSON.stringify(socket.frames)).not.toContain("secret internals");
        expect(report).toHaveBeenCalledWith(expect.stringContaining("items:broken"), expect.objectContaining({ message: "secret internals" }));
    });

    it("tells the client when to ask again if the owner does not answer", async () => {
        expect.assertions(1);

        const rig = makeRig();
        const { send, socket } = rig.open({});

        rig.drop.matches = (type) => type === "relay_query_run";
        await send(subscribe("items:all"));

        const [refusal] = await socket.until("s1", (frame) => frame.type === "error");

        expect(refusal?.error).toMatchObject({ code: "SHARD_UNAVAILABLE", retryAfterMs: 1000 });
    });

    it("spreads large results over several replies instead of gathering them all in one", async () => {
        expect.assertions(3);

        const rig = makeRig({ LUNORA_SUBSCRIPTION_MAX_RESULT_CHARS: "4000000" });
        const users = Array.from({ length: 24 }, (_, index) => `user-${String(index)}`);

        for (const user of users) {
            // eslint-disable-next-line no-await-in-loop -- one shard takes one write at a time
            await rig.add(user.padEnd(1_000_000, "x"), user);
        }

        rig.posts.length = 0;

        const sockets = users.map((userId) => rig.open({ userId }));

        await Promise.all(sockets.map(async ({ send }) => send(subscribe("items:mine"))));

        const values = await Promise.all(sockets.map(async ({ socket }) => socket.value("s1")));
        const replies = rig.posts.filter((type) => type === "relay_query_run").length;

        expect(values.map((value) => (value as { texts: string[] }).texts.map((text) => text.slice(0, text.indexOf("x"))))).toStrictEqual(
            users.map((user) => [user]),
        );
        // Eight results of a million characters fit the 8 MiB reply, so 24 take three.
        expect(replies).toBe(3);
        // A full reply starts no more runs, so only those already in flight are run again: at most eight per reply but the last.
        expect(rig.peers.owner.runs.length).toBeLessThanOrEqual(24 + 8 + 8);
    });

    it("delivers what the owner finished when one query of a batch hangs, and has only the rest ask again", async () => {
        expect.assertions(3);

        vi.useFakeTimers();

        const rig = makeRig();
        const alice = rig.open({ userId: "user-a" });
        const bob = rig.open({ userId: "user-b" });

        rig.peers.owner.beforeAnswer = async (userId) => {
            if (userId === "user-b") {
                await new Promise<void>(() => {
                    /* never answers */
                });
            }
        };

        const sent = Promise.all([alice, bob].map(async ({ send }) => send(subscribe("items:mine"))));

        await vi.advanceTimersByTimeAsync(8001);
        await sent;

        const [refusal] = await bob.socket.until("s1", (frame) => frame.type === "error");

        await expect(alice.socket.value("s1")).resolves.toStrictEqual({ texts: [] });
        expect(refusal?.error).toMatchObject({ code: "SHARD_UNAVAILABLE", retryAfterMs: 1000 });
        expect(rig.posts.filter((type) => type === "relay_query_run")).toHaveLength(1);
    });

    it("stays registered when a detach from before its socket arrives after its query", async () => {
        expect.assertions(2);

        const rig = makeRig();
        const { send, socket } = rig.open({});

        // The attach that would outrank the late detach is lost, so the query run has to.
        rig.drop.matches = (type) => type === "relay_attach";
        await send(subscribe("items:all"));
        await socket.value("s1");

        const late = await rig.peers.owner.fetch(
            new Request("https://owner.internal/_lunora/relay", { body: JSON.stringify({ relayIndex: 0, seq: 1, type: "relay_detach" }), method: "POST" }),
        );

        await rig.add("a1");

        expect(late.status).toBe(409);
        await expect(socket.value("s1", 2)).resolves.toStrictEqual({ texts: ["a1"] });
    });

    it("sends a change the relay missed again from the owner's alarm", async () => {
        expect.assertions(4);

        const rig = makeRig();
        const { send, socket } = rig.open({});

        await send(subscribe("items:all"));
        await socket.until("s1", isValue);

        rig.drop.matches = (type) => type === "relay_tables_changed";
        await rig.add("a1");

        expect(rig.alarms).toHaveLength(1);
        expect(socket.frames.filter((frame) => isValue(frame))).toHaveLength(1);

        rig.drop.matches = undefined;
        // The write and the alarm are durable, so what the owner owes must be too.
        rig.hibernateOwner();
        await rig.peers.owner.alarm();

        await expect(socket.value("s1", 2)).resolves.toStrictEqual({ texts: ["a1"] });

        // Confirmed, so nothing is owed and the alarm is not armed again.
        await rig.peers.owner.alarm();

        expect(rig.alarms).toHaveLength(1);
    });

    it("polls the global changelog for its own sockets, and has the owner re-run at the poll's bookmark", async () => {
        expect.assertions(6);

        const rig = makeRig();
        const { send, socket } = rig.open({ userId: "user-a" });

        await send(subscribe("profiles:count"));

        await expect(socket.value("s1")).resolves.toStrictEqual({ count: 0 });
        expect(rig.alarms).toHaveLength(1);

        await rig.peers.relay.alarm();
        globalStore.count = 1;
        globalStore.seq += 1;
        await rig.peers.relay.alarm();

        await expect(socket.value("s1", 2)).resolves.toStrictEqual({ count: 1 });
        expect(rig.peers.owner.bookmarks.at(-1)).toBe("bookmark-2");
        expect(rig.peers.relay.runs).toStrictEqual([]);
        // The relay's alarm is for its sockets: a source poll there would resolve its tenant from the relay's own name.
        expect(rig.peers.relay.sourcePolls).toBe(0);
    });

    it("runs an admin read on the owner, and only for a socket the owner accepts as admin", async () => {
        expect.assertions(2);

        const rig = makeRig({ LUNORA_ADMIN_TOKEN: "root-token" });

        await rig.add("a1");

        const adminBinding = await (rig.peers.owner as unknown as { currentAdminBinding: () => Promise<string> }).currentAdminBinding();
        const { send, socket } = rig.open({ admin: true, adminBinding });

        await send(subscribe(ADMIN_FUNCTIONS.readTablePage, { args: { table: "messages" } }));

        expect(JSON.stringify(await socket.value("s1"))).toContain("a1");

        const forged = await rig.peers.owner.fetch(
            new Request("https://owner.internal/_lunora/relay", {
                body: JSON.stringify({
                    functionPath: ADMIN_FUNCTIONS.readTablePage,
                    relayIndex: 0,
                    runs: [{ args: { table: "messages" }, socket: { admin: true, adminBinding: "stale" } }],
                    type: "relay_query_run",
                }),
                method: "POST",
            }),
        );

        await expect(forged.json()).resolves.toMatchObject({ outcomes: [], runs: [{ error: { body: { code: "FORBIDDEN" } } }] });
    });

    it("hands an owner's broadcastDelta to the relay's own delta subscriptions", async () => {
        expect.assertions(3);

        const rig = makeRig();
        const { send, socket } = rig.open({});

        // A query the shard resolves to nothing is left to broadcasts, as it is on the owner.
        await send(subscribe("items:unknown", { table: "messages" }));
        await send({ id: "s2", query: { table: "messages" }, type: "subscribe" });
        rig.peers.owner.publishDelta({ id: "a1", op: "insert", row: { _id: "a1" }, table: "messages" } as never);

        const [broadcast] = await socket.until("s2", (frame) => frame.type === "delta");

        const [unresolved] = await socket.until("s1", (frame) => frame.type === "delta");

        expect(unresolved?.delta).toMatchObject({ id: "a1" });
        expect(socket.frames.filter((frame) => frame.type === "error")).toStrictEqual([]);
        expect(broadcast?.delta).toMatchObject({ id: "a1", table: "messages" });
    });

    it("runs onConnect and onDisconnect on the owner, as the relay-held socket", async () => {
        expect.assertions(2);

        const rig = makeRig();
        const { close, send } = rig.open({ userId: "user-a" });

        await send({ context: { page: "home" }, id: "connect", type: "connect" });
        await close();

        expect(rig.peers.relay.hookCalls).toStrictEqual([]);
        expect(rig.peers.owner.hookCalls).toStrictEqual(
            ["hooks:connect", "hooks:disconnect"].map((functionPath) => {
                return { args: { connectionId: "conn-0", context: { page: "home" }, shardKey: OWNER, userId: "user-a" }, functionPath };
            }),
        );
    });

    it("asks the owner for a whisper verdict, and forgets one the owner never gave", async () => {
        expect.assertions(5);

        const rig = makeRig();
        const { send, socket } = rig.open({ userId: "user-a" });
        const topics = (): string[] | undefined => (socket.deserializeAttachment() as SocketAttachment).whispers;

        rig.drop.matches = (type) => type === "relay_whisper_authorize";
        await send({ topic: "chat", type: "whisper_subscribe" });

        expect(topics()).toBeUndefined();

        rig.drop.matches = undefined;
        await send({ topic: "chat", type: "whisper_subscribe" });

        expect(topics()).toStrictEqual(["chat"]);

        rig.peers.owner.whisperVerdict = false;
        await send({ topic: "blocked", type: "whisper_subscribe" });

        expect(topics()).toStrictEqual(["chat"]);
        expect(rig.peers.relay.hookCalls).toStrictEqual([]);
        expect(rig.peers.owner.hookCalls.at(-1)?.args).toMatchObject({ action: "subscribe", shardKey: OWNER, topic: "blocked", userId: "user-a" });
    });
});
