import { describe, expect, it, vi } from "vitest";

import { acknowledgeRemoteDataSession, describeRemoteDataSession, readRemoteDataSession } from "../src/remote-data-session";

describe("readRemoteDataSession", () => {
    it("reads nothing when no session runs", () => {
        expect.assertions(2);
        expect(readRemoteDataSession(undefined)).toBeUndefined();
        expect(readRemoteDataSession("")).toBeUndefined();
    });

    it("reads a session with and without the worker half", () => {
        expect.assertions(2);

        const worker = { ackUrl: "http://127.0.0.1:4100/ack", persistDirectory: "/p/.lunora/remote-data/staging", vars: { LUNORA_REMOTE_DATA_ENV: "staging" } };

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
        [
            "a worker without vars",
            JSON.stringify({ environment: "s", origin: "o", worker: { ackUrl: "http://127.0.0.1:1/ack", persistDirectory: "/p" }, writable: false }),
        ],
        [
            "a worker with nowhere to confirm the wiring",
            JSON.stringify({ environment: "s", origin: "o", worker: { persistDirectory: "/p", vars: {} }, writable: false }),
        ],
    ])("throws rather than run local on a session it cannot read: %s", (_name, value) => {
        expect.assertions(1);
        expect(() => readRemoteDataSession(value)).toThrow(/--remote-data/u);
    });
});

describe("acknowledgeRemoteDataSession", () => {
    const session = {
        environment: "staging",
        origin: "https://a.example",
        worker: { ackUrl: "http://127.0.0.1:4100/ack", persistDirectory: "/p", vars: { LUNORA_REMOTE_DATA_KEY: "session-key" } },
        writable: false,
    };

    it("confirms the wiring to lunora dev with the session key", async () => {
        expect.assertions(1);

        const fetchImpl = vi.fn<typeof fetch>(async () => new Response(undefined, { status: 204 }));

        await acknowledgeRemoteDataSession(session, fetchImpl);

        expect(fetchImpl).toHaveBeenCalledWith("http://127.0.0.1:4100/ack", { headers: { authorization: "Bearer session-key" }, method: "POST" });
    });

    it.each([
        ["a refused confirmation", vi.fn<typeof fetch>(async () => new Response(undefined, { status: 403 })), /HTTP 403/u],
        [
            "a session that has ended",
            vi.fn<typeof fetch>(async () => {
                throw new Error("connect ECONNREFUSED");
            }),
            /ECONNREFUSED/u,
        ],
    ])("throws on %s, so the dev server does not start", async (_name, fetchImpl, message) => {
        expect.assertions(1);

        await expect(acknowledgeRemoteDataSession(session, fetchImpl)).rejects.toThrow(message);
    });

    it("sends nothing for a session whose shards another process runs", async () => {
        expect.assertions(1);

        const fetchImpl = vi.fn<typeof fetch>();

        await acknowledgeRemoteDataSession({ environment: "staging", origin: "https://a.example", writable: false }, fetchImpl);

        expect(fetchImpl).not.toHaveBeenCalled();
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
