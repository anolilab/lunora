import type { LunoraClient } from "@lunora/client";
import { render } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";

import { createQuery } from "../src/create-query";
import { createSubscription } from "../src/create-subscription";
import { LunoraProvider } from "../src/lunora-provider";

const REF = { __lunoraRef: "todos:list" };

interface Call {
    args: Record<string, unknown>;
    keepWarmMs?: number;
    mirror: boolean;
}

/** A client that records the args of every `subscribe`, whether it opted into the replica or not. */
const recordingClient = (): { calls: Call[]; client: LunoraClient } => {
    const calls: Call[] = [];
    const client = {
        localRows: vi.fn<() => unknown[]>(() => []),
        subscribe: (_ref: unknown, args: Record<string, unknown>, _callback: unknown, options?: { keepWarmMs?: number; mirror?: boolean }) => {
            calls.push({ args, keepWarmMs: options?.keepWarmMs, mirror: options?.mirror === true });

            return () => undefined;
        },
        subscribeLocal: () => () => undefined,
    } as unknown as LunoraClient;

    return { calls, client };
};

describe("@lunora/solid source option with an args accessor that is not a pure function of its signals", () => {
    it.each([
        ["createQuery", (args: () => Record<string, unknown>) => createQuery(REF as never, args as never, { source: "local-then-network" })],
        ["createSubscription", (args: () => Record<string, unknown>) => createSubscription(REF as never, args as never, { source: "local-then-network" })],
    ])("%s resolves the accessor once, so the network subscription and the mirror carry the same args", (_name, bind) => {
        expect.assertions(2);

        const { calls, client } = recordingClient();
        let revision = 0;

        render(
            () => {
                bind(() => {
                    revision += 1;

                    return { revision };
                });

                return <div />;
            },
            { wrapper: (props) => <LunoraProvider client={client}>{props.children}</LunoraProvider> },
        );

        expect(calls.map((call) => call.mirror)).toStrictEqual([false, true]);
        expect(calls[1]?.args).toStrictEqual(calls[0]?.args);
    });

    it.each([
        ["createQuery", (args: () => Record<string, unknown>) => createQuery(REF as never, args as never, { keepWarmMs: 0, source: "local" })],
        ["createSubscription", (args: () => Record<string, unknown>) => createSubscription(REF as never, args as never, { keepWarmMs: 0, source: "local" })],
    ])("%s gives the replica the window its reader asked for", (_name, bind) => {
        expect.assertions(2);

        const { calls, client } = recordingClient();

        render(
            () => {
                bind(() => {
                    return {};
                });

                return <div />;
            },
            { wrapper: (props) => <LunoraProvider client={client}>{props.children}</LunoraProvider> },
        );

        // The mirror is the reader's own attachment: a reader that asked for none must not be given the client's by it.
        expect(calls.map((call) => call.mirror)).toStrictEqual([false, true]);
        expect(calls[1]?.keepWarmMs).toBe(0);
    });
});
