import type { FunctionReference } from "@lunora/client";
import { describe, expect, it } from "vitest";

import { lunoraQueryKey, serializeQueryKey } from "../src/query-key";

const fn = (ref: string): FunctionReference => {
    return { __lunoraRef: ref };
};

describe("serializeQueryKey", () => {
    it("is insensitive to arg property insertion order", () => {
        expect.assertions(1);

        const a = serializeQueryKey(lunoraQueryKey(fn("messages:list"), { channel: "general", limit: 10 }, undefined));
        const b = serializeQueryKey(lunoraQueryKey(fn("messages:list"), { limit: 10, channel: "general" }, undefined));

        expect(a).toBe(b);
    });

    it("treats an explicit `undefined` field the same as an absent one", () => {
        expect.assertions(1);

        const withUndefined = serializeQueryKey(lunoraQueryKey(fn("q"), { cursor: undefined, limit: 10 }, undefined));
        const without = serializeQueryKey(lunoraQueryKey(fn("q"), { limit: 10 }, undefined));

        expect(withUndefined).toBe(without);
    });

    it("discriminates by function ref and shard key", () => {
        expect.assertions(2);

        const base = serializeQueryKey(lunoraQueryKey(fn("q"), { limit: 10 }, undefined));

        expect(serializeQueryKey(lunoraQueryKey(fn("other"), { limit: 10 }, undefined))).not.toBe(base);
        expect(serializeQueryKey(lunoraQueryKey(fn("q"), { limit: 10 }, "shard-1"))).not.toBe(base);
    });
});
