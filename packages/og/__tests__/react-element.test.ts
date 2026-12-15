import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";

import { renderOgImage } from "../src/node";
import { isPng } from "./png";

describe("a React 19 ReactElement", () => {
    it("is accepted as the tree without a cast", async () => {
        expect.assertions(1);

        // A helper or prop typed as React's default `ReactElement` widens props to `unknown` and `type` to any
        // component, class components included; `lint:types` fails here if `OgElement` is narrower.
        const element: ReactElement = {
            // eslint-disable-next-line unicorn/no-null -- React's `ReactElement` declares `key: string | null` as required
            key: null,
            props: { style: { backgroundColor: "#ffffff", display: "flex", height: "100%", width: "100%" } },
            type: "div",
        };

        expect(isPng(await renderOgImage(element, { fonts: [], height: 10, width: 10 }))).toBe(true);
    });
});
