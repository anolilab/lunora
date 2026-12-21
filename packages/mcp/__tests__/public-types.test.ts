import { describe, expect, expectTypeOf, it } from "vitest";

import type { callTool, CallToolOptions as RootOptions, ToolGates as RootGates } from "../src/index";
import type { CallToolOptions as WorkerOptions, ToolGates as WorkerGates } from "../src/worker/index";

/** An integrator that wraps `callTool` has to be able to name its fourth parameter from either entry. */
describe("the types callTool takes are exported", () => {
    it("names the options bag and its gates from the root entry and the worker entry", () => {
        expect.assertions(0);

        expectTypeOf<RootOptions>().toEqualTypeOf<NonNullable<Parameters<typeof callTool>[3]>>();
        expectTypeOf<RootOptions>().toExtend<RootGates>();
        expectTypeOf<WorkerOptions>().toEqualTypeOf<RootOptions>();
        expectTypeOf<WorkerGates>().toEqualTypeOf<RootGates>();
    });
});
