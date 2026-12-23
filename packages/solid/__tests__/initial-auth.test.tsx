import { LunoraClient } from "@lunora/client";
import { render } from "@solidjs/testing-library";
import { createRoot, createSignal } from "solid-js";
import { describe, expect, it, vi } from "vitest";

import type { SessionFixture } from "../../client/__tests__/lib/session-fixture";
import { ADA, BOB, createSessionFixture } from "../../client/__tests__/lib/session-fixture";
import type { InitialAuth } from "../src";
import { createAuth, LunoraProvider } from "../src";

const createClient = (): SessionFixture<LunoraClient> => createSessionFixture((options) => new LunoraClient(options));

const Who = () => {
    const { status, user } = createAuth();

    return <i>{`${status()}:${user()?.id ?? "nobody"}`}</i>;
};

const mount = (client: LunoraClient, initialAuth?: InitialAuth): HTMLElement =>
    render(() => (
        <LunoraProvider client={client} initialAuth={initialAuth}>
            <Who />
        </LunoraProvider>
    )).container;

describe("lunoraProvider initialAuth", () => {
    it("shows each tree its own session over one shared client, and none where none was given", () => {
        expect.hasAssertions();

        const { client } = createClient();

        expect(mount(client, ADA).textContent).toBe("authenticated:ada");
        expect(mount(client, BOB).textContent).toBe("authenticated:bob");
        expect(mount(client).textContent).toBe("loading:nobody");

        client.close();
    });

    it("asks the server once in the browser and takes its answer", async () => {
        expect.hasAssertions();

        const { answer, client, fetchImpl } = createClient();
        const container = mount(client, ADA);

        expect(fetchImpl).toHaveBeenCalledTimes(1);

        answer(null);
        await vi.waitFor(() => {
            expect(container.textContent).toBe("unauthenticated:nobody");
        });

        client.close();
    });

    it("asks nothing during a server render, whose answer would outlive the request", () => {
        expect.hasAssertions();

        const { client, fetchImpl } = createClient();
        let status: string | undefined;

        vi.stubGlobal("window", undefined);

        try {
            createRoot((dispose) => {
                const Probe = () => {
                    status = createAuth().status();

                    return undefined;
                };
                const tree = (
                    <LunoraProvider client={client} initialAuth={ADA}>
                        <Probe />
                    </LunoraProvider>
                ) as unknown as () => unknown;
                let node: unknown = tree;

                // Reading the provider's memo is what renders its children.
                while (typeof node === "function") {
                    node = (node as () => unknown)();
                }

                dispose();
            });
        } finally {
            vi.unstubAllGlobals();
        }

        expect(status).toBe("authenticated");
        expect(fetchImpl).not.toHaveBeenCalled();

        client.close();
    });

    it("does not carry over to a client swapped in later", () => {
        expect.hasAssertions();

        const { client } = createClient();
        const { client: next } = createClient();
        const [current, setCurrent] = createSignal(client);
        const { container } = render(() => (
            <LunoraProvider client={current()} initialAuth={ADA}>
                <Who />
            </LunoraProvider>
        ));

        expect(container.textContent).toBe("authenticated:ada");

        setCurrent(() => next);

        expect(container.textContent).toBe("loading:nobody");

        client.close();
        next.close();
    });
});
