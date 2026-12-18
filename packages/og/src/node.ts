/**
 * The Node entry (`node` export condition): Node has no `.wasm` module import, but it may compile wasm from
 * bytes, so the files are read from the dependencies on disk.
 */
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

import { createRenderer } from "./render";
import type { OgImageOptions, OgImageResponseOptions, OgNode } from "./types";

const require = createRequire(import.meta.url);

const renderer = createRenderer(async () => {
    const [layout, resvg] = await Promise.all([readFile(require.resolve("satori/layout.wasm")), readFile(require.resolve("@resvg/resvg-wasm/index_bg.wasm"))]);

    return { layout, resvg };
});

/**
 * Renders `element` to a PNG. The first call in a process instantiates the layout and raster engines; later
 * calls reuse them.
 */
export const renderOgImage = async (element: OgNode, options: OgImageOptions): Promise<Uint8Array<ArrayBuffer>> => renderer.renderOgImage(element, options);

/** Renders `element` and wraps the PNG in a `200` response with `content-type: image/png` and a cache header. */
export const ogImageResponse = async (element: OgNode, options: OgImageResponseOptions): Promise<Response> => renderer.ogImageResponse(element, options);

export type { OgElement, OgFont, OgFontWeight, OgImageOptions, OgImageResponseOptions, OgNode } from "./types";
