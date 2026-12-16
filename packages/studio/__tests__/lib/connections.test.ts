import { afterEach, describe, expect, it, vi } from "vitest";

import { forgetConnection, hostUrl, loadSavedConnections, parseWorkerUrl, rememberConnection, urlLabel } from "../../src/lib/connections";

const KEY = "lunora-studio-connections";
const STAGING = { name: "staging", token: "t-staging", url: "https://staging.example" };
const PRODUCTION = { name: "production", token: "t-production", url: "https://app.example" };

describe("saved connections", () => {
    afterEach(() => {
        vi.restoreAllMocks();
        localStorage.clear();
        sessionStorage.clear();
    });

    it("keeps a save another tab made, and does not bring back one it forgot", () => {
        expect.assertions(3);

        expect(rememberConnection(STAGING)).toBe(true);

        // Another tab writes the same key between this tab's two saves.
        localStorage.setItem(KEY, JSON.stringify([PRODUCTION]));
        rememberConnection({ ...STAGING, name: "preview" });

        expect(loadSavedConnections().map((entry) => entry.name)).toStrictEqual(["production", "preview"]);

        forgetConnection("production");
        forgetConnection("preview");

        // No empty list left behind: nothing in storage says a token was ever here.
        expect(localStorage.getItem(KEY)).toBeNull();
    });

    it("says so when the browser refuses the write, instead of reporting a token saved", () => {
        expect.assertions(1);

        vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
            throw new Error("QuotaExceededError");
        });

        expect(rememberConnection(STAGING)).toBe(false);
    });

    it("ignores entries it cannot use and a storage that throws", () => {
        expect.assertions(2);

        localStorage.setItem(KEY, JSON.stringify([PRODUCTION, { name: "no token", url: "https://x.example" }, { ...STAGING, url: "not a url" }, null]));

        expect(loadSavedConnections().map((entry) => entry.name)).toStrictEqual(["production"]);

        vi.spyOn(globalThis, "localStorage", "get").mockImplementation(() => {
            throw new Error("SecurityError");
        });

        expect(loadSavedConnections()).toStrictEqual([]);
    });
});

describe("connection URLs", () => {
    it.each([
        ["https://app.example.com/", "https://app.example.com"],
        ["http://localhost:8787/prefix/?table=x#y", "http://localhost:8787/prefix"],
        ["", globalThis.location.origin],
        // Without a scheme it would resolve to a path on this page, and the token would go there.
        ["app.example.com", undefined],
        ["ftp://app.example.com", undefined],
        ["https://", undefined],
    ])("reads %j as %j", (input, expected) => {
        expect.assertions(1);

        expect(parseWorkerUrl(input)).toBe(expected);
    });

    it("resolves a host's path against this page, and labels it by the path", () => {
        expect.assertions(2);

        const url = hostUrl("/staging/");

        expect(url).toBe(`${globalThis.location.origin}/staging`);
        expect(urlLabel(url)).toBe(`${globalThis.location.host}/staging`);
    });
});
