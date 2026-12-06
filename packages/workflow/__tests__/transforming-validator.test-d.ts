/**
 * Compile-time only (included by `tsc --noEmit`): a step's `returns` and an
 * event's `payload` accept a transforming `v.from(...)` schema, and the result
 * and payload types are what the schema produces. The fixture accepts a string
 * and produces a number, so a slot that pins the input to the output rejects it,
 * and inference from the input would type the payload as `string`.
 */
import { v } from "@lunora/values";

import type { StepDefinition, WorkflowEventDefinition, WorkflowHandle, WorkflowWaitForEventFunction } from "../src/index";
import { defineStep, defineWorkflowEvent } from "../src/index";

type Assert<T extends true> = T;
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- canonical type-equality idiom; each fresh `T` in the two function signatures is structurally load-bearing (relaxing it breaks the invariance check).
type Equal<X, Y> = (<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y ? 1 : 2 ? true : false;

/** Accepts a numeric string, produces the number. */
declare const numericString: {
    readonly "~standard": {
        readonly types?: { readonly input: string; readonly output: number };
        readonly validate: (value: unknown) => { value: number };
        readonly vendor: string;
        readonly version: 1;
    };
};

declare const waitForEvent: WorkflowWaitForEventFunction;
declare const workflow: WorkflowHandle;

const check = async (): Promise<unknown[]> => {
    const approved = defineWorkflowEvent("approved", v.from(numericString));
    const eventPayloadIsTheOutput: Assert<Equal<typeof approved, WorkflowEventDefinition<number>>> = true;

    const declared: WorkflowEventDefinition<number> = { isLunoraWorkflowEvent: true, payload: v.from(numericString), type: "approved" };
    const received = await waitForEvent(declared);
    const receivedIsTheOutput: Assert<Equal<typeof received, number>> = true;

    await workflow.sendEvent("instance-1", approved, 1);

    const step = defineStep("score", { args: {}, handler: () => 1, returns: v.from(numericString) });
    type StepResult = typeof step extends StepDefinition<infer _Args, infer Result> ? Result : never;
    const stepResultIsTheOutput: Assert<Equal<StepResult, number>> = true;

    const handBuilt: StepDefinition<Record<string, never>, number> = {
        args: {},
        handler: () => 1,
        isLunoraStep: true,
        name: "score",
        returns: v.from(numericString),
    };

    return [eventPayloadIsTheOutput, receivedIsTheOutput, stepResultIsTheOutput, handBuilt];
};

export default check;
