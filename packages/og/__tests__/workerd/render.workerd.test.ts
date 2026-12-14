/**
 * The Workers entry on workerd, which refuses to compile wasm from bytes: satori and resvg only start here if
 * both load from the precompiled `.wasm` module imports.
 */
import { describe, expect, it } from "vitest";

import { ogImageResponse, renderOgImage } from "../../src/index";
import { decodePng, pixelAt } from "../png";

const element = { props: { style: { backgroundColor: "#9273e8", display: "flex", height: "100%", width: "100%" } }, type: "div" };

describe("the renderer on workerd", () => {
    it("renders the tree into a PNG of the requested size", async () => {
        expect.assertions(3);

        const decoded = await decodePng(await renderOgImage(element, { fonts: [], height: 100, width: 200 }));

        expect(decoded.width).toBe(200);
        expect(decoded.height).toBe(100);
        expect(pixelAt(decoded, 100, 50)).toStrictEqual([146, 115, 232]);
    });

    it("answers with an image response", async () => {
        expect.assertions(2);

        const response = await ogImageResponse(element, { fonts: [], height: 40, width: 40 });

        expect(response.headers.get("content-type")).toBe("image/png");

        const body = await response.arrayBuffer();

        expect(body.byteLength).toBeGreaterThan(0);
    });
});
