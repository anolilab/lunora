import { describe, expect, it } from "vitest";

import { createServerClient, preloadedQueryResult } from "../../src/ssr/index";

describe("@lunora/client/ssr public surface", () => {
    it("createServerClient builds a request-scoped client with the given url", () => {
        expect.assertions(1);

        const client = createServerClient({ url: "https://app.example.workers.dev" });

        expect(client.url).toBe("https://app.example.workers.dev");
    });

    it("preloadedQueryResult reads the value out of a Preloaded token", () => {
        expect.assertions(1);

        const value = preloadedQueryResult({
            __lunoraPreloaded: true,
            args: {},
            functionPath: "f:g",
            value: 42,
        });

        expect(value).toBe(42);
    });
});
