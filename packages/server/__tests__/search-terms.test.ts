import { describe, expect, it } from "vitest";

import { MAX_SEARCH_TERMS, searchTerms } from "../src/index";

describe("search term helpers on the app-facing entry", () => {
    it("exports the analyzer and the limit `.searchIndex()` enforces", () => {
        expect.assertions(2);

        expect(MAX_SEARCH_TERMS).toBe(16);
        expect(searchTerms("Hello, hello WORLD")).toStrictEqual(["hello", "world"]);
    });
});
