import { describe, expect, it } from "vitest";

import { emitShard } from "../src/index";
import loadEmittedFlagsHost from "./_helpers/emitted-flags-host";

type SubscriptionRead = (args: Record<string, unknown>) => Promise<unknown>;

/** Run the emitted reactive flag-read override under the given `defineFlags` result. */
const loadSubscriptionRead = (output: string, createFlags: () => unknown, flagsConfig: Record<string, unknown>): SubscriptionRead => {
    const host = loadEmittedFlagsHost(output, "runFlagSubscriptionRead(", createFlags, flagsConfig) as {
        runFlagSubscriptionRead: (path: string, args: Record<string, unknown>, identity?: unknown) => Promise<unknown>;
    };

    return async (args) => host.runFlagSubscriptionRead("__lunora_flags__:eval", args, undefined);
};

describe("emitShard — the public reactive flag channel", () => {
    // Both keys are read by server code, so both are in LUNORA_FLAG_KEYS; only
    // `dark-mode` is declared client-visible.
    const output = emitShard({
        flagKeys: [
            { key: "dark-mode", type: "boolean" },
            { key: "internal-billing-config", type: "object" },
        ],
        hasFlags: true,
        schema: { tables: [], vectorIndexes: [] },
    });
    const values: Record<string, unknown> = {
        "client-only": "on",
        "dark-mode": true,
        "internal-billing-config": { account: "acct_internal", killSwitch: "on" },
    };
    const read = async (key: string): Promise<unknown> => values[key];
    const fakeFlags = () => {
        return { boolean: read, number: read, object: read, string: read };
    };

    it("serves a key declared in clientKeys", async () => {
        expect.assertions(1);

        const subscribe = loadSubscriptionRead(output, fakeFlags, { clientKeys: ["dark-mode"] });

        await expect(subscribe({ default: false, key: "dark-mode", type: "boolean" })).resolves.toBe(true);
    });

    it("serves a declared key that no server function reads", async () => {
        expect.assertions(1);

        const subscribe = loadSubscriptionRead(output, fakeFlags, { clientKeys: ["client-only"] });

        await expect(subscribe({ default: "off", key: "client-only", type: "string" })).resolves.toBe("on");
    });

    it("withholds a flag the server reads but the app did not declare client-visible", async () => {
        expect.assertions(1);

        const subscribe = loadSubscriptionRead(output, fakeFlags, { clientKeys: ["dark-mode"] });

        await expect(subscribe({ default: {}, key: "internal-billing-config", type: "object" })).resolves.toBeNull();
    });

    it("withholds every flag when the app declares no clientKeys", async () => {
        expect.assertions(1);

        const subscribe = loadSubscriptionRead(output, fakeFlags, {});

        await expect(subscribe({ default: false, key: "dark-mode", type: "boolean" })).resolves.toBeNull();
    });

    it("does not match a key as a substring of a string-valued clientKeys", async () => {
        expect.assertions(1);

        const subscribe = loadSubscriptionRead(output, fakeFlags, { clientKeys: "dark-mode,internal-billing-config" });

        await expect(subscribe({ default: {}, key: "internal-billing-config", type: "object" })).resolves.toBeNull();
    });
});
