/**
 * `ctx.caller` and the reactive cache key.
 *
 * An app-only service call has no user id, no claims and no address, so on its own it looks exactly like the plain
 * anonymous caller, whose bucket is the one every public reader shares. A query that answers differently for the app
 * that called it would then have its answer for the dashboard stored under the anonymous key and served to the
 * public, or the public's refusal served to the dashboard. The key therefore carries the calling app.
 */
import { describe, expect, it, vi } from "vitest";

import { CALLER_HEADER, encodeCallerHeader } from "../../../shared/service-call-token";
import type { ShardDOState } from "../src/shard-do";
import { ShardDO } from "../src/shard-do";

const createFakeState = (): ShardDOState => {
    return {
        acceptWebSocket() {},
        getWebSockets: () => [],
        storage: { sql: { exec: vi.fn<(query: string) => unknown>() } },
    };
};

/** A cached query whose answer is the app that called it, with no other input. */
class CallerAnsweringShard extends ShardDO {
    public runs = 0;

    public override handleRpc(): Promise<unknown> {
        this.runs += 1;

        return Promise.resolve({ caller: this.getCurrentCaller()?.app ?? null });
    }

    // eslint-disable-next-line class-methods-use-this -- test stub: every path in this harness is a cacheable query.
    protected override isCacheableQuery(): boolean {
        return true;
    }
}

const ask = async (shard: CallerAnsweringShard, app?: string): Promise<{ caller: null | string }> => {
    const response = await shard.fetch(
        new Request("https://shard.internal/rpc", {
            body: JSON.stringify({ args: {}, functionPath: "invoices:who" }),
            headers: { "content-type": "application/json", ...(app === undefined ? {} : { [CALLER_HEADER]: encodeCallerHeader({ app, depth: 1 }) }) },
            method: "POST",
        }),
    );
    const body: { result: { caller: null | string } } = await response.json();

    return body.result;
};

describe("reactive cache + ctx.caller", () => {
    it("never serves the public an answer computed for a calling app, or the app the public's", async () => {
        expect.assertions(3);

        const shard = new CallerAnsweringShard(createFakeState(), {}, { reactiveCache: {} });

        await expect(ask(shard, "dashboard")).resolves.toStrictEqual({ caller: "dashboard" });
        await expect(ask(shard)).resolves.toStrictEqual({ caller: null });
        await expect(ask(shard, "dashboard")).resolves.toStrictEqual({ caller: "dashboard" });
    });

    it("keeps one app's answer from another app", async () => {
        expect.assertions(2);

        const shard = new CallerAnsweringShard(createFakeState(), {}, { reactiveCache: {} });

        await expect(ask(shard, "dashboard")).resolves.toStrictEqual({ caller: "dashboard" });
        await expect(ask(shard, "reports")).resolves.toStrictEqual({ caller: "reports" });
    });

    it("still shares one entry across repeat calls from the same app", async () => {
        expect.assertions(1);

        const shard = new CallerAnsweringShard(createFakeState(), {}, { reactiveCache: {} });

        await ask(shard, "dashboard");
        await ask(shard, "dashboard");
        await ask(shard, "dashboard");

        expect(shard.runs).toBe(1);
    });
});
