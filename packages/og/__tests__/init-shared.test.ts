import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

import { initWasm } from "@resvg/resvg-wasm";
import { describe, expect, it } from "vitest";

import { createRenderer } from "../src/render";
import { isPng } from "./png";

const require = createRequire(import.meta.url);

// Its own file on purpose: vitest gives each file a fresh module graph, so this file's direct `initWasm` is
// the first one the resvg module sees.
describe(createRenderer, () => {
    it("renders when the app already initialised the same resvg module", async () => {
        expect.assertions(1);

        const resvg = await readFile(require.resolve("@resvg/resvg-wasm/index_bg.wasm"));

        await initWasm(resvg);

        const { renderOgImage } = createRenderer(async () => {
            const layout = await readFile(require.resolve("satori/layout.wasm"));

            return { layout, resvg };
        });
        const element = { props: { style: { backgroundColor: "#ffffff", display: "flex", height: "100%", width: "100%" } }, type: "div" };

        expect(isPng(await renderOgImage(element, { fonts: [], height: 10, width: 10 }))).toBe(true);
    });
});
