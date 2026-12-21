import { describe, expect, it, vi } from "vitest";

import { lazyClient } from "../src/server-options";

const built = vi.hoisted(() => {
    return { constructed: [] as { fetch?: unknown; url: string }[], tokens: [] as string[] };
});

vi.mock(import("@lunora/client/admin"), () => {
    const LunoraAdminClient = vi.fn<(options: { fetch?: unknown; url: string }) => void>(function constructAdminClient(
        this: { setAuthToken: (token: string) => void },
        options: { fetch?: unknown; url: string },
    ) {
        built.constructed.push(options);
        this.setAuthToken = (token: string): void => {
            built.tokens.push(token);
        };
    });

    return { LunoraAdminClient } as never;
});

describe(lazyClient, () => {
    it("checks the options when it is called, before any client is wanted", () => {
        expect.assertions(2);

        expect(() => lazyClient({ url: "https://app.example" })).toThrow(/requires a `token`/u);
        expect(() => lazyClient({})).toThrow(/either a `client` or a `url`/u);
    });

    it("builds nothing until the client is first wanted, then builds one that every later call shares", async () => {
        expect.assertions(5);

        built.constructed.length = 0;

        const clientOf = lazyClient({ token: "secret", url: "https://app.example" });

        expect(built.constructed).toHaveLength(0);

        const [first, second] = [clientOf(), clientOf()];

        // The promise is shared, so two first requests cannot each build a client.
        expect(second).toBe(first);
        await expect(first).resolves.toBeDefined();
        expect(built.constructed).toStrictEqual([{ fetch: undefined, url: "https://app.example" }]);
        expect(built.tokens.at(-1)).toBe("secret");
    });

    it("hands back an injected client untouched", async () => {
        expect.assertions(1);

        const client = { listFunctions: () => Promise.resolve([]) };

        await expect(lazyClient({ client: client as never })()).resolves.toBe(client);
    });
});
