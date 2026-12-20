import type { LunoraClient } from "@lunora/client";
import { act, render } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ProvenanceFixture } from "../../client/__tests__/lib/provenance-fixture";
import { createProvenanceFixture, QUERY } from "../../client/__tests__/lib/provenance-fixture";
import { LunoraProvider } from "../src/lunora-provider";
import useQuery from "../src/use-query";
import useQueryProvenance from "../src/use-query-provenance";

const NO_ARGS = {};
const WINDOW_MS = 5000;

let fixture: ProvenanceFixture;

/** What `useQuery` and `useQueryProvenance` rendered together, in order. */
const pairs: { data: unknown; status: string }[] = [];

const Reader = ({ keepWarmMs }: { keepWarmMs?: number }): ReactElement => {
    const data = useQuery(QUERY, NO_ARGS, { keepWarmMs });
    const provenance = useQueryProvenance(QUERY, NO_ARGS);

    pairs.push({ data, status: provenance.status });

    return <div />;
};

const unsubscribes = (): number => fixture.sockets.flatMap((socket) => socket.frames()).filter((frame) => frame.type === "unsubscribe").length;
const subscribes = (): number => fixture.sockets.flatMap((socket) => socket.frames()).filter((frame) => frame.type === "subscribe").length;

const tree = (client: LunoraClient, first: number, second?: number): ReactElement => (
    <LunoraProvider client={client}>
        <Reader keepWarmMs={first} />
        {second === undefined ? undefined : <Reader keepWarmMs={second} />}
    </LunoraProvider>
);

describe("useQuery keepWarmMs", () => {
    beforeEach(() => {
        pairs.length = 0;
        fixture = createProvenanceFixture();
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("shows the held value as complete on a remount inside the window, with no new subscribe", async () => {
        expect.hasAssertions();

        const client = fixture.makeClient() as unknown as LunoraClient;
        const view = render(tree(client, WINDOW_MS));

        fixture.open();

        await act(async () => {
            fixture.answer(["row"]);
        });

        view.unmount();
        vi.advanceTimersByTime(WINDOW_MS - 1);

        expect(unsubscribes()).toBe(0);

        pairs.length = 0;
        render(tree(client, WINDOW_MS));

        // The first render already holds it: no `loading` frame in between.
        expect(pairs[0]).toStrictEqual({ data: ["row"], status: "complete" });
        expect(subscribes()).toBe(1);

        client.close();
    });

    it("lets a reader opt out even beside useQueryProvenance, which asks for no window", () => {
        expect.hasAssertions();

        const client = fixture.makeClient(undefined, { client: { keepWarmMs: WINDOW_MS } }) as unknown as LunoraClient;
        const view = render(tree(client, 0));

        fixture.open();
        view.unmount();

        expect(unsubscribes()).toBe(1);

        client.close();
    });

    it.each<[string, number, number]>([
        ["the shorter window mounted first", 100, WINDOW_MS],
        ["the longer window mounted first", WINDOW_MS, 100],
    ])("keeps the longest window the readers of one query asked for when %s", async (_name, first, second) => {
        expect.hasAssertions();

        const client = fixture.makeClient() as unknown as LunoraClient;
        const view = render(tree(client, first, second));

        fixture.open();
        view.unmount();
        vi.advanceTimersByTime(WINDOW_MS - 1);

        expect(unsubscribes()).toBe(0);

        vi.advanceTimersByTime(1);

        expect(unsubscribes()).toBe(1);

        client.close();
    });

    it("sends one subscribe frame for several readers of a query, and one unsubscribe once the last has left", async () => {
        expect.hasAssertions();

        const client = fixture.makeClient() as unknown as LunoraClient;
        const view = render(tree(client, 0, 0));

        fixture.open();

        expect(subscribes()).toBe(1);

        view.unmount();

        expect(unsubscribes()).toBe(1);

        client.close();
    });

    it.each<[string, number | undefined, number | undefined]>([
        ["the reader that opted out mounted first", 0, undefined],
        ["the reader that opted out mounted last", undefined, 0],
    ])("counts a reader that names no window as the client's own, whichever mounted first: %s", async (_name, first, second) => {
        expect.hasAssertions();

        const client = fixture.makeClient(undefined, { client: { keepWarmMs: WINDOW_MS } }) as unknown as LunoraClient;
        const view = render(
            <LunoraProvider client={client}>
                <Reader keepWarmMs={first} />
                <Reader keepWarmMs={second} />
            </LunoraProvider>,
        );

        fixture.open();
        view.unmount();
        vi.advanceTimersByTime(WINDOW_MS - 1);

        expect(unsubscribes()).toBe(0);

        vi.advanceTimersByTime(1);

        expect(unsubscribes()).toBe(1);

        client.close();
    });
});
