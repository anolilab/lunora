/**
 * A query with a guard runs its handler once for every subscriber the guard lets through with an equal grant, and remembers the
 * guard's answers. Both decide who is sent whose rows, so each case here is a way to send them to the wrong person. The shard
 * reads and writes a real SQLite database through `ctx.db`, which is what drops a remembered answer.
 */
import type { DatabaseWriterLike, SchemaLike, SocketAttachment, SqlExec } from "@lunora/shard-engine";
import { createShardCtxDb as createShardContextDatabase, runShardMigrations } from "@lunora/shard-engine";
import { afterEach, describe, expect, it } from "vitest";

import type { GuardedRun, ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import createSqliteExec from "./_helpers/node-sqlite";

const text = { kind: "string" };

const schema: SchemaLike = {
    tables: {
        accounts: { indexes: [], shape: { plan: text }, shardMode: { kind: "global" } },
        members: {
            aggregateIndexes: [{ by: ["channelId"], field: "points", name: "pointsByChannel", on: "members", op: "sum" }],
            indexes: [{ fields: ["channelId", "userId"], name: "by_channel_user" }],
            shape: { channelId: text, points: { kind: "bigint" }, role: text, userId: text },
        },
        messages: { indexes: [{ fields: ["channelId"], name: "by_channel" }], shape: { channelId: text, hidden: { kind: "boolean" }, text } },
    },
} as unknown as SchemaLike;

interface Context {
    readonly auth: { readonly userId: string | undefined };
    readonly db: DatabaseWriterLike;
    readonly now: number;
}

type Grant = Readonly<Record<string, unknown>>;

interface GuardedQuery {
    body: (context: Context, grant: Grant) => Promise<unknown>;
    guard: (context: Context) => Promise<Grant>;
}

interface FakeSocket {
    attachment: SocketAttachment;
    deserializeAttachment: () => unknown;
    /** Awaited before each update goes out, as a full outbound buffer is. */
    drained: () => Promise<void>;
    frames: () => { data?: unknown; error?: { code?: string }; type: string }[];
    send: (data: string) => void;
    sent: string[];
    serializeAttachment: (value: unknown) => void;
}

const createSocket = (userId: string): FakeSocket => {
    return {
        attachment: { subs: {}, userId },
        deserializeAttachment() {
            return this.attachment;
        },
        drained: async () => {},
        frames() {
            return this.sent
                .map((frame) => JSON.parse(frame) as ReturnType<FakeSocket["frames"]>[number])
                .filter(({ type }) => type === "data" || type === "error");
        },
        send(data) {
            this.sent.push(data);
        },
        sent: [],
        serializeAttachment(value) {
            this.attachment = value as SocketAttachment;
        },
    };
};

const memberOf = async ({ auth, db }: Context): Promise<Record<string, unknown> | null> =>
    db
        .query("members")
        .withIndex("by_channel_user", (q) => q.eq("channelId", "general").eq("userId", auth.userId ?? ""))
        .first();

const roleGuard = async (context: Context): Promise<Grant> => {
    const row = await memberOf(context);

    if (row === null) {
        throw Object.assign(new Error("join first"), { code: "FORBIDDEN" });
    }

    return { role: row["role"] };
};

const visibleMessages = async ({ db }: Context, grant: Grant): Promise<unknown> => {
    const rows = await db
        .query("messages")
        .withIndex("by_channel", (q) => q.eq("channelId", "general"))
        .collect();

    // Sorted: two rows of one millisecond have no order of their own.
    return rows
        .filter((row) => grant["role"] === "admin" || row["hidden"] !== true)
        .map((row) => String(row["text"]))
        .toSorted((a, b) => a.localeCompare(b));
};

const databases: ReturnType<typeof createSqliteExec>[] = [];

class GuardShard extends ShardDO {
    /** Who each half ran for, in order. */
    public readonly ran: { body: string[]; guard: string[] } = { body: [], guard: [] };

    public query: GuardedQuery = { body: visibleMessages, guard: roleGuard };

    public readonly sockets: FakeSocket[];

    public writes: ((database: DatabaseWriterLike) => Promise<unknown>) | undefined;

    private readonly sqlExec: SqlExec;

    public constructor(sockets: FakeSocket[], sql: SqlExec, state: ShardDOState) {
        super(state, {}, { ctxDbCacheWired: true });
        this.sockets = sockets;
        this.sqlExec = sql;
    }

    public override async handleRpc(): Promise<unknown> {
        return this.runInTransaction(async () => {
            await this.writes?.(this.database());

            return undefined;
        });
    }

    /** One mutation, and every live update it causes. */
    public async write(writes: (database: DatabaseWriterLike) => Promise<unknown>): Promise<number> {
        this.writes = writes;

        const response = await this.fetch(
            new Request("https://shard.internal/rpc", {
                body: JSON.stringify({ args: {}, functionPath: "test:write" }),
                headers: { "content-type": "application/json" },
                method: "POST",
            }),
        );

        return response.status;
    }

    public async join(userId: string): Promise<FakeSocket> {
        const socket = createSocket(userId);

        this.sockets.push(socket);
        await this.webSocketMessage(
            socket as unknown as WebSocket,
            JSON.stringify({ id: "s", query: { args: {}, functionPath: "chat:list", table: "chat:list" }, type: "subscribe" }),
        );

        return socket;
    }

    /** Forget what ran and what was sent so far. */
    public reset(): void {
        this.ran.body.length = 0;
        this.ran.guard.length = 0;

        for (const socket of this.sockets) {
            socket.sent.length = 0;
        }
    }

    public database(run?: GuardedRun): DatabaseWriterLike {
        return createShardContextDatabase({
            ...this.ctxDbTuning(),
            broadcast: (delta) => {
                this.recordChangedTable(delta.table, delta.indexKeys);
            },
            schema,
            sql: this.sqlExec,
            ...(run === undefined ? {} : { onRead: run.onRead, onReadRange: run.onReadRange }),
        });
    }

    // eslint-disable-next-line class-methods-use-this -- mirrors the emitted override
    protected override globalTables(): ReadonlySet<string> {
        return new Set(["accounts"]);
    }

    // eslint-disable-next-line class-methods-use-this -- mirrors the emitted override
    protected override isGuardedQuery(functionPath: string): boolean {
        return functionPath === "chat:list";
    }

    // eslint-disable-next-line class-methods-use-this -- mirrors the emitted override
    protected override isMutationFunction(functionPath: string): boolean {
        return functionPath === "test:write";
    }

    protected override async runGuardedHalf(_functionPath: string, _args: Record<string, unknown>, run: GuardedRun): Promise<unknown> {
        const { grant, identity, scope } = run;
        const context: Context = {
            auth: {
                get userId() {
                    identity.onCallerRead?.();

                    return identity.userId;
                },
            },
            db: this.database(run),
            get now() {
                scope.markUntracked();

                return 0;
            },
        };

        this.ran[grant === undefined ? "guard" : "body"].push(identity.userId ?? "");

        return grant === undefined ? this.query.guard(context) : this.query.body(context, grant);
    }
}

const createShard = async (members: Record<string, string>): Promise<GuardShard> => {
    const database = createSqliteExec();
    const sockets: FakeSocket[] = [];

    databases.push(database);
    runShardMigrations(database.sql, schema);

    const shard = new GuardShard(sockets, database.sql, {
        acceptWebSocket() {},
        blockConcurrencyWhile: (callback) => callback(),
        getWebSockets: () => sockets as unknown as WebSocket[],
        storage: {
            sql: database.sql as unknown as ShardDOState["storage"]["sql"],
            transaction: async <T>(closure: () => Promise<T>): Promise<T> => {
                database.raw("BEGIN");

                try {
                    const result = await closure();

                    database.raw("COMMIT");

                    return result;
                } catch (error) {
                    database.raw("ROLLBACK");

                    throw error;
                }
            },
        } as ShardDOState["storage"],
    });

    await shard.write(async (writer) => {
        for (const [userId, role] of Object.entries(members)) {
            // eslint-disable-next-line no-await-in-loop -- seeding in order
            await writer.insert("members", { channelId: "general", role, userId });
        }

        await writer.insert("messages", { channelId: "general", hidden: false, text: "hello" });
        await writer.insert("messages", { channelId: "general", hidden: true, text: "secret" });
    });

    return shard;
};

const post = (message: string) => (writer: DatabaseWriterLike) => writer.insert("messages", { channelId: "general", hidden: false, text: message });

const removeMember = (userId: string) => async (writer: DatabaseWriterLike) => {
    const row = await writer
        .query("members")
        .withIndex("by_channel_user", (q) => q.eq("channelId", "general").eq("userId", userId))
        .first();

    await writer.delete("members", String(row?.["_id"]));
};

const lastData = (socket: FakeSocket): unknown => socket.frames().at(-1)?.data;

describe("a live query with a guard", () => {
    afterEach(() => {
        for (const database of databases.splice(0)) {
            database.close();
        }
    });

    it("runs the handler once for everyone with an equal grant, and asks no guard again for a write it did not read", async () => {
        expect.assertions(4);

        const shard = await createShard({ ada: "member", bob: "member", cyd: "member" });
        const sockets = [await shard.join("ada"), await shard.join("bob"), await shard.join("cyd")];

        shard.reset();
        await shard.write(post("news"));

        expect(shard.ran.body).toHaveLength(1);
        expect(shard.ran.guard).toStrictEqual([]);
        expect(sockets.map((socket) => lastData(socket))).toStrictEqual(sockets.map(() => ["hello", "news"]));
        expect(sockets.map((socket) => socket.frames().length)).toStrictEqual([1, 1, 1]);
    });

    it("never gives one grant the rows of another, and moves a caller whose grant changes", async () => {
        expect.assertions(4);

        const shard = await createShard({ ada: "admin", bob: "member" });
        const [ada, bob] = [await shard.join("ada"), await shard.join("bob")];

        expect([lastData(ada), lastData(bob)]).toStrictEqual([["hello", "secret"], ["hello"]]);

        shard.reset();
        await shard.write(post("news"));

        expect([lastData(ada), lastData(bob)]).toStrictEqual([
            ["hello", "news", "secret"],
            ["hello", "news"],
        ]);
        expect(shard.ran.body).toHaveLength(2);

        await shard.write(async (writer) => {
            const row = await writer
                .query("members")
                .withIndex("by_channel_user", (q) => q.eq("channelId", "general").eq("userId", "ada"))
                .first();

            await writer.patch("members", String(row?.["_id"]), { role: "member" });
        });

        expect(lastData(ada)).toStrictEqual(["hello", "news"]);
    });

    it("refuses a removed member on the write that removes them, and asks nobody else", async () => {
        expect.assertions(4);

        const shard = await createShard({ ada: "member", bob: "member", cyd: "member" });
        const [ada, bob] = [await shard.join("ada"), await shard.join("bob"), await shard.join("cyd")];

        shard.reset();
        await shard.write(async (writer) => {
            await removeMember("bob")(writer);
            await post("after bob left")(writer);
        });

        expect(bob.frames().map(({ type }) => type)).toStrictEqual(["error"]);
        expect(bob.sent.join("\n")).not.toContain("after bob left");
        expect(lastData(ada)).toStrictEqual(["after bob left", "hello"]);
        expect(shard.ran.guard).toStrictEqual(["bob"]);
    });

    it("sends nothing to a member removed while their update waits to go out", async () => {
        expect.assertions(3);

        const shard = await createShard({ ada: "member", bob: "member" });
        const [ada, bob] = [await shard.join("ada"), await shard.join("bob")];
        const waiting = Promise.withResolvers<undefined>();
        const release = Promise.withResolvers<undefined>();

        shard.reset();
        bob.drained = async () => {
            waiting.resolve(undefined);
            await release.promise;
        };

        const update = shard.write(post("not for bob"));

        await waiting.promise;
        // Straight to the database, with no flush of its own: only the check right before the send can catch it.
        await removeMember("bob")(shard.database());
        bob.drained = async () => {};
        release.resolve(undefined);
        await update;

        expect(bob.sent.join("\n")).not.toContain("not for bob");
        expect(bob.frames().map(({ type }) => type)).toStrictEqual(["error"]);
        expect(lastData(ada)).toStrictEqual(["hello", "not for bob"]);
    });

    it("sends nothing to a member removed while their first result is read", async () => {
        expect.assertions(2);

        const shard = await createShard({ ada: "member" });
        const reading = Promise.withResolvers<undefined>();
        const release = Promise.withResolvers<undefined>();

        shard.query = {
            body: async (context, grant) => {
                reading.resolve(undefined);
                await release.promise;

                return visibleMessages(context, grant);
            },
            guard: roleGuard,
        };

        const joining = shard.join("ada");

        await reading.promise;
        await removeMember("ada")(shard.database());
        release.resolve(undefined);

        const ada = await joining;

        expect(ada.sent.join("\n")).not.toContain("hello");
        expect(ada.frames().map(({ type }) => type)).toStrictEqual(["error"]);
    });

    it("asks again on every update when the guard read something no write announces", async () => {
        expect.assertions(4);

        const shard = await createShard({ ada: "member" });
        let expired = false;

        shard.query = {
            body: visibleMessages,
            guard: async (context) => {
                const grant = await roleGuard(context);

                if (context.now === 0 && expired) {
                    throw new Error("trial over");
                }

                return grant;
            },
        };

        const ada = await shard.join("ada");

        shard.reset();
        await shard.write(post("in time"));

        expect(shard.ran.guard).not.toStrictEqual([]);
        expect(lastData(ada)).toStrictEqual(["hello", "in time"]);

        expired = true;
        shard.reset();
        await shard.write(post("too late"));

        expect(ada.sent.join("\n")).not.toContain("too late");
        expect(ada.frames().map(({ type }) => type)).toStrictEqual(["error"]);
    });

    it("asks such a guard once more after the rows are read, since nothing else would tell", async () => {
        expect.assertions(2);

        const shard = await createShard({ ada: "member" });
        let expired = false;

        shard.query = {
            body: async (context, grant) => {
                const rows = await visibleMessages(context, grant);

                // The trial ends while the rows are read.
                expired = true;

                return rows;
            },
            guard: async (context) => {
                if (context.now === 0 && expired) {
                    throw new Error("trial over");
                }

                return {};
            },
        };

        const ada = await shard.join("ada");

        expect(ada.sent.join("\n")).not.toContain("hello");
        expect(ada.frames().map(({ type }) => type)).toStrictEqual(["error"]);
    });

    it("asks again on every update when the guard read a .global() table", async () => {
        expect.assertions(1);

        const shard = await createShard({ ada: "member" });
        const { runGuardedHalf } = shard as unknown as { runGuardedHalf: (path: string, args: Record<string, unknown>, run: GuardedRun) => Promise<unknown> };

        Object.assign(shard, {
            runGuardedHalf: (path: string, args: Record<string, unknown>, run: GuardedRun) => {
                if (run.grant === undefined) {
                    run.onRead("accounts", "*scan");
                }

                return runGuardedHalf.call(shard, path, args, run);
            },
        });
        await shard.join("ada");
        shard.reset();
        await shard.write(post("news"));

        expect(shard.ran.guard).not.toStrictEqual([]);
    });

    it("runs a handler that reads its caller once per caller, and crosses no result", async () => {
        expect.assertions(3);

        const shard = await createShard({ ada: "member", bob: "member" });

        shard.query = { body: async ({ auth, db }, grant) => [auth.userId, await visibleMessages({ auth, db, now: 0 }, grant)], guard: roleGuard };

        const [ada, bob] = [await shard.join("ada"), await shard.join("bob")];

        shard.reset();
        await shard.write(post("news"));

        expect(shard.ran.body.toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["ada", "bob"]);
        expect(lastData(ada)).toStrictEqual(["ada", ["hello", "news"]]);
        expect(lastData(bob)).toStrictEqual(["bob", ["hello", "news"]]);
    });

    it("crosses no result either on the very first run that reads the caller", async () => {
        expect.assertions(2);

        const shard = await createShard({ ada: "member", bob: "member" });
        const [ada, bob] = [await shard.join("ada"), await shard.join("bob")];

        // The path was shared until now. This run is the first to look, and does so once the other subscriber has joined it.
        shard.query = {
            body: async ({ auth }) => {
                for (let turn = 0; turn < 50; turn += 1) {
                    // eslint-disable-next-line no-await-in-loop -- turns of the microtask queue, one by one
                    await Promise.resolve();
                }

                return auth.userId;
            },
            guard: roleGuard,
        };
        shard.reset();
        await shard.write(post("news"));

        expect(lastData(ada)).toBe("ada");
        expect(lastData(bob)).toBe("bob");
    });

    it("asks a socket again once it speaks for someone else", async () => {
        expect.assertions(2);

        const shard = await createShard({ ada: "member" });
        const socket = await shard.join("ada");

        shard.reset();
        socket.serializeAttachment({ ...socket.attachment, userId: "mallory" });
        // The shard caches what it wrote itself, so it is told as a re-authentication tells it.
        (shard as unknown as { attachmentCache: WeakMap<object, unknown> }).attachmentCache.delete(socket);
        await shard.write(post("news"));

        expect(shard.ran.guard).toContain("mallory");
        expect(socket.sent.join("\n")).not.toContain("news");
    });

    it("keeps no answer built on a membership that is rolled back", async () => {
        expect.assertions(3);

        const shard = await createShard({ ada: "member" });
        const ask = async (): Promise<string> => {
            try {
                await (
                    shard as unknown as {
                        guardVerdict: (path: string, args: object, handed: () => object, attachment: SocketAttachment, bookmark: undefined) => Promise<unknown>;
                    }
                ).guardVerdict(
                    "chat:list",
                    {},
                    () => {
                        return {};
                    },
                    { subs: {}, userId: "eve" },
                    undefined,
                );

                return "yes";
            } catch {
                return "no";
            }
        };
        let during = "";

        const status = await shard.write(async (writer) => {
            await writer.insert("members", { channelId: "general", role: "admin", userId: "eve" });
            during = await ask();

            throw new Error("change of plan");
        });

        expect(status).toBe(500);
        expect(during).toBe("yes");
        await expect(ask()).resolves.toBe("no");
    });

    it("forgets a membership the row of which changed, even where updating its indexes failed", async () => {
        expect.assertions(2);

        const shard = await createShard({ ada: "member" });

        await shard.join("ada");

        // Straight to the database, as an action writes: the row stays although the call throws.
        const database = shard.database();
        const row = await memberOf({ auth: { userId: "ada" }, db: database, now: 0 });

        await expect(database.patch("members", String(row?.["_id"]), { points: 2n ** 60n, userId: "removed" })).rejects.toThrow(/MAX_SAFE_INTEGER/);

        const again = await shard.join("ada");

        expect(again.frames().map(({ type }) => type)).toStrictEqual(["error"]);
    });

    it("answers a caller whose grant is too large to remember", async () => {
        expect.assertions(3);

        const shard = await createShard({ ada: "member" });

        shard.query = {
            body: visibleMessages,
            guard: async (context) => {
                return { ...(await roleGuard(context)), padding: "x".repeat(3 * 1024 * 1024) };
            },
        };

        const ada = await shard.join("ada");

        expect(lastData(ada)).toStrictEqual(["hello"]);

        await shard.write(post("news"));

        expect(lastData(ada)).toStrictEqual(["hello", "news"]);

        await shard.write(removeMember("ada"));

        expect(ada.frames().at(-1)?.type).toBe("error");
    });

    it("gives up on a caller whose membership is written before every send, and shows them nothing", async () => {
        expect.assertions(3);

        const shard = await createShard({ ada: "member" });
        const ada = await shard.join("ada");
        let sends = 0;

        ada.drained = async () => {
            sends += 1;

            const database = shard.database();
            const row = await memberOf({ auth: { userId: "ada" }, db: database, now: 0 });

            await database.patch("members", String(row?.["_id"]), { points: BigInt(sends) });
        };
        shard.reset();
        await shard.write(post("news"));

        expect(sends).toBeLessThan(10);
        expect(ada.sent.join("\n")).not.toContain("news");
        expect(ada.frames().map(({ error }) => error?.code)).toStrictEqual(["SHARD_UNAVAILABLE"]);
    });

    it("gives every run of the handler the grant as the guard returned it", async () => {
        expect.assertions(2);

        const shard = await createShard({ ada: "member" });

        shard.query = {
            body: async (context, grant) => [(grant["ids"] as string[]).pop(), await visibleMessages(context, grant)],
            guard: async (context) => {
                await roleGuard(context);

                return { ids: ["a", "b"] };
            },
        };

        const ada = await shard.join("ada");

        expect(lastData(ada)).toStrictEqual(["b", ["hello"]]);

        await shard.write(post("news"));

        expect(lastData(ada)).toStrictEqual(["b", ["hello", "news"]]);
    });

    it("runs no handler for a write to a row its where rules out", async () => {
        expect.assertions(3);

        const shard = await createShard({ ada: "member", bob: "member" });

        shard.query = { body: async ({ db }) => db.count("messages", { channelId: "general" }), guard: roleGuard };

        const [ada, bob] = [await shard.join("ada"), await shard.join("bob")];

        shard.reset();
        await shard.write((writer) => writer.insert("messages", { channelId: "random", hidden: false, text: "elsewhere" }));

        expect(shard.ran).toStrictEqual({ body: [], guard: [] });

        await shard.write(post("here"));

        expect(shard.ran.body).toHaveLength(1);
        expect([lastData(ada), lastData(bob)]).toStrictEqual([3, 3]);
    });

    it("does not remember a refusal", async () => {
        expect.assertions(2);

        const shard = await createShard({ ada: "member" });
        const eve = await shard.join("eve");

        expect(eve.frames().map(({ type }) => type)).toStrictEqual(["error"]);

        await shard.write((writer) => writer.insert("members", { channelId: "general", role: "member", userId: "eve" }));

        const again = await shard.join("eve");

        expect(lastData(again)).toStrictEqual(["hello"]);
    });
});
