import type { LunoraClient } from "@lunora/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp, effectScope } from "vue";

import type { Mounted, SourceDriver } from "../../client/__tests__/lib/source-scenarios";
import { serverRenderScenario, sourceScenarios } from "../../client/__tests__/lib/source-scenarios";
import { LUNORA_INJECTION_KEY } from "../src/lunora-provider";
import { useQuery } from "../src/use-query";
import { useSubscription } from "../src/use-subscription";

const mount = <T>(client: unknown, setup: () => () => T): Mounted<T> => {
    const app = createApp({});

    app.provide(LUNORA_INJECTION_KEY, client as LunoraClient);

    const scope = effectScope();
    const read = app.runWithContext(() => scope.run(setup)) as () => T;

    return {
        current: read,
        dispose: () => {
            scope.stop();
        },
    };
};

const driver = (binding: "query" | "subscription"): SourceDriver => {
    return {
        act: async (fn) => {
            await fn();
        },
        query: (client, ref, args, source, onError) =>
            mount(client, () => {
                const options = source === undefined ? { onError } : { onError, source };

                if (binding === "query") {
                    const data = useQuery(ref, args, options);

                    return () => data.value;
                }

                const { data } = useSubscription(ref, args, options);

                return () => data.value;
            }),
    };
};

describe("@lunora/vue source option", () => {
    // The composables gate their live subscription on a browser `window` (SSR guard); the env is `node`.
    beforeAll(() => {
        Object.defineProperty(globalThis, "window", { configurable: true, value: {} });
    });

    afterAll(() => {
        Reflect.deleteProperty(globalThis, "window");
    });

    describe.each(["query", "subscription"] as const)("use%s", (binding) => {
        it.each(sourceScenarios)("$name", async ({ run }) => {
            expect.hasAssertions();

            await run(driver(binding));
        });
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
