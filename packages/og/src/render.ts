import type { ResvgRenderOptions } from "@resvg/resvg-wasm";
import type { Font, SatoriOptions } from "satori/standalone";

import type { OgFont, OgImageOptions, OgImageResponseOptions, OgNode } from "./types";

type Satori = (element: never, options: SatoriOptions) => Promise<string>;

/** What each entry hands over: a precompiled module on workerd, the file's bytes on Node. */
interface WasmSources {
    layout: BufferSource | WebAssembly.Module;
    resvg: BufferSource | WebAssembly.Module;
}

interface OgRenderer {
    ogImageResponse: (element: OgNode, options: OgImageResponseOptions) => Promise<Response>;
    renderOgImage: (element: OgNode, options: OgImageOptions) => Promise<Uint8Array<ArrayBuffer>>;
}

const DEFAULT_WIDTH = 1200;
const DEFAULT_HEIGHT = 630;

// A card for a given URL rarely changes, but it can (a renamed post), so it is not `immutable`: browsers and
// crawlers keep it a day and may serve the stale copy for a week while they refetch.
const DEFAULT_CACHE_CONTROL = "public, max-age=86400, stale-while-revalidate=604800";

/**
 * Caches a one-time initialisation per isolate. A failed attempt is forgotten so the next render retries
 * instead of failing forever, and concurrent first renders share one attempt: resvg's `initWasm` throws when
 * called a second time.
 */
const once = <T>(run: () => Promise<T>): (() => Promise<T>) => {
    let pending: Promise<T> | undefined;

    return () => {
        pending ??= run().catch((error: unknown) => {
            pending = undefined;

            throw error;
        });

        return pending;
    };
};

// satori reads a font from any byte view at its own offset (a pooled Node `Buffer`, a slice of a bundled
// asset); its type only names Node's `Buffer`.
const toSatoriFont = (font: OgFont): Font => {
    return { ...font, data: font.data as Buffer };
};

const createRenderer = (loadWasm: () => Promise<WasmSources>): OgRenderer => {
    const wasm = once(loadWasm);

    // Both libraries are imported on first render, not at module load, so a Worker that serves no card on a
    // request does not pay for evaluating them at startup.
    const satoriReady = once(async () => {
        const [{ default: satori, init }, sources] = await Promise.all([import("satori/standalone"), wasm()]);

        await init(sources.layout);

        return satori as Satori;
    });

    const resvgReady = once(async () => {
        const [{ initWasm, Resvg }, sources] = await Promise.all([import("@resvg/resvg-wasm"), wasm()]);

        await initWasm(sources.resvg).catch((error: unknown) => {
            // resvg tracks its own init in module state, so this throws when the app already initialised the
            // same module instance itself; the engine is ready either way.
            if (!(error instanceof Error && error.message.startsWith("Already initialized"))) {
                throw error;
            }
        });

        return Resvg;
    });

    const renderOgImage = async (element: OgNode, options: OgImageOptions): Promise<Uint8Array<ArrayBuffer>> => {
        const [satori, Resvg] = await Promise.all([satoriReady(), resvgReady()]);
        const width = options.width ?? DEFAULT_WIDTH;
        const height = options.height ?? DEFAULT_HEIGHT;

        const svg = await satori(element as never, { fonts: options.fonts.map((font) => toSatoriFont(font)), height, width });

        // satori already drew the text as paths, so resvg needs no fonts of its own.
        const renderOptions: ResvgRenderOptions = { fitTo: { mode: "original" } };
        const resvg = new Resvg(svg, renderOptions);

        try {
            const image = resvg.render();

            try {
                // wasm-bindgen copies the PNG out of wasm memory into a fresh ArrayBuffer; the declared
                // `Uint8Array` only loses that, and `Response`/R2 bodies need it.
                return image.asPng() as Uint8Array<ArrayBuffer>;
            } finally {
                image.free();
            }
        } finally {
            // The renderer lives in wasm memory, which the JS garbage collector does not reclaim.
            resvg.free();
        }
    };

    const ogImageResponse = async (element: OgNode, options: OgImageResponseOptions): Promise<Response> => {
        const png = await renderOgImage(element, options);
        // Built from the caller's headers rather than `set()` over defaults: `set()` keeps only the last
        // `set-cookie` of several.
        const headers = new Headers(options.headers);

        if (!headers.has("cache-control")) {
            headers.set("cache-control", DEFAULT_CACHE_CONTROL);
        }

        if (!headers.has("content-type")) {
            headers.set("content-type", "image/png");
        }

        return new Response(png, { headers });
    };

    return { ogImageResponse, renderOgImage };
};

export { createRenderer };
export type { OgRenderer, WasmSources };
