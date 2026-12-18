/**
 * The Workers entry on workerd, which refuses to compile wasm from bytes: satori and resvg only start here if
 * both load from the precompiled `.wasm` module imports.
 */
// Vite inlines the font as a base64 data URL: the test Worker has no file system to read it from.
import geistDataUrl from "@fontsource/geist/files/geist-latin-700-normal.woff?inline";
import { describe, expect, it } from "vitest";

import { ogImageResponse, renderOgImage } from "../../src/index";
import { countLightPixels, decodePng, pixelAt } from "../png";

const fontBytes = (dataUrl: string): Uint8Array => Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(",") + 1)), (char) => char.codePointAt(0)!);

const element = { props: { style: { backgroundColor: "#9273e8", display: "flex", height: "100%", width: "100%" } }, type: "div" };

describe("the renderer on workerd", () => {
    it("renders the tree into a PNG of the requested size", async () => {
        expect.assertions(3);

        const decoded = await decodePng(await renderOgImage(element, { fonts: [], height: 100, width: 200 }));

        expect(decoded.width).toBe(200);
        expect(decoded.height).toBe(100);
        expect(pixelAt(decoded, 100, 50)).toStrictEqual([146, 115, 232]);
    });

    it("sets text in the given font", async () => {
        expect.assertions(1);

        const title = { props: { children: "Lunora", style: { color: "#ffffff", fontFamily: "Geist", fontSize: 64 } }, type: "div" };
        const card = {
            props: {
                children: title,
                style: { alignItems: "center", backgroundColor: "#000000", display: "flex", height: "100%", justifyContent: "center", width: "100%" },
            },
            type: "div",
        };
        const decoded = await decodePng(
            await renderOgImage(card, { fonts: [{ data: fontBytes(geistDataUrl), name: "Geist", weight: 700 }], height: 120, width: 400 }),
        );

        expect(countLightPixels(decoded)).toBeGreaterThan(500);
    });

    it("answers with an image response", async () => {
        expect.assertions(2);

        const response = await ogImageResponse(element, { fonts: [], height: 40, width: 40 });

        expect(response.headers.get("content-type")).toBe("image/png");

        const body = await response.arrayBuffer();

        expect(body.byteLength).toBeGreaterThan(0);
    });
});
