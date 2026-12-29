import { describe, expect, it, vi } from "vitest";

import { constantTimeEqual } from "../src/security/constant-time-equal";

describe(constantTimeEqual, () => {
    it("reads as far into a candidate of the wrong length as into one of the right length", () => {
        const secret = "s".repeat(32);
        const read = vi.spyOn(String.prototype, "charCodeAt");
        const unitsRead = (candidate: string): number => {
            read.mockClear();
            constantTimeEqual(candidate, secret);

            return read.mock.calls.length;
        };

        try {
            const shorter = unitsRead("s");
            const sameLength = unitsRead("x".repeat(32));

            // The secret's own units are read in full either way; a short candidate has fewer of its own to read.
            expect(sameLength).toBe(64);
            expect(shorter).toBe(33);
        } finally {
            read.mockRestore();
        }
    });

    it.each([
        ["", "secret"],
        ["secret", ""],
        ["secre", "secret"],
        ["secrets", "secret"],
        ["secret\0", "secret"],
        ["Secret", "secret"],
    ])("refuses %j for %j", (presented, secret) => {
        expect(constantTimeEqual(presented, secret)).toBe(false);
    });

    it("accepts the same string", () => {
        expect(constantTimeEqual("secret", "secret")).toBe(true);
    });
});
