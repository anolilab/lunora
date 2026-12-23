import type { LunoraClient } from "@lunora/client";
import type { Readable } from "svelte/store";
import { writable } from "svelte/store";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { AdapterDriver, Mounted } from "../../client/__tests__/lib/adapter-scenarios";
import { PRESENCE, scenarios } from "../../client/__tests__/lib/adapter-scenarios";
import { createProvenanceFixture, QUERY } from "../../client/__tests__/lib/provenance-fixture";
import { hydratePreloaded } from "../src/hydrate-preloaded";
import { mutation } from "../src/mutation";
import { presence } from "../src/presence";
import { query } from "../src/query";
import { queryProvenance } from "../src/query-provenance";
import { subscription } from "../src/subscription";

/** A store is live only while something subscribes to it — the `{$store}` a component template would hold. */
const mountStore = <T>(store: Readable<T>, teardown?: () => void): Mounted<T> => {
    let latest: T | undefined;
    const unsubscribe = store.subscribe((value) => {
        latest = value;
    });

    return {
        current: () => latest as T,
        dispose: () => {
            unsubscribe();
            teardown?.();
        },
    };
};

const driver: AdapterDriver = {
    act: async (fn) => {
        await fn();
    },
    mutation: (client, ref) => {
        const { mutate } = mutation(client as LunoraClient, ref);

        return { current: () => mutate, dispose: () => undefined };
    },
    presence: (client, { intervalMs, leave, sessionId = PRESENCE.sessionId }) => {
        const handle = presence(client as LunoraClient, PRESENCE.roomId, {
            heartbeat: PRESENCE.heartbeat,
            intervalMs,
            ...(leave === undefined ? {} : { leave }),
            listPresent: PRESENCE.listPresent,
            sessionId,
        });

        return mountStore(handle.present, handle.teardown);
    },
    preloaded: (client, preloaded, options) => mountStore(hydratePreloaded(preloaded, client as LunoraClient, options)),
    provenance: (client, ref, args) => mountStore(queryProvenance(client as LunoraClient, ref, args)),
    query: (client, ref, args, options) => mountStore(query(client as LunoraClient, ref, args, options)),
    subscription: (client, ref, args, options) => mountStore(subscription(client as LunoraClient, ref, args, options).data),
};

describe("@lunora/svelte behavioural parity", () => {
    // Every subscribing primitive gates on a browser `window` (SSR guard); the env is `node`.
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

    it("provenance goes back to loading when a reactive arg changes, until the client answers for the new args", () => {
        expect.hasAssertions();

        const fixture = createProvenanceFixture();
        const client = fixture.makeClient();
        const args = writable<Record<string, unknown>>({ channel: "a" });
        const mounted = mountStore(queryProvenance(client as unknown as LunoraClient, QUERY, args));

        fixture.open();
        fixture.answer(["a rows"]);

        expect(mounted.current()).toStrictEqual({ status: "complete" });

        args.set({ channel: "b" });

        expect(mounted.current()).toStrictEqual({ status: "loading" });

        mounted.dispose();
        client.close();
    });
});
