/**
 * The Workers entry (`workerd` / `worker` export conditions). The two `.wasm` imports become precompiled
 * modules at bundle time, which is what lets satori and resvg start on workerd.
 */
import resvgWasm from "@resvg/resvg-wasm/index_bg.wasm";
import layoutWasm from "satori/layout.wasm";

import { createRenderer } from "./render";
import type { OgImageOptions, OgImageResponseOptions, OgNode } from "./types";

const renderer = createRenderer(() => Promise.resolve({ layout: layoutWasm, resvg: resvgWasm }));

/**
 * Renders `element` to a PNG. The first call in an isolate instantiates the layout and raster engines; later
 * calls reuse them.
 */
export const renderOgImage = async (element: OgNode, options: OgImageOptions): Promise<Uint8Array<ArrayBuffer>> => renderer.renderOgImage(element, options);

/** Renders `element` and wraps the PNG in a `200` response with `content-type: image/png` and a cache header. */
export const ogImageResponse = async (element: OgNode, options: OgImageResponseOptions): Promise<Response> => renderer.ogImageResponse(element, options);

export type { OgElement, OgFont, OgFontWeight, OgImageOptions, OgImageResponseOptions, OgNode } from "./types";
