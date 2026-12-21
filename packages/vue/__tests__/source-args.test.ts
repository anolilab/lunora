import type { LunoraClient } from "@lunora/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp, effectScope, nextTick, ref } from "vue";

import { LUNORA_INJECTION_KEY } from "../src/lunora-provider";
import { useQuery } from "../src/use-query";
import { useSubscription } from "../src/use-subscription";

const REF = { __lunoraRef: "todos:list" };

interface Call {
    args: Record<string, unknown>;
    keepWarmMs?: number;
    mirror: boolean;
    shardKey?: string;
}

/** A client that records the args of every `subscribe`, whether it opted into the replica or not. */
const recordingClient = (): { calls: Call[]; client: LunoraClient } => {
    const calls: Call[] = [];
    const client = {
        localRows: vi.fn<() => unknown[]>(() => []),
        subscribe: (
            _ref: unknown,
            args: Record<string, unknown>,
            _callback: unknown,
            options?: { keepWarmMs?: number; mirror?: boolean; shardKey?: string },
        ) => {
            calls.push({ args, keepWarmMs: options?.keepWarmMs, mirror: options?.mirror === true, shardKey: options?.shardKey });

            return () => undefined;
        },
        subscribeLocal: () => () => undefined,
    } as unknown as LunoraClient;

    return { calls, client };
};

describe("@lunora/vue source option with an args getter that is not a pure function of its sources", () => {
    // The composables gate their live subscription on a browser `window` (SSR guard); the env is `node`.
    beforeAll(() => {
        Object.defineProperty(globalThis, "window", { configurable: true, value: {} });
    });

    afterAll(() => {
        Reflect.deleteProperty(globalThis, "window");
    });

    it.each([
        ["useQuery", (args: () => Record<string, unknown>) => useQuery(REF as never, args as never, { source: "local-then-network" })],
        ["useSubscription", (args: () => Record<string, unknown>) => useSubscription(REF as never, args as never, { source: "local-then-network" })],
    ])("%s resolves the getter once per subscription, so the network subscription and the mirror carry the same args", (_name, bind) => {
        expect.assertions(2);

        const { calls, client } = recordingClient();
        const app = createApp({});
        let revision = 0;

        app.provide(LUNORA_INJECTION_KEY, client);

        const scope = effectScope();

        app.runWithContext(() =>
            scope.run(() => {
                bind(() => {
                    revision += 1;

                    return { revision };
                });
            }),
        );

        expect(calls.map((call) => call.mirror)).toStrictEqual([false, true]);
        expect(calls[1]?.args).toStrictEqual(calls[0]?.args);

        scope.stop();
    });

    it.each([
        ["useQuery", (args: () => Record<string, unknown>) => useQuery(REF as never, args as never, { keepWarmMs: 0, source: "local" })],
        ["useSubscription", (args: () => Record<string, unknown>) => useSubscription(REF as never, args as never, { keepWarmMs: 0, source: "local" })],
    ])("%s gives the replica the window its reader asked for", (_name, bind) => {
        expect.assertions(2);

        const { calls, client } = recordingClient();
        const app = createApp({});

        app.provide(LUNORA_INJECTION_KEY, client);

        const scope = effectScope();

        app.runWithContext(() =>
            scope.run(() => {
                bind(() => {
                    return {};
                });
            }),
        );

        // The mirror is the reader's own attachment: a reader that asked for none must not be given the client's by it.
        expect(calls.map((call) => call.mirror)).toStrictEqual([false, true]);
        expect(calls[1]?.keepWarmMs).toBe(0);

        scope.stop();
    });

    it.each([
        ["useQuery", (args: () => Record<string, unknown>) => useQuery(REF as never, args as never, { source: "local" })],
        ["useSubscription", (args: () => Record<string, unknown>) => useSubscription(REF as never, args as never, { source: "local" })],
    ])("%s on an args change closes the previous query's subscription and mirror, then opens the next one's", async (_name, bind) => {
        expect.assertions(2);

        const events: string[] = [];
        const client = {
            localRows: vi.fn<() => unknown[]>(() => []),
            subscribe: (_ref: unknown, args: Record<string, unknown>, _callback: unknown, options?: { mirror?: boolean }) => {
                const label = `${options?.mirror === true ? "mirror" : "network"} ${JSON.stringify(args)}`;

                events.push(`open ${label}`);

                return () => {
                    events.push(`close ${label}`);
                };
            },
            subscribeLocal: () => () => undefined,
        } as unknown as LunoraClient;
        const app = createApp({});
        const id = ref(1);

        app.provide(LUNORA_INJECTION_KEY, client);

        const scope = effectScope();

        app.runWithContext(() =>
            scope.run(() => {
                bind(() => {
                    return { id: id.value };
                });
            }),
        );

        id.value = 2;
        await nextTick();

        // The previous args hold nothing once the next ones open, and each of the new two is opened exactly once.
        expect(events).toStrictEqual([
            'open network {"id":1}',
            'open mirror {"id":1}',
            'close network {"id":1}',
            'close mirror {"id":1}',
            'open network {"id":2}',
            'open mirror {"id":2}',
        ]);

        scope.stop();

        expect(events.slice(-2)).toStrictEqual(['close network {"id":2}', 'close mirror {"id":2}']);
    });

    it.each([
        ["useQuery", (args: () => Record<string, unknown>, options: Record<string, unknown>) => useQuery(REF as never, args as never, options as never)],
        [
            "useSubscription",
            (args: () => Record<string, unknown>, options: Record<string, unknown>) => useSubscription(REF as never, args as never, options as never),
        ],
    ])("%s gives the network subscription and the mirror the window and shard the options hold when each is attached", async (_name, bind) => {
        expect.assertions(1);

        const { calls, client } = recordingClient();
        const app = createApp({});
        const id = ref(1);
        // The caller keeps this object and changes it: the next attachment, network and mirror alike, is made with the new values.
        const options = { keepWarmMs: 5000, shardKey: "a", source: "local" };

        app.provide(LUNORA_INJECTION_KEY, client);

        const scope = effectScope();

        app.runWithContext(() =>
            scope.run(() => {
                bind(() => {
                    return { id: id.value };
                }, options);
            }),
        );

        options.keepWarmMs = 0;
        options.shardKey = "b";
        id.value = 2;
        await nextTick();

        expect(calls.map((call) => [call.mirror, call.keepWarmMs, call.shardKey])).toStrictEqual([
            [false, 5000, "a"],
            [true, 5000, "a"],
            [false, 0, "b"],
            [true, 0, "b"],
        ]);

        scope.stop();
    });
});
