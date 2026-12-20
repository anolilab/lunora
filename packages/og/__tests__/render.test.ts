import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

import { describe, expect, it, vi } from "vitest";

import type { OgFont, OgNode } from "../src/node";
import { ogImageResponse, renderOgImage } from "../src/node";
import type { WasmSources } from "../src/render";
import { createRenderer } from "../src/render";
import { countLightPixels, decodePng, isPng, pixelAt } from "./png";

const require = createRequire(import.meta.url);

const RASTER_TIMEOUT_MS = 30_000;

const loadGeist = async (): Promise<Buffer> => readFile(require.resolve("@fontsource/geist/files/geist-latin-700-normal.woff"));

const box = (background: string, children?: OgNode): OgNode => {
    return {
        props: {
            children,
            style: { alignItems: "center", backgroundColor: background, display: "flex", height: "100%", justifyContent: "center", width: "100%" },
        },
        type: "div",
    };
};

describe(renderOgImage, () => {
    it("renders a 1200x630 PNG by default", async () => {
        expect.assertions(3);

        const png = await renderOgImage(box("#0e0e11"), { fonts: [] });
        const decoded = await decodePng(png);

        expect(isPng(png)).toBe(true);
        expect(decoded.width).toBe(1200);
        expect(decoded.height).toBe(630);
    });

    it("draws the tree's styles into the pixels at the requested size", async () => {
        expect.assertions(3);

        const decoded = await decodePng(await renderOgImage(box("#9273e8"), { fonts: [], height: 100, width: 200 }));

        expect(decoded.width).toBe(200);
        expect(decoded.height).toBe(100);
        expect(pixelAt(decoded, 100, 50)).toStrictEqual([146, 115, 232]);
    });

    it("sets text in a font given as a view into a larger buffer", async () => {
        expect.assertions(1);

        const font = await loadGeist();
        // Put the font in the middle of a bigger buffer, the shape a pooled Node Buffer or a slice of a bundled
        // asset has: offset 0 of the underlying buffer is not the font.
        const backing = new Uint8Array(font.length + 64);

        backing.set(font, 32);

        const fonts: OgFont[] = [{ data: backing.subarray(32, 32 + font.length), name: "Geist", weight: 700 }];
        const element = box("#000000", { props: { children: "Lunora", style: { color: "#ffffff", fontFamily: "Geist", fontSize: 64 } }, type: "div" });
        const decoded = await decodePng(await renderOgImage(element, { fonts, height: 120, width: 400 }));

        expect(countLightPixels(decoded)).toBeGreaterThan(500);
    });

    it.each([
        [0, 630],
        [1200, -1],
        [1200.5, 630],
        [Number.NaN, 630],
        [1200, Number.POSITIVE_INFINITY],
    ])("rejects a %sx%s card", async (width, height) => {
        expect.assertions(1);

        await expect(renderOgImage(box("#000000"), { fonts: [], height, width })).rejects.toThrow(RangeError);
    });

    it("rejects a card one row over the pixel limit without loading either engine", async () => {
        expect.assertions(2);

        // A fresh renderer: the shared one is already warm, so it could not show the engines staying unloaded.
        const loadWasm = vi.fn<() => Promise<WasmSources>>();
        const cold = createRenderer(loadWasm);

        await expect(cold.renderOgImage(box("#000000"), { fonts: [], height: 2001, width: 2000 })).rejects.toThrow("over the limit of 4000000 pixels");
        expect(loadWasm).not.toHaveBeenCalled();
    });

    // These two rasterise millions of pixels, which takes longer than the default 5 s on a loaded CI runner.
    it("renders a card of exactly the pixel limit", { timeout: RASTER_TIMEOUT_MS }, async () => {
        expect.assertions(2);

        const decoded = await decodePng(await renderOgImage(box("#000000"), { fonts: [], height: 2000, width: 2000 }));

        expect(decoded.width).toBe(2000);
        expect(decoded.height).toBe(2000);
    });

    it("renders a 2x card", { timeout: RASTER_TIMEOUT_MS }, async () => {
        expect.assertions(2);

        const decoded = await decodePng(await renderOgImage(box("#000000"), { fonts: [], height: 1260, width: 2400 }));

        expect(decoded.width).toBe(2400);
        expect(decoded.height).toBe(1260);
    });
});

describe(ogImageResponse, () => {
    it("answers with the PNG, its content type and no-store", async () => {
        expect.assertions(4);

        const element = box("#31daed");
        const response = await ogImageResponse(element, { fonts: [], height: 50, width: 50 });
        const body = new Uint8Array(await response.arrayBuffer());

        expect(response.status).toBe(200);
        expect(response.headers.get("content-type")).toBe("image/png");
        expect(response.headers.get("cache-control")).toBe("no-store");
        expect(body).toStrictEqual(await renderOgImage(element, { fonts: [], height: 50, width: 50 }));
    });

    it("lets the caller's headers replace the defaults", async () => {
        expect.assertions(3);

        const response = await ogImageResponse(box("#ed5aa3"), {
            fonts: [],
            headers: { "cache-control": "public, max-age=60", "x-card": "post" },
            height: 20,
            width: 20,
        });

        expect(response.headers.get("cache-control")).toBe("public, max-age=60");
        expect(response.headers.get("x-card")).toBe("post");
        expect(response.headers.get("content-type")).toBe("image/png");
    });

    it("keeps every set-cookie the caller passes", async () => {
        expect.assertions(1);

        const response = await ogImageResponse(box("#ed5aa3"), {
            fonts: [],
            headers: [
                ["set-cookie", "a=1"],
                ["set-cookie", "b=2"],
            ],
            height: 20,
            width: 20,
        });

        expect(response.headers.getSetCookie()).toStrictEqual(["a=1", "b=2"]);
    });
});
