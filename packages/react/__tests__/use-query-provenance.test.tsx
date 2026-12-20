import type { LunoraClient, QueryProvenance } from "@lunora/client";
import { act, render, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it } from "vitest";

import { createProvenanceFixture, QUERY, SAVED_AT } from "../../client/__tests__/lib/provenance-fixture";
import { LunoraProvider } from "../src/lunora-provider";
import useQuery from "../src/use-query";
import useQueryProvenance from "../src/use-query-provenance";

const NO_ARGS = {};
const CHANNEL_A = { channel: "a" };
const CHANNEL_B = { channel: "b" };

/** What each probe rendered, in order, by name: a prop of primitives keeps the tree free of per-render objects. */
const seen: Record<string, QueryProvenance[]> = {};

/** What `useQuery` and `useQueryProvenance` rendered together, in order. */
const pairs: { data: unknown; status: string }[] = [];

const Pair = (): ReactElement => {
    const data = useQuery(QUERY, NO_ARGS);
    const provenance = useQueryProvenance(QUERY, NO_ARGS);

    pairs.push({ data, status: provenance.status });

    return <div />;
};

/** A function outside the component: assigning into module state from a render is what React Compiler's immutability rule flags. */
const record = (name: string, provenance: QueryProvenance): void => {
    seen[name] = [...(seen[name] ?? []), provenance];
};

const Probe = ({ args, name }: { args: Record<string, unknown> | "skip"; name: string }): ReactElement => {
    const provenance = useQueryProvenance(QUERY, args);

    record(name, provenance);

    return <div />;
};

describe("useQueryProvenance", () => {
    beforeEach(() => {
        pairs.length = 0;

        for (const name of Object.keys(seen)) {
            Reflect.deleteProperty(seen, name);
        }
    });

    it("reads a cached value on its first render, so a saved copy never flashes as loading", async () => {
        expect.hasAssertions();

        const fixture = createProvenanceFixture();
        const client = fixture.makeClient(await fixture.savedCache());

        await client.whenReady();

        render(
            <LunoraProvider client={client as unknown as LunoraClient}>
                <Probe args={NO_ARGS} name="only" />
            </LunoraProvider>,
        );

        expect(seen.only?.map((entry) => entry.status)).not.toContain("loading");
        expect(seen.only?.[0]).toStrictEqual({ cachedAt: SAVED_AT, status: "cached" });

        client.close();
    });

    it("reads loading for new args at once, never the previous args' status", async () => {
        expect.hasAssertions();

        const fixture = createProvenanceFixture();
        const client = fixture.makeClient();
        const { rerender } = render(
            <LunoraProvider client={client as unknown as LunoraClient}>
                <Probe args={CHANNEL_A} name="only" />
            </LunoraProvider>,
        );

        fixture.open();

        await act(async () => {
            fixture.answer(["a rows"]);
        });

        expect(seen.only?.at(-1)).toStrictEqual({ status: "complete" });

        seen.only = [];
        rerender(
            <LunoraProvider client={client as unknown as LunoraClient}>
                <Probe args={CHANNEL_B} name="only" />
            </LunoraProvider>,
        );

        // The render that carries the new args reads loading; the old answer never reaches it.
        expect(seen.only[0]).toStrictEqual({ status: "loading" });
        expect(seen.only.map((entry) => entry.status)).not.toContain("complete");

        client.close();
    });

    it("does not bring a retired answer back when args return from a skip", async () => {
        expect.hasAssertions();

        const fixture = createProvenanceFixture();
        const client = fixture.makeClient();
        const tree = (args: Record<string, unknown> | "skip"): ReactElement => (
            <LunoraProvider client={client as unknown as LunoraClient}>
                <Probe args={args} name="only" />
            </LunoraProvider>
        );
        const { rerender } = render(tree(NO_ARGS));

        fixture.open();

        await act(async () => {
            fixture.answer(["rows"]);
        });

        expect(seen.only?.at(-1)).toStrictEqual({ status: "complete" });

        rerender(tree("skip"));

        expect(seen.only?.at(-1)).toStrictEqual({ status: "loading" });

        seen.only = [];
        rerender(tree(NO_ARGS));

        // The subscription the skip retired took its answer with it; the render that returns reads the client's, not the old one.
        expect(seen.only[0]).toStrictEqual({ status: "loading" });

        client.close();
    });

    it("tells two consumers of one query the same answer, from the one shared subscription", async () => {
        expect.hasAssertions();

        const fixture = createProvenanceFixture();
        const client = fixture.makeClient();

        render(
            <LunoraProvider client={client as unknown as LunoraClient}>
                <Probe args={NO_ARGS} name="first" />
                <Probe args={NO_ARGS} name="second" />
            </LunoraProvider>,
        );

        fixture.open();

        await act(async () => {
            fixture.answer(["rows"]);
        });

        expect(seen.first?.at(-1)).toStrictEqual({ status: "complete" });
        expect(seen.second?.at(-1)).toStrictEqual({ status: "complete" });
        // One subscribe frame: the two hooks joined one registration.
        expect(
            fixture
                .socket()
                ?.frames()
                .filter((frame) => frame.type === "subscribe"),
        ).toHaveLength(1);

        client.close();
    });

    /**
     * `useQuery` hands out data TanStack still holds (it keeps an unmounted query five minutes), while the
     * status is the client's own answer, and the client dropped its subscription on unmount. After a remount
     * the two disagree until the socket answers: documented, not hidden.
     */
    it("reads loading beside the data TanStack kept across a remount, until the client is answered again", async () => {
        expect.hasAssertions();

        const fixture = createProvenanceFixture();
        const client = fixture.makeClient();
        const tree = (mounted: boolean): ReactElement => (
            <LunoraProvider client={client as unknown as LunoraClient}>{mounted ? <Pair /> : null}</LunoraProvider>
        );
        const { rerender } = render(tree(true));

        fixture.open();

        await act(async () => {
            fixture.answer(["rows"]);
        });

        await waitFor(() => {
            expect(pairs.at(-1)).toStrictEqual({ data: ["rows"], status: "complete" });
        });

        rerender(tree(false));
        pairs.length = 0;
        rerender(tree(true));

        expect(pairs[0]).toStrictEqual({ data: ["rows"], status: "loading" });

        await act(async () => {
            fixture.answer(["newer rows"]);
        });

        await waitFor(() => {
            expect(pairs.at(-1)).toStrictEqual({ data: ["newer rows"], status: "complete" });
        });

        client.close();
    });

    it("reads loading beside data fetched over HTTP, since no live subscription ever answered", async () => {
        expect.hasAssertions();

        const fixture = createProvenanceFixture();
        const client = fixture.makeClient(undefined, { fetch: async () => Response.json({ result: ["http rows"] }), socket: false });

        render(
            <LunoraProvider client={client as unknown as LunoraClient}>
                <Pair />
            </LunoraProvider>,
        );

        await waitFor(() => {
            expect(pairs.at(-1)?.data).toStrictEqual(["http rows"]);
        });

        expect(pairs.at(-1)?.status).toBe("loading");

        client.close();
    });
});
