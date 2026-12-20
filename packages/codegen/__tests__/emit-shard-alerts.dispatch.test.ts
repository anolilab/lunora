/**
 * The alert tier driven through the REAL emitted shard (`fixtures/alerts`): the generated
 * `alertsDefinition` and `alertNotify` hooks, the base `ShardDO` alarm and the real
 * `createNotify` receipt path, on Node's own SQLite. The only double is `fetch`, which
 * stands in for the chat service the fixture's `lunora/notify.ts` names.
 *
 * What it pins is the seam the unit tests leave open: rules declared in a discovered
 * `lunora/alerts.ts` evaluate when the alarm fires, and a firing reaches the chat
 * destination through the app's own notify configuration.
 */
import { DatabaseSync } from "node:sqlite";

import { recordFunctionMetric } from "@lunora/observability";
import type { SqlExec } from "@lunora/shard-engine";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createShardDO } from "./fixtures/alerts/lunora/_generated/shard";

interface Shard {
    alarm: () => Promise<void>;
}

const createHarness = (): { shard: Shard; sql: SqlExec } => {
    const database = new DatabaseSync(":memory:");
    const sql = {
        exec: (query: string, ...parameters: unknown[]): unknown => {
            const rows = database.prepare(query).all(...(parameters as never[])) as unknown[];

            return { one: () => rows[0], toArray: () => rows, [Symbol.iterator]: () => rows[Symbol.iterator]() };
        },
    };
    const state = {
        acceptWebSocket: () => undefined,
        getWebSockets: () => [],
        id: { name: "shard-a" },
        storage: { setAlarm: async (): Promise<void> => undefined, sql },
    };
    const ShardClass = createShardDO({});

    return { shard: new (ShardClass as unknown as new (state: unknown, env: unknown) => Shard)(state, {}), sql: sql as unknown as SqlExec };
};

describe("emitted shard alert tier", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("evaluates the discovered rules on the alarm and sends the firing to the app's chat destination", async () => {
        expect.assertions(3);

        const requests: { body: string; url: string }[] = [];

        vi.stubGlobal("fetch", async (input: URL | string, init?: RequestInit): Promise<Response> => {
            requests.push({ body: typeof init?.body === "string" ? init.body : "", url: typeof input === "string" ? input : input.href });

            return new Response("ok", { status: 200 });
        });

        const { shard, sql } = createHarness();

        recordFunctionMetric(sql, { calls: 20, durationMs: 5, errored: true, errors: 20, path: "posts:list", ts: Date.now() });
        await shard.alarm();

        expect(requests).toHaveLength(1);
        expect(requests[0]?.url).toBe("https://hooks.slack.com/services/T000/B000/XXXX");
        expect(requests[0]?.body).toContain("error-spike");
    });

    it("retries a refused send instead of marking it delivered", async () => {
        expect.assertions(2);

        const fetchMock = vi.fn<typeof fetch>(async () => new Response("no", { status: 400 }));

        vi.stubGlobal("fetch", fetchMock);

        const { shard, sql } = createHarness();

        recordFunctionMetric(sql, { calls: 20, durationMs: 5, errored: true, errors: 20, path: "posts:list", ts: Date.now() });
        await shard.alarm();

        const [row] = sql.exec<{ attempts: number; delivered_at: null | number }>("SELECT attempts, delivered_at FROM __lunora_alert_deliveries__").toArray();

        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(row).toEqual({ attempts: 1, delivered_at: null });
    });
});
