import { describe, expect, it } from "vitest";

import { isSmallJsonData } from "../src/json-data";

describe("isSmallJsonData", () => {
    it("accepts finite numbers and refuses the ones JSON.stringify turns into null", () => {
        expect.assertions(5);

        expect(isSmallJsonData(1.5, 100)).toBe(true);
        expect(isSmallJsonData({ n: [0, -2] }, 100)).toBe(true);
        expect(isSmallJsonData(Number.NaN, 100)).toBe(false);
        expect(isSmallJsonData(Number.POSITIVE_INFINITY, 100)).toBe(false);
        expect(isSmallJsonData([1, Number.NEGATIVE_INFINITY], 100)).toBe(false);
    });
});
