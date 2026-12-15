import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

import { describe, expect, it } from "vitest";

import { createRenderer } from "../src/render";
import { isPng } from "./png";

const require = createRequire(import.meta.url);

// Its own file on purpose: vitest gives each file a fresh module graph, so resvg's one-time `initWasm` has not
// run yet when this renderer first asks for it.
describe(createRenderer, () => {
    it("retries the engine set-up after a failed attempt instead of caching the failure", async () => {
        expect.assertions(2);

        let attempts = 0;
        const { renderOgImage } = createRenderer(async () => {
            attempts += 1;

            if (attempts === 1) {
                throw new Error("asset fetch failed");
            }

            const [layout, resvg] = await Promise.all([
                readFile(require.resolve("satori/layout.wasm")),
                readFile(require.resolve("@resvg/resvg-wasm/index_bg.wasm")),
            ]);

            return { layout, resvg };
        });
        const element = { props: { style: { backgroundColor: "#ffffff", display: "flex", height: "100%", width: "100%" } }, type: "div" };

        await expect(renderOgImage(element, { fonts: [], height: 10, width: 10 })).rejects.toThrow("asset fetch failed");
        expect(isPng(await renderOgImage(element, { fonts: [], height: 10, width: 10 }))).toBe(true);
    });
});
