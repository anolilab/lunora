import { render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { DiagramTable } from "../../../src/features/schema/schema-diagram";
import { SchemaDiagram } from "../../../src/features/schema/schema-diagram";

const fitViewSpy = vi.hoisted(() => vi.fn<(options: unknown) => void>());

// Wraps the real `fitView` so the canvas still fits; the spy only records the options.
vi.mock(import("@xyflow/react"), async (importOriginal) => {
    const actual = await importOriginal();

    return {
        ...actual,
        // jsdom does no layout, so React Flow never reports the nodes as measured.
        useNodesInitialized: () => true,
        useReactFlow: ((...args: Parameters<typeof actual.useReactFlow>) => {
            const instance = actual.useReactFlow(...args);

            return {
                ...instance,
                fitView: (options?: Parameters<typeof instance.fitView>[0]) => {
                    fitViewSpy(options);

                    return instance.fitView(options);
                },
            };
        }) as typeof actual.useReactFlow,
    };
});

const TABLES: DiagramTable[] = [
    {
        columns: [
            { name: "_id", optional: false, pk: true, type: "id" },
            { name: "text", optional: false, type: "string" },
        ],
        name: "messages",
        tier: "shard",
    },
];

describe("schemaDiagram fit-view padding", () => {
    it("passes a padding React Flow 13 reads as a margin, not a sub-pixel number", async () => {
        expect.hasAssertions();

        render(<SchemaDiagram tables={TABLES} testIdPrefix="sd" />);

        await waitFor(() => {
            expect(fitViewSpy).toHaveBeenCalledWith(expect.objectContaining({ padding: expect.anything() }));
        });

        // React Flow 13 reads a bare number as pixels, so the v12 fraction `0.14`
        // floored to a 0 px margin.
        for (const [options] of fitViewSpy.mock.calls as [{ padding?: unknown } | undefined][]) {
            const padding = options?.padding;

            expect(typeof padding === "number" && padding < 1).toBe(false);
        }
    });
});
