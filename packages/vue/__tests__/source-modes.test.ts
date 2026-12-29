import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { SourceDriver } from "../../client/__tests__/lib/source-scenarios";
import { serverRenderScenario, sourceScenarios } from "../../client/__tests__/lib/source-scenarios";
import { useQuery } from "../src/use-query";
import { useSubscription } from "../src/use-subscription";
import mount from "./mount";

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
