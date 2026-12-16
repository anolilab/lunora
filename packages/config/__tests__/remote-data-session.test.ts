import { describe, expect, it } from "vitest";

import { describeRemoteDataSession, readRemoteDataSession } from "../src/remote-data-session";

describe("readRemoteDataSession", () => {
    it("reads nothing when no session runs", () => {
        expect.assertions(2);
        expect(readRemoteDataSession(undefined)).toBeUndefined();
        expect(readRemoteDataSession("")).toBeUndefined();
    });

    it("reads a session with and without the worker half", () => {
        expect.assertions(2);

        const worker = { persistDirectory: "/p/.lunora/remote-data/staging", vars: { LUNORA_REMOTE_DATA_ENV: "staging" } };

        expect(readRemoteDataSession(JSON.stringify({ environment: "staging", origin: "https://a.example", worker, writable: false }))).toStrictEqual({
            environment: "staging",
            origin: "https://a.example",
            worker,
            writable: false,
        });
        expect(readRemoteDataSession(JSON.stringify({ environment: "staging", origin: "https://a.example", writable: false }))).toStrictEqual({
            environment: "staging",
            origin: "https://a.example",
            writable: false,
        });
    });

    it.each([
        ["not json", "{"],
        ["no environment", JSON.stringify({ origin: "https://a.example", writable: false })],
        ["a worker without vars", JSON.stringify({ environment: "s", origin: "o", worker: { persistDirectory: "/p" }, writable: false })],
    ])("throws rather than run local on a session it cannot read: %s", (_name, value) => {
        expect.assertions(1);
        expect(() => readRemoteDataSession(value)).toThrow(/--remote-data/u);
    });
});

describe("describeRemoteDataSession", () => {
    it("names the environment and whether writes reach it", () => {
        expect.assertions(2);
        expect(describeRemoteDataSession({ environment: "staging", origin: "https://a.example", writable: false })).toBe(
            "LIVE from staging (https://a.example), read-only — mutations are refused",
        );
        expect(describeRemoteDataSession({ environment: "staging", origin: "https://a.example", writable: true })).toMatch(/writes enabled/u);
    });
});
