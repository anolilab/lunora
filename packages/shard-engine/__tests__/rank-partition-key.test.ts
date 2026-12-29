import { describe, expect, it } from "vitest";

import { encodePartitionKey } from "../src/rank";

describe("encodePartitionKey", () => {
    it("encodes a bigint partition value instead of throwing", () => {
        expect.assertions(1);

        expect(() => encodePartitionKey(["tenant"], { tenant: 5n })).not.toThrow();
    });

    it("files a Date under its ISO string, the form stored rows already have", () => {
        expect.assertions(1);

        const at = new Date("2024-01-01T00:00:00.000Z");

        expect(encodePartitionKey(["at"], { at })).toBe('{"at":"2024-01-01T00:00:00.000Z"}');
    });

    it("keeps the plain JSON form for ordinary values", () => {
        expect.assertions(1);

        expect(encodePartitionKey(["b", "a"], { a: 1, b: "x" })).toBe(JSON.stringify({ a: 1, b: "x" }));
    });
});
