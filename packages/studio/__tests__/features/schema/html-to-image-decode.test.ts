import { toCanvas } from "html-to-image";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Drives the real html-to-image, which is why this lives apart from the architecture
// spec that mocks the module. jsdom never loads an image, so the load event is fired by hand once
// the library assigns `src`, and `decode()` is made to fail the way a browser's does for an image
// it fetched but cannot decode. jsdom has no SVGImageElement, which the library's image-embedding
// pass checks every cloned node against.
describe("html-to-image decode failure", () => {
    const { prototype } = HTMLImageElement;
    const srcDescriptor = Object.getOwnPropertyDescriptor(prototype, "src");
    const decodeDescriptor = Object.getOwnPropertyDescriptor(prototype, "decode");

    beforeEach(() => {
        // Any SVG class works: the node under test is an HTML element, so the check only has to run.
        vi.stubGlobal("SVGImageElement", globalThis.SVGElement);
        Object.defineProperty(prototype, "src", {
            configurable: true,
            get(this: HTMLImageElement): string {
                return srcDescriptor?.get?.call(this) as string;
            },
            set(this: HTMLImageElement, value: string) {
                srcDescriptor?.set?.call(this, value);
                queueMicrotask(() => this.dispatchEvent(new Event("load")));
            },
        });
        Object.defineProperty(prototype, "decode", {
            configurable: true,
            value: async () => {
                throw new Error("The source image cannot be decoded.");
            },
        });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        if (srcDescriptor) {
            Object.defineProperty(prototype, "src", srcDescriptor);
        }

        if (decodeDescriptor) {
            Object.defineProperty(prototype, "decode", decodeDescriptor);
        } else {
            Reflect.deleteProperty(prototype, "decode");
        }
    });

    it("rejects the rasterisation instead of leaving it pending", async () => {
        expect.assertions(1);

        // An empty node keeps jsdom's per-property style copy to a single element. jsdom lays nothing
        // out, so the size is given: a zero-sized capture is refused before the image is ever loaded.
        await expect(toCanvas(globalThis.document.createElement("div"), { height: 1, skipFonts: true, width: 1 })).rejects.toThrow(
            "Image could not be decoded",
        );
    });
});
