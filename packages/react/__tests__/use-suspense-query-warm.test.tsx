import type { LunoraClient, SubscriptionAnswerCallback } from "@lunora/client";
import { act, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { Suspense } from "react";
import { describe, expect, it, vi } from "vitest";

import { createProvenanceFixture, QUERY } from "../../client/__tests__/lib/provenance-fixture";
import { LunoraProvider } from "../src/lunora-provider";
import useSuspenseQuery from "../src/use-suspense-query";

const NO_ARGS = {};

const Rows = ({ onAnswered }: { onAnswered?: SubscriptionAnswerCallback }): ReactElement => {
    const rows = useSuspenseQuery(QUERY, NO_ARGS, { onAnswered }) as string[];

    return <div data-testid="rows">{rows.join(",")}</div>;
};

describe("useSuspenseQuery over a value the client already holds", () => {
    it("renders a preloaded query's value on the first mount, with no fallback and no HTTP fetch", async () => {
        expect.hasAssertions();

        const fixture = createProvenanceFixture();
        const fetchMock = vi.fn<typeof fetch>(async () => Response.json({ result: ["fetched"] }));
        const client = fixture.makeClient(undefined, { client: { keepWarmMs: 600_000 }, fetch: fetchMock }) as unknown as LunoraClient;

        client.preload(QUERY, NO_ARGS);
        fixture.open();

        await act(async () => {
            fixture.answer(["held"]);
        });

        render(
            <LunoraProvider client={client}>
                <Suspense fallback={<div data-testid="fallback" />}>
                    <Rows />
                </Suspense>
            </LunoraProvider>,
        );

        expect(screen.queryByTestId("fallback")).toBeNull();
        expect(screen.getByTestId("rows").textContent).toBe("held");
        expect(fetchMock).not.toHaveBeenCalled();

        client.close();
    });

    it("tells onAnswered the answer the held value came with", async () => {
        expect.hasAssertions();

        const fixture = createProvenanceFixture();
        const client = fixture.makeClient(undefined, { client: { keepWarmMs: 600_000 } }) as unknown as LunoraClient;
        const onAnswered = vi.fn<SubscriptionAnswerCallback>();

        client.preload(QUERY, NO_ARGS);
        fixture.open();

        await act(async () => {
            fixture.answer(["held"]);
        });

        render(
            <LunoraProvider client={client}>
                <Suspense>
                    <Rows onAnswered={onAnswered} />
                </Suspense>
            </LunoraProvider>,
        );

        expect(onAnswered.mock.calls).toStrictEqual([[{ ok: true }]]);

        client.close();
    });

    it("does not seed a first mount from a value a pending resnapshot has marked stale", async () => {
        expect.hasAssertions();

        const fixture = createProvenanceFixture();
        const fetchMock = vi.fn<typeof fetch>(async () => Response.json({ result: ["fetched"] }));
        const client = fixture.makeClient(undefined, { client: { keepWarmMs: 600_000 }, fetch: fetchMock }) as unknown as LunoraClient;

        client.preload(QUERY, NO_ARGS);
        fixture.open();

        await act(async () => {
            fixture.answer(["stale"]);
        });

        client.resnapshot(QUERY, NO_ARGS);

        render(
            <LunoraProvider client={client}>
                <Suspense fallback={<div data-testid="fallback" />}>
                    <Rows />
                </Suspense>
            </LunoraProvider>,
        );

        expect(screen.getByTestId("fallback")).toBeDefined();
        expect(screen.queryByTestId("rows")).toBeNull();

        client.close();
    });
});
