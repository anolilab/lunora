// @vitest-environment jsdom
import { LunoraClient } from "@lunora/client";
import { describe, expect, it, vi } from "vitest";
import type { App } from "vue";
import { createSSRApp, defineComponent, h, nextTick } from "vue";
import { renderToString } from "vue/server-renderer";

import type { SessionFixture } from "../../client/__tests__/lib/session-fixture";
import { ADA, BOB, createSessionFixture } from "../../client/__tests__/lib/session-fixture";
import type { InitialAuth } from "../src";
import { createLunora, provideLunora, useAuth } from "../src";

const createClient = (): SessionFixture<LunoraClient> => createSessionFixture((options) => new LunoraClient(options));

const Who = defineComponent({
    setup() {
        const { status, user } = useAuth();

        return () => h("i", `${status.value}:${user.value?.id ?? "nobody"}`);
    },
});

const page = (client: LunoraClient, initialAuth?: InitialAuth): App => createSSRApp(Who).use(createLunora(client, { initialAuth }));

/** `useAuth` tells a server render by the absent `window`. */
const onServer = async <T>(run: () => Promise<T>): Promise<T> => {
    vi.stubGlobal("window", undefined);

    try {
        return await run();
    } finally {
        vi.unstubAllGlobals();
    }
};

describe("createLunora initialAuth", () => {
    it("renders each request's own session from one shared client, and none where none was given", async () => {
        expect.hasAssertions();

        const { client, fetchImpl } = createClient();
        const html = await onServer(async () => [
            await renderToString(page(client, ADA)),
            await renderToString(page(client, BOB)),
            await renderToString(page(client)),
        ]);

        expect(html).toStrictEqual(["<i>authenticated:ada</i>", "<i>authenticated:bob</i>", "<i>loading:nobody</i>"]);
        expect(fetchImpl).not.toHaveBeenCalled();

        client.close();
    });

    it("hydrates to the seed, asks the server once, and takes its answer", async () => {
        expect.hasAssertions();

        const { answer, client, fetchImpl } = createClient();
        const container = document.createElement("div");

        container.innerHTML = await onServer(async () => renderToString(page(client, ADA)));

        const app = page(client, ADA);

        app.mount(container);
        await nextTick();

        expect(container.textContent).toBe("authenticated:ada");
        expect(fetchImpl).toHaveBeenCalledTimes(1);

        answer(null);
        await vi.waitFor(() => {
            expect(container.textContent).toBe("unauthenticated:nobody");
        });

        app.unmount();
        client.close();
    });

    it("reaches a subtree through provideLunora", async () => {
        expect.hasAssertions();

        const { client } = createClient();
        const root = defineComponent({
            setup() {
                provideLunora(client, { initialAuth: ADA });

                return () => h(Who);
            },
        });

        await expect(onServer(async () => renderToString(createSSRApp(root)))).resolves.toBe("<i>authenticated:ada</i>");

        client.close();
    });
});
