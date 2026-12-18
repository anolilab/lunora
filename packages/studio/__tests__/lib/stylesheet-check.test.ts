import { readFileSync } from "node:fs";

import { afterEach, describe, expect, it, vi } from "vitest";

import { resetStylesheetWarning, warnIfStylesheetMissing } from "../../src/lib/stylesheet-check";

/** `getComputedStyle` answering the marker with `value`, the way a loaded (or missing) stylesheet would. */
const stubMarker = (value: string): void => {
    vi.spyOn(globalThis, "getComputedStyle").mockReturnValue({ getPropertyValue: () => value } as unknown as CSSStyleDeclaration);
};

describe(warnIfStylesheetMissing, () => {
    afterEach(() => {
        vi.restoreAllMocks();
        resetStylesheetWarning();
    });

    it("warns once, naming the import, when the stylesheet marker is absent", () => {
        expect.assertions(2);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

        stubMarker("");
        warnIfStylesheetMissing();
        warnIfStylesheetMissing();

        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining("@lunora/studio/styles.css"));
    });

    it("stays quiet when the stylesheet marker is defined", () => {
        expect.assertions(1);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

        stubMarker(" loaded");
        warnIfStylesheetMissing();

        expect(warn).not.toHaveBeenCalled();
    });

    it("waits for the page to finish loading before judging", () => {
        expect.assertions(2);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

        vi.spyOn(document, "readyState", "get").mockReturnValue("loading");
        stubMarker("");
        warnIfStylesheetMissing();

        expect(warn).not.toHaveBeenCalled();

        globalThis.dispatchEvent(new Event("load"));

        expect(warn).toHaveBeenCalledTimes(1);
    });

    it("does not warn after the Studio unmounts, and leaves the warning for a later mount", () => {
        expect.assertions(3);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

        vi.spyOn(document, "readyState", "get").mockReturnValue("loading");
        stubMarker("");

        const cleanup = warnIfStylesheetMissing();

        cleanup();
        globalThis.dispatchEvent(new Event("load"));

        expect(warn).not.toHaveBeenCalled();

        warnIfStylesheetMissing();
        globalThis.dispatchEvent(new Event("load"));

        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining("@lunora/studio/styles.css"));
    });

    it("still warns for a Studio that stays mounted when another one unmounts before load", () => {
        expect.assertions(1);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

        vi.spyOn(document, "readyState", "get").mockReturnValue("loading");
        stubMarker("");

        warnIfStylesheetMissing();
        const cleanupSecond = warnIfStylesheetMissing();

        cleanupSecond();
        globalThis.dispatchEvent(new Event("load"));

        expect(warn).toHaveBeenCalledTimes(1);
    });
});

describe("the stylesheet marker", () => {
    const css = (path: string): string => readFileSync(new URL(path, import.meta.url), "utf8");

    it("is set by the full stylesheet and not by the theme, which is also exported on its own", () => {
        expect.assertions(2);

        expect(css("../../src/styles.css")).toContain("--lunora-studio-styles: loaded");
        expect(css("../../src/theme.css")).not.toContain("--lunora-studio-styles");
    });
});
