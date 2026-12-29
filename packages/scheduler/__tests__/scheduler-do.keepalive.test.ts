import { afterEach, describe, expect, it } from "vitest";

import type { SchedulerDOState } from "../src/scheduler-do";
import { SchedulerDO } from "../src/scheduler-do";

/** Stub for the `WebSocketRequestResponsePair` runtime global (absent under the node test env). */
class FakePair {
    public constructor(
        public readonly request: string,
        public readonly response: string,
    ) {}
}

type GlobalWithPair = { WebSocketRequestResponsePair?: unknown };

const baseState = (setWebSocketAutoResponse?: (pair: unknown) => void): SchedulerDOState => {
    return {
        setWebSocketAutoResponse,
        storage: {
            delete: async () => 0,
            deleteAlarm: async () => undefined,
            get: async () => undefined,
            getAlarm: async () => null,
            list: async () => new Map(),
            put: async () => undefined,
            setAlarm: async () => undefined,
        },
    };
};

const construct = (state: SchedulerDOState): SchedulerDO => new SchedulerDO(state, {});

describe("schedulerDO websocket keepalive auto-response", () => {
    const globalScope = globalThis as GlobalWithPair;
    const original = globalScope.WebSocketRequestResponsePair;

    afterEach(() => {
        globalScope.WebSocketRequestResponsePair = original;
    });

    // The client's `openManagedSocket` heartbeats `lunora-ping` on scheduled `/ws` sockets too. Without a
    // hibernation-safe auto-response its watchdog force-closes an idle socket about every 90s, and every
    // unanswered ping wakes the DO, defeating hibernation.
    it("registers a lunora-ping/lunora-pong auto-response at construction, mirroring ShardDO", () => {
        expect.assertions(2);

        globalScope.WebSocketRequestResponsePair = FakePair;

        let captured: unknown;
        construct(
            baseState((pair) => {
                captured = pair;
            }),
        );

        expect(captured).toBeInstanceOf(FakePair);

        const pair = captured as FakePair;

        expect([pair.request, pair.response]).toStrictEqual(["lunora-ping", "lunora-pong"]);
    });

    it("degrades to a no-op when the runtime lacks setWebSocketAutoResponse", () => {
        expect.assertions(1);

        globalScope.WebSocketRequestResponsePair = FakePair;

        expect(() => construct(baseState())).not.toThrow();
    });

    it("degrades to a no-op when the WebSocketRequestResponsePair global is absent", () => {
        expect.assertions(1);

        globalScope.WebSocketRequestResponsePair = undefined;

        let called = false;
        construct(
            baseState(() => {
                called = true;
            }),
        );

        expect(called).toBe(false);
    });
});
