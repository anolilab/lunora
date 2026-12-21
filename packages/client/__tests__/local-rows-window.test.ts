import { describe, expect, it, vi } from "vitest";

import { createLocalRows, watchLocalRows } from "../src/query/source";

const REF = { __lunoraRef: "todos:list" };

const recordingClient = () => {
    const subscribe = vi.fn<(...parameters: unknown[]) => () => void>(() => () => undefined);

    return {
        client: { localRows: () => [], subscribe, subscribeLocal: () => () => undefined } as never,
        options: (): Record<string, unknown> | undefined => subscribe.mock.calls[0]?.[3] as Record<string, unknown> | undefined,
    };
};

describe("the window a reader's replica attachment asks for", () => {
    it.each([
        [
            "createLocalRows",
            (client: never, keepWarmMs: number | undefined) => createLocalRows(client, { args: {}, fn: REF, keepWarmMs }).subscribe(() => undefined),
        ],
        ["watchLocalRows", (client: never, keepWarmMs: number | undefined) => watchLocalRows(client, { args: {}, fn: REF, keepWarmMs }, () => undefined)],
    ])("%s passes the reader's own, `0` included, and leaves it out when the reader named none", (_name, attach) => {
        expect.assertions(3);

        const asked = recordingClient();

        attach(asked.client, 0);

        // The client counts an attachment that names none as asking for its own default: a reader that asked for none is not given one.
        expect(asked.options()).toMatchObject({ keepWarmMs: 0, mirror: true });

        const unnamed = recordingClient();

        attach(unnamed.client, undefined);

        expect(unnamed.options()?.mirror).toBe(true);
        expect(unnamed.options()?.keepWarmMs).toBeUndefined();
    });
});

describe("a refusal handler that throws", () => {
    const refusingClient = (): never =>
        ({
            localRows: () => [],
            subscribe: () => {
                throw new Error("the replica refuses the query");
            },
            subscribeLocal: () => () => undefined,
        }) as never;

    it.each([
        ["createLocalRows", (client: never, onError: () => void) => createLocalRows(client, { args: {}, fn: REF, onError }).subscribe(() => undefined)],
        ["watchLocalRows", (client: never, onError: () => void) => watchLocalRows(client, { args: {}, fn: REF, onError }, () => undefined)],
    ])("%s is left as a refusal leaves it, and the throw is reported to the host", (_name, attach) => {
        expect.assertions(3);

        const queued: (() => void)[] = [];
        const microtask = vi.spyOn(globalThis, "queueMicrotask").mockImplementation((callback) => {
            queued.push(callback);
        });

        try {
            const stop = attach(refusingClient(), () => {
                throw new Error("handler failed");
            });

            // Not thrown out of the attach, which would unwind whatever attached the network subscription before it.
            expect(stop).toBeTypeOf("function");
            expect(queued).toHaveLength(1);
            expect(() => {
                queued[0]?.();
            }).toThrow("handler failed");
        } finally {
            microtask.mockRestore();
        }
    });
});
