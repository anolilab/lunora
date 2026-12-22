import { runShardMigrations } from "@lunora/shard-engine";
import { describe, expect, it } from "vitest";

import { CALLER_HEADER, encodeCallerHeader } from "../../../shared/service-call-token";
import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import messagesSchema from "./_helpers/messages-schema";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * The worker verifies a service-call token and forwards `x-lunora-caller` plus the token id as the
 * replay key. These tests pin what the shard does with them: the caller reaches the handler, an
 * app-only mutation gets a replay row in a per-issuer namespace, and no per-request field bleeds
 * across concurrent dispatches. There is no token store, so the replay row is the whole replay defence.
 */

/** A shard with one mutation, one action and one query, recording who the handler saw as caller. */
class CallerShard extends ShardDO {
    public readonly runs: string[] = [];

    public readonly callers: (string | undefined)[] = [];

    public readonly reachedPark = Promise.withResolvers<undefined>();

    private parked: Promise<void> | undefined;

    /** Park `messages:slowAction` until the returned release is called, so a sibling dispatch can interleave. */
    public holdAction(): () => void {
        let release: () => void = () => {};

        this.parked = new Promise<void>((resolve) => {
            release = resolve;
        });

        return release;
    }

    /** The caller the instance holds right now, between requests. */
    public callerNow(): string | undefined {
        return this.getCurrentCaller()?.app;
    }

    /** What a context built with no request caller reads, and what the in-flight request keeps. */
    public callerWhileBuilding(): { after: string | undefined; inside: string | undefined } {
        const inside = this["withoutRequestCaller"](() => this.getCurrentCaller()?.app);

        return { after: this.getCurrentCaller()?.app, inside };
    }

    /** What a hook dispatched right now would read as its caller, and what the in-flight request keeps afterwards. */
    public async callerInside(scope: "identity" | "system"): Promise<{ after: string | undefined; inside: string | undefined }> {
        const read = (): string | undefined => this.getCurrentCaller()?.app;
        const inside =
            scope === "system"
                ? await this["withSystemDispatch"](async () => read())
                : await this["withRequestIdentity"]("socket-user", undefined, undefined, async () => read());

        return { after: read(), inside };
    }

    public override async handleRpc(functionPath: string): Promise<unknown> {
        this.runs.push(functionPath);
        this.callers.push(this.getCurrentCaller()?.app);

        if (functionPath === "messages:send") {
            return this.runInTransaction(() => {
                const result = { sent: this.runs.length };

                this.commitMutationBookkeeping(result);

                return result;
            });
        }

        if (functionPath === "messages:slowAction" && this.parked !== undefined) {
            this.reachedPark.resolve(undefined);
            await this.parked;
        }

        return { ran: functionPath, runs: this.runs.length };
    }

    // eslint-disable-next-line class-methods-use-this -- mirrors the codegen override
    protected override isMutationFunction(functionPath: string): boolean {
        return functionPath === "messages:send";
    }

    // eslint-disable-next-line class-methods-use-this -- mirrors the codegen override
    protected override isQueryFunction(functionPath: string): boolean {
        return functionPath === "messages:list";
    }
}

const makeState = (database: ReturnType<typeof createSqliteExec>): ShardDOState => {
    return {
        acceptWebSocket() {},
        getWebSockets() {
            return [];
        },
        storage: { sql: database.sql as unknown as ShardDOState["storage"]["sql"] },
    };
};

interface CallOptions {
    app?: string;
    caller?: string;
    id?: string;
    system?: boolean;
    userId?: string;
}

const call = (functionPath: string, { app, caller, id, system, userId }: CallOptions = {}): Request =>
    new Request("https://shard.internal/rpc", {
        body: JSON.stringify({ args: {}, functionPath }),
        headers: {
            "content-type": "application/json",
            ...(app === undefined ? {} : { [CALLER_HEADER]: encodeCallerHeader({ app, depth: 1 }) }),
            ...(caller === undefined ? {} : { [CALLER_HEADER]: caller }),
            ...(id === undefined ? {} : { "x-lunora-mutation-id": id }),
            ...(system === true ? { "x-lunora-system": "1" } : {}),
            ...(userId === undefined ? {} : { "x-lunora-userid": userId }),
        },
        method: "POST",
    });

const withShard = async (body: (shard: CallerShard) => Promise<void>): Promise<void> => {
    const database = createSqliteExec();

    try {
        runShardMigrations(database.sql, messagesSchema);
        await body(new CallerShard(makeState(database), {}));
    } finally {
        database.close();
    }
};

describe("shardDO service-caller replay namespace", () => {
    it("hands the verified caller to the handler", async () => {
        expect.assertions(1);

        await withShard(async (shard) => {
            await shard.fetch(call("messages:send", { app: "dashboard", id: "svc:token-a" }));

            expect(shard.callers).toStrictEqual(["dashboard"]);
        });
    });

    it("answers a re-delivered app-only mutation from its stored result", async () => {
        expect.assertions(3);

        await withShard(async (shard) => {
            const first = await shard.fetch(call("messages:send", { app: "dashboard", id: "svc:token-a" }));
            const second = await shard.fetch(call("messages:send", { app: "dashboard", id: "svc:token-a" }));

            expect(shard.runs).toStrictEqual(["messages:send"]);
            await expect(first.json()).resolves.toStrictEqual({ result: { sent: 1 } });
            await expect(second.json()).resolves.toStrictEqual({ result: { sent: 1 } });
        });
    });

    it("never serves one issuer's stored result to another issuer holding the same id", async () => {
        expect.assertions(2);

        await withShard(async (shard) => {
            await shard.fetch(call("messages:send", { app: "dashboard", id: "svc:shared-id" }));
            await shard.fetch(call("messages:send", { app: "reports", id: "svc:shared-id" }));

            expect(shard.runs).toStrictEqual(["messages:send", "messages:send"]);
            expect(shard.callers).toStrictEqual(["dashboard", "reports"]);
        });
    });

    it("keeps an issuer's replay row apart from the shared system namespace", async () => {
        expect.assertions(1);

        await withShard(async (shard) => {
            // An HTTP action's `ctx.run*` carries the system flag AND the caller; the system dispatch
            // that owns the same id must not collide with the issuer's.
            await shard.fetch(call("messages:send", { id: "svc:token-a", system: true }));
            await shard.fetch(call("messages:send", { app: "dashboard", id: "svc:token-a", system: true }));

            expect(shard.runs).toStrictEqual(["messages:send", "messages:send"]);
        });
    });

    it("answers a re-delivered action from its stored result, so a replay inside the token's life does not run it twice", async () => {
        expect.assertions(1);

        await withShard(async (shard) => {
            await shard.fetch(call("messages:act", { app: "dashboard", id: "svc:token-a" }));
            await shard.fetch(call("messages:act", { app: "dashboard", id: "svc:token-a" }));

            expect(shard.runs).toStrictEqual(["messages:act"]);
        });
    });

    it("keys the replay row by id, not by function: a token reused on another function is answered with the first result", async () => {
        expect.assertions(2);

        await withShard(async (shard) => {
            await shard.fetch(call("messages:send", { app: "dashboard", id: "svc:token-a" }));

            const reused = await shard.fetch(call("messages:otherSend", { app: "dashboard", id: "svc:token-a" }));

            // The second function never ran: a captured token cannot be spent on another function
            // while its replay row is live; it is handed the first call's result instead.
            expect(shard.runs).toStrictEqual(["messages:send"]);
            await expect(reused.json()).resolves.toStrictEqual({ result: { sent: 1 } });
        });
    });

    it("writes no replay row for a service-called query", async () => {
        expect.assertions(1);

        await withShard(async (shard) => {
            await shard.fetch(call("messages:list", { app: "dashboard", id: "svc:token-a" }));
            await shard.fetch(call("messages:list", { app: "dashboard", id: "svc:token-a" }));

            expect(shard.runs).toStrictEqual(["messages:list", "messages:list"]);
        });
    });

    it("reads a missing or garbled caller header as no caller, and falls back to the old namespaces", async () => {
        expect.assertions(2);

        await withShard(async (shard) => {
            await shard.fetch(call("messages:send", { caller: "not-a-header", id: "svc:token-a" }));
            await shard.fetch(call("messages:send", { caller: encodeCallerHeader({ app: "dashboard", depth: 99 }), id: "svc:token-a" }));

            expect(shard.callers).toStrictEqual([undefined, undefined]);
            // No namespace at all (no user, no system, no client id): the replay cache is skipped.
            expect(shard.runs).toStrictEqual(["messages:send", "messages:send"]);
        });
    });

    it("files an action's replay row under its own caller when a sibling from another app interleaves", async () => {
        expect.assertions(2);

        await withShard(async (shard) => {
            const release = shard.holdAction();

            const slow = shard.fetch(call("messages:slowAction", { app: "dashboard", id: "svc:token-a" }));

            await shard.reachedPark.promise;
            await shard.fetch(call("messages:otherAction", { app: "reports", id: "svc:token-b" }));

            release();
            await slow;

            expect(shard.runs).toStrictEqual(["messages:slowAction", "messages:otherAction"]);

            // The dashboard replays its own id: it short-circuits only if the row was filed under it.
            await shard.fetch(call("messages:slowAction", { app: "dashboard", id: "svc:token-a" }));

            expect(shard.runs).toHaveLength(2);
        });
    });

    it("holds no caller once the request is over, so nothing the next request does can read it", async () => {
        expect.assertions(2);

        await withShard(async (shard) => {
            await shard.fetch(call("messages:otherAction", { app: "dashboard" }));

            expect(shard.callers).toStrictEqual(["dashboard"]);
            expect(shard.callerNow()).toBeUndefined();
        });
    });

    it.each(["system", "identity"] as const)("does not lend a parked service call's caller to a %s hook, and gives it back", async (scope) => {
        expect.assertions(3);

        await withShard(async (shard) => {
            const release = shard.holdAction();
            const slow = shard.fetch(call("messages:slowAction", { app: "dashboard", id: "svc:token-a" }));

            await shard.reachedPark.promise;

            const seen = await shard.callerInside(scope);

            release();
            await slow;

            // Inside the hook there is no service caller, so a replay key could not be filed under `svc:dashboard`.
            expect(seen.inside).toBeUndefined();
            // The parked request still has its own when the hook is done.
            expect(seen.after).toBe("dashboard");
            expect(shard.callers).toStrictEqual(["dashboard"]);
        });
    });

    it("builds a context for work that is not the parked service call (a reactor) without its caller, and gives it back", async () => {
        expect.assertions(2);

        await withShard(async (shard) => {
            const release = shard.holdAction();
            const slow = shard.fetch(call("messages:slowAction", { app: "dashboard", id: "svc:token-a" }));

            await shard.reachedPark.promise;

            const seen = shard.callerWhileBuilding();

            release();
            await slow;

            expect(seen.inside).toBeUndefined();
            expect(seen.after).toBe("dashboard");
        });
    });
});
