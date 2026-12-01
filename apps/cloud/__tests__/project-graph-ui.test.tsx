import type { ReactFlowProps } from "@xyflow/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ProjectGraph } from "../src/client/ProjectGraph";

const reactFlowProps = vi.hoisted((): ReactFlowProps[] => []);

vi.mock(import("@xyflow/react"), async (importOriginal) => {
    const actual = await importOriginal();

    return {
        ...actual,
        ReactFlow: ((props: ReactFlowProps) => {
            reactFlowProps.push(props);

            return <div />;
        }) as typeof actual.ReactFlow,
    };
});

describe("the project graph", () => {
    it("fits the view with a padding React Flow 13 reads as a margin, not a sub-pixel number", () => {
        expect.hasAssertions();

        renderToStaticMarkup(<ProjectGraph bindings={[{ name: "DB", type: "d1" }]} projectName="web" target="cloudflare-wfp" />);

        expect(reactFlowProps).not.toHaveLength(0);

        // React Flow 13 reads a bare number as pixels, so the v12 fraction `0.18`
        // floored to a 0 px margin.
        for (const props of reactFlowProps) {
            const padding = props.fitViewOptions?.padding;

            expect(padding).toBeDefined();
            expect(typeof padding === "number" && padding < 1).toBe(false);
        }
    });
});
