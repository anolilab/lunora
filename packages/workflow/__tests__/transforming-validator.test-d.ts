/**
 * Compile-time only (included by `tsc --noEmit`): a step's `returns` and an
 * event's `payload` reject a transforming `v.from(...)` schema. Both parse a
 * value that is already the output — the handler's result, and on receive the
 * payload the send parsed — so a schema that accepts a string and produces a
 * number would fail on its own output at runtime.
 */
import { v } from "@lunora/values";

import type { StepDefinition, WorkflowEventDefinition } from "../src/index";
import { defineStep, defineWorkflowEvent } from "../src/index";

/** Accepts a numeric string, produces the number. */
declare const numericString: {
    readonly "~standard": {
        readonly types?: { readonly input: string; readonly output: number };
        readonly validate: (value: unknown) => { value: number };
        readonly vendor: string;
        readonly version: 1;
    };
};

/** Accepts and produces a number. */
declare const plainNumber: {
    readonly "~standard": {
        readonly types?: { readonly input: number; readonly output: number };
        readonly validate: (value: unknown) => { value: number };
        readonly vendor: string;
        readonly version: 1;
    };
};

const check = (): unknown[] => {
    // @ts-expect-error -- the payload is parsed again on receive, so the schema must accept its own output
    const transformedEvent = defineWorkflowEvent("approved", v.from(numericString));
    // @ts-expect-error -- see above
    const transformedDeclared: WorkflowEventDefinition<number> = { isLunoraWorkflowEvent: true, payload: v.from(numericString), type: "approved" };
    const plainEvent: WorkflowEventDefinition<number> = defineWorkflowEvent("approved", v.from(plainNumber));

    // @ts-expect-error -- `returns` parses the handler's result, which is the output type
    const transformedStep = defineStep("score", { args: {}, handler: () => 1, returns: v.from(numericString) });
    const plainStep: StepDefinition<Record<string, never>, number> = defineStep("score", { args: {}, handler: () => 1, returns: v.from(plainNumber) });

    return [transformedEvent, transformedDeclared, plainEvent, transformedStep, plainStep];
};

export default check;
