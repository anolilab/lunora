import type { CdcChange, ExportRow, ImportShardResult } from "@lunora/shard-engine";
import { ADMIN_FUNCTIONS } from "@lunora/shard-engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { REMOTE_DATA_ENVIRONMENT_VAR, REMOTE_DATA_KEY_VAR, REMOTE_DATA_PROXY_VAR } from "../../../shared/remote-data-env";
import type { RunShardApplyCdcArgs, RunShardApplyCdcResult, RunShardCdcSyncArgs, RunShardExportArgs, RunShardImportArgs } from "../src/admin-rpc-args";
import type { DeliveryAuthorization } from "../src/delivery-authorization";
import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * `lunora dev --remote-data <env>` (plan 798), both shard halves wired together: a local mirror shard follows a
 * "deployed" shard through the `__lunora_admin__:replicaFrame` admin op, by way of a fetch double that plays the
 * `lunora dev` proxy (key check, admin bearer, unwrap). The deployed shard's changelog is scripted through the CDC
 * hooks the generated subclass overrides; what is under test is the wiring, the gate and the follow loop.
 */

const ADMIN_TOKEN = "deployed-admin";
const LOCAL_ADMIN_TOKEN = "local-admin";
const SESSION_KEY = "session-key";
const PROXY = "http://127.0.0.1:4100/frame";

const message = (seq: number, id: string): CdcChange => {
    return { doc: { _id: id, text: `m${String(seq)}` }, id, op: "insert", seq, table: "messages", ts: seq };
};

class DeployedShard extends ShardDO {
    public changes: CdcChange[] = [];
    public cdc = true;
    public snapshot: ExportRow[] = [];

    // eslint-disable-next-line class-methods-use-this -- the deployed side serves admin ops only here
    public override async handleRpc(): Promise<unknown> {
        throw new Error("the deployed shard runs no function in these tests");
    }

    protected override currentCdcCursor(): number | undefined {
        return this.cdc ? (this.changes.at(-1)?.seq ?? 0) : undefined;
    }

    protected override currentCdcEpoch(): string | undefined {
        return this.cdc ? "epoch-1" : undefined;
    }

    protected override runShardCdcSync(args: RunShardCdcSyncArgs): { changes: CdcChange[]; cursor: number; epoch?: string } {
        const page = this.changes.filter((entry) => entry.seq > (args.sinceSeq ?? 0)).slice(0, args.limit ?? this.changes.length);

        return { changes: page, cursor: page.at(-1)?.seq ?? args.sinceSeq ?? 0, epoch: "epoch-1" };
    }

    protected override async runShardExport(_args: RunShardExportArgs): Promise<ExportRow[]> {
        return this.snapshot;
    }
}

class MirrorShard extends ShardDO {
    public readonly ran: string[] = [];
    public readonly rows = new Map<string, Record<string, unknown>>();

    public readonly reactorsRan: string[] = [];

    public readonly replayFlags: { op: "applyCdc" | "import"; replay: true | undefined }[] = [];

    public override async handleRpc(functionPath: string): Promise<unknown> {
        this.ran.push(functionPath);

        // An action composing a mutation: generated `ctx.runMutation` opens the span through `runInTransaction`, and
        // `runMutationTransaction` always passes `independent`.
        if (functionPath === "messages:compose") {
            await this.runInTransaction(
                () => {
                    this.rows.set("composed", { _id: "composed" });
                },
                { independent: true },
            );
        }

        return [...this.rows.values()];
    }

    public async driveAlarm(): Promise<void> {
        await this.handleAlarmCloudflare();
    }

    public async driveReactors(tables: string[]): Promise<void> {
        await this.dispatchReactors(new Set(tables), new Map());
    }

    // eslint-disable-next-line class-methods-use-this -- stands in for the generated lifecycle manifest
    protected override lifecycleHookPaths(event: "connect" | "disconnect" | "init" | "reactor" | "whisper"): ReadonlyArray<string> {
        return event === "reactor" ? ["messages:digest"] : [];
    }

    protected override async runReactor(functionPath: string): Promise<{ digest: string; ran: boolean; tables: ReadonlyArray<string> } | undefined> {
        this.reactorsRan.push(functionPath);

        return { digest: "d", ran: true, tables: ["messages"] };
    }

    // eslint-disable-next-line class-methods-use-this -- stands in for the generated LUNORA_FUNCTIONS lookup
    protected override isMutationFunction(functionPath: string): boolean {
        return functionPath === "messages:send";
    }

    // eslint-disable-next-line class-methods-use-this -- stands in for the generated LUNORA_FUNCTIONS lookup
    protected override isQueryFunction(functionPath: string): boolean {
        return functionPath === "messages:list";
    }

    protected override async runShardApplyCdc(args: RunShardApplyCdcArgs): Promise<RunShardApplyCdcResult> {
        this.replayFlags.push({ op: "applyCdc", replay: args.replay });

        for (const entry of args.changes as CdcChange[]) {
            if (entry.op === "delete") {
                this.rows.delete(entry.id);
            } else {
                this.rows.set(entry.id, entry.doc ?? {});
            }
        }

        return { applied: args.changes.length };
    }

    protected override async runShardImport(args: RunShardImportArgs): Promise<ImportShardResult> {
        this.replayFlags.push({ op: "import", replay: args.replay });

        for (const row of args.rows) {
            this.rows.set(String(row.doc["_id"]), row.doc);
        }

        return { conflicts: 0, deleted: 0, errors: [], inserted: { messages: args.rows.length }, replaced: 0 };
    }

    // eslint-disable-next-line class-methods-use-this -- a `defineWebSocket` route at /chat
    protected override socketRoute(path: string): { auth: boolean; functionPath: string } | undefined {
        return path === "/chat" ? { auth: false, functionPath: "chat:onMessage" } : undefined;
    }
}

const rpc = (functionPath: string, args: Record<string, unknown> = {}, token?: string): Request =>
    new Request("https://shard.internal/rpc", {
        body: JSON.stringify({ args, functionPath }),
        headers: { "content-type": "application/json", ...(token === undefined ? {} : { authorization: `Bearer ${token}` }) },
        method: "POST",
    });

const errorOf = async (response: Response): Promise<{ code?: string; message?: string }> => {
    const body = await response.json<{ error: { code?: string; message?: string } }>();

    return body.error;
};

/** A hibernatable socket double: the attachment round-trips, and every frame sent is kept. */
const liveSocket = (subs: Record<string, unknown> = {}) => {
    return {
        attachment: { admin: false, connectionId: "c1", subs } as unknown,
        deserializeAttachment() {
            return this.attachment;
        },
        send(data: string) {
            this.sent.push(data);
        },
        sent: [] as string[],
        serializeAttachment(value: unknown) {
            this.attachment = value;
        },
    };
};

describe("shardDO --remote-data", () => {
    let deployedDatabase: ReturnType<typeof createSqliteExec>;
    let mirrorDatabase: ReturnType<typeof createSqliteExec>;
    let deployed: DeployedShard;
    let sockets: WebSocket[];
    let alarms: number[];
    let frames: { shardKey: string; type: string }[];

    const state = (database: ReturnType<typeof createSqliteExec>, name: string | undefined): ShardDOState => {
        return {
            acceptWebSocket() {},
            getWebSockets: () => sockets,
            ...(name === undefined ? {} : { id: { name } }),
            storage: {
                setAlarm: async (at: number | Date) => {
                    alarms.push(Number(at));
                },
                sql: database.sql as unknown as ShardDOState["storage"]["sql"],
            },
        };
    };

    // The `lunora dev` proxy: key check, then the deployed admin op with the deployed bearer, then the bare result.
    const proxy = vi.fn<typeof fetch>(async (url, init) => {
        if ((url instanceof Request ? url.url : url.toString()) !== PROXY || new Headers(init?.headers).get("authorization") !== `Bearer ${SESSION_KEY}`) {
            return Response.json({ error: { message: "wrong proxy or key" } }, { status: 403 });
        }

        const { frame, shardKey } = JSON.parse(typeof init?.body === "string" ? init.body : "{}") as { frame: { type: string }; shardKey: string };

        frames.push({ shardKey, type: frame.type });

        const response = await deployed.fetch(rpc(ADMIN_FUNCTIONS.replicaFrame, { frame }, ADMIN_TOKEN));
        const body = await response.json<{ result: unknown }>();

        return response.ok ? Response.json(body.result) : Response.json(body, { status: response.status });
    });

    const mirror = (name: string | undefined): MirrorShard =>
        new MirrorShard(state(mirrorDatabase, name), {
            LUNORA_ADMIN_TOKEN: LOCAL_ADMIN_TOKEN,
            [REMOTE_DATA_ENVIRONMENT_VAR]: "staging",
            [REMOTE_DATA_KEY_VAR]: SESSION_KEY,
            [REMOTE_DATA_PROXY_VAR]: PROXY,
        });

    beforeEach(() => {
        deployedDatabase = createSqliteExec();
        mirrorDatabase = createSqliteExec();
        sockets = [];
        alarms = [];
        frames = [];
        proxy.mockClear();
        vi.stubGlobal("fetch", proxy);
        deployed = new DeployedShard(state(deployedDatabase, "tenant-7"), { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN });
        deployed.changes = [message(1, "a"), message(2, "b")];
        deployed.snapshot = [
            { doc: { _id: "a", text: "m1" }, table: "messages" },
            { doc: { _id: "b", text: "m2" }, table: "messages" },
        ];
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        deployedDatabase.close();
        mirrorDatabase.close();
    });

    it("answers a query with the deployed shard's rows, followed under the shard's own name", async () => {
        expect.assertions(4);

        const info = vi.spyOn(console, "info").mockImplementation(() => {});
        const shard = mirror("tenant-7");
        const response = await shard.fetch(rpc("messages:list"));

        expect(response.status).toBe(200);
        expect(shard.rows.size).toBe(2);
        expect(frames).toStrictEqual([
            { shardKey: "tenant-7", type: "replica_bootstrap" },
            { shardKey: "tenant-7", type: "replica_pull" },
        ]);
        expect(info.mock.calls.flat().join("\n")).toMatch(/remote-data staging: messages:list read deployed rows/u);
    });

    it("files each dispatch in the request log under the environment and the changelog seq it read at", async () => {
        expect.assertions(2);

        vi.spyOn(console, "info").mockImplementation(() => {});

        const shard = mirror("tenant-7");

        await shard.fetch(rpc("messages:list"));
        await shard.fetch(rpc("messages:notify"));

        const response = await shard.fetch(rpc(ADMIN_FUNCTIONS.getRequestLog, {}, LOCAL_ADMIN_TOKEN));
        const { result } = await response.json<{ result: { entries: { dataSource?: unknown; functionPath: string }[] } }>();
        const logged = result.entries.filter((entry) => !entry.functionPath.startsWith("__lunora_admin__"));

        expect(logged.map((entry) => entry.functionPath).toSorted((a, b) => a.localeCompare(b))).toStrictEqual(["messages:list", "messages:notify"]);
        expect(logged.map((entry) => entry.dataSource)).toStrictEqual([
            { changelogSeq: 2, environment: "staging" },
            { changelogSeq: 2, environment: "staging" },
        ]);
    });

    it("follows the default shard as __root__", async () => {
        expect.assertions(1);

        await mirror(undefined).fetch(rpc("messages:list"));

        expect(frames[0]?.shardKey).toBe("__root__");
    });

    it("refuses a mutation without running it", async () => {
        expect.assertions(4);

        const shard = mirror("tenant-7");
        const response = await shard.fetch(rpc("messages:send", { text: "hi" }));

        expect(response.status).toBe(403);
        await expect(errorOf(response)).resolves.toMatchObject({ code: "REMOTE_DATA_READ_ONLY", message: expect.stringMatching(/staging/u) });
        expect(shard.ran).toStrictEqual([]);
        expect(frames).toStrictEqual([]);
    });

    it("runs an action that does not write", async () => {
        expect.assertions(2);

        const shard = mirror("tenant-7");
        const response = await shard.fetch(rpc("messages:notify"));

        expect(response.status).toBe(200);
        expect(shard.ran).toStrictEqual(["messages:notify"]);
    });

    it("catches the mirror up before an action, whose ctx.runQuery reads it past the gate", async () => {
        expect.assertions(2);

        const shard = mirror("tenant-7");
        const response = await shard.fetch(rpc("messages:notify"));
        const body = await response.json<{ result: unknown[] }>();

        expect(body.result).toHaveLength(2);
        expect(frames.map((frame) => frame.type)).toStrictEqual(["replica_bootstrap", "replica_pull"]);
    });

    it("catches the mirror up before a reserved relation read, which is registered as no function", async () => {
        expect.assertions(1);

        const shard = mirror("tenant-7");
        // The base class has no schema to read relations with; what is under test is the catch-up before dispatch.
        await shard.fetch(rpc("__lunora_relation__:read"));

        expect(frames.map((frame) => frame.type)).toStrictEqual(["replica_bootstrap", "replica_pull"]);
    });

    it("refuses a mutation an action composes, before it writes", async () => {
        expect.assertions(3);

        const shard = mirror("tenant-7");
        const response = await shard.fetch(rpc("messages:compose"));

        expect(response.status).toBe(403);
        await expect(errorOf(response)).resolves.toMatchObject({ code: "REMOTE_DATA_READ_ONLY", message: expect.stringMatching(/staging/u) });
        expect(shard.rows.has("composed")).toBe(false);
    });

    it("marks the bootstrap import and the changelog apply as replays, so the writer fires no app trigger", async () => {
        expect.assertions(1);

        const shard = mirror("tenant-7");

        await shard.fetch(rpc("messages:list"));
        deployed.changes.push(message(3, "c"));
        mirrorDatabase.sql.exec("UPDATE __replica_state SET synced_at = 0");
        await shard.fetch(rpc("messages:list"));

        expect(shard.replayFlags).toStrictEqual([
            { op: "import", replay: true },
            { op: "applyCdc", replay: true },
        ]);
    });

    it("runs no local reactor over replayed rows", async () => {
        expect.assertions(1);

        const shard = mirror("tenant-7");

        await shard.driveReactors(["messages"]);

        expect(shard.reactorsRan).toStrictEqual([]);
    });

    it("records the dev mail catcher's telemetry on the mirror", async () => {
        expect.assertions(1);

        const response = await mirror("tenant-7").fetch(
            rpc(ADMIN_FUNCTIONS.recordMail, { from: "a@example.com", subject: "Sign in", text: "Your code", to: ["b@example.com"] }, LOCAL_ADMIN_TOKEN),
        );

        expect(response.status).toBe(200);
    });

    it("refuses an admin write to the mirror and serves an admin read", async () => {
        expect.assertions(3);

        const shard = mirror("tenant-7");
        const write = await shard.fetch(rpc(ADMIN_FUNCTIONS.writeRow, { doc: { text: "x" }, op: "insert", table: "messages" }, LOCAL_ADMIN_TOKEN));

        expect(write.status).toBe(403);
        await expect(errorOf(write)).resolves.toMatchObject({ code: "REMOTE_DATA_READ_ONLY" });

        const read = await shard.fetch(rpc(ADMIN_FUNCTIONS.getLogs, {}, LOCAL_ADMIN_TOKEN));

        expect(read.status).toBe(200);
    });

    it("refuses a defineWebSocket route, whose frames run mutations", async () => {
        expect.assertions(2);

        const response = await mirror("tenant-7").fetch(new Request("https://shard.internal/chat", { headers: { Upgrade: "websocket" } }));

        expect(response.status).toBe(403);
        await expect(errorOf(response)).resolves.toMatchObject({ code: "REMOTE_DATA_READ_ONLY" });
    });

    it("arms the follow alarm when a subscription socket opens", async () => {
        expect.assertions(1);

        // Node cannot complete a 101 upgrade, so only what happens before acceptance is observable here: the alarm.
        await mirror("tenant-7")
            .fetch(new Request("https://shard.internal/_lunora/ws", { headers: { Upgrade: "websocket" } }))
            .catch((error: unknown) => error);

        expect(alarms).toHaveLength(1);
    });

    it("arms the follow alarm once a subscription is on an accepted socket", async () => {
        expect.assertions(1);

        await mirror("tenant-7").webSocketMessage(
            liveSocket() as unknown as WebSocket,
            JSON.stringify({ id: "s1", query: { args: {}, functionPath: "messages:list" }, type: "subscribe" }),
        );

        expect(alarms).toHaveLength(1);
    });

    it("tells open live queries once when the follow tick fails, with a retry hint", async () => {
        expect.assertions(2);

        const shard = mirror("tenant-7");
        const socket = liveSocket({ s1: { args: {}, functionPath: "messages:list" } });

        await shard.fetch(rpc("messages:list"));
        sockets = [socket as unknown as WebSocket];
        deployed.cdc = false;
        mirrorDatabase.sql.exec("UPDATE __replica_state SET synced_at = 0");

        await shard.driveAlarm();
        await shard.driveAlarm();

        const errors = socket.sent
            .map((raw) => JSON.parse(raw) as { error?: { retryAfterMs?: number }; id?: string; type: string })
            .filter((frame) => frame.type === "error");

        expect(errors).toHaveLength(1);
        expect(errors[0]).toMatchObject({ error: { code: "REMOTE_DATA_UNAVAILABLE", retryAfterMs: 1000 }, id: "s1" });
    });

    it("polls the .global() shapes on the follow alarm, whose backend the session proxies too", async () => {
        expect.assertions(1);

        const shard = mirror("tenant-7");
        let polls = 0;

        Object.assign(shard, {
            pollGlobalShapes: async () => {
                polls += 1;

                return 1;
            },
        });
        sockets = [liveSocket() as unknown as WebSocket];

        await shard.driveAlarm();

        expect(polls).toBe(1);
    });

    it("refuses a read it cannot follow, saying why", async () => {
        expect.assertions(3);

        deployed.cdc = false;

        const shard = mirror("tenant-7");
        const response = await shard.fetch(rpc("messages:list"));

        expect(response.status).toBe(503);
        await expect(errorOf(response)).resolves.toMatchObject({ code: "REMOTE_DATA_UNAVAILABLE", message: expect.stringMatching(/\.cdc\(\)/u) });
        expect(shard.ran).toStrictEqual([]);
    });

    it("catches the mirror up before a subscription's first run, and refuses it with the reason and a retry hint when it cannot", async () => {
        expect.assertions(3);

        const socket = liveSocket();

        deployed.cdc = false;

        const shard = mirror("tenant-7");

        await shard.webSocketMessage(
            socket as unknown as WebSocket,
            JSON.stringify({ id: "s1", query: { args: {}, functionPath: "messages:list" }, type: "subscribe" }),
        );

        const refusal = socket.sent.map((raw) => JSON.parse(raw) as { code?: string; id?: string; type: string }).find((frame) => frame.type === "error");

        expect(frames).toStrictEqual([{ shardKey: "tenant-7", type: "replica_bootstrap" }]);
        expect(refusal).toMatchObject({ code: "REMOTE_DATA_UNAVAILABLE", error: { retryAfterMs: 1000 }, id: "s1" });
        expect(shard.ran).toStrictEqual([]);
    });

    it("refuses an app that configures delivery authorization, whose fenced paths bypass the gate", async () => {
        expect.assertions(2);

        const shard = new MirrorShard(
            state(mirrorDatabase, "tenant-7"),
            { [REMOTE_DATA_ENVIRONMENT_VAR]: "staging", [REMOTE_DATA_KEY_VAR]: SESSION_KEY, [REMOTE_DATA_PROXY_VAR]: PROXY },
            { deliveryAuthorization: vi.fn<DeliveryAuthorization>() },
        );
        const response = await shard.fetch(rpc("messages:list"));

        expect(response.status).toBe(503);
        expect(shard.ran).toStrictEqual([]);
    });

    it("refuses a write an action makes through ctx.db, which opens no transaction, and lets its reads through", async () => {
        expect.assertions(3);

        const shard = mirror("tenant-7");
        const insert = vi.fn<() => Promise<string>>(async () => "id");
        const database = (shard as unknown as { instrumentDb: <T extends object>(database: T, functionPath: string, anchor: unknown) => T }).instrumentDb(
            {
                get: async () => {
                    return { _id: "a" };
                },
                insert,
            },
            "messages:notify",
            undefined,
        );

        await expect(database.insert()).rejects.toMatchObject({ code: "REMOTE_DATA_READ_ONLY", message: expect.stringMatching(/messages:notify/u) });
        expect(insert).not.toHaveBeenCalled();
        await expect(database.get()).resolves.toStrictEqual({ _id: "a" });
    });

    it("drops a subscribe whose id is unsubscribed while the follow is in flight", async () => {
        expect.assertions(2);

        let release: () => void = () => {};
        const held = new Promise<void>((resolve) => {
            release = resolve;
        });
        let reached: () => void = () => {};
        const arrived = new Promise<void>((resolve) => {
            reached = resolve;
        });
        const forward = proxy.getMockImplementation();

        proxy.mockImplementationOnce(async (url, init) => {
            reached();
            await held;

            return forward!(url, init);
        });

        const shard = mirror("tenant-7");
        const socket = liveSocket();
        const subscribing = shard.webSocketMessage(
            socket as unknown as WebSocket,
            JSON.stringify({ id: "s1", query: { args: {}, functionPath: "messages:list" }, type: "subscribe" }),
        );

        await arrived;
        await shard.webSocketMessage(socket as unknown as WebSocket, JSON.stringify({ id: "s1", type: "unsubscribe" }));
        release();
        await subscribing;

        expect(Object.keys((socket.attachment as { subs: Record<string, unknown> }).subs)).toStrictEqual([]);
        expect(shard.ran).toStrictEqual([]);
    });

    it("tells a local shape, and not a .global() one, when the follow tick fails", async () => {
        expect.assertions(1);

        const shard = mirror("tenant-7");
        const socket = liveSocket();

        Object.assign(shard, {
            pollGlobalShapes: async () => 1,
            resolveShape: (name: string) => {
                return { global: name === "rates" };
            },
        });
        (socket.attachment as { shapes?: unknown }).shapes = { shape_1: { name: "inbox" }, shape_2: { name: "rates" } };
        await shard.fetch(rpc("messages:list"));
        sockets = [socket as unknown as WebSocket];
        deployed.cdc = false;
        mirrorDatabase.sql.exec("UPDATE __replica_state SET synced_at = 0");

        await shard.driveAlarm();

        const refused = socket.sent
            .map((raw) => JSON.parse(raw) as { id?: string; type: string })
            .filter((frame) => frame.type === "error")
            .map((frame) => frame.id);

        expect(refused).toStrictEqual(["shape_1"]);
    });

    it("re-runs no live query off the global poll while the follow is failing, and drops the moved tables' cached reads", async () => {
        expect.assertions(2);

        const shard = mirror("tenant-7");
        const refresh = vi.fn<() => Promise<void>>(async () => {});
        const invalidateTable = vi.fn<(table: string) => void>();

        Object.assign(shard, {
            polledGlobalTables: () => new Set(["rates"]),
            reactiveCache: { invalidateTable },
            remoteDataFollowFailing: true,
            startSubscriptionRefresh: refresh,
        });

        await (shard as unknown as { refreshFromGlobalPoll: (poll: unknown) => Promise<void> }).refreshFromGlobalPoll({
            tables: new Set(["rates"]),
            visible: true,
        });

        expect(refresh).not.toHaveBeenCalled();
        expect(invalidateTable.mock.calls).toStrictEqual([["rates"]]);
    });

    it("catches up before serving a regional replica, and refuses it when the follow fails", async () => {
        expect.assertions(2);

        deployed.cdc = false;

        const response = await mirror("tenant-7").fetch(new Request("https://shard.internal/_lunora/replica", { body: "{}", method: "POST" }));

        expect(response.status).toBe(503);
        expect(frames).toStrictEqual([{ shardKey: "tenant-7", type: "replica_bootstrap" }]);
    });

    it("keeps every socket on the owner, whose follow alarm stops when the owner holds none", async () => {
        expect.assertions(1);

        sockets = [{} as WebSocket, {} as WebSocket];

        const shard = new MirrorShard(state(mirrorDatabase, "tenant-7"), {
            LUNORA_RELAY_THRESHOLD: "1",
            [REMOTE_DATA_ENVIRONMENT_VAR]: "staging",
            [REMOTE_DATA_KEY_VAR]: SESSION_KEY,
            [REMOTE_DATA_PROXY_VAR]: PROXY,
        });
        const response = await shard.fetch(new Request("https://shard.internal/_lunora/route", { method: "GET" }));

        await expect(response.json()).resolves.toStrictEqual({ relayCount: 0 });
    });

    it("keeps pulling on the alarm while a socket is open, and stops when none is", async () => {
        expect.assertions(4);

        const shard = mirror("tenant-7");

        await shard.fetch(rpc("messages:list"));
        deployed.changes.push(message(3, "c"));
        sockets = [{} as WebSocket];
        // The alarm re-checks the staleness window; a zero-length window cannot be configured, so age the sync instead.
        mirrorDatabase.sql.exec("UPDATE __replica_state SET synced_at = 0");

        await shard.driveAlarm();

        expect(shard.rows.has("c")).toBe(true);
        expect(alarms).toHaveLength(1);

        sockets = [];
        frames = [];
        await shard.driveAlarm();

        expect(frames).toStrictEqual([]);
        expect(alarms).toHaveLength(1);
    });
});

describe("shardDO __lunora_admin__:replicaFrame (deployed side)", () => {
    let database: ReturnType<typeof createSqliteExec>;
    let shard: DeployedShard;

    beforeEach(() => {
        database = createSqliteExec();
        shard = new DeployedShard(
            { acceptWebSocket() {}, getWebSockets: () => [], id: { name: "tenant-7" }, storage: { sql: database.sql } } as unknown as ShardDOState,
            { LUNORA_ADMIN_TOKEN: ADMIN_TOKEN },
        );
        shard.changes = [message(1, "a")];
        shard.snapshot = [{ doc: { _id: "a", text: "m1" }, table: "messages" }];
    });

    afterEach(() => {
        database.close();
    });

    it("refuses a caller without the admin bearer", async () => {
        expect.assertions(1);

        const response = await shard.fetch(rpc(ADMIN_FUNCTIONS.replicaFrame, { frame: { type: "replica_bootstrap" } }));

        expect(response.status).toBe(403);
    });

    it("serves a bootstrap and audits it", async () => {
        expect.assertions(2);

        const response = await shard.fetch(rpc(ADMIN_FUNCTIONS.replicaFrame, { frame: { type: "replica_bootstrap" } }, ADMIN_TOKEN));

        await expect(response.json()).resolves.toStrictEqual({ result: { cursor: 1, epoch: "epoch-1", rows: shard.snapshot } });

        const auditResponse = await shard.fetch(rpc(ADMIN_FUNCTIONS.getAuditLog, {}, ADMIN_TOKEN));
        const audit = await auditResponse.json<{ result: { entries: { op: string }[] } }>();

        expect(audit.result.entries.map((entry) => entry.op)).toContain("remoteDataBootstrap");
    });

    it("serves pull pages without auditing each one", async () => {
        expect.assertions(2);

        const response = await shard.fetch(rpc(ADMIN_FUNCTIONS.replicaFrame, { frame: { sinceSeq: 0, type: "replica_pull" } }, ADMIN_TOKEN));

        await expect(response.json()).resolves.toMatchObject({ result: { changes: [message(1, "a")], cursor: 1 } });

        const auditResponse = await shard.fetch(rpc(ADMIN_FUNCTIONS.getAuditLog, {}, ADMIN_TOKEN));
        const audit = await auditResponse.json<{ result: { entries: { op: string }[] } }>();

        expect(audit.result.entries.map((entry) => entry.op)).not.toContain("remoteDataBootstrap");
    });

    it("tells a deployment without a changelog to turn it on", async () => {
        expect.assertions(2);

        shard.cdc = false;

        const response = await shard.fetch(rpc(ADMIN_FUNCTIONS.replicaFrame, { frame: { type: "replica_bootstrap" } }, ADMIN_TOKEN));

        expect(response.status).toBe(503);
        await expect(errorOf(response)).resolves.toMatchObject({ code: "REMOTE_DATA_UNAVAILABLE", message: expect.stringMatching(/\.cdc\(\)/u) });
    });

    it("answers a frame that is not a follow frame as a bad request", async () => {
        expect.assertions(1);

        const response = await shard.fetch(rpc(ADMIN_FUNCTIONS.replicaFrame, { frame: { type: "applyCdc" } }, ADMIN_TOKEN));

        expect(response.status).toBe(400);
    });
});
