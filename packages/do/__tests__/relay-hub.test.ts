import { LunoraError } from "@lunora/errors";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";
import createSqliteExec from "./_helpers/node-sqlite";

/**
 * The relay sends a `resolveShape` error verbatim to the subscribing socket, so
 * internal messages must be redacted. Driven through the real `/_lunora/relay` path.
 */
class ThrowingShard extends ShardDO {
    // eslint-disable-next-line class-methods-use-this -- abstract stub; this test never dispatches a user RPC
    public override handleRpc(): Promise<unknown> {
        return Promise.resolve({});
    }

    // eslint-disable-next-line class-methods-use-this -- test fixture: force `resolveShape` down the throwing branch for one shape name, per case
    protected override resolveShape(name: string): { table: string } | undefined {
        if (name === "internalThrow") {
            throw new Error('column "secret_column" does not exist — raw SQL detail');
        }

        if (name === "structuredThrow") {
            throw new LunoraError("CONFLICT", "cross-shard join guard tripped");
        }

        if (name === "linkedThrow") {
            throw new LunoraError("CONFLICT", "cross-shard join guard tripped", { docsUrl: "https://example.test/joins" });
        }

        return { table: "messages" };
    }
}

describe("ownerRelay.buildShapeSeedFrames — resolveShape throw envelope (toErrorBody migration)", () => {
    let database: ReturnType<typeof createSqliteExec>;
    let shard: ThrowingShard;

    beforeEach(() => {
        database = createSqliteExec();

        const state = {
            acceptWebSocket() {},
            getWebSockets: () => [],
            id: { name: "room-1" },
            storage: { sql: database.sql as unknown as ShardDOState["storage"]["sql"] },
        } as unknown as ShardDOState;

        shard = new ThrowingShard(state, {});
    });

    afterEach(() => {
        database.close();
    });

    const subscribe = (name: string): Promise<Response> =>
        shard.fetch(
            new Request("https://shard.internal/_lunora/relay", {
                body: JSON.stringify({ args: {}, name, subId: "sub-1", type: "relay_shape_subscribe" }),
                headers: { "content-type": "application/json" },
                method: "POST",
            }),
        );

    it("redacts an unrecognized resolveShape throw instead of leaking its raw message", async () => {
        expect.assertions(2);

        const response = await subscribe("internalThrow");
        const body = await response.json<{ error?: { code: string; message: string } }>();

        expect(body.error?.code).toBe("SHAPE_RESOLVE_FAILED");
        expect(body.error?.message).toBe("shape resolution failed");
    });

    it("still surfaces a recognized LunoraError's real code + message", async () => {
        expect.assertions(2);

        const response = await subscribe("structuredThrow");
        const body = await response.json<{ error?: { code: string; message: string } }>();

        expect(body.error?.code).toBe("CONFLICT");
        expect(body.error?.message).toBe("cross-shard join guard tripped");
    });

    it("carries the resolved docsUrl so a relayed subscriber gets the same link as a local one", async () => {
        expect.assertions(1);

        const response = await subscribe("linkedThrow");
        const body = await response.json<{ error?: { docsUrl?: string } }>();

        expect(body.error?.docsUrl).toBe("https://example.test/joins");
    });
});
