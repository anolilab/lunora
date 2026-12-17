import { describe, expect, it } from "vitest";

import { LunoraClient } from "../src/lunora-client";

describe("client construction without crypto.randomUUID", () => {
    it("constructs a client where the Web Crypto UUID method is absent", () => {
        expect.hasAssertions();

        const descriptor = Object.getOwnPropertyDescriptor(globalThis.crypto, "randomUUID");

        // Some runtimes (Hermes without a polyfill, non-secure origins) have no randomUUID. The ordering incarnation must not
        // make client construction throw there.
        Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: undefined });

        try {
            expect(() => new LunoraClient({ fetch: () => Promise.reject(new Error("unused")), url: "http://app.test" })).not.toThrow();
        } finally {
            if (descriptor === undefined) {
                Reflect.deleteProperty(globalThis.crypto, "randomUUID");
            } else {
                Object.defineProperty(globalThis.crypto, "randomUUID", descriptor);
            }
        }
    });
});
