import type { LunoraClient } from "@lunora/client";
import { render } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";

import type { Mounted, SourceDriver } from "../../client/__tests__/lib/source-scenarios";
import { serverRenderScenario, sourceScenarios } from "../../client/__tests__/lib/source-scenarios";
import { createQuery } from "../src/create-query";
import { createSubscription } from "../src/create-subscription";
import { LunoraProvider } from "../src/lunora-provider";

const mount = <T,>(client: unknown, setup: () => () => T): Mounted<T> => {
    let read: (() => T) | undefined;

    const { unmount } = render(
        () => {
            read = setup();

            return <div />;
        },
        { wrapper: (props) => <LunoraProvider client={client as LunoraClient}>{props.children}</LunoraProvider> },
    );

    return { current: () => read!(), dispose: unmount };
};

const driver = (binding: "query" | "subscription"): SourceDriver => {
    return {
        act: async (fn) => {
            await fn();
        },
        query: (client, ref, args, source, onError) =>
            mount(client, () => {
                const options = source === undefined ? { onError } : { onError, source };

                return binding === "query" ? createQuery(ref, args, options) : createSubscription(ref, args, options).data;
            }),
    };
};

describe("@lunora/solid source option", () => {
    describe.each(["query", "subscription"] as const)("create%s", (binding) => {
        it.each(sourceScenarios)("$name", async ({ run }) => {
            expect.hasAssertions();

            await run(driver(binding));
        });
    });

    describe("on the server", () => {
        it("reads and opts into nothing in any local mode", async () => {
            expect.hasAssertions();

            // The effects Solid's server build never runs are guarded on the browser global, so that is what an SSR pass lacks.
            vi.stubGlobal("window", undefined);

            try {
                await serverRenderScenario(driver("query"));
                await serverRenderScenario(driver("subscription"));
            } finally {
                vi.unstubAllGlobals();
            }
        });
    });
});
