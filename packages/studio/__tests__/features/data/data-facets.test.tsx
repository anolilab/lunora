import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import DataFacets from "../../../src/features/data/data-facets";

const facet = (values: ReadonlyArray<{ count: number; value: unknown }>) => {
    return { amount: { error: null, loading: false, result: { truncated: false, values: [...values] } } };
};

const renderFacets = (values: ReadonlyArray<{ count: number; value: unknown }>): void => {
    render(
        <DataFacets
            columns={["amount"]}
            facets={facet(values)}
            mask={{ columns: new Map(), enabled: false }}
            onFacetFilter={vi.fn<(column: string, value: unknown) => void>()}
            onToggleFacet={vi.fn<(column: string) => void>()}
        />,
    );
};

describe("dataFacets", () => {
    it("lists the bigint values of a v.bigint() column", () => {
        expect.assertions(1);

        renderFacets([
            { count: 2, value: 5n },
            { count: 1, value: 7n },
        ]);

        expect(screen.getAllByTestId("db-facet-value-amount").map((button) => button.textContent)).toStrictEqual(["52", "71"]);
    });

    it("gives values that render alike their own row", () => {
        expect.assertions(2);

        const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

        renderFacets([
            { count: 2, value: 1 },
            { count: 1, value: "1" },
        ]);

        expect(screen.getAllByTestId("db-facet-value-amount")).toHaveLength(2);
        expect(consoleError).not.toHaveBeenCalled();
    });
});
