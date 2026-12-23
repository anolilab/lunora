// @vitest-environment jsdom
import { LunoraProvider } from "@lunora/react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import VectorSyncQueue from "../../../src/features/vectors/vector-sync-queue";
import type { VectorSyncEntry } from "../../../src/lib/admin";
import { ADMIN_FUNCTIONS } from "../../../src/lib/admin";
import { createMockClient } from "../../mock-client";

const entry = (overrides: Partial<VectorSyncEntry> = {}): VectorSyncEntry => {
    return {
        attempts: 1,
        error: "vectorize unreachable",
        id: "p1",
        nextAttemptAt: 1_700_000_100_000,
        parked: false,
        table: "posts",
        writtenAt: 1_700_000_000_000,
        ...overrides,
    };
};

/** Render the queue over a shard that answers `entries`, recording each retry it receives. */
const renderQueue = (entries: VectorSyncEntry[], nextCursor?: string): { reads: unknown[]; retries: unknown[] } => {
    const reads: unknown[] = [];
    const retries: unknown[] = [];
    const mock = createMockClient({
        query: (reference, args): unknown => {
            if (reference === ADMIN_FUNCTIONS.getVectorSyncQueue) {
                reads.push(args);

                return { entries, nextCursor };
            }

            retries.push({ args, reference });

            return { retried: 1 };
        },
    });

    render(
        <LunoraProvider client={mock.asClient}>
            <VectorSyncQueue />
        </LunoraProvider>,
    );

    return { reads, retries };
};

describe("vectorSyncQueue", () => {
    it("tells a row that is still retried from one that gave up", async () => {
        expect.assertions(3);

        renderQueue([entry(), entry({ id: "p2", parked: true })]);

        const live = await screen.findByTestId("vector-sync-row-p1");

        expect(live.textContent).toContain("pending");
        expect(live.textContent).toContain("vectorize unreachable");
        expect(screen.getByTestId("vector-sync-row-p2").textContent).toContain("parked");
    });

    it("says so when nothing waits", async () => {
        expect.assertions(2);

        renderQueue([]);

        await expect(screen.findByTestId("vector-sync-empty")).resolves.toBeDefined();

        expect(screen.queryByTestId("vector-sync-retry-all")).toBeNull();
    });

    it("re-syncs one row, or all of them", async () => {
        expect.assertions(2);

        const { retries } = renderQueue([entry()]);
        const reference = ADMIN_FUNCTIONS.retryVectorSync;

        fireEvent.click(await screen.findByTestId("vector-sync-retry-p1"));

        await waitFor(() => {
            expect(retries).toStrictEqual([{ args: { id: "p1", table: "posts" }, reference }]);
        });

        fireEvent.click(screen.getByTestId("vector-sync-retry-all"));

        await waitFor(() => {
            expect(retries.at(-1)).toStrictEqual({ args: {}, reference });
        });
    });

    it("reads the next page with the cursor of this one", async () => {
        expect.assertions(1);

        const { reads } = renderQueue([entry()], '["posts","p1"]');

        fireEvent.click(await screen.findByTestId("vector-sync-next-page"));

        await waitFor(() => {
            expect(reads.at(-1)).toStrictEqual({ cursor: '["posts","p1"]' });
        });
    });
});
