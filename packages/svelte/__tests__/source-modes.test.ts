import type { LunoraClient } from "@lunora/client";
import type { Readable } from "svelte/store";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Mounted, SourceDriver } from "../../client/__tests__/lib/source-scenarios";
import { createSourceClient, LOCAL_ROWS, serverRenderScenario, sourceScenarios } from "../../client/__tests__/lib/source-scenarios";
import { query } from "../src/query";
import { subscription } from "../src/subscription";

/** A store is live only while something subscribes to it: the `{$store}` a component template would hold. */
const mountStore = <T>(store: Readable<T>): Mounted<T> => {
    let latest: T | undefined;
    const unsubscribe = store.subscribe((value) => {
        latest = value;
    });

    return {
        current: () => latest as T,
        dispose: unsubscribe,
    };
};

const driver = (binding: "query" | "subscription"): SourceDriver => {
    return {
        act: async (fn) => {
            await fn();
        },
        query: (client, ref, args, source, onError) => {
            const options = source === undefined ? { onError } : { onError, source };

            return mountStore(
                binding === "query" ? query(client as LunoraClient, ref, args, options) : subscription(client as LunoraClient, ref, args, options).data,
            );
        },
    };
};

describe("@lunora/svelte source option", () => {
    // Every subscribing primitive gates on a browser `window` (SSR guard); the env is `node`.
    beforeAll(() => {
        Object.defineProperty(globalThis, "window", { configurable: true, value: {} });
    });

    afterAll(() => {
        Reflect.deleteProperty(globalThis, "window");
    });

    describe.each(["query", "subscription"] as const)("%s", (binding) => {
        it.each(sourceScenarios)("$name", async ({ run }) => {
            expect.hasAssertions();

            await run(driver(binding));
        });
    });

    it('keeps the replica rows under "local-then-network" when the subscription errors', () => {
        const fake = createSourceClient();
        const client = fake.client as LunoraClient;
        const errorHandlers: ((error: { message: string }) => void)[] = [];
        const subscribe = client.subscribe.bind(client) as (...parameters: unknown[]) => () => void;

        Object.assign(client, {
            subscribe: (reference: unknown, args: unknown, callback: unknown, options?: { onError?: (error: { message: string }) => void }) => {
                if (options?.onError !== undefined) {
                    errorHandlers.push(options.onError);
                }

                return subscribe(reference, args, callback, options);
            },
        });

        fake.open();
        fake.setRows("todos:list", LOCAL_ROWS);

        const mounted = driver("subscription").query(client, { __lunoraRef: "todos:list" }, {}, "local-then-network");

        fake.network("todos:list", [{ id: "a", title: "network" }]);

        for (const handler of errorHandlers) {
            handler({ message: "access revoked" });
        }

        expect(mounted.current()).toStrictEqual(LOCAL_ROWS);

        mounted.dispose();
    });

    describe("on the server", () => {
        it("reads and opts into nothing in any local mode", async () => {
            expect.hasAssertions();

            // No `window`: what a server render sees.
            Reflect.deleteProperty(globalThis, "window");

            try {
                await serverRenderScenario(driver("query"));
                await serverRenderScenario(driver("subscription"));
            } finally {
                Object.defineProperty(globalThis, "window", { configurable: true, value: {} });
            }
        });
    });
});
