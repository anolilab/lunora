import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { nextTick, ref as vueRef } from "vue";

import type { AdapterDriver } from "../../client/__tests__/lib/adapter-scenarios";
import { PRESENCE, scenarios } from "../../client/__tests__/lib/adapter-scenarios";
import { createProvenanceFixture, QUERY } from "../../client/__tests__/lib/provenance-fixture";
import { hydratePreloaded } from "../src/hydrate-preloaded";
import { useMutation } from "../src/use-mutation";
import { usePresence } from "../src/use-presence";
import { useQuery } from "../src/use-query";
import useQueryProvenance from "../src/use-query-provenance";
import { useSubscription } from "../src/use-subscription";
import mount from "./mount";

const driver: AdapterDriver = {
    act: async (fn) => {
        await fn();
    },
    mutation: (client, ref) =>
        mount(client, () => {
            const { mutate } = useMutation(ref);

            return () => mutate;
        }),
    presence: (client, { intervalMs, leave, sessionId = PRESENCE.sessionId }) =>
        mount(client, () => {
            const { present } = usePresence(PRESENCE.roomId, {
                heartbeat: PRESENCE.heartbeat,
                intervalMs,
                ...(leave === undefined ? {} : { leave }),
                listPresent: PRESENCE.listPresent,
                sessionId,
            });

            return () => present.value;
        }),
    preloaded: (client, preloaded, options) =>
        mount(client, () => {
            const data = hydratePreloaded(preloaded, options);

            return () => data.value;
        }),
    provenance: (client, ref, args) =>
        mount(client, () => {
            const provenance = useQueryProvenance(ref, args);

            return () => provenance.value;
        }),
    query: (client, ref, args, options) =>
        mount(client, () => {
            const data = useQuery(ref, args, options);

            return () => data.value;
        }),
    subscription: (client, ref, args, options) =>
        mount(client, () => {
            const { data } = useSubscription(ref, args, options);

            return () => data.value;
        }),
};

describe("@lunora/vue behavioural parity", () => {
    // The composables gate their live subscription on a browser `window` (SSR guard); the env is `node`.
    beforeAll(() => {
        Object.defineProperty(globalThis, "window", { configurable: true, value: {} });
    });

    afterAll(() => {
        Reflect.deleteProperty(globalThis, "window");
    });

    it.each(scenarios)("$name", async ({ run }) => {
        expect.hasAssertions();

        await run(driver);
    });

    it("provenance goes back to loading when a reactive arg changes, until the client answers for the new args", async () => {
        expect.hasAssertions();

        const fixture = createProvenanceFixture();
        const client = fixture.makeClient();
        const channel = vueRef("a");
        const mounted = mount(client, () => {
            const provenance = useQueryProvenance(QUERY, () => {
                return { channel: channel.value };
            });

            return () => provenance.value;
        });

        fixture.open();
        fixture.answer(["a rows"]);

        expect(mounted.current()).toStrictEqual({ status: "complete" });

        channel.value = "b";

        await nextTick();

        expect(mounted.current()).toStrictEqual({ status: "loading" });

        mounted.dispose();
        client.close();
    });
});
