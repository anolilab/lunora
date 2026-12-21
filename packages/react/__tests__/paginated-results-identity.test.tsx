import type { FunctionReference } from "@lunora/client";
import { act, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { memo, useState } from "react";
import { describe, expect, it } from "vitest";

import { LunoraProvider } from "../src/lunora-provider";
import { usePaginatedQuery } from "../src/use-paginated-query";
import { createMockClient } from "./mock-client";

const ref: FunctionReference = { __lunoraRef: "items:list" };
const ITEMS = Array.from({ length: 40 }, (_v, index) => `item-${index.toString()}`);

const paginate = (_ref: string, args: unknown): { continueCursor: null | string; isDone: boolean; page: string[] } => {
    const { paginationOpts } = args as { paginationOpts: { cursor: null | string; numItems: number } };
    const offset = paginationOpts.cursor ? Number(paginationOpts.cursor) : 0;
    const end = offset + paginationOpts.numItems;

    return { continueCursor: end >= ITEMS.length ? null : String(end), isDone: end >= ITEMS.length, page: ITEMS.slice(offset, end) };
};

describe("usePaginatedQuery results identity", () => {
    it("keeps `results` the same array across renders that moved no page", async () => {
        expect.hasAssertions();

        const identities = new Set<unknown>();
        let rowListCount = 0;
        let bump: () => void = () => undefined;

        const RowList = memo(({ rows }: { rows: string[] }): ReactElement => {
            rowListCount += 1;

            return <span data-testid="rows">{rows.length}</span>;
        });

        const Harness = (): ReactElement => {
            const [tick, setTick] = useState(0);

            bump = () => {
                setTick((value) => value + 1);
            };

            const { results } = usePaginatedQuery(ref, {}, { initialNumItems: 40 });

            identities.add(results);

            return (
                <div>
                    <span data-testid="tick">{tick}</span>
                    <RowList rows={results as string[]} />
                </div>
            );
        };

        render(
            <LunoraProvider client={createMockClient(paginate).asClient}>
                <Harness />
            </LunoraProvider>,
        );

        await waitFor(() => {
            expect(screen.getByTestId("rows").textContent).toBe("40");
        });

        const identitiesBefore = identities.size;
        const countBefore = rowListCount;

        for (let index = 0; index < 10; index += 1) {
            act(() => {
                bump();
            });
        }

        expect(screen.getByTestId("tick").textContent).toBe("10");
        expect(identities.size).toBe(identitiesBefore);
        expect(rowListCount).toBe(countBefore);
    });
});
