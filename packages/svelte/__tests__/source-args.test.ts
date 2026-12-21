import type { LunoraClient } from "@lunora/client";
import type { Readable } from "svelte/store";
import { writable } from "svelte/store";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { query } from "../src/query";
import { subscription } from "../src/subscription";

const REF = { __lunoraRef: "todos:list" };

interface Call {
    args: Record<string, unknown>;
    keepWarmMs?: number;
    mirror: boolean;
    shardKey?: string;
}

/** A client that records the args of every `subscribe`, whether it opted into the replica or not, and every release. */
const recordingClient = (refuseMirror = false): { calls: Call[]; client: LunoraClient; events: string[] } => {
    const calls: Call[] = [];
    const events: string[] = [];
    const client = {
        localRows: vi.fn<() => unknown[]>(() => []),
        subscribe: (
            _ref: unknown,
            args: Record<string, unknown>,
            _callback: unknown,
            options?: { keepWarmMs?: number; mirror?: boolean; shardKey?: string },
        ) => {
            const mirror = options?.mirror === true;
            const label = `${mirror ? "mirror" : "network"} ${JSON.stringify(args)}`;

            if (mirror && refuseMirror) {
                throw new Error("the replica refuses the query");
            }

            calls.push({ args, keepWarmMs: options?.keepWarmMs, mirror, shardKey: options?.shardKey });
            events.push(`open ${label}`);

            return () => {
                events.push(`close ${label}`);
            };
        },
        subscribeLocal: () => () => undefined,
    } as unknown as LunoraClient;

    return { calls, client, events };
};

describe("@lunora/svelte source option with an args store that is not a pure function of its subscribers", () => {
    // Every subscribing primitive gates on a browser `window` (SSR guard); the env is `node`.
    beforeAll(() => {
        Object.defineProperty(globalThis, "window", { configurable: true, value: {} });
    });

    afterAll(() => {
        Reflect.deleteProperty(globalThis, "window");
    });

    const bindings = [
        [
            "query",
            (client: LunoraClient, args: Readable<Record<string, unknown>>, source: "local" | "local-then-network", onError?: () => void): Readable<unknown> =>
                query(client, REF as never, args as never, { onError, source }),
        ],
        [
            "subscription",
            (client: LunoraClient, args: Readable<Record<string, unknown>>, source: "local" | "local-then-network", onError?: () => void): Readable<unknown> =>
                subscription(client, REF as never, args as never, { onError, source }).data,
        ],
    ] as const;

    it.each(bindings)("%s reads the args store once, so the network subscription and the mirror carry the same args", (_name, bind) => {
        expect.assertions(2);

        const { calls, client } = recordingClient();
        let reads = 0;
        // A store that answers each subscriber with a different value, as a derived store over an impure source does.
        const args: Readable<Record<string, unknown>> = {
            subscribe: (run) => {
                reads += 1;
                run({ reads });

                return () => undefined;
            },
        };

        const stop = bind(client, args, "local-then-network").subscribe(() => undefined);

        expect(calls.map((call) => call.mirror)).toStrictEqual([false, true]);
        expect(calls[1]?.args).toStrictEqual(calls[0]?.args);

        stop();
    });

    it.each(bindings)("%s keeps the network subscription live when the replica's refusal handler throws, and reports the throw", (_name, bind) => {
        expect.assertions(4);

        const { client, events } = recordingClient(true);
        const queued: (() => void)[] = [];
        const microtask = vi.spyOn(globalThis, "queueMicrotask").mockImplementation((callback) => {
            queued.push(callback);
        });

        try {
            const stop = bind(client, writable({}), "local", () => {
                throw new Error("handler failed");
            }).subscribe(() => undefined);

            // The mirror refuses the query and the app's `onError` throws: the network subscription is not the replica's to take down.
            expect(events).toStrictEqual(["open network {}"]);
            expect(queued).toHaveLength(1);
            expect(() => {
                queued[0]?.();
            }).toThrow("handler failed");

            stop();

            expect(events).toStrictEqual(["open network {}", "close network {}"]);
        } finally {
            microtask.mockRestore();
        }
    });

    it.each([
        [
            "query",
            (client: LunoraClient, args: Readable<Record<string, unknown>>, options: Record<string, unknown>): Readable<unknown> =>
                query(client, REF as never, args as never, options as never),
        ],
        [
            "subscription",
            (client: LunoraClient, args: Readable<Record<string, unknown>>, options: Record<string, unknown>): Readable<unknown> =>
                subscription(client, REF as never, args as never, options as never).data,
        ],
    ])("%s gives the mirror the window and shard the options hold when it attaches, as the network subscription", (_name, bind) => {
        expect.assertions(1);

        const { calls, client } = recordingClient();
        const args = writable<Record<string, unknown>>({ id: 1 });
        // The caller keeps this object and changes it: the next attachment, network and mirror alike, is made with the new values.
        const options = { keepWarmMs: 5000, shardKey: "a", source: "local" };
        const stop = bind(client, args, options).subscribe(() => undefined);

        options.keepWarmMs = 0;
        options.shardKey = "b";
        args.set({ id: 2 });

        expect(calls.map((call) => [call.mirror, call.keepWarmMs, call.shardKey])).toStrictEqual([
            [false, 5000, "a"],
            [true, 5000, "a"],
            [false, 0, "b"],
            [true, 0, "b"],
        ]);

        stop();
    });

    it("gives the replica the window its reader asked for", () => {
        expect.assertions(2);

        const { calls, client } = recordingClient();
        const stop = query(client, REF as never, {} as never, { keepWarmMs: 0, source: "local" }).subscribe(() => undefined);

        // The mirror is the reader's own attachment: a reader that asked for none must not be given the client's by it.
        expect(calls.map((call) => call.mirror)).toStrictEqual([false, true]);
        expect(calls[1]?.keepWarmMs).toBe(0);

        stop();
    });

    it.each(bindings)("%s on an args change closes the previous query's subscription and mirror, then opens the next one's", (_name, bind) => {
        expect.assertions(2);

        const { client, events } = recordingClient();
        const args = writable<Record<string, unknown>>({ id: 1 });
        const stop = bind(client, args, "local").subscribe(() => undefined);

        args.set({ id: 2 });

        expect(events).toStrictEqual([
            'open network {"id":1}',
            'open mirror {"id":1}',
            'close network {"id":1}',
            'close mirror {"id":1}',
            'open network {"id":2}',
            'open mirror {"id":2}',
        ]);

        stop();

        expect(events.slice(-2)).toStrictEqual(['close network {"id":2}', 'close mirror {"id":2}']);
    });
});
