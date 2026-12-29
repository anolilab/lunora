import { envOptionalPositiveInt } from "@lunora/shard-engine";
import { describe, expect, it } from "vitest";

import { parseApplyCdcArgs } from "../src/admin-rpc-args";

describe(parseApplyCdcArgs, () => {
    it.each([null, undefined, 3, "x", []])("rejects a %s entry as BAD_REQUEST, not a TypeError", (entry) => {
        expect.assertions(1);

        expect(() => parseApplyCdcArgs({ changes: [entry] })).toThrow(expect.objectContaining({ code: "BAD_REQUEST" }));
    });
});

describe("request log retention parsing", () => {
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

        expect(envOptionalPositiveInt({ LUNORA_REQUEST_LOG_RETENTION: raw }, "LUNORA_REQUEST_LOG_RETENTION")).toBe(expected);
    });
});
