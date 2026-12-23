import type { LunoraClient } from "@lunora/client";
import { render } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { describe, expect, it } from "vitest";

import type { AdapterDriver, Mounted } from "../../client/__tests__/lib/adapter-scenarios";
import { PRESENCE, scenarios } from "../../client/__tests__/lib/adapter-scenarios";
import { createProvenanceFixture, QUERY } from "../../client/__tests__/lib/provenance-fixture";
import { createMutation } from "../src/create-mutation";
import { createPresence } from "../src/create-presence";
import { createQuery } from "../src/create-query";
import { createQueryProvenance } from "../src/create-query-provenance";
import { createSubscription } from "../src/create-subscription";
import hydratePreloaded from "../src/hydrate-preloaded";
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

const driver: AdapterDriver = {
    act: async (fn) => {
        await fn();
    },
    mutation: (client, ref) =>
        mount(client, () => {
            const { mutate } = createMutation(ref);

            return () => mutate;
        }),
    presence: (client, { intervalMs, leave, sessionId = PRESENCE.sessionId }) =>
        mount(
            client,
            () =>
                createPresence(PRESENCE.roomId, {
                    heartbeat: PRESENCE.heartbeat,
                    intervalMs,
                    ...(leave === undefined ? {} : { leave }),
                    listPresent: PRESENCE.listPresent,
                    sessionId,
                }).present,
        ),
    preloaded: (client, preloaded, options) => mount(client, () => hydratePreloaded(preloaded, options)),
    provenance: (client, ref, args) => mount(client, () => createQueryProvenance(ref, args)),
    query: (client, ref, args, options) => mount(client, () => createQuery(ref, args, options)),
    subscription: (client, ref, args, options) => mount(client, () => createSubscription(ref, args, options).data),
};

describe("@lunora/solid behavioural parity", () => {
    it.each(scenarios)("$name", async ({ run }) => {
        expect.hasAssertions();

        await run(driver);
    });

    it("provenance goes back to loading when a reactive arg changes, until the client answers for the new args", async () => {
        expect.hasAssertions();

        const fixture = createProvenanceFixture();
        const client = fixture.makeClient();
        const [channel, setChannel] = createSignal("a");
        const args = (): Record<string, unknown> => {
            return { channel: channel() };
        };
        const mounted = mount(client, () => createQueryProvenance(QUERY, args));

        fixture.open();
        fixture.answer(["a rows"]);

        expect(mounted.current()).toStrictEqual({ status: "complete" });

        setChannel("b");

        expect(mounted.current()).toStrictEqual({ status: "loading" });

        mounted.dispose();
        client.close();
    });
});
