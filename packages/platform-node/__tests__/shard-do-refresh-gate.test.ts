import type { SubscriptionOutcome } from "@lunora/do";
import { ShardDO } from "@lunora/do";
import type { SubscriptionIdentity } from "@lunora/shard-engine";
import { migrateIdempotency } from "@lunora/shard-engine";
import { describe, expect, it } from "vitest";

import type { NodeShardRegistry } from "../src/node-shard-registry";
import { createNodeShardRegistry } from "../src/node-shard-registry";
import type { NodeShardState } from "../src/node-shard-state";
import { createNodeShardState } from "../src/node-shard-state";

/**
 * A subscription refresh on a Node-backed shard that reaches the shard while another mutation holds its transaction
 * open. The Node host shares one connection and has no input gate, so a refresh run that does not wait for the commit
 * has its SQL refused with SHARD_UNAVAILABLE, and the subscriber is left on the value before the write it was refreshing.
 */
class RefreshGateShardDO extends ShardDO {
    /** Resolved once mutation A's flush has been held, after its commit and before its refresh starts. */
    public readonly refreshHeld = Promise.withResolvers<undefined>();

    public readonly mutationEntered = Promise.withResolvers<undefined>();

    private readonly refreshRelease = Promise.withResolvers<undefined>();

    private readonly mutationRelease = Promise.withResolvers<undefined>();

    private holdRefresh = false;

    public constructor(private readonly shardState: NodeShardState) {
        super(shardState as never, {});
    }

    public holdNextRefresh(): void {
        this.holdRefresh = true;
    }

    public releaseRefresh(): void {
        this.refreshRelease.resolve(undefined);
    }

    public releaseMutation(): void {
        this.mutationRelease.resolve(undefined);
    }

    public message(ws: unknown, envelope: Record<string, unknown>): Promise<void> {
        return this.webSocketMessage(ws as never, JSON.stringify(envelope));
    }

    public override async handleRpc(functionPath: string): Promise<unknown> {
        const { sql } = this.shardState.storage;

        if (functionPath === "rows:writeA") {
            return this.runInTransaction(() => {
                sql.exec("INSERT INTO rows_ (id) VALUES ('A')");
                this.recordChangedTable("rows_");

                return "A";
            });
        }

        // B never writes rows_, so its own flush cannot be what brings the subscriber A's row.
        return this.runInTransaction(async () => {
            sql.exec("INSERT INTO other_ (id) VALUES ('B')");
            this.recordChangedTable("other_");
            this.mutationEntered.resolve(undefined);

            await this.mutationRelease.promise;

            return "B";
        });
    }

    /** The flush hands the registry round trip to this hook just before it starts the refresh, past the commit. */
    protected override async deferPastResponse(work: Promise<unknown>): Promise<void> {
        if (this.holdRefresh) {
            this.holdRefresh = false;
            this.refreshHeld.resolve(undefined);

            await this.refreshRelease.promise;
        }

        await super.deferPastResponse(work);
    }

    protected override executeSubscription(
        _functionPath: string,
        _args: Record<string, unknown>,
        identity?: SubscriptionIdentity,
    ): Promise<SubscriptionOutcome | null> {
        const rows = (this.shardState.storage.sql.exec("SELECT id FROM rows_ ORDER BY id") as { toArray: () => { id: string }[] }).toArray();

        return Promise.resolve({ result: { ids: rows.map((row) => row.id), userId: identity?.userId }, tables: new Set(["rows_"]) });
    }

    // eslint-disable-next-line class-methods-use-this -- test double: the registry is fixed per path
    protected override isMutationFunction(functionPath: string): boolean {
        return functionPath === "rows:writeA" || functionPath === "rows:writeB";
    }

    // eslint-disable-next-line class-methods-use-this -- test double: a registry that tracks no table, so the flush reaches deferPastResponse
    protected override shardRegistry(): { namespace: unknown; shardedTables: ReadonlySet<string> } {
        return { namespace: {}, shardedTables: new Set() };
    }
}

const rpc = (functionPath: string, headers: Record<string, string> = {}): Request =>
    new Request("https://shard.internal/rpc", {
        body: JSON.stringify({ args: {}, functionPath }),
        headers: { "content-type": "application/json", ...headers },
        method: "POST",
    });

interface Frame {
    data?: unknown;
    id?: string;
    type: string;
}

interface TestSocket {
    frames: () => Frame[];
    raw: { send: (data: string) => void };
}

const withShard = async (run: (shardDo: RefreshGateShardDO, state: NodeShardState, registry: NodeShardRegistry) => Promise<void>): Promise<void> => {
    const registry = createNodeShardRegistry();

    try {
        const state = createNodeShardState(registry.shardFor("tenant-42"));

        state.storage.sql.exec("CREATE TABLE rows_ (id TEXT PRIMARY KEY)");
        state.storage.sql.exec("CREATE TABLE other_ (id TEXT PRIMARY KEY)");
        migrateIdempotency(state.storage.sql as never);

        await run(new RefreshGateShardDO(state), state, registry);
    } finally {
        registry.close();
    }
};

/** A socket on the shard, subscribed to the rows under its own user. */
const subscribe = async (shardDo: RefreshGateShardDO, state: NodeShardState, userId: string): Promise<TestSocket> => {
    const sent: string[] = [];
    const raw = {
        send(data: string): void {
            sent.push(data);
        },
    };

    state.acceptWebSocket(raw);
    (raw as unknown as { serializeAttachment: (value: unknown) => void }).serializeAttachment({ identity: { role: userId }, subs: {}, userId });

    await shardDo.message(raw, { id: "rows", query: { args: {}, functionPath: "rows:list" }, type: "subscribe" });

    return { frames: () => sent.map((line) => JSON.parse(line) as Frame).filter((frame) => frame.id === "rows"), raw };
};

/**
 * Mutation A commits and its refresh is held; mutation B opens its transaction (as an admin caller, so the shared
 * per-request fields name someone else) and the refresh is let go while B is still open.
 */
const refreshDuringOpenMutation = async (shardDo: RefreshGateShardDO, registry: NodeShardRegistry): Promise<void> => {
    shardDo.holdNextRefresh();

    const mutationA = shardDo.fetch(rpc("rows:writeA"));

    await shardDo.refreshHeld.promise;

    const mutationB = shardDo.fetch(rpc("rows:writeB", { "x-lunora-identity": JSON.stringify({ role: "admin" }), "x-lunora-userid": "user-admin" }));

    await shardDo.mutationEntered.promise;

    shardDo.releaseRefresh();

    const committedA = await mutationA;

    expect(committedA.status).toBe(200);

    shardDo.releaseMutation();

    const committedB = await mutationB;

    expect(committedB.status).toBe(200);

    await registry.drain();
};

describe("a subscription refresh on a Node-backed shard while another mutation is open", () => {
    it("waits for the commit and delivers the earlier mutation's change, with no further write to its table", async () => {
        expect.assertions(3);

        await withShard(async (shardDo, state, registry) => {
            const socket = await subscribe(shardDo, state, "user-1");

            await refreshDuringOpenMutation(shardDo, registry);

            expect(socket.frames()).toStrictEqual([
                { id: "rows", type: "ack" },
                { data: { ids: [], userId: "user-1" }, id: "rows", type: "data" },
                { data: { ids: ["A"], userId: "user-1" }, id: "rows", type: "data" },
            ]);
        });
    }, 5000);

    it("runs each socket's refresh under that socket's own identity", async () => {
        expect.assertions(3);

        await withShard(async (shardDo, state, registry) => {
            const first = await subscribe(shardDo, state, "user-1");
            const second = await subscribe(shardDo, state, "user-2");

            await refreshDuringOpenMutation(shardDo, registry);

            expect([first.frames().at(-1), second.frames().at(-1)]).toMatchObject([
                { data: { ids: ["A"], userId: "user-1" }, type: "data" },
                { data: { ids: ["A"], userId: "user-2" }, type: "data" },
            ]);
        });
    }, 5000);
});
