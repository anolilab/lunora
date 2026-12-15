import { describe, expect, it } from "vitest";

import { emitApp } from "../src/emit-app";
import baseOptions from "./emit-app-options";

/**
 * A lazy registry's `LUNORA_FUNCTIONS` entries are stubs until their module loads, so the
 * worker-served `explainAccess` op would read no `fn.rls` off them and answer that no policy
 * applies. The worker gets the registry's loader for that; an eager app keeps its output.
 */
describe("emitApp — lazy registry loader", () => {
    it("hands the worker the lazy registry's loadFunction", () => {
        expect.assertions(2);

        const output = emitApp({ ...baseOptions, lazyFunctions: true });

        expect(output).toContain(`import { LUNORA_FUNCTIONS, loadFunction } from "./functions.js";`);
        expect(output).toMatch(/^ {12}loadFunction,$/mu);
    });

    it("leaves an eager app without it", () => {
        expect.assertions(1);

        expect(emitApp(baseOptions)).not.toContain("loadFunction");
    });
});
