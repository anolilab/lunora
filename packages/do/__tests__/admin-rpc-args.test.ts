import { describe, expect, it } from "vitest";

import { parseApplyCdcArgs, parsePositiveInt } from "../src/admin-rpc-args";

describe(parseApplyCdcArgs, () => {
    it.each([null, undefined, 3, "x", []])("rejects a %s entry as BAD_REQUEST, not a TypeError", (entry) => {
        expect.assertions(1);

        expect(() => parseApplyCdcArgs({ changes: [entry] })).toThrow(expect.objectContaining({ code: "BAD_REQUEST" }));
    });
});

describe(parsePositiveInt, () => {
    it.each([
        ["42", 42],
        [" 7 ", 7],
        ["1.5", undefined],
        ["1500ms", undefined],
        ["-3", undefined],
        ["0", undefined],
        ["", undefined],
        [undefined, undefined],
    ])("reads %j as %j", (raw, expected) => {
        expect.assertions(1);

        expect(parsePositiveInt(raw)).toBe(expected);
    });
});
