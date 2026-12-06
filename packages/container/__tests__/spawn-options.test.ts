import { describe, expect, it } from "vitest";

import { toSpawnRequest } from "../src/spawn";

describe(toSpawnRequest, () => {
    it.each([
        ["args as a string", { args: "ls" }, /`args` must be an array of strings/u],
        ["a non-string cwd", { cwd: 5 }, /`cwd` must be a string/u],
        ["a Map as env", { env: new Map([["A", "1"]]) }, /`env` must be an object of string values/u],
        ["a NaN timeoutMs", { timeoutMs: Number.NaN }, /got NaN/u],
        ["a timeoutMs past the largest timer delay", { timeoutMs: 2 ** 31 }, /no greater than 2147483647/u],
    ])("rejects %s", (_name, options, message) => {
        expect.assertions(1);

        expect(() => toSpawnRequest("ls", options as never)).toThrow(message);
    });

    it("passes well-formed options through", () => {
        expect.assertions(1);

        expect(toSpawnRequest("ls", { args: ["-la"], cwd: "/app", env: { A: "1" }, timeoutMs: 1000 })).toStrictEqual({
            args: ["-la"],
            command: "ls",
            cwd: "/app",
            env: { A: "1" },
            timeoutMs: 1000,
        });
    });
});
