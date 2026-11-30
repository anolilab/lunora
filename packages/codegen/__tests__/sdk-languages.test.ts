import { describe, expect, it } from "vitest";

import { SDK_TARGETS } from "../src/sdk";
import SDK_LANGUAGES from "../src/sdk/languages";

describe("sdk languages", () => {
    // The CLI prints `--lang`'s help from the literal list so it need not load the generators;
    // a target registered without its name there would be missing from the help.
    it("lists exactly the registered targets, sorted", () => {
        expect.assertions(1);

        expect(SDK_LANGUAGES).toStrictEqual(Object.keys(SDK_TARGETS).toSorted((a, b) => a.localeCompare(b)));
    });
});
