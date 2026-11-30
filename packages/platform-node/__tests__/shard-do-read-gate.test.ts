import { ShardDO } from "@lunora/do";
import { migrateIdempotency } from "@lunora/shard-engine";
import { describe, expect, it } from "vitest";

import { createNodeShardRegistry } from "../src/node-shard-registry";
import type { NodeShardState } from "../src/node-shard-state";
import { createNodeShardState } from "../src/node-shard-state";

/**
 * A query reaching a Node-backed shard while a mutation is between BEGIN and COMMIT. The Node host shares one
 * connection and has no input gate, so before the read gate the query's SQL was refused with SHARD_UNAVAILABLE (503)
 * and nothing retried it.
 */
class ReadGateShardDO extends ShardDO {
    public readonly mutationEntered = Promise.withResolvers<undefined>();

    /** Opened by the test to let a cold seed take the write gate it needs to load its module. */
    public readonly loadGate = Promise.withResolvers<undefined>();

    public readonly coldSeedStarted = Promise.withResolvers<undefined>();

    /** Holds `rows:park` (an action) inside its handler, after its prologue has stamped its caller on the shared fields. */
    public readonly actionPark = Promise.withResolvers<undefined>();

    /** The caller `rows:read` saw through the same accessors the generated `buildCtx` reads, once per run. */
    public readonly readCallers: { identity: Record<string, unknown> | undefined; userId: string | undefined }[] = [];

    private readonly mutationRelease = Promise.withResolvers<undefined>();

    private loaded = false;

    public constructor(
        private readonly shardState: NodeShardState,
        private readonly gatesQueries: boolean,
    ) {
        super(shardState as never, {});
    }

    public insertCommittedRow(id: string): void {
        this.shardState.storage.sql.exec("INSERT INTO rows_ (id) VALUES (?)", id);
    }

    public releaseMutation(): void {
        this.mutationRelease.resolve(undefined);
    }

    public override async handleRpc(functionPath: string): Promise<unknown> {
        const { sql } = this.shardState.storage;

        if (functionPath === "rows:write") {
            return this.runInTransaction(async () => {
                sql.exec("INSERT INTO rows_ (id) VALUES ('A')");
                this.mutationEntered.resolve(undefined);

                await this.mutationRelease.promise;

                return "written";
            });
        }

        if (functionPath === "rows:park") {
            await this.actionPark.promise;

            return "parked action ran";
        }

        if (functionPath === "rows:read") {
            this.readCallers.push({ identity: this.getCurrentIdentity(), userId: this.getCurrentUserId() });

            return (sql.exec("SELECT id FROM rows_ ORDER BY id") as { toArray: () => { id: string }[] }).toArray().map((row) => row.id);
        }

        return "action ran";
    }

    /** A subscription's run: `rows:cold` takes the write gate on its first use, as a lazy registry's module load does. */
    protected override async executeSubscription(functionPath: string): Promise<{ result: unknown; tables: Set<string> }> {
        if (functionPath === "rows:cold" && !this.loaded) {
            this.coldSeedStarted.resolve(undefined);

            await this.loadGate.promise;
            await this.holdShardWhileLoading(async () => {
                this.loaded = true;
            });
        }

        const rows = (this.shardState.storage.sql.exec("SELECT id FROM rows_ ORDER BY id") as { toArray: () => { id: string }[] }).toArray();

        return { result: rows.map((row) => row.id), tables: new Set(["rows_"]) };
    }

    // eslint-disable-next-line class-methods-use-this -- test double: the registry is fixed per path
    protected override isMutationFunction(functionPath: string): boolean {
        return functionPath === "rows:write";
    }

    protected override isQueryFunction(functionPath: string): boolean {
        return this.gatesQueries && functionPath === "rows:read";
    }
}

const rpc = (functionPath: string, headers: Record<string, string> = {}): Request =>
    new Request("https://shard.internal/rpc", {
        body: JSON.stringify({ args: {}, functionPath }),
        headers: { "content-type": "application/json", ...headers },
        method: "POST",
    });

/** The identity headers the Worker forwards for a caller. */
const caller = (userId: string, role: string): Record<string, string> => {
    return { "x-lunora-identity": JSON.stringify({ role }), "x-lunora-userid": userId };
};

/** Let every already-queued microtask and immediate run, so a started dispatch reaches the gate it waits at. */
const settle = async (): Promise<void> =>
    new Promise((resolve) => {
        setImmediate(resolve);
    });

const withShard = async (gatesQueries: boolean, run: (shardDo: ReadGateShardDO) => Promise<void>): Promise<void> => {
    const registry = createNodeShardRegistry();

    try {
        const state = createNodeShardState(registry.shardFor("tenant-42"));

        state.storage.sql.exec("CREATE TABLE rows_ (id TEXT PRIMARY KEY)");
        // The dedup table a generated shard's migrations create, which a replayed idempotency id is answered from.
        migrateIdempotency(state.storage.sql as never);

        await run(new ReadGateShardDO(state, gatesQueries));
    } finally {
        registry.close();
    }
};

describe("a query on a Node-backed shard while a mutation is open", () => {
    it("waits for the commit and answers 200 with the committed row", async () => {
        expect.assertions(3);

        await withShard(true, async (shardDo) => {
            const mutation = shardDo.fetch(rpc("rows:write"));

            await shardDo.mutationEntered.promise;

            let answered = false;
            const query = shardDo.fetch(rpc("rows:read")).then((response) => {
                answered = true;

                return response;
            });

            // The action below completes a whole dispatch, so a query the gate let through would have answered by then.
            const action = await shardDo.fetch(rpc("rows:act"));

            await action.text();

            expect(answered).toBe(false);

            shardDo.releaseMutation();

            const committed = await mutation;

            expect(committed.status).toBe(200);

            const response = await query;

            expect({ body: await response.text(), status: response.status }).toStrictEqual({ body: expect.stringContaining('["A"]'), status: 200 });
        });
    }, 5000);

    it("does not hold an action dispatched at the same moment", async () => {
        expect.assertions(2);

        await withShard(true, async (shardDo) => {
            const mutation = shardDo.fetch(rpc("rows:write"));

            await shardDo.mutationEntered.promise;

            // Answered while the mutation still holds its transaction open: a gated action would never get here.
            const action = await shardDo.fetch(rpc("rows:act"));

            expect({ body: await action.text(), status: action.status }).toStrictEqual({ body: expect.stringContaining("action ran"), status: 200 });

            shardDo.releaseMutation();

            const committed = await mutation;

            expect(committed.status).toBe(200);
        });
    }, 5000);

    it("dispatches a query the subclass does not mark as one exactly as before, refused while the transaction is open", async () => {
        expect.assertions(2);

        await withShard(false, async (shardDo) => {
            const mutation = shardDo.fetch(rpc("rows:write"));

            await shardDo.mutationEntered.promise;

            const query = await shardDo.fetch(rpc("rows:read"));

            expect(query.status).toBe(503);

            shardDo.releaseMutation();

            const committed = await mutation;

            expect(committed.status).toBe(200);
        });
    }, 5000);
});

/** A subscription's first run, through the same single-flight a subscribe frame uses; private, so reached by name. */
const seed = async (shardDo: ReadGateShardDO, functionPath: string): Promise<{ result: unknown } | null> => {
    const reachable = shardDo as unknown as {
        resolveSeedOutcome: (
            path: string,
            args: Record<string, unknown>,
            handedArgs: () => Record<string, unknown>,
            isAdmin: boolean,
            attachment: Record<string, unknown>,
            stamp: string,
        ) => Promise<{ result: unknown } | null>;
    };

    return reachable.resolveSeedOutcome(
        functionPath,
        {},
        () => {
            return {};
        },
        false,
        {},
        "0|0|0",
    );
};

describe("a subscription seed on a Node-backed shard", () => {
    it("waits for an open mutation and seeds the committed rows", async () => {
        expect.assertions(2);

        await withShard(true, async (shardDo) => {
            const mutation = shardDo.fetch(rpc("rows:write"));

            await shardDo.mutationEntered.promise;

            let seeded = false;
            const outcome = seed(shardDo, "rows:read").then((value) => {
                seeded = true;

                return value;
            });
            const action = await shardDo.fetch(rpc("rows:act"));

            await action.text();

            expect(seeded).toBe(false);

            shardDo.releaseMutation();
            await mutation;

            await expect(outcome).resolves.toMatchObject({ result: ["A"] });
        });
    }, 5000);

    it("lets two seeds of one cold query finish when the first must take the write gate to load", async () => {
        expect.assertions(1);

        await withShard(true, async (shardDo) => {
            shardDo.insertCommittedRow("A");

            const leader = seed(shardDo, "rows:cold");

            await shardDo.coldSeedStarted.promise;

            // Same key, so it joins the leader's run instead of starting its own.
            const joiner = seed(shardDo, "rows:cold");

            shardDo.loadGate.resolve(undefined);

            await expect(Promise.all([leader, joiner])).resolves.toMatchObject([{ result: ["A"] }, { result: ["A"] }]);
        });
    }, 5000);
});

describe("a gated query's caller", () => {
    it("runs a query that waited for a mutation under its own caller, not whoever ran meanwhile", async () => {
        expect.assertions(2);

        await withShard(true, async (shardDo) => {
            const mutation = shardDo.fetch(rpc("rows:write", caller("user-admin", "admin")));

            await shardDo.mutationEntered.promise;

            // The member's query runs its prologue, then waits at the read gate for the mutation.
            const query = shardDo.fetch(rpc("rows:read", caller("user-member", "member")));

            await settle();

            // The viewer's action is not gated: its prologue stamps the viewer on the shared fields and it parks there.
            const action = shardDo.fetch(rpc("rows:park", caller("user-viewer", "viewer")));

            await settle();
            shardDo.releaseMutation();

            const answered = await query;

            expect(answered.status).toBe(200);
            expect(shardDo.readCallers).toStrictEqual([{ identity: { role: "member" }, userId: "user-member" }]);

            shardDo.actionPark.resolve(undefined);
            await Promise.all([mutation, action]);
        });
    }, 5000);
});

describe("a query carrying an idempotency id", () => {
    const tagged = (mutationId: string): Record<string, string> => {
        return { ...caller("user-member", "member"), "x-lunora-mutation-id": mutationId };
    };

    it("waits for an open mutation and answers 200 with the committed row", async () => {
        expect.assertions(1);

        await withShard(true, async (shardDo) => {
            const mutation = shardDo.fetch(rpc("rows:write", caller("user-admin", "admin")));

            await shardDo.mutationEntered.promise;

            const query = shardDo.fetch(rpc("rows:read", tagged("q-1")));

            await settle();
            shardDo.releaseMutation();
            await mutation;

            const answered = await query;

            await expect(
                answered.text().then((body) => {
                    return { body, status: answered.status };
                }),
            ).resolves.toStrictEqual({
                body: expect.stringContaining('["A"]'),
                status: 200,
            });
        });
    }, 5000);

    it("answers a replay that arrives during an open mutation from its cached result", async () => {
        expect.assertions(3);

        await withShard(true, async (shardDo) => {
            const first = await shardDo.fetch(rpc("rows:read", tagged("q-1")));

            expect(first.status).toBe(200);

            const mutation = shardDo.fetch(rpc("rows:write", caller("user-admin", "admin")));

            await shardDo.mutationEntered.promise;

            const replay = shardDo.fetch(rpc("rows:read", tagged("q-1")));

            await settle();
            shardDo.releaseMutation();
            await mutation;

            const answered = await replay;

            expect(answered.status).toBe(200);
            // The handler ran once: the replay was answered from the row the first run wrote.
            expect(shardDo.readCallers).toHaveLength(1);
        });
    }, 5000);
});
