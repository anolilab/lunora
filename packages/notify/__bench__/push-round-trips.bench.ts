import { DatabaseSync } from "node:sqlite";

import type { Provider, PushPayload } from "@visulima/notification";
import { createNotification } from "@visulima/notification";
import { beforeAll, describe, test } from "vitest";

import { createLatencyClock } from "../../../tools/bench-latency";
import { createFcmTransport } from "../src/fcm-transport";
import { createNotify } from "../src/notify";
import type { PushBroadcastJob } from "../src/queue";
import { runPushBroadcastPage } from "../src/queue";
import type { D1Like, D1PreparedLike } from "../src/subscriptions/d1-store";
import { d1SubscriptionStore } from "../src/subscriptions/d1-store";
import { memorySubscriptionStore } from "../src/subscriptions/memory-store";

/**
 * Round trips on the push paths that talk to a remote service. Each remote call waits out a virtual round trip
 * (`tools/bench-latency.ts`), so the bench measures how the calls are arranged, which is what these paths get
 * wrong: the CPU behind each call is microseconds and would hide it.
 *
 * - **retry job, 250 ids** — a `retryIds` job carries a whole failed broadcast page after an outage. Its sends run
 * ten at a time; one after another they take about nine times as long.
 * - **FCM send to 50 tokens** — one `messages:send` POST per device token, ten in flight. Posted one at a time the
 * send is four to five times slower; building each message is the rest of its cost.
 * - **cold D1 store** — the first call on a fresh store (a cold isolate) creates the table and its two indexes in
 * one batch, then runs. Chaining the three statements makes it 4 round trips instead of 2, about 2x.
 */

/** Virtual latency of one call to a push service or D1. */
const ROUND_TRIP_TICKS = 50;

const clock = createLatencyClock();

describe("push retry job — 250 ids", () => {
    const IDS = 250;
    const provider: Provider<unknown, PushPayload> = {
        channel: "push",
        id: "bench-push",
        initialize: () => undefined,
        isAvailable: () => true,
        send: async () => {
            await clock.delay(ROUND_TRIP_TICKS);

            return { data: { messageId: "m", sent: true, timestamp: new Date() }, success: true };
        },
    };
    const facade = createNotify(
        {
            isLunoraNotify: true,
            store: () => memorySubscriptionStore(),
            webPush: { vapidPrivateKey: "d", vapidPublicKey: "p", vapidSubject: "mailto:a@b.c" },
        },
        {},
        { engine: createNotification({ push: provider }), silent: true },
    );
    const job: PushBroadcastJob = { payload: { body: "New drop", title: "News" }, retryIds: [], type: "lunora.push.broadcast" };

    beforeAll(async () => {
        const ids: string[] = [];

        for (let index = 0; index < IDS; index += 1) {
            // eslint-disable-next-line no-await-in-loop -- one-time bench setup
            const { id } = await facade.push.register({
                subscription: { endpoint: `https://push.example/retry-${String(index)}`, keys: { auth: "a", p256dh: "p" } },
            });

            ids.push(id);
        }

        job.retryIds = ids;
    });

    test("retryIds job, 250 ids", async ({ bench }) => {
        await bench("retryIds job, 250 ids", async () => {
            const outcome = await clock.run(async () => runPushBroadcastPage(facade.push, job));

            if (outcome.failedIds.length > 0) {
                throw new Error(`${String(outcome.failedIds.length)} retries failed`);
            }
        }).run();
    });
});

describe("FCM provider send — 50 device tokens", () => {
    const tokens = Array.from({ length: 50 }, (_, index) => `device-token-${String(index)}`);
    const fetchWithLatency = (async () => {
        await clock.delay(ROUND_TRIP_TICKS);

        return Response.json({ name: "projects/demo-project/messages/1" });
    }) as unknown as typeof fetch;
    const { provider } = createFcmTransport({ accessToken: "access-token", projectId: "demo-project" }, { fetch: fetchWithLatency });

    test("one send to 50 tokens", async ({ bench }) => {
        await bench("one send to 50 tokens", async () => {
            const result = await clock.run(async () => provider.send({ body: "hi", to: tokens }));

            if (!result.success) {
                throw new Error("the send failed");
            }
        }).run();
    });
});

describe("D1 subscription store — first call on a cold store", () => {
    const STORES = 20;
    const database = new DatabaseSync(":memory:");
    const runners = new WeakMap<D1PreparedLike, () => unknown[]>();

    /** D1's prepared-statement surface over `node:sqlite`; every call and every batch is one round trip. */
    const prepare = (query: string): D1PreparedLike => {
        let bound: unknown[] = [];
        const rows = () => database.prepare(query).all(...(bound as never[]));
        const statement: D1PreparedLike = {
            all: async <T>() => {
                await clock.delay(ROUND_TRIP_TICKS);

                return { results: rows() as T[] };
            },
            bind: (...values) => {
                bound = values;

                return statement;
            },
            first: async <T>() => {
                await clock.delay(ROUND_TRIP_TICKS);

                return (rows()[0] as T | undefined) ?? null;
            },
            run: async () => {
                await clock.delay(ROUND_TRIP_TICKS);

                return rows();
            },
        };

        runners.set(statement, rows);

        return statement;
    };

    const d1: D1Like = {
        batch: async (statements) => {
            await clock.delay(ROUND_TRIP_TICKS);

            // One transaction, as D1 runs a batch; the schema statements here cannot fail halfway.
            database.prepare("BEGIN").run();

            const results = statements.map((statement) => runners.get(statement)?.());

            database.prepare("COMMIT").run();

            return results;
        },
        prepare,
    };

    test("20 cold stores, one get each", async ({ bench }) => {
        await bench("20 cold stores, one get each", async () => {
            await clock.run(async () => {
                for (let index = 0; index < STORES; index += 1) {
                    // eslint-disable-next-line no-await-in-loop -- one cold isolate after another
                    await d1SubscriptionStore(d1).get("wp2_missing");
                }
            });
        }).run();
    });
});
