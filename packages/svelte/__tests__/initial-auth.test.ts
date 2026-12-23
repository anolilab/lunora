import { LunoraClient } from "@lunora/client";
import type { Component } from "svelte";
import { render } from "svelte/server";
import { get } from "svelte/store";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { SessionFixture } from "../../client/__tests__/lib/session-fixture";
import { ADA, BOB, createSessionFixture } from "../../client/__tests__/lib/session-fixture";
import type { InitialAuth } from "../src";
import { auth, setLunoraClient } from "../src";

const createClient = (): SessionFixture<LunoraClient> => createSessionFixture((options) => new LunoraClient(options));

/** Run `setup` as a component's init, where `setContext`/`getContext` work, and return what it returned. */
const inComponent = <T>(setup: () => T): T => {
    let result: T | undefined;

    const { body } = render((() => {
        result = setup();
    }) as unknown as Component);

    // Reading `body` is what runs the render.
    expect(body).toBeTypeOf("string");

    return result as T;
};

const authFor = (client: LunoraClient, initialAuth?: InitialAuth): ReturnType<typeof auth> =>
    inComponent(() => {
        setLunoraClient(client, { initialAuth });

        return auth();
    });

const shown = ({ status, user }: ReturnType<typeof auth>): string => `${get(status)}:${get(user)?.id ?? "nobody"}`;

describe("setLunoraClient initialAuth", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("shows each render its own session over one shared client, and none where none was given", () => {
        expect.hasAssertions();

        const { client, fetchImpl } = createClient();

        expect(shown(authFor(client, ADA))).toBe("authenticated:ada");
        expect(shown(authFor(client, BOB))).toBe("authenticated:bob");
        expect(shown(authFor(client))).toBe("loading:nobody");
        expect(fetchImpl).not.toHaveBeenCalled();

        client.close();
    });

    it("asks the server once in the browser and takes its answer", async () => {
        expect.hasAssertions();

        vi.stubGlobal("window", {});

        const { answer, client, fetchImpl } = createClient();
        const stores = authFor(client, ADA);
        const seen: string[] = [];
        const stop = stores.status.subscribe((status) => {
            seen.push(status);
        });

        expect(seen).toStrictEqual(["authenticated"]);
        expect(fetchImpl).toHaveBeenCalledTimes(1);

        answer(null);
        await vi.waitFor(() => {
            expect(seen).toStrictEqual(["authenticated", "unauthenticated"]);
        });

        expect(get(stores.user)).toBeNull();

        stop();
        client.close();
    });
});
